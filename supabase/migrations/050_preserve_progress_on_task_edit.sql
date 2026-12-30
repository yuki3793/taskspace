-- 050: Preserve concurrent progress changes when a manager edits task details.
-- Progress is updated only through taskspace_set_task_progress.

begin;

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

  -- Validate all editors before changing task data.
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

    -- Do not overwrite progress here. It may have changed on another device
    -- while this form was open. Progress has its own dedicated RPC.
    update public.tasks
    set title = btrim(_title),
        description = nullif(btrim(coalesce(_description, '')), ''),
        start_date = _start_date,
        due_date = _due_date,
        assignee_id = v_assignee_id,
        color = lower(_color),
        reminder_days = _reminder_days
    where id = _task_id
    returning id into v_task_id;
  end if;

  -- Replace editor access in the same transaction as the task write.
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

comment on function public.save_task_with_editors(
  uuid, uuid, text, text, integer, date, date, text, smallint, uuid[]
) is
  'Atomically saves task details and editor access. Existing progress is preserved; use taskspace_set_task_progress to change it.';

commit;
