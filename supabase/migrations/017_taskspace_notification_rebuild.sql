-- Taskspace notification rebuild: account-scoped preferences, in-app inbox and server Web Push.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
alter table public.tasks drop constraint if exists tasks_reminder_days_check;
alter table public.tasks add constraint tasks_reminder_days_check check (reminder_days is null or reminder_days in (0,1,3,7));
create table if not exists public.task_notification_preferences (
 user_id uuid not null references auth.users(id) on delete cascade, task_id uuid not null references public.tasks(id) on delete cascade,
 reminder_days smallint, reminder_time time not null default '09:00', timezone text not null default 'Asia/Bangkok',
 updated_at timestamptz not null default now(), primary key(user_id,task_id),
 constraint task_notification_preferences_days_check check(reminder_days is null or reminder_days in (-1,0,1,3,7)),
 constraint task_notification_preferences_timezone_check check(char_length(timezone) between 1 and 80)
);
alter table public.task_notification_preferences enable row level security;
drop policy if exists task_notification_preferences_select_own on public.task_notification_preferences;
create policy task_notification_preferences_select_own on public.task_notification_preferences for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists task_notification_preferences_insert_own on public.task_notification_preferences;
create policy task_notification_preferences_insert_own on public.task_notification_preferences for insert to authenticated with check(user_id=(select auth.uid()));
drop policy if exists task_notification_preferences_update_own on public.task_notification_preferences;
create policy task_notification_preferences_update_own on public.task_notification_preferences for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select,insert,update on public.task_notification_preferences to authenticated;
create table if not exists public.push_subscriptions (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null unique, p256dh text not null, auth text not null, expiration_time bigint,
 device_label text not null default 'Browser', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions for select to authenticated using(user_id=(select auth.uid()));
grant select on public.push_subscriptions to authenticated;
create table if not exists public.app_notifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 task_id uuid references public.tasks(id) on delete set null, event_key text not null, title text not null, body text not null default '',
 scheduled_for timestamptz, read_at timestamptz, push_sent_at timestamptz, created_at timestamptz not null default now(), unique(user_id,event_key)
);
create index if not exists app_notifications_user_created_idx on public.app_notifications(user_id,created_at desc);
alter table public.app_notifications enable row level security;
drop policy if exists app_notifications_select_own on public.app_notifications;
create policy app_notifications_select_own on public.app_notifications for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists app_notifications_update_own on public.app_notifications;
create policy app_notifications_update_own on public.app_notifications for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select on public.app_notifications to authenticated;
grant update(read_at) on public.app_notifications to authenticated;
create table if not exists public.notification_vapid_keys (singleton boolean primary key default true check(singleton),public_key text not null,private_key text not null,created_at timestamptz not null default now());
alter table public.notification_vapid_keys enable row level security;
revoke all on public.notification_vapid_keys from anon,authenticated,public;
create table if not exists public.notification_push_deliveries (
 id uuid primary key default gen_random_uuid(), notification_id uuid not null references public.app_notifications(id) on delete cascade,
 subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','sent')), attempts integer not null default 0,
 last_error text, sent_at timestamptz, updated_at timestamptz not null default now(), unique(notification_id,subscription_id)
);
alter table public.notification_push_deliveries enable row level security;
revoke all on public.notification_push_deliveries from anon,authenticated,public;
grant select,insert,update,delete on public.push_subscriptions to service_role;
grant select,insert,update,delete on public.app_notifications to service_role;
grant select,insert,update,delete on public.notification_vapid_keys to service_role;
grant select,insert,update,delete on public.notification_push_deliveries to service_role;
create or replace function public.claim_due_task_notifications() returns setof public.app_notifications language sql security definer set search_path=''
as $function$
 with recipients as (
  select tp.task_id,tp.user_id from public.task_participants tp where tp.roles && array['manager','assignee','worker']::text[]
  union select t.id,p.created_by from public.tasks t join public.projects p on p.id=t.project_id
  union select t.id,pm.user_id from public.tasks t join public.project_members pm on pm.project_id=t.project_id where pm.role='admin'
  union select t.id,wm.user_id from public.tasks t join public.projects p on p.id=t.project_id join public.workspace_members wm on wm.workspace_id=p.workspace_id where wm.role in ('owner','admin')
 ), candidates as (
  select distinct t.id task_id,t.title,t.due_date,r.user_id,coalesce(pref.reminder_days,t.reminder_days) reminder_days,
   coalesce(pref.reminder_time,time '09:00') reminder_time,coalesce(nullif(pref.timezone,''),'Asia/Bangkok') timezone
  from public.tasks t join public.projects p on p.id=t.project_id join recipients r on r.task_id=t.id
  left join public.task_notification_preferences pref on pref.task_id=t.id and pref.user_id=r.user_id
  where t.deleted_at is null and p.deleted_at is null and t.due_date is not null and t.status<>'done'
   and coalesce(pref.reminder_days,t.reminder_days) is not null and coalesce(pref.reminder_days,t.reminder_days)<>-1
 ), due as (
  select *, (due_date-reminder_days)::date reminder_date, (((due_date-reminder_days)::date+reminder_time) at time zone timezone) send_at from candidates
 ), inserted as (
  insert into public.app_notifications(user_id,task_id,event_key,title,body,scheduled_for)
  select user_id,task_id,'task-reminder:'||task_id::text||':'||reminder_date::text,'ใกล้ถึงกำหนดส่ง','งาน "'||title||'" ครบกำหนด '||to_char(due_date,'DD/MM/YY'),send_at
  from due where send_at<=now() and send_at>=now()-interval '7 days'
  on conflict(user_id,event_key) do nothing returning *
 ) select * from inserted;
$function$;
revoke all on function public.claim_due_task_notifications() from public,anon,authenticated;
grant execute on function public.claim_due_task_notifications() to service_role;
create or replace function public.get_taskspace_cron_secret() returns text language plpgsql security definer set search_path=''
as $function$
declare secret_value text;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'service_role required'; end if;
 select decrypted_secret into secret_value from vault.decrypted_secrets where name='taskspace_cron_secret' limit 1; return secret_value;
end;
$function$;
revoke all on function public.get_taskspace_cron_secret() from public,anon,authenticated;
grant execute on function public.get_taskspace_cron_secret() to service_role;
do $block$ begin
 if not exists(select 1 from vault.secrets where name='taskspace_cron_secret') then perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'taskspace_cron_secret'); end if;
end; $block$;
do $block$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='app_notifications') then alter publication supabase_realtime add table public.app_notifications; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='task_notification_preferences') then alter publication supabase_realtime add table public.task_notification_preferences; end if;
end; $block$;
alter table public.app_notifications replica identity full;
alter table public.task_notification_preferences replica identity full;
select cron.schedule('taskspace-process-reminders','* * * * *',$cron$
 select net.http_post(url:='https://vyzaxbkmisdchidaoolp.supabase.co/functions/v1/taskspace-notifications',
  headers:=jsonb_build_object('Content-Type','application/json','x-taskspace-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='taskspace_cron_secret')),
  body:='{"action":"process_due"}'::jsonb,timeout_milliseconds:=10000);
$cron$);
