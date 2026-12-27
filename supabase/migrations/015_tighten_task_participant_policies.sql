-- Keep direct participant-table writes narrow; the validated RPC performs atomic role changes.
drop policy if exists task_participants_insert_managers on public.task_participants;
create policy task_participants_insert_managers on public.task_participants
for insert to authenticated
with check (
  private.is_project_member((select t.project_id from public.tasks t where t.id=task_participants.task_id))
  and private.can_manage_task(task_id)
  and exists (
    select 1
    from public.tasks t
    join public.projects p on p.id=t.project_id
    where t.id=task_participants.task_id
      and (
        exists(select 1 from public.project_members pm where pm.project_id=t.project_id and pm.user_id=task_participants.user_id)
        or exists(select 1 from public.workspace_members wm where wm.workspace_id=p.workspace_id and wm.user_id=task_participants.user_id)
        or p.created_by=task_participants.user_id
      )
  )
);

drop policy if exists task_participants_update_managers on public.task_participants;
revoke update on public.task_participants from authenticated;

drop policy if exists task_participants_delete_managers on public.task_participants;
create policy task_participants_delete_managers on public.task_participants
for delete to authenticated
using (
  not ('manager'=any(roles))
  and private.is_project_member((select t.project_id from public.tasks t where t.id=task_participants.task_id))
  and private.can_manage_task(task_id)
);
