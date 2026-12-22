-- Explicit registration review status and a private, durable notification queue.
-- Apply after 20261222_user_deletion.sql.
alter table public.profiles add column review_status text not null default 'pending'
  check (review_status in ('pending','approved','rejected','blocked','deleted'));
update public.profiles p set review_status=case
  when p.auth_user_id is null then 'deleted'
  when p.active then 'approved'
  when exists(select 1 from public.audit_log l where l.record_id=p.id and l.action='profile_access_changed') then 'blocked'
  else 'pending' end;

create function private.sync_review_status()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.auth_user_id is null then new.review_status := 'deleted';
  elsif new.active then new.review_status := 'approved';
  elsif tg_op='UPDATE' and old.active then new.review_status := 'blocked';
  end if;
  return new;
end;
$$;
revoke all on function private.sync_review_status() from public,anon,authenticated;
create trigger sync_review_status before insert or update of active,auth_user_id,review_status
  on public.profiles for each row execute function private.sync_review_status();

create table private.registration_notifications (
  profile_id uuid primary key references public.profiles(id),
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_attempt_at timestamptz,
  request_id bigint,
  sent_at timestamptz,
  cancelled_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  last_status integer
);
alter table private.registration_notifications enable row level security;
revoke all on private.registration_notifications from public,anon,authenticated;

create function private.queue_registration_notification()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.email_verified and not new.active and new.auth_user_id is not null and new.review_status='pending' then
    insert into private.registration_notifications(profile_id) values(new.id) on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function private.queue_registration_notification() from public,anon,authenticated;
create trigger queue_registration_notification
  after insert or update of email_verified on public.profiles
  for each row execute function private.queue_registration_notification();

-- Retain the existing endpoint, but add an explicit review decision to its result.
drop function public.list_user_profiles();
drop function private.list_user_profiles();
create function private.list_user_profiles()
returns table(id uuid,full_name text,email text,role public.app_role,active boolean,email_verified boolean,created_at timestamptz,review_status text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.current_role() is distinct from 'admin'::public.app_role then raise exception 'Acesso restrito a administradores.'; end if;
  return query select p.id,p.full_name,p.email,p.role,p.active,p.email_verified,p.created_at,p.review_status
    from public.profiles p where p.auth_user_id is not null and p.deleted_at is null
    order by (p.review_status='pending') desc,p.created_at,p.id;
end;
$$;
create function public.list_user_profiles()
returns table(id uuid,full_name text,email text,role public.app_role,active boolean,email_verified boolean,created_at timestamptz,review_status text)
language sql stable security invoker set search_path = ''
as $$ select * from private.list_user_profiles() $$;
revoke all on function private.list_user_profiles(),public.list_user_profiles() from public,anon,authenticated;
grant execute on function private.list_user_profiles(),public.list_user_profiles() to authenticated;

create or replace function private.set_user_access(p_user_id uuid,p_role public.app_role,p_active boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare target public.profiles%rowtype; decision text;
begin
  perform pg_advisory_xact_lock(928413);
  if private.current_role() is distinct from 'admin'::public.app_role then raise exception 'Acesso restrito a administradores.'; end if;
  if p_user_id=auth.uid() then raise exception 'Não é permitido alterar o próprio acesso.'; end if;
  if p_role is null or p_active is null then raise exception 'Perfil inválido.'; end if;
  select * into target from public.profiles where id=p_user_id and auth_user_id is not null and deleted_at is null for update;
  if not found then raise exception 'Usuário não encontrado ou excluído.'; end if;
  if p_active and not target.email_verified then raise exception 'O usuário deve confirmar o e-mail antes da liberação.'; end if;
  decision := case when p_active then 'approved' when target.review_status='pending' then 'rejected'
    when target.active then 'blocked' else target.review_status end;
  update public.profiles set role=p_role,active=p_active,review_status=decision,updated_at=now() where id=p_user_id;
  insert into public.audit_log(actor_id,action,table_name,record_id,details)
  values(auth.uid(),'profile_access_changed','profiles',p_user_id,
    jsonb_build_object('old_role',target.role,'new_role',p_role,'old_active',target.active,'new_active',p_active,
      'old_review_status',target.review_status,'new_review_status',decision));
end;
$$;
