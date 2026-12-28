create table if not exists public.calendar_reminders (
 id uuid primary key default gen_random_uuid(),
 created_by uuid not null references auth.users(id) on delete cascade,
 project_id uuid references public.projects(id) on delete cascade,
 visibility text not null default 'personal' check (visibility in ('personal','selected')),
 title text not null check (char_length(trim(title)) between 1 and 160),
 details text not null default '',
 remind_at timestamptz not null,
 notification_sent_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint calendar_reminders_visibility_project_check check (
  (visibility='personal' and project_id is null) or
  (visibility='selected' and project_id is not null)
 )
);
create index if not exists calendar_reminders_due_idx
 on public.calendar_reminders(remind_at) where notification_sent_at is null;
create index if not exists calendar_reminders_project_idx on public.calendar_reminders(project_id);
create table if not exists public.calendar_reminder_recipients (
 reminder_id uuid not null references public.calendar_reminders(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(reminder_id,user_id)
);
create index if not exists calendar_reminder_recipients_user_idx
 on public.calendar_reminder_recipients(user_id,reminder_id);
alter table public.calendar_reminders enable row level security;
alter table public.calendar_reminder_recipients enable row level security;
drop policy if exists calendar_reminders_read_recipients on public.calendar_reminders;
create policy calendar_reminders_read_recipients on public.calendar_reminders
 for select to authenticated using (
  created_by=(select auth.uid()) or exists (
   select 1 from public.calendar_reminder_recipients rr
   where rr.reminder_id=id and rr.user_id=(select auth.uid())
  )
 );
drop policy if exists calendar_reminders_insert_owner on public.calendar_reminders;
create policy calendar_reminders_insert_owner on public.calendar_reminders
 for insert to authenticated with check (
  created_by=(select auth.uid()) and (
   (visibility='personal' and project_id is null) or
   (visibility='selected' and project_id is not null and private.is_project_member(project_id))
  )
 );
drop policy if exists calendar_reminders_update_owner on public.calendar_reminders;
create policy calendar_reminders_update_owner on public.calendar_reminders
 for update to authenticated using(created_by=(select auth.uid()))
 with check(created_by=(select auth.uid()));
drop policy if exists calendar_reminders_delete_owner on public.calendar_reminders;
create policy calendar_reminders_delete_owner on public.calendar_reminders
 for delete to authenticated using(created_by=(select auth.uid()));
drop policy if exists calendar_reminder_recipients_read on public.calendar_reminder_recipients;
create policy calendar_reminder_recipients_read on public.calendar_reminder_recipients
 for select to authenticated using (
  user_id=(select auth.uid()) or exists (
   select 1 from public.calendar_reminders r
   where r.id=reminder_id and r.created_by=(select auth.uid())
  )
 );
drop policy if exists calendar_reminder_recipients_insert_owner on public.calendar_reminder_recipients;
create policy calendar_reminder_recipients_insert_owner on public.calendar_reminder_recipients
 for insert to authenticated with check (
  exists (
   select 1 from public.calendar_reminders r
   where r.id=reminder_id and r.created_by=(select auth.uid())
    and (
     (r.visibility='personal' and user_id=(select auth.uid())) or
     (r.visibility='selected' and r.project_id is not null and private.is_project_member(r.project_id)
      and exists(select 1 from public.project_members pm where pm.project_id=r.project_id and pm.user_id=user_id)
     )
    )
  )
 );
drop policy if exists calendar_reminder_recipients_delete_owner on public.calendar_reminder_recipients;
create policy calendar_reminder_recipients_delete_owner on public.calendar_reminder_recipients
 for delete to authenticated using (
  exists(select 1 from public.calendar_reminders r where r.id=reminder_id and r.created_by=(select auth.uid()))
 );
grant select,insert,update,delete on public.calendar_reminders to authenticated;
grant select,insert,delete on public.calendar_reminder_recipients to authenticated;
create or replace function public.claim_due_task_notifications()
returns setof public.app_notifications language sql security definer set search_path=''
as $function$
 with task_recipients as (
  select tp.task_id,tp.user_id from public.task_participants tp where tp.roles && array['manager','assignee','worker']::text[]
  union select t.id,p.created_by from public.tasks t join public.projects p on p.id=t.project_id
  union select t.id,pm.user_id from public.tasks t join public.project_members pm on pm.project_id=t.project_id where pm.role='admin'
  union select t.id,wm.user_id from public.tasks t join public.projects p on p.id=t.project_id join public.workspace_members wm on wm.workspace_id=p.workspace_id where wm.role in ('owner','admin')
 ), task_candidates as (
  select distinct t.id task_id,t.title,t.due_date,r.user_id,coalesce(pref.reminder_days,t.reminder_days) reminder_days,
   coalesce(pref.reminder_time,time '09:00') reminder_time,coalesce(nullif(pref.timezone,''),'Asia/Bangkok') timezone
  from public.tasks t join public.projects p on p.id=t.project_id join task_recipients r on r.task_id=t.id
  left join public.task_notification_preferences pref on pref.task_id=t.id and pref.user_id=r.user_id
  where t.deleted_at is null and p.deleted_at is null and t.due_date is not null and t.status<>'done'
   and coalesce(pref.reminder_days,t.reminder_days) is not null and coalesce(pref.reminder_days,t.reminder_days)<>-1
 ), task_due as (
  select *, (due_date-reminder_days)::date reminder_date,
   (((due_date-reminder_days)::date+reminder_time) at time zone timezone) send_at from task_candidates
 ), task_inserted as (
  insert into public.app_notifications(user_id,task_id,event_key,title,body,scheduled_for)
  select user_id,task_id,'task-reminder:'||task_id::text||':'||reminder_date::text,
   'ใกล้ถึงกำหนดส่ง','งาน "'||title||'" ครบกำหนด '||to_char(due_date,'DD/MM/YY'),send_at
  from task_due where send_at<=now() and send_at>=now()-interval '7 days'
  on conflict(user_id,event_key) do nothing returning *
 ), reminder_due as (
  select r.id,r.title,r.details,r.remind_at,rr.user_id
  from public.calendar_reminders r
  join public.calendar_reminder_recipients rr on rr.reminder_id=r.id
  where r.notification_sent_at is null and r.remind_at<=now()
 ), reminder_inserted as (
  insert into public.app_notifications(user_id,task_id,event_key,title,body,scheduled_for)
  select user_id,null,'calendar-reminder:'||id::text,
   'แจ้งเตือน: '||title,coalesce(nullif(details,''),'ถึงเวลาที่กำหนดแล้ว'),remind_at
  from reminder_due
  on conflict(user_id,event_key) do nothing returning *
 ), marked as (
  update public.calendar_reminders r set notification_sent_at=now(),updated_at=now()
  where r.notification_sent_at is null and r.remind_at<=now()
  returning r.id
 )
 select * from task_inserted
 union all
 select * from reminder_inserted;
$function$;
revoke all on function public.claim_due_task_notifications() from public,anon,authenticated;
grant execute on function public.claim_due_task_notifications() to service_role;
do $block$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='calendar_reminders') then alter publication supabase_realtime add table public.calendar_reminders; end if;
end; $block$;
alter table public.calendar_reminders replica identity full;