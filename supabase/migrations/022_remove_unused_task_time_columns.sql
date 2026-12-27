-- These time-of-day columns were removed from the product UI and are not
-- referenced by the current application. Keep task scheduling date-only.
-- Existing values in these two legacy columns are intentionally discarded.
ALTER TABLE public.tasks
  DROP COLUMN IF EXISTS start_time,
  DROP COLUMN IF EXISTS due_time;
