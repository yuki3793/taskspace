-- 062: Enforce task start date on server-side submission.
-- The browser blocks 100% progress before the start date, but the RPC must
-- enforce the same rule so direct API calls cannot bypass the UI.

begin;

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
  v_start_date date;
  v_progress smallint;
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  if _progress is null or _progress < 0 or _progress > 100 then
    raise exception 'Progress must be between 0 and 100'
      using errcode = '22023';
  end if;

  select t.project_id, t.start_date
  into v_project_id, v_start_date
  from public.tasks t
  where t.id = _task_id
    and t.deleted_at is null
  for update;

  if v_project_id is null
    or not private.is_project_member(v_project_id) then
    raise exception 'Task is unavailable'
      using errcode = '42501';
  end if;

  if _progress = 100
    and v_start_date is not null
    and v_start_date > v_today then
    raise exception 'Task cannot be submitted before its start date'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.task_participants tp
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
    set progress = excluded.progress,
        updated_at = excluded.updated_at;

  select t.progress
  into v_progress
  from public.tasks t
  where t.id = _task_id;

  return v_progress;
end;
$function$;

revoke all on function public.taskspace_set_my_task_progress(uuid, integer)
  from public, anon;
grant execute on function public.taskspace_set_my_task_progress(uuid, integer)
  to authenticated;

commit;
