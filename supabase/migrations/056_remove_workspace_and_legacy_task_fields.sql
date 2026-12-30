-- 056: Remove the retired workspace and per-person task model.
-- This migration is for the release that removes the legacy client calls.
-- It preserves project membership and task editor permissions.

begin;

-- Keep the creator's task-edit permission without depending on the old roles array.
create or replace function private.add_task_creator_as_manager()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.task_participants(task_id, user_id, can_edit)
  values (new.id, new.created_by, true)
  on conflict (task_id, user_id) do update
    set can_edit = true;

  return new;
end;
$function$;

-- The current application stores one progress value on tasks.
drop trigger if exists tasks_sync_progress_to_legacy_participants
  on public.tasks;

drop function if exists private.sync_task_progress_to_legacy_participants();

-- Remove old task-editor RPC wrappers. The current app uses the atomic
-- save_task_with_editors RPC and the task-level progress RPC.
drop function if exists public.replace_task_participants_v2(
  uuid, uuid[], uuid[], uuid[]
);

drop function if exists public.replace_task_editors(uuid, uuid[]);
drop function if exists public.replace_task_participants(
  uuid, uuid, uuid[], uuid[]
);

drop function if exists public.taskspace_set_task_progress(
  uuid, uuid, integer
);
drop function if exists public.taskspace_set_task_progress(
  uuid, integer
);

-- Replace the task save RPC so it no longer reads or writes roles.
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

  -- Validate all editor accounts before writing any task data.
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

    -- Progress is deliberately excluded to prevent stale-form overwrites.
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

  -- Replace task editors in the same transaction as the task save.
  delete from public.task_participants tp
  where tp.task_id = v_task_id
    and not (tp.user_id = any(v_editor_ids));

  insert into public.task_participants(task_id, user_id, can_edit)
  select v_task_id, editor_id, true
  from (
    select distinct unnest(v_editor_ids) as editor_id
  ) selected
  on conflict (task_id, user_id) do update
    set can_edit = true;

  return v_task_id;
end;
$function$;

-- The legacy update guard must not reference tasks.priority.
create or replace function private.guard_task_editor_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    return new;
  end if;

  if private.can_manage_project(old.project_id) then
    return new;
  end if;

  if new.id is distinct from old.id
    or new.project_id is distinct from old.project_id
    or new.created_by is distinct from old.created_by
    or new.deleted_at is distinct from old.deleted_at
    or new.assignee_id is distinct from old.assignee_id then
    raise exception 'Task editors cannot change project ownership or editor access'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

-- Project creation must not reference the retired workspace_id column.
create or replace function public.create_project(
  _name text,
  _description text,
  _due_date date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_project_id uuid;
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  if _name is null
    or length(btrim(_name)) not between 1 and 60 then
    raise exception 'Project name must be between 1 and 60 characters'
      using errcode = '22023';
  end if;

  insert into public.projects (
    name,
    description,
    created_by,
    due_date
  )
  values (
    btrim(_name),
    nullif(btrim(coalesce(_description, '')), ''),
    v_user_id,
    _due_date
  )
  returning id into v_project_id;

  insert into public.project_members (
    project_id,
    user_id,
    role,
    email
  )
  values (
    v_project_id,
    v_user_id,
    'owner',
    (
      select u.email
      from auth.users u
      where u.id = v_user_id
    )
  )
  on conflict (project_id, user_id) do update
    set role = 'owner';

  return v_project_id;
end;
$function$;

-- Workspace owners must retain their access after the workspace layer is removed.
-- Copy each workspace owner's membership to every project in that workspace.
-- Preserve existing project roles and fill missing email aliases from Auth.
insert into public.project_members(project_id, user_id, role, email)
select
  p.id,
  wm.user_id,
  case wm.role
    when 'owner' then 'owner'
    when 'admin' then 'admin'
    else 'member'
  end,
  u.email
from public.projects p
join public.workspace_members wm
  on wm.workspace_id = p.workspace_id
left join auth.users u
  on u.id = wm.user_id
on conflict (project_id, user_id) do update
set role = case
      when excluded.role = 'owner' then 'owner'
      when excluded.role = 'admin'
        and public.project_members.role = 'member' then 'admin'
      else public.project_members.role
    end,
    email = coalesce(public.project_members.email, excluded.email);

-- Remove policies first because their expressions depend on workspace helpers.
drop policy if exists workspaces_insert_creator on public.workspaces;
drop policy if exists workspaces_select_members on public.workspaces;
drop policy if exists workspaces_update_managers on public.workspaces;
drop policy if exists workspace_members_select_members on public.workspace_members;

drop trigger if exists workspaces_add_owner_membership on public.workspaces;
drop trigger if exists set_workspaces_updated_at on public.workspaces;
drop trigger if exists projects_assign_workspace on public.projects;

drop function if exists private.add_workspace_owner_membership();
drop function if exists private.assign_project_workspace();
drop function if exists private.can_manage_workspace(uuid);
drop function if exists private.is_workspace_member(uuid);
drop function if exists public.ensure_personal_workspace();
drop function if exists public.create_project(text, text, date, uuid);

alter table public.projects
  drop constraint if exists projects_workspace_id_fkey;

alter table public.projects
  drop column if exists workspace_id;

drop table if exists public.workspace_members;
drop table if exists public.workspaces;

-- The new model needs only the task ID, user ID and edit permission.
alter table public.task_participants
  alter column can_edit set default false;

alter table public.task_participants
  drop column if exists roles,
  drop column if exists progress,
  drop column if exists progress_updated_at;

-- Priority was not used by the current application.
alter table public.tasks
  drop constraint if exists tasks_priority_check;

alter table public.tasks
  drop column if exists priority;

comment on table public.task_participants is
  'Users explicitly allowed to edit a task. Project owners/admins have implicit access.';

comment on column public.task_participants.can_edit is
  'Whether this project member may edit the task.';

comment on column public.tasks.progress is
  'The single shared progress percentage for this task (0-100).';

commit;
