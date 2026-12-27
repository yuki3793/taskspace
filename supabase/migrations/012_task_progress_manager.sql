-- Allow a task's creator, project manager, or designated task manager to record progress for participants.
-- Other members may still insert/update only their own progress rows.
drop policy if exists task_progress_insert_self on public.task_progress;
create policy task_progress_insert_self on public.task_progress
for insert to authenticated
with check (
  (user_id = (select auth.uid()) or private.can_manage_task(task_id))
  and exists (
    select 1 from public.task_participants tp
    where tp.task_id = task_progress.task_id
      and tp.user_id = task_progress.user_id
  )
);

drop policy if exists task_progress_update_self on public.task_progress;
create policy task_progress_update_self on public.task_progress
for update to authenticated
using (user_id = (select auth.uid()) or private.can_manage_task(task_id))
with check (
  (user_id = (select auth.uid()) or private.can_manage_task(task_id))
  and exists (
    select 1 from public.task_participants tp
    where tp.task_id = task_progress.task_id
      and tp.user_id = task_progress.user_id
  )
);
