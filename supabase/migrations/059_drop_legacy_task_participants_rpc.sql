-- 059: Remove the final legacy participant RPC wrapper.
-- The current client manages task editors through save_task_with_editors.

begin;

drop function if exists public.replace_task_participants(
  uuid,
  uuid,
  uuid[],
  uuid[]
);

commit;
