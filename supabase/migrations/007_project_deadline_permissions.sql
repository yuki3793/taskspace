-- Taskspace migration 007: allow project deadline persistence through the client API.
-- RLS still limits writes to project managers; this only expands allowed columns.
grant insert (name, description, created_by, workspace_id, due_date)
  on public.projects to authenticated;
grant update (name, description, due_date, deleted_at)
  on public.projects to authenticated;
