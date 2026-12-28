alter table public.calendar_reminders
  add column if not exists color text not null default '#2878e5';

alter table public.calendar_reminders
  drop constraint if exists calendar_reminders_color_hex_check;

alter table public.calendar_reminders
  add constraint calendar_reminders_color_hex_check
  check (color ~ '^#[0-9A-Fa-f]{6}$');

create or replace function public.save_calendar_reminder_with_color(
  _reminder_id uuid,
  _project_id uuid,
  _title text,
  _details text,
  _remind_at timestamptz,
  _recipient_ids uuid[] default '{}'::uuid[],
  _color text default '#2878e5'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_workspace uuid;
  v_project_owner uuid;
  v_visibility text;
  v_color text := coalesce(_color, '#2878e5');
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if char_length(btrim(coalesce(_title,''))) not between 1 and 160 then
    raise exception 'กรุณากรอกหัวข้อ 1–160 ตัวอักษร';
  end if;
  if _remind_at is null then raise exception 'กรุณาระบุวันและเวลาแจ้งเตือน'; end if;
  if v_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'สีไม่ถูกต้อง'; end if;
  if cardinality(coalesce(_recipient_ids,'{}'::uuid[])) > 50 then
    raise exception 'เลือกผู้รับได้ไม่เกิน 50 คน';
  end if;
  if _project_id is null then
    if cardinality(coalesce(_recipient_ids,'{}'::uuid[])) > 0 then
      raise exception 'การแจ้งเตือนส่วนตัวไม่สามารถเลือกสมาชิกโปรเจกต์ได้';
    end if;
    v_visibility := 'personal';
  else
    select p.workspace_id, p.created_by into v_workspace, v_project_owner
    from public.projects p
    where p.id = _project_id and p.deleted_at is null
      and (p.created_by = v_user
        or exists(select 1 from public.project_members pm where pm.project_id=p.id and pm.user_id=v_user)
        or exists(select 1 from public.workspace_members wm where wm.workspace_id=p.workspace_id and wm.user_id=v_user));
    if not found then raise exception 'คุณไม่มีสิทธิ์เข้าถึงโปรเจกต์นี้'; end if;
    v_visibility := 'selected';
    if exists(
      select 1 from unnest(coalesce(_recipient_ids,'{}'::uuid[])) s(user_id)
      where s.user_id is null or not (
        s.user_id = v_project_owner
        or exists(select 1 from public.project_members pm where pm.project_id=_project_id and pm.user_id=s.user_id)
        or exists(select 1 from public.workspace_members wm where wm.workspace_id=v_workspace and wm.user_id=s.user_id)
      )
    ) then raise exception 'ผู้รับบางคนไม่ได้เป็นสมาชิกโปรเจกต์'; end if;
  end if;

  if _reminder_id is null then
    insert into public.calendar_reminders(created_by,project_id,visibility,title,details,remind_at,color)
    values(v_user,_project_id,v_visibility,btrim(_title),coalesce(_details,''),_remind_at,v_color)
    returning id into v_id;
  else
    update public.calendar_reminders
    set project_id=_project_id, visibility=v_visibility, title=btrim(_title),
        details=coalesce(_details,''), remind_at=_remind_at, color=v_color,
        notification_sent_at=null, updated_at=now()
    where id=_reminder_id and created_by=v_user and deleted_at is null
    returning id into v_id;
    if v_id is null then raise exception 'ไม่พบรายการหรือคุณไม่มีสิทธิ์แก้ไข'; end if;
    delete from public.calendar_reminder_recipients where reminder_id=v_id;
  end if;

  insert into public.calendar_reminder_recipients(reminder_id,user_id)
  select v_id,v_user
  union
  select v_id,unnest(coalesce(_recipient_ids,'{}'::uuid[]))
  on conflict do nothing;
  return v_id;
end;
$function$;

revoke all on function public.save_calendar_reminder_with_color(uuid,uuid,text,text,timestamptz,uuid[],text) from public, anon;
grant execute on function public.save_calendar_reminder_with_color(uuid,uuid,text,text,timestamptz,uuid[],text) to authenticated;
