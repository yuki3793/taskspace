-- Move task progress onto the participant row (same composite key).
-- Move reminder dismissal state onto recipient rows; 038 adds soft-removal history.
alter table public.task_participants
  add column if not exists progress smallint not null default 0,
  add column if not exists progress_updated_at timestamptz not null default now();
alter table public.task_participants
  drop constraint if exists task_participants_progress_check;
alter table public.task_participants
  add constraint task_participants_progress_check check (progress between 0 and 100);

update public.task_participants tp
set progress = p.progress,
    progress_updated_at = p.updated_at
from public.task_progress p
where p.task_id = tp.task_id and p.user_id = tp.user_id;

alter table public.calendar_reminder_recipients
  add column if not exists dismissed_at timestamptz;
insert into public.calendar_reminder_recipients(reminder_id,user_id,dismissed_at)
select d.reminder_id,d.user_id,d.dismissed_at
from public.calendar_reminder_dismissals d
on conflict(reminder_id,user_id) do update
set dismissed_at = excluded.dismissed_at;

create or replace function public.taskspace_set_task_progress(_task_id uuid, _user_id uuid, _progress integer)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if _progress is null or _progress < 0 or _progress > 100 then
    raise exception 'Progress must be between 0 and 100' using errcode = '22023';
  end if;
  if _user_id is null or not (_user_id = v_actor or private.can_manage_task(_task_id)) then
    raise exception 'Not authorized to update task progress' using errcode = '42501';
  end if;
  update public.task_participants
  set progress = _progress, progress_updated_at = now()
  where task_id = _task_id and user_id = _user_id;
  if not found then raise exception 'Target user is not a task participant' using errcode = 'P0002'; end if;
  if not exists (
    select 1 from public.tasks t
    where t.id = _task_id and t.deleted_at is null and private.is_project_member(t.project_id)
  ) then raise exception 'Task is unavailable' using errcode = '42501'; end if;
end;
$function$;

create or replace function public.dismiss_calendar_reminder_for_me(_reminder_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $function$
declare v_user uuid := auth.uid();
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if not exists (
  select 1 from public.calendar_reminders r
  where r.id=_reminder_id and r.deleted_at is null
   and (r.created_by=v_user or exists (
    select 1 from public.calendar_reminder_recipients rr
    where rr.reminder_id=r.id and rr.user_id=v_user
   ))
 ) then return false; end if;
 insert into public.calendar_reminder_recipients(reminder_id,user_id)
 select _reminder_id,v_user
 where exists(select 1 from public.calendar_reminders r where r.id=_reminder_id and r.created_by=v_user)
 on conflict(reminder_id,user_id) do nothing;
 update public.calendar_reminder_recipients
 set dismissed_at=coalesce(dismissed_at,now())
 where reminder_id=_reminder_id and user_id=v_user;
 if not found then return false; end if;
 update public.app_notifications set read_at=coalesce(read_at,now())
 where user_id=v_user and event_key like 'calendar-reminder:'||_reminder_id::text||':%';
 delete from public.notification_push_deliveries d
 using public.app_notifications n
 where d.notification_id=n.id and d.status='pending'
  and n.user_id=v_user and n.event_key like 'calendar-reminder:'||_reminder_id::text||':%';
 return true;
end;
$function$;

create or replace function public.undismiss_calendar_reminder_for_me(_reminder_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $function$
declare v_user uuid := auth.uid();
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if not exists (
  select 1 from public.calendar_reminders r
  where r.id=_reminder_id and r.deleted_at is null
   and (r.created_by=v_user or exists (
    select 1 from public.calendar_reminder_recipients rr
    where rr.reminder_id=r.id and rr.user_id=v_user
   ))
 ) then return false; end if;
 update public.calendar_reminder_recipients set dismissed_at=null
 where reminder_id=_reminder_id and user_id=v_user;
 return true;
end;
$function$;

create or replace function public.claim_due_task_notifications()
returns setof public.app_notifications language sql security definer set search_path = ''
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
  from public.calendar_reminders r join public.calendar_reminder_recipients rr on rr.reminder_id=r.id
  left join public.projects p on p.id=r.project_id
  where r.deleted_at is null and r.notification_sent_at is null
   and r.remind_at<=now() and r.remind_at>=now()-interval '30 days'
   and (r.project_id is null or (p.id is not null and p.deleted_at is null))
   and rr.dismissed_at is null
 ), reminder_inserted as (
  insert into public.app_notifications(user_id,task_id,event_key,title,body,scheduled_for)
  select user_id,null,'calendar-reminder:'||reminder_id::text||':'||floor(extract(epoch from remind_at))::bigint::text,
   'แจ้งเตือน: '||title,coalesce(nullif(details,''),'ถึงเวลาที่กำหนดแล้ว'),remind_at
  from reminder_candidates on conflict(user_id,event_key) do nothing returning *
 ), marked_reminders as (
  update public.calendar_reminders r set notification_sent_at=now(),updated_at=now()
  where r.id in (select distinct reminder_id from reminder_candidates) returning r.id
 )
 select * from task_inserted
 union all select * from reminder_inserted where (select count(*) from marked_reminders)>=0;
$function$;
