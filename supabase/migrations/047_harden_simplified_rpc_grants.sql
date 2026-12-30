-- 047: Tighten execution grants for the simplified project/task RPC surface.
-- Trigger functions are not client APIs. Legacy RPCs remain available only to signed-in users.

begin;

-- Auth triggers invoke this function internally; browser clients must not call it.
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Legacy project helpers are not needed by signed-out clients.
revoke execute on function public.is_project_member(uuid) from public, anon;
revoke execute on function public.project_role(uuid) from public, anon;

-- Workspace provisioning is retained only for compatibility with already-open older clients.
revoke execute on function public.ensure_personal_workspace() from public, anon;

-- Old participant RPCs remain available to signed-in clients during the compatibility window.
revoke all on function public.replace_task_participants(uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.replace_task_participants(uuid, uuid, uuid[], uuid[]) to authenticated;

revoke all on function public.replace_task_participants_v2(uuid, uuid[], uuid[], uuid[]) from public, anon;
grant execute on function public.replace_task_participants_v2(uuid, uuid[], uuid[], uuid[]) to authenticated;

-- The scheduler/service worker may claim due notifications; browser users may not.
revoke all on function public.claim_due_task_notifications() from public, anon, authenticated;
grant execute on function public.claim_due_task_notifications() to service_role;

commit;
