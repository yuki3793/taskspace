-- Per-user dismissal of calendar reminders: hide from calendar and suppress future app/Push notifications.
create table if not exists public.calendar_reminder_dismissals (
 reminder_id uuid not null references public.calendar_reminders(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 dismissed_at timestamptz not null default now(),
 primary key(reminder_id,user_id)
);
alter table public.calendar_reminder_dismissals enable row level security;
revoke all on public.calendar_reminder_dismissals from anon,authenticated,public;
grant select on public.calendar_reminder_dismissals to authenticated;
grant select,insert,update,delete on public.calendar_reminder_dismissals to service_role;
drop policy if exists calendar_reminder_dismissals_read_own on public.calendar_reminder_dismissals;
create policy calendar_reminder_dismissals_read_own on public.calendar_reminder_dismissals
 for select to authenticated using(user_id=(select auth.uid()));

create or replace function public.dismiss_calendar_reminder_for_me(_reminder_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $function$
declare v_user uuid := auth.uid();
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if not exists(
  select 1 from public.calendar_reminders r
  where r.id=_reminder_id and r.deleted_at is null
   and (r.created_by=v_user or exists(
    select 1 from public.calendar_reminder_recipients rr
    where rr.reminder_id=r.id and rr.user_id=v_user
   ))
 ) then return false; end if;
 insert into public.calendar_reminder_dismissals(reminder_id,user_id)
 values(_reminder_id,v_user) on conflict(reminder_id,user_id) do nothing;
 update public.app_notifications set read_at=coalesce(read_at,now())
 where user_id=v_user and event_key like 'calendar-reminder:'||_reminder_id::text||':%';
 delete from public.notification_push_deliveries d
 using public.app_notifications n
 where d.notification_id=n.id and d.status='pending'
  and n.user_id=v_user and n.event_key like 'calendar-reminder:'||_reminder_id::text||':%';
 return true;
end;
$function$;
revoke all on function public.dismiss_calendar_reminder_for_me(uuid) from public,anon,authenticated;
grant execute on function public.dismiss_calendar_reminder_for_me(uuid) to authenticated;

create or replace function public.claim_due_task_notifications()
returns setof public.app_notifications language sql security definer set search_path=''
as $function$
 with task_recipients as (
  select tp.task_id,tp.user_id from public.task_participants tp where tp.roles && array['manager','assignee','worker']::text[]
  union select t.id,p.created_by from public.tasks t join public.projects p on p.id=t.project_id
  union select t.id,pm.user_id from public.tasks t join public.project_members pm on pm.project_id=t.project_id where pm.role='admin'
  union select t.id,wm.user_id from public.tasks t join public.projects p on p.id=t.project_id
   join public.workspace_members wm on wm.workspace_id=p.workspace_id where wm.role in ('owner','admin')
 ), task_candidates as (
  select distinct t.id task_id,t.title,t.due_date,r.user_id,
   coalesce(pref.reminder_days,t.reminder_days) reminder_days,
   coalesce(pref.reminder_time,time '09:00') reminder_time,
   coalesce(nullif(pref.timezone,''),'Asia/Bangkok') timezone
  from public.tasks t join public.projects p on p.id=t.project_id join task_recipients r on r.task_id=t.id
  left join public.task_notification_preferences pref on pref.task_id=t.id and pref.user_id=r.user_id
  where t.deleted_at is null and p.deleted_at is null and t.due_date is not null and t.status<>'done'
   and coalesce(pref.muted,false)=false
   and coalesce(pref.reminder_days,t.reminder_days) is not null
   and coalesce(pref.reminder_days,t.reminder_days)<>-1
 ), task_due as (
  select *, (due_date-reminder_days)::date reminder_date,
   (((due_date-reminder_days)::date+reminder_time) at time zone timezone) send_at from task_candidates
 ), task_inserted as (
  insert into public.app_notifications(user_id,task_id,event_key,title,body,scheduled_for)
  select user_id,task_id,'task-reminder:'||task_id::text||':'||reminder_date::text,
   'ใกล้ถึงกำหนดส่ง','งาน "'||title||'" ครบกำหนด '||to_char(due_date,'DD/MM/YY'),send_at
  from task_due where send_at<=now() and send_at>=now()-interval '7 days'
  on conflict(user_id,event_key) do nothing returning *
 ), reminder_candidates as (
  select r.id reminder_id,r.title,r.details,r.remind_at,rr.user_id
  from public.calendar_reminders r
  join public.calendar_reminder_recipients rr on rr.reminder_id=r.id
  left join public.projects p on p.id=r.project_id
  where r.deleted_at is null and r.notification_sent_at is null
   and r.remind_at<=now() and r.remind_at>=now()-interval '30 days'
   and (r.project_id is null or (p.id is not null and p.deleted_at is null))
   and not exists(select 1 from public.calendar_reminder_dismissals d where d.reminder_id=r.id and d.user_id=rr.user_id)
 ), reminder_inserted as (
  insert into public.app_notifications(user_id,task_id,event_key,title,body,scheduled_for)
  select user_id,null,
   'calendar-reminder:'||reminder_id::text||':'||floor(extract(epoch from remind_at))::bigint::text,
   'แจ้งเตือน: '||title,coalesce(nullif(details,''),'ถึงเวลาที่กำหนดแล้ว'),remind_at
  from reminder_candidates
  on conflict(user_id,event_key) do nothing returning *
 ), marked_reminders as (
  update public.calendar_reminders r set notification_sent_at=now(),updated_at=now()
  where r.id in (select distinct reminder_id from reminder_candidates)
  returning r.id
 )
 select * from task_inserted
 union all
 select * from reminder_inserted where (select count(*) from marked_reminders)>=0;
$function$;
revoke all on function public.claim_due_task_notifications() from public,anon,authenticated;
grant execute on function public.claim_due_task_notifications() to service_role;

