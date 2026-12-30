-- 053: Keep task status derived from the canonical progress value.

begin;

update public.tasks
set status = case
  when progress = 100 then 'done'
  when progress > 0 then 'in_progress'
  else 'todo'
end
where status is distinct from case
  when progress = 100 then 'done'
  when progress > 0 then 'in_progress'
  else 'todo'
end;

commit;
