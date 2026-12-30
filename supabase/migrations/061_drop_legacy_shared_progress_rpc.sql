-- 061: Remove the obsolete shared-progress RPC.
-- The individual-progress model writes through taskspace_set_my_task_progress.
-- Keeping the old manager-only RPC would allow tasks.progress to be changed
-- without updating task_member_progress, leaving the aggregate inconsistent.

begin;

drop function if exists public.taskspace_set_task_progress(uuid, integer);
drop function if exists public.taskspace_set_task_progress(uuid, uuid, integer);

commit;
