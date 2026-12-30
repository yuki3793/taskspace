-- Align the original bootstrap schema with the column names expected by later migrations.
-- Keep legacy columns until the final cleanup migration so existing baseline policies remain valid.
alter table public.profiles add column if not exists display_name text;
update public.profiles set display_name = nullif(full_name, '') where display_name is null;

alter table public.projects add column if not exists created_by uuid references auth.users(id) on delete restrict;
update public.projects set created_by = owner_id where created_by is null;
alter table public.projects alter column created_by set not null;
alter table public.projects add column if not exists due_date date;
update public.projects set due_date = deadline where due_date is null;

alter table public.tasks add column if not exists due_date date;
update public.tasks set due_date = deadline where due_date is null;
alter table public.tasks alter column start_date drop not null;
alter table public.tasks add column if not exists assignee_id uuid references public.profiles(id) on delete set null;
update public.tasks set assignee_id = assigned_to where assignee_id is null;
alter table public.tasks add column if not exists priority text not null default 'medium';
alter table public.tasks drop constraint if exists tasks_status_check;
alter table public.tasks add constraint tasks_status_check check (status in ('todo','in_progress','done'));
update public.tasks set status = 'in_progress' where status = 'doing';
alter table public.tasks drop constraint if exists tasks_date_order;
alter table public.tasks add constraint tasks_date_order check (start_date is null or due_date is null or due_date >= start_date);
alter table public.tasks drop constraint if exists tasks_title_check;
alter table public.tasks add constraint tasks_title_check check (char_length(trim(title)) between 1 and 200);
