-- Taskspace migration 008: make project insert authorization explicit and policy-local.
-- A project creator must be the signed-in user and an Owner/Admin of the target workspace.
-- The workspace_members SELECT policy already limits visible membership rows to workspace members.
drop policy if exists projects_insert_managers on public.projects;
create policy projects_insert_managers
on public.projects
for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = projects.workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin')
  )
);
