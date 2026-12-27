# Taskspace — Minimal refactor

## Guardrails
- Preserve every existing user-facing feature and route.
- Keep the existing Supabase project, schema, migrations, RLS policies, and data.
- This branch is isolated from `main`; do not merge until regression testing is complete.

## Structure changes in this iteration
- `js/core/dom.js`: shared DOM query primitives, loaded before the existing application entry point.
- `minimal.css`: additive visual layer. Existing `style.css` and class hooks remain in place so current rendering and event wiring continue to work.
- `app.js`: remains the application entry point; the first small dependency is moved behind the shared DOM module. Further domain extraction should happen incrementally with regression checks, not as a one-shot rewrite.

## Verification checklist
- [ ] Home/projects load and navigation works.
- [ ] Project calendar, filters, favorites, and project settings work.
- [ ] Create/edit/delete task and participant/worker synchronization work.
- [ ] Notifications, reminders, browser push, and profile settings work.
- [ ] Login, signup, sign-out, and password recovery work.
- [ ] Mobile layout works at narrow widths.
- [ ] Existing Supabase records remain readable and writable.
