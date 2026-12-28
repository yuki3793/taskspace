-- Remove bootstrap-only legacy columns after later migrations have moved the app to live names.
drop policy if exists projects_insert_as_owner on public.projects;
drop trigger if exists projects_add_owner_membership on public.projects;
drop trigger if exists projects_prevent_owner_change on public.projects;
drop function if exists public.add_project_owner_membership();
drop function if exists public.prevent_project_owner_change();

alter table public.projects drop constraint if exists projects_owner_id_fkey;
drop index if exists public.projects_owner_id_idx;
alter table public.projects drop column if exists owner_id;
alter table public.projects drop column if exists deadline;
alter table public.projects alter column description drop not null;
alter table public.projects drop constraint if exists projects_name_check;
alter table public.projects add constraint projects_name_check
  check (char_length(trim(name)) between 1 and 120);

alter table public.tasks drop constraint if exists tasks_assignee_must_be_project_member;
alter table public.tasks drop column if exists assigned_to;
alter table public.tasks drop column if exists deadline;
alter table public.tasks alter column description drop not null;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $function$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      nullif(split_part(coalesce(new.email,''),'@',1),''), 'User')
  )
  on conflict (id) do nothing;
  return new;
end;
$function$;

alter table public.profiles drop column if exists full_name;
