# Taskspace Backend Blueprint

## Selected stack
- Supabase Auth: sign up, sign in, sessions, password recovery.
- Supabase PostgreSQL: persistent relational data.
- Supabase Row Level Security (RLS): enforce access on every client request.
- Supabase Storage: profile pictures and task attachments (later phase).
- Supabase Edge Functions: trusted invitation email, invitation acceptance/revocation, scheduled reminders (later phase).
- Existing frontend remains HTML/CSS/JavaScript initially; connect using `@supabase/supabase-js`.

## MVP scope in this migration
1. `profiles`
2. `projects`
3. `project_members`
4. `project_invitations`
5. `project_favorites`
6. `tasks`
7. RLS policies and helper functions

## Roles
- Owner: full project control; sole role allowed to delete the project.
- Admin: update project details, manage tasks, and manage invitations/membership through trusted Edge Functions.
- Member: view project data and collaborate on tasks.

The initial SQL intentionally provides no direct client write policies for `project_members` or `project_invitations`. Membership and invitation transitions must go through server-side Edge Functions after checking the caller's role. This prevents a browser client from granting itself access or escalating privileges.

## Invitation lifecycle
1. Owner/Admin submits an email and requested role.
2. Edge Function validates the caller is Owner/Admin and normalizes the email.
3. Function creates a cryptographically random, single-use token; stores only a token hash and an expiry timestamp.
4. Function sends an email containing the raw token link.
5. Invitee signs in or creates an account using the invited email.
6. Acceptance function verifies token hash, invitation status, expiry, and authenticated email; then inserts `project_members` and marks invitation accepted in one transaction.
7. Revocation/expiry are also handled server-side.

## Frontend integration plan
- Replace localStorage reads/writes for profile, projects, favorites and tasks with Supabase queries.
- Keep UI rendering functions, but move data access into separate modules: `auth.js`, `projects.js`, `members.js`, `tasks.js`.
- Use Supabase Auth session to protect app pages.
- Do not put the service-role key in frontend code. The anon/publishable key is intended for browser use only when RLS is correctly configured.

## Setup
1. Create a Supabase project.
2. Open SQL Editor and run `supabase/migrations/001_initial_schema.sql`.
3. Configure Auth email confirmation, password recovery redirect URLs, and SMTP/email provider.
4. Add project URL and anon/publishable key to a local config module; never commit private keys.
5. Configure Edge Functions for invite creation/acceptance before enabling real invitations in the UI.

## Not implemented by the SQL migration yet
- Email delivery and invitation Edge Functions.
- Password reset UI wiring.
- Storage buckets and storage policies.
- Notifications, push notifications, checklist, comments, recurring tasks, audit logs.
- Production deployment, domain, monitoring, backups and restore testing.

## Security notes
- RLS is the authorization boundary; hiding buttons in the UI is not security.
- Keep the service-role key server-side only.
- Restrict project member writes to trusted server-side functions.
- Invitation tokens must be random, single-use, hashed at rest, and expire.
- Review and test every RLS policy with separate Owner/Admin/Member/non-member accounts before launch.
