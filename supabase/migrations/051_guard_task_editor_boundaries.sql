-- 051: Protect project ownership and task-editor boundaries at the database layer.

begin;

create or replace function private.guard_task_editor_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- Trusted server-side jobs do not have an end-user auth.uid().
  if auth.uid() is null then
    return new;
  end if;

  -- Project owners/admins retain full task-management access.
  if private.can_manage_project(old.project_id) then
    return new;
  end if;

  -- A task editor may change task content, dates, color, reminders and
  -- progress. They may not move, reassign, soft-delete, or transfer a task.
  if new.id is distinct from old.id
    or new.project_id is distinct from old.project_id
    or new.created_by is distinct from old.created_by
    or new.deleted_at is distinct from old.deleted_at
    or new.assignee_id is distinct from old.assignee_id
    or new.priority is distinct from old.priority then
    raise exception 'Task editors cannot change project ownership or editor access'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

drop trigger if exists tasks_guard_editor_updates on public.tasks;

create trigger tasks_guard_editor_updates
before update on public.tasks
for each row
execute function private.guard_task_editor_updates();

comment on function private.guard_task_editor_updates() is
  'Prevents task editors from moving, reassigning, soft-deleting, or transferring tasks.';

commit;
