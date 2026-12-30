-- Allow multiple task managers and make participant replacement atomic per task.
drop index if exists public.task_participants_one_manager_idx;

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
declare
  v_project_id uuid;
  v_user_id uuid;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อน';
  end if;

  -- Serialize replacements for the same task to avoid concurrent insert races.
  select t.project_id into v_project_id
  from public.tasks t
  where t.id = _task_id and t.deleted_at is null
  for update;
  if v_project_id is null then
    raise exception 'ไม่พบงานนี้';
  end if;

  if not private.is_project_member(v_project_id)
     or not private.can_manage_task(_task_id) then
    raise exception 'คุณไม่มีสิทธิ์จัดการผู้ร่วมงานของงานนี้';
  end if;

  if coalesce(array_length(_manager_ids, 1), 0) = 0 then
    raise exception 'ต้องมีหัวหน้าคุมงานอย่างน้อย 1 คน';
  end if;

  for v_user_id in
    select distinct candidate.user_id
    from (
      select unnest(coalesce(_manager_ids, '{}'::uuid[])) as user_id
      union all select unnest(coalesce(_assignee_ids, '{}'::uuid[]))
      union all select unnest(coalesce(_worker_ids, '{}'::uuid[]))
    ) candidate
  loop
    if v_user_id is null or not (
      exists(select 1 from public.project_members pm where pm.project_id = v_project_id and pm.user_id = v_user_id)
      or exists(select 1 from public.projects p join public.workspace_members wm on wm.workspace_id = p.workspace_id where p.id = v_project_id and wm.user_id = v_user_id)
      or exists(select 1 from public.projects p where p.id = v_project_id and p.created_by = v_user_id)
    ) then
      raise exception 'ผู้ร่วมงานต้องเป็นสมาชิกของโปรเจกต์นี้';
    end if;
  end loop;

  delete from public.task_participants tp
  where tp.task_id = _task_id
    and not exists (
      select 1
      from (
        select unnest(coalesce(_manager_ids, '{}'::uuid[])) as user_id
        union
        select unnest(coalesce(_assignee_ids, '{}'::uuid[]))
        union
        select unnest(coalesce(_worker_ids, '{}'::uuid[]))
      ) desired
      where desired.user_id = tp.user_id
    );

  insert into public.task_participants(task_id, user_id, roles)
  select _task_id, desired.user_id, array_agg(distinct desired.role)
  from (
    select unnest(coalesce(_manager_ids, '{}'::uuid[])) as user_id, 'manager'::text as role
    union all
    select unnest(coalesce(_assignee_ids, '{}'::uuid[])), 'assignee'::text
    union all
    select unnest(coalesce(_worker_ids, '{}'::uuid[])), 'worker'::text
  ) desired
  group by desired.user_id
  on conflict (task_id, user_id)
  do update set roles = excluded.roles;
end;
$function$;

revoke all on function public.replace_task_participants_v2(uuid, uuid[], uuid[], uuid[]) from public;
revoke all on function public.replace_task_participants_v2(uuid, uuid[], uuid[], uuid[]) from anon;
grant execute on function public.replace_task_participants_v2(uuid, uuid[], uuid[], uuid[]) to authenticated;
