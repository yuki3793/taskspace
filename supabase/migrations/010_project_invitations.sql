-- Real project invitations: email-backed membership, one-time hashed tokens, atomic acceptance.

alter table public.project_members
  add column if not exists email text;

update public.project_members pm
set email = lower(u.email)
from auth.users u
where u.id = pm.user_id
  and (pm.email is null or pm.email = '');

create index if not exists project_members_email_idx
  on public.project_members (project_id, lower(email));

create table if not exists public.project_invitations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  email text not null check (email = lower(email)),
  role text not null default 'member' check (role in ('admin', 'member')),
  invited_by uuid not null references auth.users(id) on delete restrict,
  token_hash text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'expired', 'revoked')),
  expires_at timestamptz not null,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists project_invitations_project_status_idx
  on public.project_invitations (project_id, status, created_at desc);
create index if not exists project_invitations_email_status_idx
  on public.project_invitations (email, status);

create unique index if not exists project_invitations_one_pending_per_email
  on public.project_invitations (project_id, email)
  where status = 'pending';

alter table public.project_invitations enable row level security;
revoke all on public.project_invitations from anon, authenticated;
grant all on public.project_invitations to service_role;

create or replace function public.accept_project_invitation(_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  invitation public.project_invitations%rowtype;
  current_email text;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อนรับคำเชิญ';
  end if;

  select lower(u.email)
    into current_email
  from auth.users u
  where u.id = auth.uid();

  if current_email is null then
    raise exception 'ไม่พบอีเมลของบัญชีนี้';
  end if;

  select *
    into invitation
  from public.project_invitations pi
  where pi.token_hash = _token_hash
  for update;

  if not found then
    raise exception 'ลิงก์คำเชิญไม่ถูกต้องหรือถูกยกเลิกแล้ว';
  end if;

  if invitation.status <> 'pending' then
    raise exception 'คำเชิญนี้ถูกใช้งานหรือยกเลิกไปแล้ว';
  end if;

  if invitation.expires_at <= now() then
    raise exception 'คำเชิญหมดอายุแล้ว กรุณาขอคำเชิญใหม่';
  end if;

  if lower(invitation.email) <> current_email then
    raise exception 'อีเมลที่เข้าสู่ระบบไม่ตรงกับอีเมลที่ได้รับคำเชิญ';
  end if;

  insert into public.project_members (project_id, user_id, email, role)
  values (invitation.project_id, auth.uid(), current_email, invitation.role)
  on conflict (project_id, user_id)
  do update set email = excluded.email;

  update public.project_invitations
  set status = 'accepted',
      accepted_by = auth.uid(),
      accepted_at = now()
  where id = invitation.id;

  return invitation.project_id;
end;
$function$;

revoke all on function public.accept_project_invitation(text) from public, anon;
grant execute on function public.accept_project_invitation(text) to authenticated;
