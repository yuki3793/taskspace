alter table public.task_notification_preferences
  add column if not exists muted boolean not null default false;

create or replace function public.claim_due_task_notifications()
returns setof public.app_notifications
language sql
security definer
set search_path = ''
as $function$
  with recipients as (
    select tp.task_id,tp.user_id from public.task_participants tp
    where tp.roles && array['manager','assignee','worker']::text[]
    union select t.id,p.created_by from public.tasks t join public.projects p on p.id=t.project_id
    union select t.id,pm.user_id from public.tasks t join public.project_members pm on pm.project_id=t.project_id where pm.role='admin'
    union select t.id,wm.user_id from public.tasks t join public.projects p on p.id=t.project_id join public.workspace_members wm on wm.workspace_id=p.workspace_id where wm.role in ('owner','admin')
  ),
  candidates as (
    select distinct t.id task_id,t.title,t.due_date,r.user_id,
      coalesce(pref.reminder_days,t.reminder_days) reminder_days,
      coalesce(pref.reminder_time,time '09:00') reminder_time,
      coalesce(nullif(pref.timezone,''),'Asia/Bangkok') timezone
    from public.tasks t join public.projects p on p.id=t.project_id
    join recipients r on r.task_id=t.id
    left join public.task_notification_preferences pref on pref.task_id=t.id and pref.user_id=r.user_id
    where t.deleted_at is null and p.deleted_at is null and t.due_date is not null
      and t.status<>'done' and coalesce(pref.muted,false)=false
      and coalesce(pref.reminder_days,t.reminder_days) is not null
      and coalesce(pref.reminder_days,t.reminder_days)<>-1
  ),
  due as (
    select *, (due_date-reminder_days)::date reminder_date,
      (((due_date-reminder_days)::date+reminder_time) at time zone timezone) send_at from candidates
  ),
  inserted as (
    insert into public.app_notifications(user_id,task_id,event_key,title,body,scheduled_for)
    select user_id,task_id,'task-reminder:'||task_id::text||':'||reminder_date::text,
      'ใกล้ถึงกำหนดส่ง','งาน "'||title||'" ครบกำหนด '||to_char(due_date,'DD/MM/YY'),send_at
    from due where send_at<=now() and send_at>=now()-interval '7 days'
    on conflict(user_id,event_key) do nothing returning *
  )
  select * from inserted;
$function$;