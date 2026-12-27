-- Add optional clock times to task scheduling while preserving existing date-only tasks.
alter table public.tasks
  add column if not exists start_time time without time zone,
  add column if not exists due_time time without time zone;

notify pgrst, 'reload schema';
