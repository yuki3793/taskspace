-- Match the live database's ownership foreign keys and task constraints.
alter table public.project_members drop constraint if exists project_members_user_id_fkey;
alter table public.project_members add constraint project_members_user_id_fkey
  foreign key(user_id) references public.profiles(id) on delete cascade;

alter table public.projects drop constraint if exists projects_created_by_fkey;
alter table public.projects add constraint projects_created_by_fkey
  foreign key(created_by) references public.profiles(id) on delete restrict;

alter table public.tasks drop constraint if exists tasks_created_by_fkey;
alter table public.tasks add constraint tasks_created_by_fkey
  foreign key(created_by) references public.profiles(id) on delete restrict;

alter table public.tasks drop constraint if exists tasks_priority_check;
alter table public.tasks add constraint tasks_priority_check
  check (priority = any(array['low','medium','high']::text[]));

alter table public.tasks drop constraint if exists tasks_date_order;
