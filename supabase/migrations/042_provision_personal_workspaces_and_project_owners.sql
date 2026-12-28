-- Provision Personal Workspaces for existing and newly registered users.
-- Also ensure project creators are explicit project members for roster sync.
create unique index if not exists workspaces_one_active_personal_per_creator
on public.workspaces(created_by)
where kind='personal' and deleted_at is null;

create or replace function public.ensure_personal_workspace()
returns uuid language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid:=auth.uid(); v_workspace_id uuid; v_name text;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select w.id into v_workspace_id from public.workspaces w
 where w.created_by=v_user and w.kind='personal' and w.deleted_at is null limit 1;
 if v_workspace_id is not null then return v_workspace_id; end if;
 select coalesce(nullif(btrim(p.display_name),''),'Personal Workspace')
 into v_name from public.profiles p where p.id=v_user;
 insert into public.workspaces(name,kind,created_by)
 values(coalesce(v_name,'Personal Workspace'),'personal',v_user)
 on conflict(created_by) where kind='personal' and deleted_at is null
 do update set name=excluded.name returning id into v_workspace_id;
 return v_workspace_id;
end;
$function$;
revoke all on function public.ensure_personal_workspace() from public,anon;
grant execute on function public.ensure_personal_workspace() to authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_name text;
begin
 v_name:=coalesce(nullif(btrim(new.raw_user_meta_data->>'display_name'),''),nullif(split_part(coalesce(new.email,''),'@',1),''),'User');
 insert into public.profiles(id,display_name) values(new.id,v_name) on conflict(id) do nothing;
 insert into public.workspaces(name,kind,created_by) values(v_name,'personal',new.id)
 on conflict(created_by) where kind='personal' and deleted_at is null do nothing;
 return new;
end;
$function$;

insert into public.workspaces(name,kind,created_by)
select coalesce(nullif(btrim(p.display_name),''),nullif(split_part(coalesce(u.email,''),'@',1),''),'Personal Workspace'),'personal',u.id
from auth.users u left join public.profiles p on p.id=u.id
where not exists(select 1 from public.workspaces w where w.created_by=u.id and w.kind='personal' and w.deleted_at is null)
on conflict(created_by) where kind='personal' and deleted_at is null do nothing;

create or replace function public.create_project(_name text,_description text,_due_date date,_workspace_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare _project_id uuid; _user_id uuid:=auth.uid();
begin
 if _user_id is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if _name is null or length(btrim(_name))=0 or length(btrim(_name))>60 then raise exception 'Project name must be between 1 and 60 characters' using errcode='22023'; end if;
 if _workspace_id is null then raise exception 'Workspace is required' using errcode='22023'; end if;
 if not exists(
  select 1 from public.workspace_members wm join public.workspaces w on w.id=wm.workspace_id
  where wm.workspace_id=_workspace_id and wm.user_id=_user_id and wm.role in ('owner','admin') and w.deleted_at is null
 ) then raise exception 'You do not have permission to create projects in this workspace' using errcode='42501'; end if;
 insert into public.projects(name,description,created_by,workspace_id,due_date)
 values(btrim(_name),nullif(btrim(coalesce(_description,'')),''),_user_id,_workspace_id,_due_date)
 returning id into _project_id;
 insert into public.project_members(project_id,user_id,role,email)
 values(_project_id,_user_id,'owner',(select u.email from auth.users u where u.id=_user_id))
 on conflict(project_id,user_id) do update set role='owner';
 return _project_id;
end;
$function$;
revoke all on function public.create_project(text,text,date,uuid) from public,anon;
grant execute on function public.create_project(text,text,date,uuid) to authenticated;

insert into public.project_members(project_id,user_id,role,email)
select p.id,p.created_by,'owner',u.email from public.projects p
left join auth.users u on u.id=p.created_by where p.deleted_at is null
on conflict(project_id,user_id) do nothing;
