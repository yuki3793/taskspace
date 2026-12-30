-- 054: Avoid re-evaluating the JWT email claim for every invitation row.

begin;

drop policy if exists invitations_select_manager_or_invitee
  on public.project_invitations;

create policy invitations_select_manager_or_invitee
on public.project_invitations
for select
to authenticated
using (
  private.can_manage_project(project_id)
  or lower(email) = lower(coalesce(
    (select auth.jwt() ->> 'email'),
    ''
  ))
);

commit;
