-- Shareable, revocable project invitation links with bounded usage.
create table if not exists public.project_invite_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete restrict,
  token_hash text not null unique,
  role text not null default 'member' check (role = 'member'),
  status text not null default 'active' check (status in ('active','revoked','exhausted')),
  max_uses integer not null default 1 check (max_uses between 1 and 25),
  uses_count integer not null default 0 check (uses_count between 0 and max_uses),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);

create index if not exists project_invite_links_project_status_idx
  on public.project_invite_links(project_id,status,created_at desc);

alter table public.project_invite_links enable row level security;
revoke all on public.project_invite_links from public, anon, authenticated;
grant all on public.project_invite_links to service_role;

create or replace function public.accept_project_invite_link(_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  invite_link public.project_invite_links%rowtype;
  current_email text;
  project_is_active boolean;
begin
  if auth.uid() is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อนรับคำเชิญ';
  end if;

  select lower(u.email) into current_email
  from auth.users u
  where u.id = auth.uid();

  if current_email is null then
    raise exception 'ไม่พบอีเมลของบัญชีนี้';
  end if;

  select * into invite_link
  from public.project_invite_links pil
  where pil.token_hash = _token_hash
  for update;

  if not found then
    raise exception 'ลิงก์เชิญไม่ถูกต้องหรือถูกยกเลิกแล้ว';
  end if;

  if invite_link.status <> 'active' then
    raise exception 'ลิงก์เชิญนี้ถูกยกเลิกหรือใช้ครบจำนวนแล้ว';
  end if;

  if invite_link.expires_at <= now() then
    raise exception 'ลิงก์เชิญหมดอายุแล้ว กรุณาขอลิงก์ใหม่';
  end if;

  if invite_link.uses_count >= invite_link.max_uses then
    raise exception 'ลิงก์เชิญนี้ถูกใช้ครบจำนวนแล้ว';
  end if;

  select exists (
    select 1
    from public.projects p
    join public.workspaces w on w.id = p.workspace_id
    where p.id = invite_link.project_id
      and p.deleted_at is null
      and w.deleted_at is null
  ) into project_is_active;

  if not project_is_active then
    raise exception 'โปรเจกต์นี้ไม่พร้อมให้เข้าร่วมแล้ว';
  end if;

  if exists (
    select 1 from public.project_members pm
    where pm.project_id = invite_link.project_id
      and pm.user_id = auth.uid()
  ) then
    return invite_link.project_id;
  end if;

  insert into public.project_members(project_id,user_id,email,role)
  values(invite_link.project_id,auth.uid(),current_email,'member')
  on conflict(project_id,user_id) do update set email = excluded.email;

  update public.project_invite_links
  set uses_count = uses_count + 1,
      last_used_at = now(),
      status = case when uses_count + 1 >= max_uses then 'exhausted' else 'active' end
  where id = invite_link.id;

  return invite_link.project_id;
end;
$function$;

revoke all on function public.accept_project_invite_link(text) from public, anon;
grant execute on function public.accept_project_invite_link(text) to authenticated;
