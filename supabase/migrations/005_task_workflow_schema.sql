-- Taskspace migration 005: align persistent schema with the current task workflow.
-- Additive only: existing rows and localStorage data are not modified or deleted.

alter table public.projects add column if not exists due_date date;

create table if not exists public.project_favorites (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index if not exists project_favorites_user_idx on public.project_favorites(user_id, created_at desc);
alter table public.project_favorites enable row level security;
drop policy if exists project_favorites_select_own on public.project_favorites;
create policy project_favorites_select_own on public.project_favorites
for select to authenticated using (user_id = (select auth.uid()) and private.is_project_member(project_id));
drop policy if exists project_favorites_insert_own on public.project_favorites;
create policy project_favorites_insert_own on public.project_favorites
for insert to authenticated with check (user_id = (select auth.uid()) and private.is_project_member(project_id));
drop policy if exists project_favorites_delete_own on public.project_favorites;
create policy project_favorites_delete_own on public.project_favorites
for delete to authenticated using (user_id = (select auth.uid()) and private.is_project_member(project_id));
grant select, insert, delete on public.project_favorites to authenticated;

alter table public.tasks
  add column if not exists start_date date,
  add column if not exists color text not null default '#2878e5',
  add column if not exists reminder_days smallint,
  add column if not exists deleted_at timestamptz;
alter table public.tasks drop constraint if exists tasks_reminder_days_check;
alter table public.tasks add constraint tasks_reminder_days_check
  check (reminder_days is null or reminder_days in (1, 3, 7));
alter table public.tasks drop constraint if exists tasks_date_order_check;
alter table public.tasks add constraint tasks_date_order_check
  check (start_date is null or due_date is null or due_date >= start_date);
create index if not exists tasks_active_project_deadline_idx
  on public.tasks(project_id, due_date) where deleted_at is null;
create index if not exists tasks_created_by_idx on public.tasks(created_by);

-- One row per user/task; roles is an array so a person can be both assignee and worker.
create table if not exists public.task_participants (
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  roles text[] not null check (
    cardinality(roles) > 0
    and roles <@ array['manager', 'assignee', 'worker']::text[]
  ),
  created_at timestamptz not null default now(),
  primary key (task_id, user_id)
);
create unique index if not exists task_participants_one_manager_idx
  on public.task_participants(task_id) where 'manager' = any(roles);
create index if not exists task_participants_user_idx on public.task_participants(user_id, task_id);
alter table public.task_participants enable row level security;

drop policy if exists task_participants_select_project_members on public.task_participants;
create policy task_participants_select_project_members on public.task_participants
for select to authenticated using (
  exists (select 1 from public.tasks t
    where t.id = task_participants.task_id and t.deleted_at is null
      and private.is_project_member(t.project_id))
);

drop policy if exists task_participants_insert_managers on public.task_participants;
create policy task_participants_insert_managers on public.task_participants
for insert to authenticated with check (
  exists (select 1 from public.tasks t
    where t.id = task_participants.task_id and t.deleted_at is null
      and private.can_manage_project(t.project_id))
  and exists (
    select 1 from public.tasks t
    join public.projects p on p.id = t.project_id
    where t.id = task_participants.task_id
      and (
        exists (select 1 from public.project_members pm
          where pm.project_id = t.project_id and pm.user_id = task_participants.user_id)
        or exists (select 1 from public.workspace_members wm
          where wm.workspace_id = p.workspace_id and wm.user_id = task_participants.user_id)
        or p.created_by = task_participants.user_id
      )
  )
);

drop policy if exists task_participants_update_managers on public.task_participants;
create policy task_participants_update_managers on public.task_participants
for update to authenticated using (
  exists (select 1 from public.tasks t
    where t.id = task_participants.task_id and private.can_manage_project(t.project_id))
) with check (
  exists (select 1 from public.tasks t
    where t.id = task_participants.task_id and private.can_manage_project(t.project_id))
);

drop policy if exists task_participants_delete_managers on public.task_participants;
create policy task_participants_delete_managers on public.task_participants
for delete to authenticated using (
  not ('manager' = any(roles))
  and exists (select 1 from public.tasks t
    where t.id = task_participants.task_id and private.can_manage_project(t.project_id))
);
grant select, insert, update, delete on public.task_participants to authenticated;

create table if not exists public.task_progress (
  task_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  progress smallint not null default 0 check (progress between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (task_id, user_id),
  constraint task_progress_participant_fk foreign key (task_id, user_id)
    references public.task_participants(task_id, user_id) on delete cascade
);
alter table public.task_progress enable row level security;

drop policy if exists task_progress_select_project_members on public.task_progress;
create policy task_progress_select_project_members on public.task_progress
for select to authenticated using (
  exists (select 1 from public.tasks t
    where t.id = task_progress.task_id and private.is_project_member(t.project_id))
);
drop policy if exists task_progress_insert_self on public.task_progress;
create policy task_progress_insert_self on public.task_progress
for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.task_participants tp
    where tp.task_id = task_progress.task_id and tp.user_id = (select auth.uid()))
);
drop policy if exists task_progress_update_self on public.task_progress;
create policy task_progress_update_self on public.task_progress
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
grant select, insert, update on public.task_progress to authenticated;
revoke delete on public.task_progress from authenticated;

create or replace function private.add_task_creator_as_manager()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  insert into public.task_participants(task_id, user_id, roles)
  values (new.id, new.created_by, array['manager']::text[])
  on conflict (task_id, user_id) do update
    set roles = array(select distinct unnest(public.task_participants.roles || array['manager']::text[]));
  return new;
end;
$function$;

drop trigger if exists tasks_add_creator_as_manager on public.tasks;
create trigger tasks_add_creator_as_manager after insert on public.tasks
for each row execute function private.add_task_creator_as_manager();
revoke all on function private.add_task_creator_as_manager() from public, anon, authenticated;
