-- 046: Simplify Taskspace around project membership, task editors, and one task progress value.
-- This migration keeps legacy participant columns temporarily for already-open browser tabs.
-- The canonical progress value is now public.tasks.progress.

begin;

-- 1. Backfill workspace-based access into project membership before removing it from authorization.
insert into public.project_members(project_id, user_id, email, role)
select
  p.id,
  wm.user_id,
  u.email,
  case
    when p.created_by = wm.user_id then 'owner'
    when wm.role = 'admin' then 'admin'
    else 'member'
  end
from public.projects p
join public.workspace_members wm on wm.workspace_id = p.workspace_id
left join auth.users u on u.id = wm.user_id
where p.deleted_at is null
on conflict (project_id, user_id) do nothing;

-- 2. Add one progress value per task and migrate the previous participant values.
alter table public.tasks
  add column if not exists progress smallint not null default 0;

alter table public.tasks
  drop constraint if exists tasks_progress_check;

alter table public.tasks
  add constraint tasks_progress_check
  check (progress between 0 and 100);

update public.tasks t
set progress = case
  when t.status = 'done' then 100
  else coalesce((
    select round(avg(tp.progress))::smallint
    from public.task_participants tp
    where tp.task_id = t.id
  ), 0)
end;

-- The UI does not use priority. Remove the unused field rather than carrying a fake default.
alter table public.tasks
  drop column if exists priority;

-- 3. A participant row now represents permission to edit this task.
alter table public.task_participants
  add column if not exists can_edit boolean not null default true;

update public.task_participants
set can_edit = true
where can_edit is distinct from true;

comment on column public.task_participants.can_edit is
  'Whether this project member may edit this task. Project owners/admins have implicit access.';

-- New projects no longer need a workspace. Keep the legacy column temporarily so
-- older deployed invitation clients can still read it during the transition.
alter table public.projects
  alter column workspace_id drop not null;

drop trigger if exists projects_assign_workspace on public.projects;

-- Remove workspace-based memberships from authorization by ensuring every old
-- workspace member has a corresponding project_members row (backfill above).
create or replace function private.is_project_member(_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1
      from public.projects p
      where p.id = _project_id
        and p.deleted_at is null
        and (
          p.created_by = auth.uid()
          or exists (
            select 1
            from public.project_members pm
            where pm.project_id = p.id
              and pm.user_id = auth.uid()
          )
        )
    );
$function$;

create or replace function private.can_manage_project(_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1
      from public.projects p
      where p.id = _project_id
        and p.deleted_at is null
        and (
          p.created_by = auth.uid()
          or exists (
            select 1
            from public.project_members pm
            where pm.project_id = p.id
              and pm.user_id = auth.uid()
              and pm.role in ('owner', 'admin')
          )
        )
    );
$function$;

create or replace function private.can_manage_task(_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1
      from public.tasks t
      where t.id = _task_id
        and t.deleted_at is null
        and private.is_project_member(t.project_id)
        and (
          private.can_manage_project(t.project_id)
          or exists (
            select 1
            from public.task_participants tp
            where tp.task_id = t.id
              and tp.user_id = auth.uid()
              and tp.can_edit = true
          )
        )
    );
$function$;

-- 4. Create projects without a workspace argument.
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
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if _name is null or length(btrim(_name)) not between 1 and 60 then
    raise exception 'Project name must be between 1 and 60 characters' using errcode = '22023';
  end if;

  insert into public.projects(name, description, created_by, workspace_id, due_date)
  values (
    btrim(_name),
    nullif(btrim(coalesce(_description, '')), ''),
    v_user_id,
    null,
    _due_date
  )
  returning id into v_project_id;

  insert into public.project_members(project_id, user_id, role, email)
  values (
    v_project_id,
    v_user_id,
    'owner',
    (select u.email from auth.users u where u.id = v_user_id)
  )
  on conflict (project_id, user_id) do update
    set role = 'owner';

  return v_project_id;
end;
$function$;

revoke all on function public.create_project(text, text, date) from public, anon;
grant execute on function public.create_project(text, text, date) to authenticated;

