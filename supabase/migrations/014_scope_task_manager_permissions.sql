-- Keep task-level elevated permissions bounded by active project membership.
drop policy if exists task_participants_delete_managers on public.task_participants;
create policy task_participants_delete_managers on public.task_participants
for delete to authenticated
using (
  exists (
    select 1 from public.tasks t
    where t.id = task_participants.task_id
      and private.is_project_member(t.project_id)
  )
  and private.can_manage_task(task_id)
);

drop policy if exists task_participants_update_managers on public.task_participants;
create policy task_participants_update_managers on public.task_participants
for update to authenticated
using (
  exists (
    select 1 from public.tasks t
    where t.id = task_participants.task_id
      and private.is_project_member(t.project_id)
  )
  and private.can_manage_task(task_id)
)
with check (
  exists (
    select 1 from public.tasks t
    where t.id = task_participants.task_id
      and private.is_project_member(t.project_id)
  )
  and private.can_manage_task(task_id)
);

drop policy if exists task_progress_insert_self on public.task_progress;
create policy task_progress_insert_self on public.task_progress
for insert to authenticated
with check (
  (user_id = (select auth.uid()) or private.can_manage_task(task_id))
  and exists (
    select 1
    from public.tasks t
    join public.task_participants tp on tp.task_id = t.id
    where t.id = task_progress.task_id
      and tp.user_id = task_progress.user_id
      and private.is_project_member(t.project_id)
  )
);

drop policy if exists task_progress_update_self on public.task_progress;
create policy task_progress_update_self on public.task_progress
for update to authenticated
using (
  (user_id = (select auth.uid()) or private.can_manage_task(task_id))
  and exists (
    select 1 from public.tasks t
    where t.id = task_progress.task_id
      and private.is_project_member(t.project_id)
  )
)
with check (
  (user_id = (select auth.uid()) or private.can_manage_task(task_id))
  and exists (
    select 1
    from public.tasks t
    join public.task_participants tp on tp.task_id = t.id
    where t.id = task_progress.task_id
      and tp.user_id = task_progress.user_id
      and private.is_project_member(t.project_id)
  )
);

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
declare
  v_project_id uuid;
  v_user_id uuid;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อน';
  end if;

  select t.project_id
    into v_project_id
  from public.tasks t
  where t.id = _task_id
    and t.deleted_at is null;

  if v_project_id is null then
    raise exception 'ไม่พบงานนี้';
  end if;

  if not private.is_project_member(v_project_id)
     or not private.can_manage_task(_task_id) then
    raise exception 'คุณไม่มีสิทธิ์จัดการผู้ร่วมงานของงานนี้';
  end if;

  for v_user_id in
    select distinct candidate.user_id
    from (
      select _manager_id as user_id
      union all select unnest(coalesce(_assignee_ids, '{}'::uuid[]))
      union all select unnest(coalesce(_worker_ids, '{}'::uuid[]))
    ) candidate
  loop
    if v_user_id is null or not (
      exists (
        select 1 from public.project_members pm
        where pm.project_id = v_project_id and pm.user_id = v_user_id
      )
      or exists (
        select 1
        from public.projects p
        join public.workspace_members wm on wm.workspace_id = p.workspace_id
        where p.id = v_project_id and wm.user_id = v_user_id
      )
      or exists (
        select 1 from public.projects p
        where p.id = v_project_id and p.created_by = v_user_id
      )
    ) then
      raise exception 'ผู้ร่วมงานต้องเป็นสมาชิกของโปรเจกต์นี้';
    end if;
  end loop;

  with desired as (
    select candidate.user_id, array_agg(distinct candidate.role) as roles
    from (
      select _manager_id as user_id, 'manager'::text as role
      union all select unnest(coalesce(_assignee_ids, '{}'::uuid[])), 'assignee'::text
      union all select unnest(coalesce(_worker_ids, '{}'::uuid[])), 'worker'::text
    ) candidate
    group by candidate.user_id
  )
  delete from public.task_participants tp
  where tp.task_id = _task_id
    and not exists (select 1 from desired d where d.user_id = tp.user_id);

  with desired as (
    select candidate.user_id, array_agg(distinct candidate.role) as roles
    from (
      select _manager_id as user_id, 'manager'::text as role
      union all select unnest(coalesce(_assignee_ids, '{}'::uuid[])), 'assignee'::text
      union all select unnest(coalesce(_worker_ids, '{}'::uuid[])), 'worker'::text
    ) candidate
    group by candidate.user_id
  )
  update public.task_participants tp
  set roles = desired.roles
  from desired
  where tp.task_id = _task_id
    and tp.user_id = desired.user_id
    and tp.roles is distinct from desired.roles;

  with desired as (
    select candidate.user_id, array_agg(distinct candidate.role) as roles
    from (
      select _manager_id as user_id, 'manager'::text as role
      union all select unnest(coalesce(_assignee_ids, '{}'::uuid[])), 'assignee'::text
      union all select unnest(coalesce(_worker_ids, '{}'::uuid[])), 'worker'::text
    ) candidate
    group by candidate.user_id
  )
  insert into public.task_participants(task_id, user_id, roles)
  select _task_id, desired.user_id, desired.roles
  from desired
  on conflict (task_id, user_id) do update
    set roles = excluded.roles
    where public.task_participants.roles is distinct from excluded.roles;
end;
$function$;

revoke all on function public.replace_task_participants(uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.replace_task_participants(uuid, uuid, uuid[]) to authenticated;
grant execute on function public.replace_task_participants(uuid, uuid, uuid[], uuid[]) to authenticated;
