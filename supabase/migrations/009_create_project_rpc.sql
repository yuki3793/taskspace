-- Taskspace migration 009: create projects through an authenticated, validated RPC.
-- This avoids relying on INSERT ... RETURNING through PostgREST while preserving RLS.
create or replace function public.create_project(
  _name text,
  _description text,
  _due_date date,
  _workspace_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  _project_id uuid;
  _user_id uuid := auth.uid();
begin
  if _user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if _name is null or length(btrim(_name)) = 0 or length(btrim(_name)) > 60 then
    raise exception 'Project name must be between 1 and 60 characters' using errcode = '22023';
  end if;

  if _workspace_id is null then
    raise exception 'Workspace is required' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.workspace_members wm
    join public.workspaces w on w.id = wm.workspace_id
    where wm.workspace_id = _workspace_id
      and wm.user_id = _user_id
      and wm.role in ('owner', 'admin')
      and w.deleted_at is null
  ) then
    raise exception 'You do not have permission to create projects in this workspace'
      using errcode = '42501';
  end if;

  insert into public.projects(name, description, created_by, workspace_id, due_date)
  values (btrim(_name), nullif(btrim(coalesce(_description, '')), ''), _user_id, _workspace_id, _due_date)
  returning id into _project_id;

  return _project_id;
end;
$function$;

revoke all on function public.create_project(text, text, date, uuid) from public, anon;
grant execute on function public.create_project(text, text, date, uuid) to authenticated;
