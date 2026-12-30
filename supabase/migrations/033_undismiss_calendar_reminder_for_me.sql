create or replace function public.undismiss_calendar_reminder_for_me(_reminder_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1
    from public.calendar_reminders r
    where r.id = _reminder_id
      and r.deleted_at is null
      and (
        r.created_by = v_user
        or exists (
          select 1
          from public.calendar_reminder_recipients rr
          where rr.reminder_id = r.id
            and rr.user_id = v_user
        )
      )
  ) then
    return false;
  end if;

  delete from public.calendar_reminder_dismissals
  where reminder_id = _reminder_id
    and user_id = v_user;

  return true;
end;
$function$;

revoke all on function public.undismiss_calendar_reminder_for_me(uuid) from public;
revoke all on function public.undismiss_calendar_reminder_for_me(uuid) from anon;
grant execute on function public.undismiss_calendar_reminder_for_me(uuid) to authenticated;
