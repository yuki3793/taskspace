-- Taskspace migration 003: combined personal/team workspaces and soft deletion
-- Existing project/task data is preserved. Hard deletes are removed from client-facing project flows.

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  kind text not null default 'personal' check (kind in ('personal','team')),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create unique index if not exists workspaces_one_personal_per_owner_idx
  on public.workspaces(created_by) where kind = 'personal' and deleted_at is null;
create index if not exists workspace_members_user_id_idx
  on public.workspace_members(user_id);
create index if not exists workspaces_created_by_idx
  on public.workspaces(created_by);

alter table public.projects
  add column if not exists workspace_id uuid references public.workspaces(id) on delete restrict,
  add column if not exists deleted_at timestamptz;

create or replace function private.add_workspace_owner_membership()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  insert into public.workspace_members(workspace_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict (workspace_id, user_id) do update set role = 'owner';
  return new;
end;
$function$;

drop trigger if exists workspaces_add_owner_membership on public.workspaces;
create trigger workspaces_add_owner_membership after insert on public.workspaces
for each row execute function private.add_workspace_owner_membership();

insert into public.workspaces(name, kind, created_by)
select 'Personal Workspace', 'personal', u.id
from auth.users u
where not exists (
  select 1 from public.workspaces w
  where w.created_by = u.id and w.kind = 'personal' and w.deleted_at is null
)
on conflict do nothing;

insert into public.workspaces(name, kind, created_by)
select 'Personal Workspace', 'personal', p.created_by
from public.projects p
where not exists (
  select 1 from public.workspaces w
  where w.created_by = p.created_by and w.kind = 'personal' and w.deleted_at is null
)
on conflict do nothing;

update public.projects p
set workspace_id = w.id
from public.workspaces w
where p.workspace_id is null
  and w.created_by = p.created_by
  and w.kind = 'personal'
  and w.deleted_at is null;

do $$
begin
  if exists (select 1 from public.projects where workspace_id is null) then
    raise exception 'Workspace backfill failed: one or more projects have no workspace';
  end if;
end;
$$;

alter table public.projects alter column workspace_id set not null;

create index if not exists projects_workspace_id_idx on public.projects(workspace_id);
create index if not exists projects_active_workspace_idx on public.projects(workspace_id, created_at desc)
  where deleted_at is null;

create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

drop trigger if exists set_workspaces_updated_at on public.workspaces;
create trigger set_workspaces_updated_at before update on public.workspaces
for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'User'
  );

  insert into public.profiles(id, display_name)
  values (new.id, v_display_name)
  on conflict (id) do nothing;

  insert into public.workspaces(name, kind, created_by)
  values ('Personal Workspace', 'personal', new.id)
  on conflict do nothing;

  return new;
end;
$function$;

create or replace function private.assign_project_workspace()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  if new.workspace_id is null then
    select w.id into new.workspace_id
    from public.workspaces w
    where w.created_by = new.created_by
      and w.kind = 'personal'
      and w.deleted_at is null
    limit 1;
  end if;

  if new.workspace_id is null then
    raise exception 'No active personal workspace exists for this project creator';
  end if;

  return new;
end;
$function$;

drop trigger if exists projects_assign_workspace on public.projects;
create trigger projects_assign_workspace before insert on public.projects
for each row execute function private.assign_project_workspace();

create or replace function private.is_workspace_member(_workspace_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1 from public.workspace_members wm
      join public.workspaces w on w.id = wm.workspace_id
      where wm.workspace_id = _workspace_id
        and wm.user_id = auth.uid()
        and w.deleted_at is null
    );
$function$;

create or replace function private.can_manage_workspace(_workspace_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1 from public.workspace_members wm
      join public.workspaces w on w.id = wm.workspace_id
      where wm.workspace_id = _workspace_id
        and wm.user_id = auth.uid()
        and wm.role in ('owner','admin')
        and w.deleted_at is null
    );
$function$;

create or replace function private.is_project_member(_project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1 from public.projects p
      join public.workspaces w on w.id = p.workspace_id
      where p.id = _project_id
        and p.deleted_at is null
        and w.deleted_at is null
        and (
          p.created_by = auth.uid()
          or private.is_workspace_member(p.workspace_id)
          or exists (
            select 1 from public.project_members pm
            where pm.project_id = p.id and pm.user_id = auth.uid()
          )
        )
    );
$function$;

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
              and pm.role = 'admin'
          )
        )
    );
$function$;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

drop policy if exists workspaces_select_members on public.workspaces;
create policy workspaces_select_members on public.workspaces
for select to authenticated
using (private.is_workspace_member(id) and deleted_at is null);

drop policy if exists workspaces_insert_creator on public.workspaces;
create policy workspaces_insert_creator on public.workspaces
for insert to authenticated
with check (created_by = (select auth.uid()));

drop policy if exists workspaces_update_managers on public.workspaces;
create policy workspaces_update_managers on public.workspaces
for update to authenticated
using (private.can_manage_workspace(id))
with check (private.can_manage_workspace(id));

drop policy if exists workspace_members_select_members on public.workspace_members;
create policy workspace_members_select_members on public.workspace_members
for select to authenticated
using (private.is_workspace_member(workspace_id));

drop policy if exists projects_select_members on public.projects;
drop policy if exists projects_select_creator_or_members on public.projects;
create policy projects_select_members on public.projects
for select to authenticated
using (private.is_project_member(id) and deleted_at is null);

drop policy if exists projects_insert_creator on public.projects;
drop policy if exists projects_insert_managers on public.projects;
create policy projects_insert_managers on public.projects
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and private.can_manage_workspace(workspace_id)
);

drop policy if exists projects_update_managers on public.projects;
create policy projects_update_managers on public.projects
for update to authenticated
using (private.can_manage_project(id))
with check (private.can_manage_project(id));

drop policy if exists projects_delete_creator on public.projects;
drop policy if exists projects_delete_owner on public.projects;

grant usage on schema public to authenticated;
grant usage on schema private to authenticated;
grant select, insert, update on public.workspaces to authenticated;
grant select on public.workspace_members to authenticated;
grant select, insert, update on public.projects to authenticated;
revoke delete on public.projects from authenticated;
