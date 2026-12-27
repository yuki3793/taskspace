-- Route narrowly authorized project deletion and manager progress writes through RPCs.
create or replace function public.taskspace_soft_delete_project(
  _project_id uuid,
  _deleted_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if auth.uid() is null or not private.can_manage_project(_project_id) then
    raise exception 'Not authorized to delete this project' using errcode = '42501';
  end if;

  update public.projects
     set deleted_at = coalesce(_deleted_at, now())
   where id = _project_id
     and deleted_at is null;

  if not found then
    raise exception 'Project not found or already deleted';
  end if;
end;
$$;

revoke all on function public.taskspace_soft_delete_project(uuid, timestamptz) from public, anon;
grant execute on function public.taskspace_soft_delete_project(uuid, timestamptz) to authenticated;

create or replace function public.taskspace_set_task_progress(
  _task_id uuid,
  _user_id uuid,
  _progress integer
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if auth.uid() is null or not private.can_manage_task(_task_id) then
    raise exception 'Not authorized to update task progress' using errcode = '42501';
  end if;

  if _progress < 0 or _progress > 100 then
    raise exception 'Progress must be between 0 and 100';
  end if;

  if not exists (
    select 1
      from public.task_participants tp
     where tp.task_id = _task_id
       and tp.user_id = _user_id
       and tp.roles && array['manager','assignee']::text[]
  ) then
    raise exception 'Target user is not a task participant';
  end if;

  insert into public.task_progress(task_id,user_id,progress,updated_at)
  values (_task_id,_user_id,_progress,now())
  on conflict (task_id,user_id)
  do update set progress = excluded.progress, updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.taskspace_set_task_progress(uuid, uuid, integer) from public, anon;
grant execute on function public.taskspace_set_task_progress(uuid, uuid, integer) to authenticated;
