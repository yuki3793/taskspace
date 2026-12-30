-- 055: Tighten the task-editor RPC surface and optimize invitation RLS.

begin;

-- The current client uses save_task_with_editors. The legacy wrapper
-- replace_task_participants_v2 calls this function as its SECURITY DEFINER owner.
-- Do not expose the lower-level editor mutation function directly.
revoke all on function public.replace_task_editors(uuid, uuid[])
  from public, anon, authenticated;

drop policy if exists invitations_select_manager_or_invitee
  on public.project_invitations;

create policy invitations_select_manager_or_invitee
on public.project_invitations
for select
to authenticated
using (
  private.can_manage_project(project_id)
  or lower(email) = lower(coalesce(
    ((select auth.jwt()) ->> 'email'),
    ''
  ))
);

commit;
