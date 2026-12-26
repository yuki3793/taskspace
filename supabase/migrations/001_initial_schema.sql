-- Taskspace initial schema for Supabase / PostgreSQL
-- Run in Supabase SQL Editor or through Supabase CLI migrations.

create extension if not exists pgcrypto;

-- 1) Profiles: auth.users owns credentials; this table stores public profile fields.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- 2) Projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text not null default '',
  deadline date,
  owner_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists projects_owner_id_idx on public.projects(owner_id);
drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at before update on public.projects
for each row execute function public.set_updated_at();

-- 3) Project membership (many-to-many)
create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index if not exists project_members_user_id_idx on public.project_members(user_id);

-- Automatically add the creator as Owner. Client-side users cannot assign themselves Owner.
create or replace function public.add_project_owner_membership()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.project_members(project_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (project_id, user_id) do nothing;
  return new;
end;
$$;
drop trigger if exists projects_add_owner_membership on public.projects;
create trigger projects_add_owner_membership after insert on public.projects
for each row execute function public.add_project_owner_membership();

-- Helper functions are SECURITY DEFINER to avoid recursive RLS checks on project_members.
create or replace function public.is_project_member(target_project_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.project_members pm
    where pm.project_id = target_project_id and pm.user_id = auth.uid()
  );
$$;

create or replace function public.project_role(target_project_id uuid)
returns text language sql stable security definer set search_path = public
as $$
  select pm.role from public.project_members pm
  where pm.project_id = target_project_id and pm.user_id = auth.uid()
  limit 1;
$$;

create or replace function public.can_view_profile(target_user_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select target_user_id = auth.uid() or exists (
    select 1
    from public.project_members mine
    join public.project_members theirs on theirs.project_id = mine.project_id
    where mine.user_id = auth.uid() and theirs.user_id = target_user_id
  );
$$;

-- 4) Invitations. Store only a hash of the one-time token, never the raw token.
create table if not exists public.project_invitations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  email text not null,
  role text not null default 'member' check (role in ('admin','member')),
  invited_by uuid not null references auth.users(id) on delete restrict,
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending','accepted','expired','revoked')),
  expires_at timestamptz not null,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint project_invitations_email_lower check (email = lower(email))
);
create index if not exists project_invitations_project_idx on public.project_invitations(project_id, status);
create index if not exists project_invitations_email_idx on public.project_invitations(email, status);

-- 5) Per-user project favorites
create table if not exists public.project_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

-- 6) Tasks
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '',
  start_date date not null,
  deadline date not null,
  status text not null default 'todo' check (status in ('todo','doing','done')),
  color text not null default '#2878e5',
  reminder_days smallint check (reminder_days in (1,3,7)),
  created_by uuid not null references auth.users(id) on delete restrict,
  assigned_to uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_date_order check (deadline >= start_date),
  constraint tasks_assignee_must_be_project_member
    foreign key (project_id, assigned_to)
    references public.project_members(project_id, user_id)
    on delete set null (assigned_to)
);
create index if not exists tasks_project_deadline_idx on public.tasks(project_id, deadline);
create index if not exists tasks_assigned_to_idx on public.tasks(assigned_to);
drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at before update on public.tasks
for each row execute function public.set_updated_at();

-- 7) Enable RLS on every client-accessible table.
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.project_invitations enable row level security;
alter table public.project_favorites enable row level security;
alter table public.tasks enable row level security;

-- Profiles
 drop policy if exists "profiles_select_visible" on public.profiles;
create policy "profiles_select_visible" on public.profiles
for select to authenticated using (public.can_view_profile(id));
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Projects
 drop policy if exists "projects_select_members" on public.projects;
create policy "projects_select_members" on public.projects
for select to authenticated using (public.is_project_member(id));
drop policy if exists "projects_insert_as_owner" on public.projects;
create policy "projects_insert_as_owner" on public.projects
for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "projects_update_owner_admin" on public.projects;
create policy "projects_update_owner_admin" on public.projects
for update to authenticated using (public.project_role(id) in ('owner','admin'))
with check (public.project_role(id) in ('owner','admin'));
drop policy if exists "projects_delete_owner" on public.projects;
create policy "projects_delete_owner" on public.projects
for delete to authenticated using (public.project_role(id) = 'owner');

