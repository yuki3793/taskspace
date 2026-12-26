-- Taskspace migration 006: task-level management and participant index hardening.

create index if not exists task_progress_user_idx
  on public.task_progress(user_id);

create or replace function private.can_manage_task(_task_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1 from public.tasks t
      where t.id = _task_id
        and (
          t.created_by = auth.uid()
          or private.can_manage_project(t.project_id)
          or exists (
            select 1 from public.task_participants tp
            where tp.task_id = t.id and tp.user_id = auth.uid()
              and 'manager' = any(tp.roles)
          )
        )
    );
$function$;

revoke all on function private.can_manage_task(uuid) from public, anon;
grant execute on function private.can_manage_task(uuid) to authenticated;

drop policy if exists task_participants_insert_managers on public.task_participants;
create policy task_participants_insert_managers on public.task_participants
for insert to authenticated with check (
  private.can_manage_task(task_id)
  and exists (
    select 1 from public.tasks t
    join public.projects p on p.id = t.project_id
    where t.id = task_participants.task_id
      and (
        exists (select 1 from public.project_members pm
          where pm.project_id = t.project_id and pm.user_id = task_participants.user_id)
        or exists (select 1 from public.workspace_members wm
          where wm.workspace_id = p.workspace_id and wm.user_id = task_participants.user_id)
        or p.created_by = task_participants.user_id
      )
  )
);

drop policy if exists task_participants_update_managers on public.task_participants;
create policy task_participants_update_managers on public.task_participants
for update to authenticated using (private.can_manage_task(task_id))
with check (private.can_manage_task(task_id));

drop policy if exists task_participants_delete_managers on public.task_participants;
create policy task_participants_delete_managers on public.task_participants
for delete to authenticated using (
  not ('manager' = any(roles)) and private.can_manage_task(task_id)
);

insert into public.task_participants(task_id, user_id, roles)
select t.id, t.created_by, array['manager']::text[]
from public.tasks t
on conflict (task_id, user_id) do update
set roles = array(
  select distinct unnest(public.task_participants.roles || array['manager']::text[])
);
