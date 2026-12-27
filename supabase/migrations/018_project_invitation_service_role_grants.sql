-- The project-invitations Edge Function uses the service_role client to
-- validate project access and read project/member/profile metadata.
-- Keep these grants limited to SELECT; user-facing writes remain behind
-- authenticated RPCs and the invitation function's authorization checks.
grant select on table
  public.projects,
  public.workspace_members,
  public.project_members,
  public.profiles
to service_role;
