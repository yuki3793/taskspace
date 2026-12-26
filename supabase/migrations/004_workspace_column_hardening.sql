-- Taskspace migration 004: restore least-privilege column grants after adding workspace tables.

-- A soft-deleted workspace remains manageable by its owner/admin so it can be restored.
create or replace function private.can_manage_workspace(_workspace_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = _workspace_id
        and wm.user_id = auth.uid()
        and wm.role in ('owner','admin')
    );
$function$;

revoke insert, update, delete on public.projects from authenticated;
revoke insert (id, name, description, created_by, created_at, updated_at, workspace_id, deleted_at)
  on public.projects from authenticated;
revoke update (id, name, description, created_by, created_at, updated_at, workspace_id, deleted_at)
  on public.projects from authenticated;
grant select on public.projects to authenticated;
grant insert (name, description, created_by, workspace_id) on public.projects to authenticated;
grant update (name, description, deleted_at) on public.projects to authenticated;

revoke insert, update, delete on public.workspaces from authenticated;
revoke insert (id, name, kind, created_by, created_at, updated_at, deleted_at)
  on public.workspaces from authenticated;
revoke update (id, name, kind, created_by, created_at, updated_at, deleted_at)
  on public.workspaces from authenticated;
grant select on public.workspaces to authenticated;
grant insert (name, kind, created_by) on public.workspaces to authenticated;
grant update (name, deleted_at) on public.workspaces to authenticated;
