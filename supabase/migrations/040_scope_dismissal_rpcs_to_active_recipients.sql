-- Only active recipients and the reminder creator may dismiss/restore a reminder.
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
    where rr.reminder_id=r.id and rr.user_id=v_user and rr.removed_at is null
   ))
 ) then return false; end if;
 insert into public.calendar_reminder_recipients(reminder_id,user_id,removed_at)
 select _reminder_id,v_user,null
 where exists(select 1 from public.calendar_reminders r where r.id=_reminder_id and r.created_by=v_user)
 on conflict(reminder_id,user_id) do update set removed_at=null;
 update public.calendar_reminder_recipients
 set dismissed_at=coalesce(dismissed_at,now())
 where reminder_id=_reminder_id and user_id=v_user and removed_at is null;
 if not found then return false; end if;
 update public.app_notifications set read_at=coalesce(read_at,now())
 where user_id=v_user and event_key like 'calendar-reminder:'||_reminder_id::text||':%';
 delete from public.notification_push_deliveries d using public.app_notifications n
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
    where rr.reminder_id=r.id and rr.user_id=v_user and rr.removed_at is null
   ))
 ) then return false; end if;
 update public.calendar_reminder_recipients set dismissed_at=null
 where reminder_id=_reminder_id and user_id=v_user and removed_at is null;
 return true;
end;
$function$;
