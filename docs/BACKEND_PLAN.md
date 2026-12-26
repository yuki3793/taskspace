# Taskspace Backend Plan

## Decisions
- Product: Personal + Team hybrid.
- Workspace: combined container for personal and team work.
- Project: belongs to exactly one Workspace.
- Deletion: soft delete using `deleted_at`.
- Stack: Supabase Auth, PostgreSQL, RLS, and Edge Functions for privileged workflows.

## Applied database work
1. Initial schema: profiles, projects, project_members, tasks, helper functions, triggers and RLS.
2. Column-permission hardening: restricts sensitive field updates.
3. Workspace architecture: adds workspaces/workspace_members, attaches projects to workspaces, creates a Personal Workspace on new signup, extends access helpers and enforces soft-delete behavior for projects.
4. Workspace column hardening: restricts project/workspace updates to allowed business fields and soft-delete timestamps; ownership and workspace identity fields are immutable to browser clients.

The active database has zero users and zero project/task records at the time of the latest inspection, so no application records needed backfilling.

## Current blockers
- Frontend has no Supabase client and still reads/writes application data through localStorage.
- Login, signup and password recovery screens are UI only.
- Auth email confirmation, redirect URLs and SMTP behavior still need configuration/verification.
- No Edge Functions exist yet for invitations and privileged membership changes.
- RLS has not yet been exercised with multiple real user roles in an end-to-end test.

## Implementation sequence
1. Add a browser Supabase client using only the publishable key.
2. Wire signup/login/logout/session restoration/password reset to Supabase Auth.
3. Add a data-access layer for workspaces, projects, tasks and profiles; migrate UI flows from localStorage to database operations.
4. Add Edge Functions for invitations, acceptance, revocation and membership role changes. Validate caller role server-side and store only hashed, expiring invitation tokens.
5. Test access using separate Owner/Admin/Member/non-member accounts and verify soft deletion.
6. Configure production email, domain, deployment, monitoring and backups.

## Security constraints
- Never expose a Supabase secret/service-role key to the browser.
- RLS is mandatory on every exposed table.
- Membership writes and invitation transitions must not be trusted to browser-provided role values.
- Authorization must be based on database membership, not user-editable metadata.
- Do not call the system production-ready until role-based RLS and auth flows have been tested.
