# Taskspace Backend Plan

## Current architecture

- Supabase Auth identifies users.
- A project is the collaboration boundary. project_members is the source of project membership and project-level roles.
- A project creator or project member with owner / admin role can manage the project.
- task_participants stores task-level edit permission. A member with can_edit = true can edit that task only.
- All project members can view project tasks.
- A task has one shared progress value in tasks.progress; progress is not stored per person.
- Task due-date notifications use task deadlines and personal task-notification preferences.
- User-created calendar reminders use calendar_reminders and calendar_reminder_recipients.

## Migration 046

1. Backfills previous workspace membership into project membership.
2. Adds tasks.progress and migrates the previous participant progress values.
3. Removes the unused tasks.priority field.
4. Adds task_participants.can_edit and makes it the active task-edit permission.
5. Adds project creation and task progress RPCs that do not require a workspace or user-specific progress.
6. Updates RLS and reminder/invitation RPC logic to use project membership.
7. Removes the unused calendar_reminder_dismissals table.

## Compatibility period

- projects.workspace_id and workspace tables remain temporarily so older deployed invitation clients do not fail during rollout. New project creation sets no workspace and new authorization does not use workspace membership.
- task_participants.roles, task_participants.progress, and task_progress remain temporarily for already-open or cached older clients. New clients use tasks.progress and task_participants.can_edit.
- Once the new invitation Edge Function and frontend are deployed and verified, remove the legacy workspace objects and participant-progress fields in a separate migration.

## Reliability rules

- Keep database writes in narrow RPCs with explicit validation.
- Validate that task editors are members of the same project.
- Do not let a task editor change the task editor list; only project managers can grant or revoke access.
- Keep progress within 0–100 and verify the saved value from the server.
- Roll back optimistic UI state when the server rejects a write.
- Keep task notification preferences separate from task content writes.
- Avoid broad data rewrites during normal page loads; fetch only active projects/tasks and related records.
- Keep migrations additive during rollout. Destructive cleanup is a separate step after dependent clients and Edge Functions are updated.

## Verification still required

- Browser test with project owner, ordinary member, task editor, and non-editor accounts.
- Confirm create/edit/delete task permissions, task progress persistence, realtime dashboard refresh, invitation acceptance, and both reminder streams.
- Confirm deployed Edge Function version before dropping workspace tables.
