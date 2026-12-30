-- 047: Tighten execution grants for the simplified project/task RPC surface.
-- Trigger functions are internal entry points, not browser APIs.

begin;

-- The auth trigger calls the private handler directly.
revoke all on function public.handle_new_user()
  from public, anon, authenticated;

-- Older installations may expose these compatibility helpers in public.
-- Guard the revokes so this migration works across schema histories.
do $migration$
begin
  if to_regprocedure('public.is_project_member(uuid)') is not null then
    execute 'revoke execute on function public.is_project_member(uuid) from public, anon';
  end if;

  if to_regprocedure('public.project_role(uuid)') is not null then
    execute 'revoke execute on function public.project_role(uuid) from public, anon';
  end if;
end;
$migration$;

-- Keep workspace provisioning callable only by authenticated legacy clients
-- during the compatibility window.
revoke execute on function public.ensure_personal_workspace()
  from public, anon;

-- Legacy RPCs remain available to signed-in clients during migration.
revoke all on function public.replace_task_participants(
  uuid, uuid, uuid[], uuid[]
) from public, anon;

grant execute on function public.replace_task_participants(
  uuid, uuid, uuid[], uuid[]
) to authenticated;

revoke all on function public.replace_task_participants_v2(
  uuid, uuid[], uuid[], uuid[]
) from public, anon;

grant execute on function public.replace_task_participants_v2(
  uuid, uuid[], uuid[], uuid[]
) to authenticated;

-- Only the trusted scheduler may claim due notifications.
revoke all on function public.claim_due_task_notifications()
  from public, anon, authenticated;

grant execute on function public.claim_due_task_notifications()
  to service_role;

commit;
