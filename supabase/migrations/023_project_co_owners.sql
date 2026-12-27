-- Allow explicitly appointed project co-owners to use the same project-level
-- management permissions as the primary creator, without changing workspace roles.
create or replace function private.can_manage_project(_project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1 from public.projects p
      where p.id = _project_id
        and (
          p.created_by = auth.uid()
          or private.can_manage_workspace(p.workspace_id)
          or exists (
            select 1 from public.project_members pm
            where pm.project_id = p.id
              and pm.user_id = auth.uid()
              and pm.role in ('owner', 'admin')
          )
        )
    );
$function$;

revoke all on function private.can_manage_project(uuid) from public, anon;
grant execute on function private.can_manage_project(uuid) to authenticated;
