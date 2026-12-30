-- Keep dismissal history even when a reminder editor removes and later re-adds a recipient.
alter table public.calendar_reminder_recipients add column if not exists removed_at timestamptz;

drop policy if exists calendar_reminders_select_recipients on public.calendar_reminders;
create policy calendar_reminders_select_recipients on public.calendar_reminders
for select to authenticated
using (
 deleted_at is null and (
  created_by=(select auth.uid()) or exists(
   select 1 from public.calendar_reminder_recipients rr
   where rr.reminder_id=calendar_reminders.id and rr.user_id=(select auth.uid()) and rr.removed_at is null
  )
 )
);

drop policy if exists calendar_reminder_recipients_select_visible on public.calendar_reminder_recipients;
create policy calendar_reminder_recipients_select_visible on public.calendar_reminder_recipients
for select to authenticated
using (
 (user_id=(select auth.uid()) and removed_at is null)
 or public.is_calendar_reminder_creator(reminder_id)
);

create or replace function public.save_calendar_reminder_with_color(
 _reminder_id uuid,_project_id uuid,_title text,_details text,_remind_at timestamptz,
 _recipient_ids uuid[] default '{}'::uuid[],_color text default '#2878e5'
)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid:=auth.uid(); v_id uuid; v_workspace uuid; v_project_owner uuid;
 v_visibility text; v_color text:=coalesce(_color,'#2878e5');
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if char_length(btrim(coalesce(_title,''))) not between 1 and 160 then raise exception 'กรุณากรอกหัวข้อ 1–160 ตัวอักษร'; end if;
 if _remind_at is null then raise exception 'กรุณาระบุวันและเวลาแจ้งเตือน'; end if;
 if v_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'สีไม่ถูกต้อง'; end if;
 if cardinality(coalesce(_recipient_ids,'{}'::uuid[]))>50 then raise exception 'เลือกผู้รับได้ไม่เกิน 50 คน'; end if;
 if _project_id is null then
  if cardinality(coalesce(_recipient_ids,'{}'::uuid[]))>0 then raise exception 'การแจ้งเตือนส่วนตัวไม่สามารถเลือกสมาชิกโปรเจกต์ได้'; end if;
  v_visibility:='personal';
 else
  select p.workspace_id,p.created_by into v_workspace,v_project_owner
  from public.projects p where p.id=_project_id and p.deleted_at is null
   and (p.created_by=v_user
    or exists(select 1 from public.project_members pm where pm.project_id=p.id and pm.user_id=v_user)
    or exists(select 1 from public.workspace_members wm where wm.workspace_id=p.workspace_id and wm.user_id=v_user));
  if not found then raise exception 'คุณไม่มีสิทธิ์เข้าถึงโปรเจกต์นี้'; end if;
  v_visibility:='selected';
  if exists(select 1 from unnest(coalesce(_recipient_ids,'{}'::uuid[])) s(user_id)
   where s.user_id is null or not (
    s.user_id=v_project_owner
    or exists(select 1 from public.project_members pm where pm.project_id=_project_id and pm.user_id=s.user_id)
    or exists(select 1 from public.workspace_members wm where wm.workspace_id=v_workspace and wm.user_id=s.user_id)
   )) then raise exception 'ผู้รับบางคนไม่ได้เป็นสมาชิกโปรเจกต์'; end if;
 end if;
 if _reminder_id is null then
  insert into public.calendar_reminders(created_by,project_id,visibility,title,details,remind_at,color)
  values(v_user,_project_id,v_visibility,btrim(_title),coalesce(_details,''),_remind_at,v_color) returning id into v_id;
 else
  update public.calendar_reminders set project_id=_project_id,visibility=v_visibility,title=btrim(_title),
   details=coalesce(_details,''),remind_at=_remind_at,color=v_color,notification_sent_at=null,updated_at=now()
  where id=_reminder_id and created_by=v_user and deleted_at is null returning id into v_id;
  if v_id is null then raise exception 'ไม่พบรายการหรือคุณไม่มีสิทธิ์แก้ไข'; end if;
  update public.calendar_reminder_recipients set removed_at=now()
  where reminder_id=v_id and removed_at is null;
 end if;
 insert into public.calendar_reminder_recipients(reminder_id,user_id,removed_at)
 select v_id,v_user,null union select v_id,unnest(coalesce(_recipient_ids,'{}'::uuid[])),null
 on conflict(reminder_id,user_id) do update set removed_at=null;
 return v_id;
end;
$function$;
revoke all on function public.save_calendar_reminder_with_color(uuid,uuid,text,text,timestamptz,uuid[],text) from public,anon;
grant execute on function public.save_calendar_reminder_with_color(uuid,uuid,text,text,timestamptz,uuid[],text) to authenticated;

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
   and coalesce(pref.muted,false)=false and coalesce(pref.reminder_days,t.reminder_days) is not null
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
  where r.deleted_at is null and r.notification_sent_at is null and r.remind_at<=now()
   and r.remind_at>=now()-interval '30 days'
   and (r.project_id is null or (p.id is not null and p.deleted_at is null))
   and rr.removed_at is null and rr.dismissed_at is null
 ), reminder_inserted as (
  insert into public.app_notifications(user_id,task_id,event_key,title,body,scheduled_for)
  select user_id,null,'calendar-reminder:'||reminder_id::text||':'||floor(extract(epoch from remind_at))::bigint::text,
   'แจ้งเตือน: '||title,coalesce(nullif(details,''),'ถึงเวลาที่กำหนดแล้ว'),remind_at
  from reminder_candidates on conflict(user_id,event_key) do nothing returning *
 ), marked_reminders as (
  update public.calendar_reminders r set notification_sent_at=now(),updated_at=now()
  where r.id in (select distinct reminder_id from reminder_candidates) returning r.id
 )
 select * from task_inserted union all
 select * from reminder_inserted where (select count(*) from marked_reminders)>=0;
$function$;
