-- Remove Auth accounts while preserving the identity attached to operational history.
-- Apply after bootstrap_secure.sql on an existing protected installation.
alter table public.profiles add column auth_user_id uuid;
alter table public.profiles add column deleted_at timestamptz;
update public.profiles set auth_user_id=id;
alter table public.profiles add constraint profiles_auth_user_id_key unique(auth_user_id);
alter table public.profiles add constraint profiles_auth_user_id_fkey foreign key(auth_user_id)
  references auth.users(id) on delete set null;
alter table public.profiles drop constraint profiles_id_fkey;
alter table public.profiles add constraint profiles_account_state check (
  (auth_user_id is not null and auth_user_id=id and deleted_at is null)
  or (auth_user_id is null and not active and deleted_at is not null)
);

-- Keep the one-time administrator reservation tied to historical identity,
-- so deleting the original admin never makes the reservation available again.
alter table private.bootstrap_admin drop constraint bootstrap_admin_claimed_by_fkey;
alter table private.bootstrap_admin add constraint bootstrap_admin_claimed_by_fkey
  foreign key(claimed_by) references public.profiles(id);

create function private.archive_disconnected_profile()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.auth_user_id is not null and new.auth_user_id is null then
    new.active := false;
    new.email := null;
    new.email_verified := false;
    new.deleted_at := now();
    new.updated_at := now();
  end if;
  return new;
end;
$$;
revoke all on function private.archive_disconnected_profile() from public,anon,authenticated;
create trigger archive_disconnected_profile
before update of auth_user_id on public.profiles
for each row execute function private.archive_disconnected_profile();

create or replace function private.sync_auth_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare assigned_admin boolean := false;
begin
  insert into public.profiles(id,auth_user_id,full_name,email,email_verified,role,active)
  values(new.id,new.id,coalesce(nullif(left(trim(new.raw_user_meta_data->>'full_name'),100),''),'Novo usuário'),lower(new.email),new.email_confirmed_at is not null,'consulta',false)
  on conflict(id) do update set email=excluded.email,email_verified=excluded.email_verified,updated_at=now()
  where public.profiles.auth_user_id=excluded.auth_user_id and public.profiles.deleted_at is null;
  if new.email_confirmed_at is not null and new.email is not null then
    update private.bootstrap_admin set claimed_by=new.id,claimed_at=now()
    where email=lower(trim(new.email)) and claimed_by is null and claimed_at is null;
    assigned_admin := found;
    if assigned_admin then
      update public.profiles set role='admin',active=true,updated_at=now()
      where auth_user_id=new.id and deleted_at is null;
    end if;
  end if;
  return new;
end;
$$;

-- Old access tokens must not authorize data access after account deletion.
create or replace function private.current_role()
returns public.app_role language sql stable security definer set search_path = ''
as $$
  select p.role from public.profiles p
  where p.id=auth.uid() and p.auth_user_id=auth.uid() and p.active
    and p.email_verified and p.deleted_at is null
$$;
drop policy "profiles read permitted" on public.profiles;
create policy "profiles read permitted" on public.profiles for select to authenticated
using(auth_user_id=auth.uid() or private.current_role()='admin'
  or (private.is_supply() and active and auth_user_id is not null));

create or replace function private.list_user_profiles()
returns table(id uuid,full_name text,email text,role public.app_role,active boolean,email_verified boolean,created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.current_role() is distinct from 'admin'::public.app_role then
    raise exception 'Acesso restrito a administradores.';
  end if;
  return query select p.id,p.full_name,p.email,p.role,p.active,p.email_verified,p.created_at
  from public.profiles p where p.auth_user_id is not null and p.deleted_at is null
  order by p.created_at,p.id;
end;
$$;

create or replace function private.set_user_access(p_user_id uuid,p_role public.app_role,p_active boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare target public.profiles%rowtype;
begin
  perform pg_advisory_xact_lock(928413);
  if private.current_role() is distinct from 'admin'::public.app_role then raise exception 'Acesso restrito a administradores.'; end if;
  if p_user_id=auth.uid() then raise exception 'Não é permitido alterar o próprio acesso.'; end if;
  if p_role is null or p_active is null then raise exception 'Perfil inválido.'; end if;
  select * into target from public.profiles
  where id=p_user_id and auth_user_id is not null and deleted_at is null for update;
  if not found then raise exception 'Usuário não encontrado ou excluído.'; end if;
  if p_active and not target.email_verified then raise exception 'O usuário deve confirmar o e-mail antes da liberação.'; end if;
  update public.profiles set role=p_role,active=p_active,updated_at=now() where id=p_user_id;
  insert into public.audit_log(actor_id,action,table_name,record_id,details)
  values(auth.uid(),'profile_access_changed','profiles',p_user_id,jsonb_build_object('old_role',target.role,'new_role',p_role,'old_active',target.active,'new_active',p_active));
end;
$$;

create function private.delete_user_account(p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare target public.profiles%rowtype;
begin
  -- Same lock as access decisions. Never permit the caller to remove themselves.
  perform pg_advisory_xact_lock(928413);
  if private.current_role() is distinct from 'admin'::public.app_role then
    raise exception 'Acesso restrito a administradores.';
  end if;
  if p_user_id is null or p_user_id=auth.uid() then
    raise exception 'Não é permitido excluir a própria conta.';
  end if;
  select * into target from public.profiles
    where id=p_user_id and auth_user_id is not null and deleted_at is null for update;
  if not found then raise exception 'Usuário não encontrado ou excluído.'; end if;

  -- Do not delete files or leave storage ownership orphaned.
  if exists(select 1 from storage.objects o where o.owner_id=p_user_id::text or o.owner=p_user_id) then
    raise exception 'Este usuário possui arquivos vinculados. Transfira a propriedade antes de excluí-lo.';
  end if;

  -- Auth's cascades remove sessions and identities. The profile FK sets
  -- auth_user_id to null, archiving the profile without removing any history.
  delete from auth.users where id=target.auth_user_id;
  if not found then raise exception 'Conta de autenticação não encontrada.'; end if;

  insert into public.audit_log(actor_id,action,table_name,record_id,details)
  values(auth.uid(),'profile_deleted','profiles',p_user_id,
    jsonb_build_object('previous_role',target.role,'previous_active',target.active,'history_preserved',true));
end;
$$;
create function public.delete_user_account(p_user_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.delete_user_account(p_user_id) $$;
revoke all on function private.delete_user_account(uuid),public.delete_user_account(uuid) from public,anon,authenticated;
grant execute on function private.delete_user_account(uuid),public.delete_user_account(uuid) to authenticated;
