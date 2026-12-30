-- 048: Remove the remaining workspace-aware role checks from active RLS policies.

begin;

drop policy if exists tasks_delete_creator_or_manager on public.tasks;
create policy tasks_delete_creator_or_manager
on public.tasks
for delete
to authenticated
using (
  created_by = (select auth.uid())
  or private.can_manage_project(project_id)
);

drop policy if exists invitations_select_manager_or_invitee on public.project_invitations;
create policy invitations_select_manager_or_invitee
on public.project_invitations
for select
to authenticated
using (
  private.can_manage_project(project_id)
  or lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
);

commit;
