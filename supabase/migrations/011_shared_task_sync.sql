-- Taskspace shared task sync: allow the assigned task manager to replace the manager participant row.
drop policy if exists task_participants_delete_managers on public.task_participants;
create policy task_participants_delete_managers on public.task_participants
for delete to authenticated
using (private.can_manage_task(task_id));

-- Publish task data changes so project members can refresh without reloading.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'tasks'
  ) then
    execute 'alter publication supabase_realtime add table public.tasks';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'task_participants'
  ) then
    execute 'alter publication supabase_realtime add table public.task_participants';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'task_progress'
  ) then
    execute 'alter publication supabase_realtime add table public.task_progress';
  end if;
end $$;

alter table public.tasks replica identity full;
alter table public.task_participants replica identity full;
alter table public.task_progress replica identity full;
