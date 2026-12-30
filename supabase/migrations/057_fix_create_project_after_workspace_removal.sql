-- 057: Repair project creation after workspace schema removal.
-- Migration 056 may already be applied, so keep this as a forward fix.

begin;

create or replace function public.create_project(
  _name text,
  _description text,
  _due_date date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_project_id uuid;
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  if _name is null
    or length(btrim(_name)) not between 1 and 60 then
    raise exception 'Project name must be between 1 and 60 characters'
      using errcode = '22023';
  end if;

  insert into public.projects (
    name,
    description,
    created_by,
    due_date
  )
  values (
    btrim(_name),
    nullif(btrim(coalesce(_description, '')), ''),
    v_user_id,
    _due_date
  )
  returning id into v_project_id;

  insert into public.project_members (
    project_id,
    user_id,
    role,
    email
  )
  values (
    v_project_id,
    v_user_id,
    'owner',
    (
      select u.email
      from auth.users u
      where u.id = v_user_id
    )
  )
  on conflict (project_id, user_id) do update
    set role = 'owner';

  return v_project_id;
end;
$function$;

commit;