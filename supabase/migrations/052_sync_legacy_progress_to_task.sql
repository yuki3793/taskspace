-- 052: Align legacy participant progress with the canonical task progress.
-- Keep old clients displaying the same shared value during the rollout.

begin;

update public.task_participants tp
set progress = t.progress,
    progress_updated_at = now()
from public.tasks t
where t.id = tp.task_id
  and tp.progress is distinct from t.progress;

commit;
