-- 058: Remove the unused per-person progress mirror function.
-- Its trigger was removed with the legacy progress columns in migration 056.

begin;

drop function if exists private.sync_task_progress_to_legacy_participants();

commit;
