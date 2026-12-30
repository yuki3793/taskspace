-- Allow project co-owners while preserving the existing project member roles.
alter table public.project_members
  drop constraint if exists project_members_role_check;

alter table public.project_members
  add constraint project_members_role_check
  check (role = any (array['owner'::text, 'admin'::text, 'member'::text]));