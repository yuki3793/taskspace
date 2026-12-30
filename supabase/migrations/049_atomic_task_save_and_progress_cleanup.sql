-- 049: Make task saves atomic and finish the task-level progress transition.
-- Keep only the legacy columns still required by the currently deployed client.

begin;

-- The old production bundle still sends this field on task writes.
-- The new bundle does not read or write it; remove it after the production
-- bundle has been replaced by the new client.
alter table public.tasks
  add column if not exists priority text not null default 'medium';

alter table public.tasks
  drop constraint if exists tasks_priority_check;

alter table public.tasks
  add constraint tasks_priority_check
  check (priority in ('low', 'medium', 'high'));

comment on column public.tasks.priority is
  'Temporary compatibility field for the older production client. Not used by the current application.';

-- task_progress is no longer a source of truth. The canonical value is tasks.progress.
-- Remove its legacy trigger and table after the progress values have been copied.
do $migration$
begin
  if to_regclass('public.task_progress') is not null then
    execute 'drop trigger if exists task_progress_sync_to_participant on public.task_progress';
    execute 'drop table public.task_progress';
  end if;
end;
$migration$;

drop function if exists private.sync_task_progress_to_participant();

comment on column public.tasks.progress is
  'Canonical task progress percentage, shared by all project members (0-100).';

comment on column public.task_participants.can_edit is
  'Grants edit access to this task. Project owners and admins have implicit access.';

comment on column public.task_participants.roles is
  'Legacy compatibility field. New authorization uses can_edit.';

comment on column public.task_participants.progress is
  'Legacy compatibility field. Canonical progress is stored in tasks.progress.';

-- A task editor may edit task details, but only project owners/admins may delete tasks.
drop policy if exists tasks_delete_creator_or_manager on public.tasks;

create policy tasks_delete_creator_or_manager
on public.tasks
for delete
to authenticated
using (private.can_manage_project(project_id));

-- Project managers save task fields and the editor list in one database transaction.
-- This prevents a task update from succeeding while its editor list fails to save.
create or replace function public.save_task_with_editors(
  _task_id uuid,
  _project_id uuid,
  _title text,
  _description text,
  _progress integer,
  _start_date date,
  _due_date date,
  _color text,
  _reminder_days smallint,
  _editor_ids uuid[] default '{}'::uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_task_id uuid;
  v_existing_project_id uuid;
  v_editor_id uuid;
  v_status text;
  v_assignee_id uuid;
  v_editor_ids uuid[] := coalesce(_editor_ids, '{}'::uuid[]);
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  if _project_id is null
    or not private.can_manage_project(_project_id) then
    raise exception 'Only project owners or admins can manage task editors'
      using errcode = '42501';
  end if;

  if _title is null
    or length(btrim(_title)) not between 1 and 100 then
    raise exception 'Task title must be between 1 and 100 characters'
      using errcode = '22023';
  end if;

  if _progress is null or _progress < 0 or _progress > 100 then
    raise exception 'Progress must be between 0 and 100'
      using errcode = '22023';
  end if;

  if _color is null or _color !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'Invalid task color'
      using errcode = '22023';
  end if;

  if _start_date is not null
    and _due_date is not null
    and _due_date < _start_date then
    raise exception 'Due date cannot be earlier than start date'
      using errcode = '22023';
  end if;

  if _reminder_days is not null
    and _reminder_days not in (0, 1, 3, 7) then
    raise exception 'Invalid task reminder interval'
      using errcode = '22023';
  end if;

  if cardinality(v_editor_ids) > 100 then
    raise exception 'A task can have at most 100 editors'
      using errcode = '22023';
  end if;

  -- Validate every editor before changing any task data.
  for v_editor_id in
    select distinct unnest(v_editor_ids)
  loop
    if v_editor_id is null or not exists (
      select 1
      from public.project_members pm
      where pm.project_id = _project_id
        and pm.user_id = v_editor_id
    ) then
      raise exception 'Every task editor must belong to the project'
        using errcode = '22023';
    end if;
  end loop;

  select editor_id
  into v_assignee_id
  from unnest(v_editor_ids) as selected_editors(editor_id)
  limit 1;

  v_status := case
    when _progress = 100 then 'done'
    when _progress > 0 then 'in_progress'
    else 'todo'
  end;

  if _task_id is null then
    insert into public.tasks (
      project_id,
      title,
      description,
      status,
      progress,
      start_date,
      due_date,
      assignee_id,
      created_by,
      color,
      reminder_days
    )
    values (
      _project_id,
      btrim(_title),
      nullif(btrim(coalesce(_description, '')), ''),
      v_status,
      _progress,
      _start_date,
      _due_date,
      v_assignee_id,
      v_user_id,
      lower(_color),
      _reminder_days
    )
    returning id into v_task_id;
  else
    select t.project_id
    into v_existing_project_id
    from public.tasks t
    where t.id = _task_id
      and t.deleted_at is null
    for update;

    if not found or v_existing_project_id <> _project_id then
      raise exception 'Task not found in this project'
        using errcode = 'P0002';
    end if;

    update public.tasks
    set title = btrim(_title),
        description = nullif(btrim(coalesce(_description, '')), ''),
        status = v_status,
        progress = _progress,
        start_date = _start_date,
        due_date = _due_date,
        assignee_id = v_assignee_id,
        color = lower(_color),
        reminder_days = _reminder_days
    where id = _task_id
    returning id into v_task_id;
  end if;

  -- Replace the editor list only after all inputs have passed validation.
  delete from public.task_participants tp
  where tp.task_id = v_task_id
    and not (tp.user_id = any(v_editor_ids));

  insert into public.task_participants (
    task_id,
    user_id,
    can_edit,
    roles
  )
  select
    v_task_id,
    editor_id,
    true,
    array['assignee']::text[]
  from (
    select distinct unnest(v_editor_ids) as editor_id
  ) selected
  on conflict (task_id, user_id) do update
    set can_edit = true,
        roles = array['assignee']::text[];

  return v_task_id;
end;
$function$;

revoke all on function public.save_task_with_editors(
  uuid, uuid, text, text, integer, date, date, text, smallint, uuid[]
) from public, anon;

grant execute on function public.save_task_with_editors(
  uuid, uuid, text, text, integer, date, date, text, smallint, uuid[]
) to authenticated;

comment on function public.save_task_with_editors(
  uuid, uuid, text, text, integer, date, date, text, smallint, uuid[]
) is
  'Atomically saves a task and its editor list. Restricted to project owners/admins.';

commit;
