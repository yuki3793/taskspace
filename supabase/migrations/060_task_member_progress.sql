begin;

create table if not exists public.task_member_progress (
  task_id uuid not null,
  user_id uuid not null,
  progress smallint not null default 0 check (progress between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (task_id, user_id),
  constraint task_member_progress_participant_fkey
    foreign key (task_id, user_id)
    references public.task_participants(task_id, user_id)
    on delete cascade
);

comment on table public.task_member_progress is
  'Individual progress percentages for each task editor.';
comment on column public.task_member_progress.progress is
  'Progress percentage reported by this task editor (0-100).';
comment on column public.tasks.progress is
  'Average progress percentage across the task editors (0-100).';

alter table public.task_member_progress enable row level security;
revoke all on public.task_member_progress from anon, authenticated;
grant select on public.task_member_progress to authenticated;

drop policy if exists task_member_progress_select_project_members
  on public.task_member_progress;
create policy task_member_progress_select_project_members
  on public.task_member_progress
  for select to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_member_progress.task_id
        and t.deleted_at is null
        and private.is_project_member(t.project_id)
    )
  );

-- Keep the previous shared percentage as the starting value for each editor.
insert into public.task_member_progress(task_id, user_id, progress)
select tp.task_id, tp.user_id, coalesce(t.progress, 0)
from public.task_participants tp
join public.tasks t on t.id = tp.task_id
where tp.can_edit = true
on conflict (task_id, user_id) do nothing;

create or replace function private.refresh_task_member_progress(_task_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_progress smallint;
begin
  select coalesce(round(avg(coalesce(mp.progress, 0)))::smallint, 0)
  into v_progress
  from public.task_participants tp
  left join public.task_member_progress mp
    on mp.task_id = tp.task_id and mp.user_id = tp.user_id
  where tp.task_id = _task_id and tp.can_edit = true;

  update public.tasks
  set progress = v_progress,
      status = case
        when v_progress = 100 then 'done'
        when v_progress > 0 then 'in_progress'
        else 'todo'
      end,
      updated_at = now()
  where id = _task_id and deleted_at is null;
end;
$function$;

create or replace function private.on_task_member_progress_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform private.refresh_task_member_progress(coalesce(new.task_id, old.task_id));
  return null;
end;
$function$;

drop trigger if exists task_member_progress_refresh_task
  on public.task_member_progress;
create trigger task_member_progress_refresh_task
  after insert or update or delete on public.task_member_progress
  for each row execute function private.on_task_member_progress_changed();

drop trigger if exists task_participants_refresh_progress
  on public.task_participants;
create trigger task_participants_refresh_progress
  after insert or delete or update of can_edit on public.task_participants
  for each row execute function private.on_task_member_progress_changed();

create or replace function public.taskspace_set_my_task_progress(
  _task_id uuid,
  _progress integer
)
returns smallint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_project_id uuid;
  v_progress smallint;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if _progress is null or _progress < 0 or _progress > 100 then
    raise exception 'Progress must be between 0 and 100' using errcode = '22023';
  end if;

  select t.project_id into v_project_id
  from public.tasks t
  where t.id = _task_id and t.deleted_at is null
  for update;

  if v_project_id is null or not private.is_project_member(v_project_id) then
    raise exception 'Task is unavailable' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.task_participants tp
    where tp.task_id = _task_id
      and tp.user_id = v_user_id
      and tp.can_edit = true
  ) then
    raise exception 'Only assigned task editors can update their own progress'
      using errcode = '42501';
  end if;

  insert into public.task_member_progress(task_id, user_id, progress, updated_at)
  values (_task_id, v_user_id, _progress, now())
  on conflict (task_id, user_id) do update
    set progress = excluded.progress, updated_at = excluded.updated_at;

  select t.progress into v_progress
  from public.tasks t where t.id = _task_id;
  return v_progress;
end;
$function$;

revoke all on function public.taskspace_set_my_task_progress(uuid, integer)
  from public, anon;
grant execute on function public.taskspace_set_my_task_progress(uuid, integer)
  to authenticated;

do $publication$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'task_member_progress'
    ) then
    alter publication supabase_realtime add table public.task_member_progress;
  end if;
end;
$publication$;

do $recalculate$
declare v_task record;
begin
  for v_task in select id from public.tasks where deleted_at is null loop
    perform private.refresh_task_member_progress(v_task.id);
  end loop;
end;
$recalculate$;

commit;