-- Allow the project-invitations Edge Function to update only the role column.
-- Keep the remaining project_members columns protected by the existing grants.
grant update (role) on table public.project_members to service_role;
