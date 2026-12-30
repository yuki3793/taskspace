-- Production cleanup applied to the live Supabase project.
-- Keep the auth trigger callable only by PostgreSQL's trigger execution context.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM authenticated;

-- Keep one canonical unique partial index for active personal workspaces.
DROP INDEX IF EXISTS public.workspaces_one_active_personal_per_creator;

-- Add covering indexes for foreign keys used by reminder ownership and dismissal.
CREATE INDEX IF NOT EXISTS calendar_reminders_created_by_idx
  ON public.calendar_reminders (created_by);

CREATE INDEX IF NOT EXISTS calendar_reminder_dismissals_user_id_idx
  ON public.calendar_reminder_dismissals (user_id);
