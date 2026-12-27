# Taskspace V3 rebuild

## Safety boundary
- This branch is isolated from `main`: `rebuild/taskspace-v3`.
- The existing Supabase project remains the data source: `vyzaxbkmisdchidaoolp`.
- No database migrations, table changes, deletes, or seed-data writes are part of this rebuild.
- Existing application behavior and event handlers in `app.js` are retained as the compatibility layer during the UI rebuild.

## Feature parity checklist
The rebuilt presentation must continue exposing the existing workflows:
- Authentication: sign in, sign up, email verification redirect, password reset and recovery.
- Workspace/project: project list, create, favorite, soft-delete, open project, member roles and invitation flows.
- Tasks: create/edit, start and due dates, task manager, assignees, eligible workers, task colors, reminders, task visibility, progress by participant, completion/celebration and delete.
- Calendar: month navigation, today shortcut, day task list, task detail/edit entry points and event ranges.
- Notifications: in-app feed, unread/read-all, pending invitations, browser permission, push subscription, test push and device status.
- Profile/settings: profile name, avatar upload, theme selection (dark/light/system), sign out.
- Responsive layouts and loading states across desktop and mobile.

## Implementation approach
1. Replace the presentation system first while preserving the known working behavior contract.
2. Test every workflow against the existing database before changing data access.
3. Only after parity is demonstrated, split the legacy application controller into feature modules in separate commits.
4. Keep this branch independently deployable for user acceptance testing; do not merge to `main` without approval.

## Known caveat
The README currently notes that some task, notification and preference state still uses browser-local cache with selective Supabase synchronization. The rebuild must not claim cross-device synchronization for data that the current backend does not persist.
