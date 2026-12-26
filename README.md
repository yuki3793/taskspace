# Taskspace

Taskspace is a browser-based task and project management app built with HTML, CSS, vanilla JavaScript, and Supabase.

## Current implementation

- Supabase Auth: sign up, sign in, sign out, session restore, and password recovery.
- Projects: stored in Supabase and synchronized with account-scoped local cache.
- Project deletion: soft delete using `deleted_at`.
- Project favorites: stored in Supabase.
- Tasks, task participants, notifications, and some preferences currently remain browser-local; they are not yet fully synchronized across devices.
- Profile display name is stored in Supabase.
- Theme preference: Dark, Light, and System, stored locally per browser.
- Skeleton loading states are provided on all entry pages.

## Database architecture

- A user receives a Personal Workspace on signup.
- Projects belong to a Workspace.
- Workspace roles: Owner, Admin, Member.
- Project-level roles and task workflow tables are defined in migrations.
- Row Level Security is enabled on exposed application tables.
- Membership changes and invitations must remain server-controlled; the current client UI is not an authorization boundary.

## Migrations

See `supabase/migrations/` for the ordered schema and policy migrations. Migration 008 hardens the project insert policy by checking workspace membership directly.

## Local development

Serve the repository root with a static server (for example, VS Code Live Server). Configure the Supabase Site URL and redirect URLs for both local development and the deployed domain.

## Security notes

- The frontend uses only the Supabase publishable key.
- Never put a Supabase secret or service-role key in browser code.
- RLS is the database authorization boundary; hiding UI controls is not security.
- Enable leaked-password protection in Supabase Auth settings before public launch.
- Do not enable real invitations until trusted server-side invitation workflows are deployed.
