-- Allow eligible Workspace members to be assigned to tasks.
-- Workspace membership is already accepted by replace_task_participants();
-- the table policies must use the same eligibility rule.
drop policy if exists tasks_insert_members on public.tasks;
create policy tasks_insert_members
on public.tasks
for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and private.is_project_member(project_id)
  and (
    assignee_id is null
    or exists (
      select 1
      from public.project_members pm
      where pm.project_id = tasks.project_id
        and pm.user_id = tasks.assignee_id
    )
    or exists (
      select 1
      from public.projects p
      join public.workspace_members wm on wm.workspace_id = p.workspace_id
      where p.id = tasks.project_id
        and wm.user_id = tasks.assignee_id
    )
    or exists (
      select 1 from public.projects p
      where p.id = tasks.project_id
        and p.created_by = tasks.assignee_id
    )
  )
);

drop policy if exists tasks_update_members on public.tasks;
create policy tasks_update_members
on public.tasks
for update
to authenticated
using (private.is_project_member(project_id))
with check (
  private.is_project_member(project_id)
  and (
    assignee_id is null
    or exists (
      select 1
      from public.project_members pm
      where pm.project_id = tasks.project_id
        and pm.user_id = tasks.assignee_id
    )
    or exists (
      select 1
      from public.projects p
      join public.workspace_members wm on wm.workspace_id = p.workspace_id
      where p.id = tasks.project_id
        and wm.user_id = tasks.assignee_id
    )
    or exists (
      select 1 from public.projects p
      where p.id = tasks.project_id
        and p.created_by = tasks.assignee_id
    )
  )
);

comment on policy tasks_insert_members on public.tasks is
'Task creators who are project members may assign project members or members of the containing Workspace.';
comment on policy tasks_update_members on public.tasks is
'Project members may update tasks and assign project members or members of the containing Workspace.';
