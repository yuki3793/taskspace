# Taskspace — Frontend prototype + Supabase backend foundation

## Frontend
The current HTML/CSS/JavaScript interface is still a prototype. Profile, project, task, member, preference and notification data currently use browser `localStorage`. Login, signup and password recovery pages are UI only until the Auth integration is completed.

## Supabase status
Project: `taskspace` (Seoul region)

Applied database migrations:
- `001_initial_schema.sql` — initial profile, project, project-member and task schema, triggers and RLS.
- `002 taskspace_harden_column_permissions` — column-level update restrictions (applied in Supabase).
- `003_workspace_architecture.sql` — combined Personal/Team workspaces, workspace membership, project-to-workspace relationship, automatic personal workspace on signup, and soft deletion.
- `004_workspace_column_hardening.sql` — least-privilege column grants for project/workspace fields.

Current database tables include `profiles`, `projects`, `project_members`, `tasks`, `workspaces`, and `workspace_members`. RLS is enabled on all of them. Project hard-delete is revoked for authenticated clients; use `deleted_at` for soft deletion.

## Architecture decisions
- Workspace supports both Personal and Team.
- Projects belong to a Workspace.
- Workspace roles: Owner, Admin, Member.
- Project roles remain Admin and Member; the project creator is its owner/manager.
- Project and Workspace deletion are soft deletes using `deleted_at`.
- Membership writes remain server-controlled; invitation and membership management still need trusted Edge Functions.

## Remaining work
1. Connect Supabase Auth to signup, login, logout, session restore and password recovery.
2. Replace localStorage persistence for profiles, projects, tasks and favorites with Supabase queries.
3. Build secure invitation/member-management Edge Functions.
4. Test RLS using separate Owner/Admin/Member/non-member accounts.
5. Configure Auth redirect URLs and email delivery, then prepare deployment.

## Security
- The browser may use only the Supabase publishable key.
- Never expose the Supabase secret/service-role key in frontend code.
- RLS is the authorization boundary; UI visibility is not security.
- Do not enable real invitations until server-side role checks and token expiry are implemented.

## Repository layout
```text
index.html
project.html
user.html
login.html
signin.html
forgotpassword.html
style.css
app.js
supabase/migrations/
  001_initial_schema.sql
  003_workspace_architecture.sql
docs/
  ERD.md
  BACKEND_PLAN.md
```