-- Keep the old RPC signature working for stale tabs, but ignore its workspace argument.
create or replace function public.create_project(
  _name text,
  _description text,
  _due_date date,
  _workspace_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return public.create_project(_name, _description, _due_date);
end;
$function$;

revoke all on function public.create_project(text, text, date, uuid) from public, anon;
grant execute on function public.create_project(text, text, date, uuid) to authenticated;

-- 5. Replace task role arrays with a simple editor list for new clients.
create or replace function public.replace_task_editors(
  _task_id uuid,
  _editor_ids uuid[] default '{}'::uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_project_id uuid;
  v_editor_id uuid;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อน';
  end if;

  select t.project_id
  into v_project_id
  from public.tasks t
  where t.id = _task_id
    and t.deleted_at is null
  for update;

  if v_project_id is null then
    raise exception 'ไม่พบงานนี้';
  end if;

  -- Only project owners/admins can grant or revoke task-edit permission.
  if not private.can_manage_project(v_project_id) then
    raise exception 'เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้นที่เปลี่ยนผู้แก้ไขงานได้';
  end if;

  if cardinality(coalesce(_editor_ids, '{}'::uuid[])) > 100 then
    raise exception 'เลือกผู้แก้ไขงานได้ไม่เกิน 100 คน';
  end if;

  for v_editor_id in
    select distinct unnest(coalesce(_editor_ids, '{}'::uuid[]))
  loop
    if v_editor_id is null or not exists (
      select 1
      from public.project_members pm
      where pm.project_id = v_project_id
        and pm.user_id = v_editor_id
    ) then
      raise exception 'ผู้แก้ไขงานต้องเป็นสมาชิกของโปรเจกต์นี้';
    end if;
  end loop;

  delete from public.task_participants tp
  where tp.task_id = _task_id
    and not (tp.user_id = any(coalesce(_editor_ids, '{}'::uuid[])));

  insert into public.task_participants(task_id, user_id, can_edit, roles)
  select _task_id, editor_id, true, array['assignee']::text[]
  from (
    select distinct unnest(coalesce(_editor_ids, '{}'::uuid[])) as editor_id
  ) selected
  on conflict (task_id, user_id) do update
    set can_edit = true,
        roles = array['assignee']::text[];
end;
$function$;

revoke all on function public.replace_task_editors(uuid, uuid[]) from public, anon;
grant execute on function public.replace_task_editors(uuid, uuid[]) to authenticated;

-- Backward-compatible participant RPCs now write the same simple editor list.
create or replace function public.replace_task_participants_v2(
  _task_id uuid,
  _manager_ids uuid[] default '{}'::uuid[],
  _assignee_ids uuid[] default '{}'::uuid[],
  _worker_ids uuid[] default '{}'::uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform public.replace_task_editors(
    _task_id,
    coalesce(_manager_ids, '{}'::uuid[])
      || coalesce(_assignee_ids, '{}'::uuid[])
      || coalesce(_worker_ids, '{}'::uuid[])
  );
end;
$function$;

create or replace function public.replace_task_participants(
  _task_id uuid,
  _manager_id uuid,
  _assignee_ids uuid[] default '{}'::uuid[],
  _worker_ids uuid[] default '{}'::uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform public.replace_task_editors(
    _task_id,
    array[_manager_id]::uuid[]
      || coalesce(_assignee_ids, '{}'::uuid[])
      || coalesce(_worker_ids, '{}'::uuid[])
  );
end;
$function$;

-- 6. One progress value belongs to the task, not to a participant.
create or replace function private.sync_task_progress_to_legacy_participants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.progress is distinct from old.progress then
    update public.task_participants
    set progress = new.progress,
        progress_updated_at = now()
    where task_id = new.id;
  end if;

  return new;
end;
$function$;

drop trigger if exists tasks_sync_progress_to_legacy_participants on public.tasks;
create trigger tasks_sync_progress_to_legacy_participants
after update of progress on public.tasks
for each row
execute function private.sync_task_progress_to_legacy_participants();

create or replace function public.taskspace_set_task_progress(
  _task_id uuid,
  _progress integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_project_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if _progress is null or _progress < 0 or _progress > 100 then
    raise exception 'Progress must be between 0 and 100' using errcode = '22023';
  end if;

  select t.project_id
  into v_project_id
  from public.tasks t
  where t.id = _task_id
    and t.deleted_at is null;

  if v_project_id is null or not private.is_project_member(v_project_id) then
    raise exception 'Task is unavailable' using errcode = '42501';
  end if;

  if not private.can_manage_task(_task_id) then
    raise exception 'Not authorized to update task progress' using errcode = '42501';
  end if;

  update public.tasks
  set progress = _progress,
      status = case
        when _progress = 100 then 'done'
        when _progress > 0 then 'in_progress'
        else 'todo'
      end
  where id = _task_id;
end;
$function$;

revoke all on function public.taskspace_set_task_progress(uuid, integer) from public, anon;
grant execute on function public.taskspace_set_task_progress(uuid, integer) to authenticated;

-- Old clients still pass a user id. The new permission check is task-level.
create or replace function public.taskspace_set_task_progress(
  _task_id uuid,
  _user_id uuid,
  _progress integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if _user_id is null then
    raise exception 'Target user is required' using errcode = '22023';
  end if;

  if _user_id <> auth.uid() and not exists (
    select 1
    from public.tasks t
    where t.id = _task_id
      and private.can_manage_project(t.project_id)
  ) then
    raise exception 'Not authorized to update task progress' using errcode = '42501';
  end if;

  perform public.taskspace_set_task_progress(_task_id, _progress);
end;
$function$;

revoke all on function public.taskspace_set_task_progress(uuid, uuid, integer) from public, anon;
grant execute on function public.taskspace_set_task_progress(uuid, uuid, integer) to authenticated;

-- 7. Project and task RLS now use project membership and task editor rows only.
drop policy if exists projects_insert_managers on public.projects;
create policy projects_insert_managers
on public.projects
for insert
to authenticated
with check (created_by = (select auth.uid()));

drop policy if exists projects_select_members on public.projects;
create policy projects_select_members
on public.projects
for select
to authenticated
using (private.is_project_member(id) and deleted_at is null);

drop policy if exists projects_update_managers on public.projects;
drop policy if exists projects_update_owner_admin on public.projects;
create policy projects_update_managers
on public.projects
for update
to authenticated
using (private.can_manage_project(id))
with check (private.can_manage_project(id));

drop policy if exists tasks_select_members on public.tasks;
drop policy if exists tasks_select_project_members on public.tasks;
create policy tasks_select_project_members
on public.tasks
for select
to authenticated
using (private.is_project_member(project_id) and deleted_at is null);

drop policy if exists tasks_insert_members on public.tasks;
drop policy if exists tasks_insert_project_members on public.tasks;
create policy tasks_insert_members
on public.tasks
for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and private.is_project_member(project_id)
  and (
    assignee_id is null
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = tasks.project_id
        and pm.user_id = tasks.assignee_id
    )
  )
);

drop policy if exists tasks_update_members on public.tasks;
drop policy if exists tasks_update_project_members on public.tasks;
create policy tasks_update_members
on public.tasks
for update
to authenticated
using (private.can_manage_task(id))
with check (
  private.is_project_member(project_id)
  and (
    assignee_id is null
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = tasks.project_id
        and pm.user_id = tasks.assignee_id
    )
  )
);

drop policy if exists task_participants_insert_managers on public.task_participants;
create policy task_participants_insert_managers
on public.task_participants
for insert
to authenticated
with check (
  private.can_manage_project((
    select t.project_id from public.tasks t where t.id = task_participants.task_id
  ))
  and exists (
    select 1 from public.project_members pm
    join public.tasks t on t.project_id = pm.project_id
    where t.id = task_participants.task_id
      and pm.user_id = task_participants.user_id
  )
);

drop policy if exists task_participants_delete_managers on public.task_participants;
create policy task_participants_delete_managers
on public.task_participants
for delete
to authenticated
using (
  private.can_manage_project((
    select t.project_id from public.tasks t where t.id = task_participants.task_id
  ))
);

-- 8. Project invitations and reminder recipients no longer inherit workspace access.
create or replace function public.accept_project_invite_link(_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_invite public.project_invite_links%rowtype;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อนรับคำเชิญ';
  end if;

  select lower(u.email)
  into v_email
  from auth.users u
  where u.id = auth.uid();

  if v_email is null then
    raise exception 'ไม่พบอีเมลของบัญชีนี้';
  end if;

  select *
  into v_invite
  from public.project_invite_links pil
  where pil.token_hash = _token_hash
  for update;

  if not found
    or v_invite.status <> 'active'
    or v_invite.expires_at <= now()
    or v_invite.uses_count >= v_invite.max_uses then
    raise exception 'ลิงก์เชิญไม่ถูกต้อง หมดอายุ หรือถูกใช้ครบจำนวนแล้ว';
  end if;

  if not exists (
    select 1
    from public.projects p
    where p.id = v_invite.project_id
      and p.deleted_at is null
  ) then
    raise exception 'โปรเจกต์นี้ไม่พร้อมให้เข้าร่วมแล้ว';
  end if;

  insert into public.project_members(project_id, user_id, email, role)
  values(v_invite.project_id, auth.uid(), v_email, 'member')
  on conflict(project_id, user_id) do update
    set email = excluded.email;

  update public.project_invite_links
  set uses_count = uses_count + 1,
      last_used_at = now(),
      status = case
        when uses_count + 1 >= max_uses then 'exhausted'
        else 'active'
      end
  where id = v_invite.id;

  return v_invite.project_id;
end;
$function$;

create or replace function public.save_calendar_reminder(
  _reminder_id uuid,
  _project_id uuid,
  _title text,
  _details text,
  _remind_at timestamptz,
  _recipient_ids uuid[] default '{}'::uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_owner uuid;
  v_visibility text;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if char_length(btrim(coalesce(_title, ''))) not between 1 and 160 then
    raise exception 'กรุณากรอกหัวข้อ 1–160 ตัวอักษร';
  end if;
  if _remind_at is null then raise exception 'กรุณาระบุวันและเวลาแจ้งเตือน'; end if;
  if cardinality(coalesce(_recipient_ids, '{}'::uuid[])) > 50 then
    raise exception 'เลือกผู้รับได้ไม่เกิน 50 คน';
  end if;

  if _project_id is null then
    if cardinality(coalesce(_recipient_ids, '{}'::uuid[])) > 0 then
      raise exception 'การแจ้งเตือนส่วนตัวไม่สามารถเลือกสมาชิกโปรเจกต์ได้';
    end if;
    v_visibility := 'personal';
  else
    select p.created_by into v_owner
    from public.projects p
    where p.id = _project_id
      and p.deleted_at is null
      and private.is_project_member(p.id);

    if not found then raise exception 'คุณไม่มีสิทธิ์เข้าถึงโปรเจกต์นี้'; end if;
    v_visibility := 'selected';

    if exists (
      select 1
      from unnest(coalesce(_recipient_ids, '{}'::uuid[])) recipient(user_id)
      where recipient.user_id is null
        or not exists (
          select 1 from public.project_members pm
          where pm.project_id = _project_id
            and pm.user_id = recipient.user_id
        ) and recipient.user_id <> v_owner
    ) then
      raise exception 'ผู้รับบางคนไม่ได้เป็นสมาชิกโปรเจกต์';
    end if;
  end if;

  if _reminder_id is null then
    insert into public.calendar_reminders(
      created_by, project_id, visibility, title, details, remind_at
    )
    values(v_user, _project_id, v_visibility, btrim(_title), coalesce(_details, ''), _remind_at)
    returning id into v_id;
  else
    update public.calendar_reminders
    set project_id = _project_id,
        visibility = v_visibility,
        title = btrim(_title),
        details = coalesce(_details, ''),
        remind_at = _remind_at,
        notification_sent_at = null,
        updated_at = now()
    where id = _reminder_id
      and created_by = v_user
      and deleted_at is null
    returning id into v_id;

    if v_id is null then raise exception 'ไม่พบรายการหรือคุณไม่มีสิทธิ์แก้ไข'; end if;

    update public.calendar_reminder_recipients
    set removed_at = now()
    where reminder_id = v_id
      and removed_at is null;
  end if;

  insert into public.calendar_reminder_recipients(reminder_id, user_id, removed_at)
  select v_id, v_user, null::timestamptz
  union
  select v_id, unnest(coalesce(_recipient_ids, '{}'::uuid[])), null::timestamptz
  on conflict(reminder_id, user_id) do update
    set removed_at = null;

  return v_id;
end;
$function$;

revoke all on function public.save_calendar_reminder(uuid, uuid, text, text, timestamptz, uuid[]) from public, anon;
grant execute on function public.save_calendar_reminder(uuid, uuid, text, text, timestamptz, uuid[]) to authenticated;

create or replace function public.save_calendar_reminder_with_color(
  _reminder_id uuid,
  _project_id uuid,
  _title text,
  _details text,
  _remind_at timestamptz,
  _recipient_ids uuid[] default '{}'::uuid[],
  _color text default '#2878e5'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_owner uuid;
  v_visibility text;
  v_color text := coalesce(_color, '#2878e5');
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if char_length(btrim(coalesce(_title, ''))) not between 1 and 160 then
    raise exception 'กรุณากรอกหัวข้อ 1–160 ตัวอักษร';
  end if;
  if _remind_at is null then raise exception 'กรุณาระบุวันและเวลาแจ้งเตือน'; end if;
  if v_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'สีไม่ถูกต้อง'; end if;
  if cardinality(coalesce(_recipient_ids, '{}'::uuid[])) > 50 then
    raise exception 'เลือกผู้รับได้ไม่เกิน 50 คน';
  end if;

  if _project_id is null then
    if cardinality(coalesce(_recipient_ids, '{}'::uuid[])) > 0 then
      raise exception 'การแจ้งเตือนส่วนตัวไม่สามารถเลือกสมาชิกโปรเจกต์ได้';
    end if;
    v_visibility := 'personal';
  else
    select p.created_by into v_owner
    from public.projects p
    where p.id = _project_id
      and p.deleted_at is null
      and private.is_project_member(p.id);

    if not found then raise exception 'คุณไม่มีสิทธิ์เข้าถึงโปรเจกต์นี้'; end if;
    v_visibility := 'selected';

    if exists (
      select 1
      from unnest(coalesce(_recipient_ids, '{}'::uuid[])) recipient(user_id)
      where recipient.user_id is null
        or not exists (
          select 1 from public.project_members pm
          where pm.project_id = _project_id
            and pm.user_id = recipient.user_id
        ) and recipient.user_id <> v_owner
    ) then
      raise exception 'ผู้รับบางคนไม่ได้เป็นสมาชิกโปรเจกต์';
    end if;
  end if;

  if _reminder_id is null then
    insert into public.calendar_reminders(
      created_by, project_id, visibility, title, details, remind_at, color
    )
    values(
      v_user, _project_id, v_visibility, btrim(_title), coalesce(_details, ''), _remind_at, v_color
    )
    returning id into v_id;
  else
    update public.calendar_reminders
    set project_id = _project_id,
        visibility = v_visibility,
        title = btrim(_title),
        details = coalesce(_details, ''),
        remind_at = _remind_at,
        color = v_color,
        notification_sent_at = null,
        updated_at = now()
    where id = _reminder_id
      and created_by = v_user
      and deleted_at is null
    returning id into v_id;

    if v_id is null then raise exception 'ไม่พบรายการหรือคุณไม่มีสิทธิ์แก้ไข'; end if;

    update public.calendar_reminder_recipients
    set removed_at = now()
    where reminder_id = v_id
      and removed_at is null;
  end if;

  insert into public.calendar_reminder_recipients(reminder_id, user_id, removed_at)
  select v_id, v_user, null::timestamptz
  union
  select v_id, unnest(coalesce(_recipient_ids, '{}'::uuid[])), null::timestamptz
  on conflict(reminder_id, user_id) do update
    set removed_at = null;

  return v_id;
end;
$function$;

revoke all on function public.save_calendar_reminder_with_color(uuid, uuid, text, text, timestamptz, uuid[], text) from public, anon;
grant execute on function public.save_calendar_reminder_with_color(uuid, uuid, text, text, timestamptz, uuid[], text) to authenticated;

-- 9. Task due-date notifications and user-created calendar reminders remain separate streams.
create or replace function public.claim_due_task_notifications()
returns setof public.notifications
language sql
security definer
set search_path = ''
as $function$
with task_recipients as (
  select tp.task_id, tp.user_id
  from public.task_participants tp
  where tp.can_edit = true

  union

  select t.id, pm.user_id
  from public.tasks t
  join public.projects p on p.id = t.project_id
  join public.project_members pm on pm.project_id = p.id
  where t.deleted_at is null
    and p.deleted_at is null

  union

  select t.id, p.created_by
  from public.tasks t
  join public.projects p on p.id = t.project_id
  where t.deleted_at is null
    and p.deleted_at is null
),
task_candidates as (
  select distinct
    t.id as task_id,
    t.title,
    t.due_date,
    recipient.user_id,
    coalesce(pref.reminder_days, t.reminder_days) as reminder_days,
    coalesce(pref.reminder_time, time '09:00') as reminder_time,
    coalesce(nullif(pref.timezone, ''), 'Asia/Bangkok') as timezone
  from public.tasks t
  join public.projects p on p.id = t.project_id
  join task_recipients recipient on recipient.task_id = t.id
  left join public.task_notification_preferences pref
    on pref.task_id = t.id
   and pref.user_id = recipient.user_id
  where t.deleted_at is null
    and p.deleted_at is null
    and t.due_date is not null
    and t.status <> 'done'
    and coalesce(pref.muted, false) = false
    and coalesce(pref.reminder_days, t.reminder_days) is not null
    and coalesce(pref.reminder_days, t.reminder_days) <> -1
),
task_due as (
  select
    *,
    (due_date - reminder_days)::date as reminder_date,
    (((due_date - reminder_days)::date + reminder_time) at time zone timezone) as send_at
  from task_candidates
),
task_inserted as (
  insert into public.notifications(user_id, task_id, event_key, title, body, scheduled_for)
  select
    user_id,
    task_id,
    'task-reminder:' || task_id::text || ':' || reminder_date::text,
    'ใกล้ถึงกำหนดส่ง',
    'งาน "' || title || '" ครบกำหนด ' || to_char(due_date, 'DD/MM/YY'),
    send_at
  from task_due
  where send_at <= now()
    and send_at >= now() - interval '7 days'
  on conflict(user_id, event_key) do nothing
  returning *
),
reminder_candidates as (
  select r.id as reminder_id, r.title, r.details, r.remind_at, rr.user_id
  from public.calendar_reminders r
  join public.calendar_reminder_recipients rr on rr.reminder_id = r.id
  left join public.projects p on p.id = r.project_id
  where r.deleted_at is null
    and r.notification_sent_at is null
    and r.remind_at <= now()
    and r.remind_at >= now() - interval '30 days'
    and (r.project_id is null or (p.id is not null and p.deleted_at is null))
    and rr.removed_at is null
    and rr.dismissed_at is null
),
reminder_inserted as (
  insert into public.notifications(user_id, task_id, event_key, title, body, scheduled_for)
  select
    user_id,
    null,
    'calendar-reminder:' || reminder_id::text || ':' || floor(extract(epoch from remind_at))::bigint::text,
    'แจ้งเตือน: ' || title,
    coalesce(nullif(details, ''), 'ถึงเวลาที่กำหนดแล้ว'),
    remind_at
  from reminder_candidates
  on conflict(user_id, event_key) do nothing
  returning *
),
marked_reminders as (
  update public.calendar_reminders r
  set notification_sent_at = now(),
      updated_at = now()
  where r.id in (select distinct reminder_id from reminder_candidates)
  returning r.id
)
select * from task_inserted
union all
select * from reminder_inserted
where (select count(*) from marked_reminders) >= 0;
$function$;

-- Stop provisioning workspaces for new accounts. Legacy workspace tables remain
-- temporarily for rollback and old-client compatibility; the app no longer uses them.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'User'
  );

  insert into public.profiles(id, display_name)
  values(new.id, v_display_name)
  on conflict(id) do nothing;

  return new;
end;
$function$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'User'
  );

  insert into public.profiles(id, display_name)
  values(new.id, v_name)
  on conflict(id) do nothing;

  return new;
end;
$function$;

-- 10. The old dismissal table is empty and no active application/RPC uses it.
drop table if exists public.calendar_reminder_dismissals;

commit;
