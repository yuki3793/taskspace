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
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_task_id uuid;
  v_existing_project_id uuid;
  v_creator_id uuid;
  v_editor_id uuid;
  v_status text;
  v_assignee_id uuid;
  v_editor_ids uuid[] := coalesce(_editor_ids, '{}'::uuid[]);
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if _project_id is null or not private.can_manage_project(_project_id) then
    raise exception 'Only project owners or admins can manage task editors'
      using errcode = '42501';
  end if;

  if _title is null or length(btrim(_title)) not between 1 and 100 then
    raise exception 'Task title must be between 1 and 100 characters'
      using errcode = '22023';
  end if;

  if _progress is null or _progress < 0 or _progress > 100 then
    raise exception 'Progress must be between 0 and 100'
      using errcode = '22023';
  end if;

  if _color is null or _color !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'Invalid task color' using errcode = '22023';
  end if;

  if _start_date is not null and _due_date is not null and _due_date < _start_date then
    raise exception 'Due date cannot be earlier than start date'
      using errcode = '22023';
  end if;

  if _reminder_days is not null and _reminder_days not in (0, 1, 3, 7) then
    raise exception 'Invalid task reminder interval' using errcode = '22023';
  end if;

  if cardinality(v_editor_ids) > 100 then
    raise exception 'A task can have at most 100 editors' using errcode = '22023';
  end if;

  if _task_id is null then
    insert into public.tasks (
      project_id, title, description, status, progress,
      start_date, due_date, assignee_id, created_by, color, reminder_days
    )
    values (
      _project_id, btrim(_title),
      nullif(btrim(coalesce(_description, '')), ''),
      case when _progress = 100 then 'done' when _progress > 0 then 'in_progress' else 'todo' end,
      _progress, _start_date, _due_date, null, v_user_id, lower(_color), _reminder_days
    )
    returning id, created_by into v_task_id, v_creator_id;
  else
    select t.project_id, t.created_by
      into v_existing_project_id, v_creator_id
    from public.tasks t
    where t.id = _task_id and t.deleted_at is null
    for update;

    if not found or v_existing_project_id <> _project_id then
      raise exception 'Task not found in this project' using errcode = 'P0002';
    end if;

    update public.tasks
    set title = btrim(_title),
        description = nullif(btrim(coalesce(_description, '')), ''),
        start_date = _start_date,
        due_date = _due_date,
        color = lower(_color),
        reminder_days = _reminder_days
    where id = _task_id
    returning id into v_task_id;
  end if;

  -- The task creator is always an editor, even when another member is assigned.
  if v_creator_id is not null then
    v_editor_ids := array(
      select distinct selected.editor_id
      from unnest(v_editor_ids || array[v_creator_id]) as selected(editor_id)
      where selected.editor_id is not null
    );
  end if;

  for v_editor_id in select distinct unnest(v_editor_ids)
  loop
    if not exists (
      select 1 from public.project_members pm
      where pm.project_id = _project_id and pm.user_id = v_editor_id
    ) then
      raise exception 'Every task editor must belong to the project'
        using errcode = '22023';
    end if;
  end loop;

  select editor_id into v_assignee_id
  from unnest(v_editor_ids) as selected_editors(editor_id)
  where editor_id <> v_creator_id
  limit 1;

  update public.tasks set assignee_id = v_assignee_id where id = v_task_id;

  -- Replacing participants cascades progress rows for removed editors.
  delete from public.task_participants tp
  where tp.task_id = v_task_id
    and not (tp.user_id = any(v_editor_ids));

  insert into public.task_participants (task_id, user_id, can_edit)
  select v_task_id, selected.editor_id, true
  from (select distinct unnest(v_editor_ids) as editor_id) selected
  on conflict (task_id, user_id) do update
    set can_edit = true;

  -- Every active editor starts with an explicit 0% entry.
  insert into public.task_member_progress(task_id, user_id, progress, updated_at)
  select v_task_id, selected.editor_id, 0, now()
  from (select distinct unnest(v_editor_ids) as editor_id) selected
  on conflict (task_id, user_id) do nothing;

  return v_task_id;
end;
$function$;

revoke all on function public.save_task_with_editors(uuid,uuid,text,text,integer,date,date,text,smallint,uuid[]) from public, anon;
grant execute on function public.save_task_with_editors(uuid,uuid,text,text,integer,date,date,text,smallint,uuid[]) to authenticated;

commit;