-- Members: clients may read the roster; membership changes are performed by trusted Edge Functions.
drop policy if exists "project_members_select_roster" on public.project_members;
create policy "project_members_select_roster" on public.project_members
for select to authenticated using (public.is_project_member(project_id));

-- Invitations: clients may read invitations only if they manage the project or own the invited email.
drop policy if exists "invitations_select_manager_or_invitee" on public.project_invitations;
create policy "invitations_select_manager_or_invitee" on public.project_invitations
for select to authenticated using (
  public.project_role(project_id) in ('owner','admin')
  or lower(email) = lower(coalesce(auth.jwt()->>'email',''))
);
-- No direct insert/update/delete policies: issue, accept, revoke and expire invitations via Edge Functions.

-- Favorites
 drop policy if exists "favorites_select_own" on public.project_favorites;
create policy "favorites_select_own" on public.project_favorites
for select to authenticated using (user_id = auth.uid());
drop policy if exists "favorites_insert_own_member" on public.project_favorites;
create policy "favorites_insert_own_member" on public.project_favorites
for insert to authenticated with check (user_id = auth.uid() and public.is_project_member(project_id));
drop policy if exists "favorites_delete_own" on public.project_favorites;
create policy "favorites_delete_own" on public.project_favorites
for delete to authenticated using (user_id = auth.uid());

-- Tasks
 drop policy if exists "tasks_select_project_members" on public.tasks;
create policy "tasks_select_project_members" on public.tasks
for select to authenticated using (public.is_project_member(project_id));
drop policy if exists "tasks_insert_project_members" on public.tasks;
create policy "tasks_insert_project_members" on public.tasks
for insert to authenticated with check (
  public.is_project_member(project_id) and created_by = auth.uid()
);
drop policy if exists "tasks_update_project_members" on public.tasks;
create policy "tasks_update_project_members" on public.tasks
for update to authenticated using (public.is_project_member(project_id))
with check (public.is_project_member(project_id));
drop policy if exists "tasks_delete_creator_or_manager" on public.tasks;
create policy "tasks_delete_creator_or_manager" on public.tasks
for delete to authenticated using (
  created_by = auth.uid() or public.project_role(project_id) in ('owner','admin')
);

-- Important operational notes:
-- * Never expose the Supabase service_role key in browser code.
-- * Invitation Edge Functions must verify the authenticated inviter's role,
--   normalize email, create a random one-time token, store only its hash,
--   email the raw token link, and re-check email/expiry/status on acceptance.
-- * Configure allowed redirect URLs and email provider in Supabase Auth settings.

-- Keep the project's owner_id immutable in the MVP. Ownership transfer should be
-- implemented later as a dedicated trusted operation that updates both records.
create or replace function public.prevent_project_owner_change()
returns trigger language plpgsql as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'Project ownership transfer is not supported in this version';
  end if;
  return new;
end;
$$;
drop trigger if exists projects_prevent_owner_change on public.projects;
create trigger projects_prevent_owner_change before update of owner_id on public.projects
for each row execute function public.prevent_project_owner_change();

-- Explicit table privileges are required in addition to RLS policies.
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select on public.project_members to authenticated;
grant select on public.project_invitations to authenticated;
grant select, insert, delete on public.project_favorites to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;

-- A task's creator is audit metadata and cannot be reassigned by a browser client.
create or replace function public.prevent_task_creator_change()
returns trigger language plpgsql as $$
begin
  if new.created_by is distinct from old.created_by then
    raise exception 'Task creator cannot be changed';
  end if;
  return new;
end;
$$;
drop trigger if exists tasks_prevent_creator_change on public.tasks;
create trigger tasks_prevent_creator_change before update of created_by on public.tasks
for each row execute function public.prevent_task_creator_change();
