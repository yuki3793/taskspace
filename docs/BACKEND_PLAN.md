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
3. Workspace architecture: adds workspaces/workspace_members, attaches projects to workspaces, creates a Personal Workspace on signup, and extends access helpers.
4. Workspace column hardening: restricts project/workspace updates to allowed business fields.
5. Task workflow schema: adds project due dates and per-user favorites; task start dates, color, reminder days and soft-delete timestamp; normalized task participants and per-user progress with RLS.
6. Task manager policy hardening: lets task creators, project managers, and designated task managers maintain participant assignments; adds a supporting progress index.
7. Project deadline permissions: allow authenticated project managers to insert/update `due_date`, with existing RLS policies unchanged.
8. Project data layer: added local-first Supabase synchronization for projects, favorites, deadlines, and soft deletion. Local numeric IDs remain intact; Supabase UUIDs are stored separately.

## Current implementation boundary
- Supabase Auth is connected and the user has confirmed signup/email confirmation works.
- Project workflow now syncs to Supabase on authenticated startup and on create/favorite/soft-delete actions. Existing browser records are retained as the local-first copy; sync errors leave local data intact.
- Tasks, memberships, notifications and preferences still use localStorage. Task sync has not started.
- Existing task UI uses email strings and numeric local IDs. The database uses UUIDs and authenticated user IDs. A deliberate mapping/data-access layer is required before switching reads/writes.
- Task soft-delete column exists, but UI policy and data-layer behavior still need to be wired and verified.
- Invitations are not yet a complete trusted workflow. Workspace/project membership changes must remain server-controlled.

## Next implementation sequence
1. Verify project sync in a real browser session and confirm create, favorite, deadline and soft-delete behavior against Supabase.
2. Add conflict handling and recovery for projects edited concurrently on multiple devices.
3. Build the task data-access layer and map local email identities to authenticated user UUIDs.
4. Wire participants and per-user progress through the normalized tables.
5. Implement task soft deletion and restore semantics consistently in RLS and UI.
6. Add invitation/acceptance/revocation Edge Functions with server-side role checks and expiring, hashed tokens.
7. Test Owner/Admin/Member/non-member access using multiple accounts; verify RLS, soft deletion and data recovery before production.

## Security constraints
- Never expose Supabase secret/service-role keys in browser code.
- RLS is enabled for every new public table.
- Assignment targets must be actual workspace/project users, not arbitrary email strings.
- Do not call the system production-ready until multi-role RLS and end-to-end flows have been tested.
