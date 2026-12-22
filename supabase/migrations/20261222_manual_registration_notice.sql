-- Independent manual dispatch. Never changes the automatic notification queue.
create table private.manual_registration_notices (
  id uuid primary key default gen_random_uuid(),
  nonce uuid unique not null default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  requested_by uuid not null references public.profiles(id),
  requested_at timestamptz not null default now(),
  claimed_at timestamptz,
  completed_at timestamptz,
  http_status integer check(http_status between 0 and 599)
);
create index manual_registration_notices_requested_at_idx on private.manual_registration_notices(requested_at);
create index manual_registration_notices_profile_idx on private.manual_registration_notices(profile_id,requested_at);
alter table private.manual_registration_notices enable row level security;
revoke all on private.manual_registration_notices from public,anon,authenticated,service_role;

create function private.request_manual_registration_notice(p_user_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare request_id uuid; dispatch_nonce uuid;
begin
  if auth.uid() is null or private.current_role() is distinct from 'admin'::public.app_role then
    raise exception 'Acesso restrito a administradores.';
  end if;
  perform pg_advisory_xact_lock(928415);
  if not exists(select 1 from public.profiles where id=p_user_id and auth_user_id is not null and email_verified and not active and review_status='pending') then
    raise exception 'Somente cadastros confirmados e pendentes podem receber avisos.';
  end if;
  if not exists(select 1 from private.registration_email_settings where singleton and configured) then
    raise exception 'O serviço de aviso por e-mail ainda não está configurado.';
  end if;
  if not exists(select 1 from private.bootstrap_admin b join public.profiles p on p.id=b.claimed_by
       where p.active and p.email_verified and p.auth_user_id is not null and p.role='admin' and p.email is not null) then
    raise exception 'Não há administrador destinatário habilitado.';
  end if;
  if exists(select 1 from private.manual_registration_notices where profile_id=p_user_id and requested_at>now()-interval '2 minutes') then
    raise exception 'Aguarde dois minutos antes de reenviar este aviso.';
  end if;
  if (select count(*) from private.manual_registration_notices where requested_at>now()-interval '24 hours')>=10 then
    raise exception 'Limite de dez avisos manuais nas últimas 24 horas atingido.';
  end if;
  insert into private.manual_registration_notices(profile_id,requested_by) values(p_user_id,auth.uid())
    returning id,nonce into request_id,dispatch_nonce;
  insert into public.audit_log(actor_id,action,table_name,record_id,details)
    values(auth.uid(),'manual_registration_notice_requested','profiles',p_user_id,jsonb_build_object('request_id',request_id));
  perform net.http_post(url:='https://sbphhztusqqyripfhsag.supabase.co/functions/v1/manual-registration-notice',
    headers:=jsonb_build_object('Content-Type','application/json'),body:=jsonb_build_object('token',dispatch_nonce),timeout_milliseconds:=15000);
  return request_id;
end;
$$;
create function public.request_manual_registration_notice(p_user_id uuid)
returns uuid language sql security invoker set search_path=''
as $$select private.request_manual_registration_notice(p_user_id)$$;

create function private.manual_registration_notice_status(p_request_id uuid)
returns text language plpgsql stable security definer set search_path=''
as $$
declare result text;
begin
  if auth.uid() is null or private.current_role() is distinct from 'admin'::public.app_role then raise exception 'Acesso restrito a administradores.'; end if;
  select case when http_status between 200 and 299 then 'accepted'
    when completed_at is not null then 'failed'
    when requested_at<now()-interval '2 minutes' then 'expired'
    when claimed_at is not null then 'sending' else 'queued' end into result
  from private.manual_registration_notices where id=p_request_id and requested_by=auth.uid();
  return coalesce(result,'not_found');
end;
$$;
create function public.manual_registration_notice_status(p_request_id uuid)
returns text language sql stable security invoker set search_path=''
as $$select private.manual_registration_notice_status(p_request_id)$$;

create function private.claim_manual_registration_notice(p_token uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare job private.manual_registration_notices%rowtype; recipient text;
begin
  update private.manual_registration_notices set claimed_at=now()
    where nonce=p_token and claimed_at is null and completed_at is null and requested_at>now()-interval '2 minutes'
    returning * into job;
  if not found then return jsonb_build_object('valid',false); end if;
  select p.email into recipient from private.bootstrap_admin b join public.profiles p on p.id=b.claimed_by
    where p.active and p.email_verified and p.auth_user_id is not null and p.role='admin' and p.email is not null order by b.claimed_at limit 1;
  if recipient is null or not exists(select 1 from public.profiles where id=job.requested_by and auth_user_id is not null and active and email_verified and role='admin')
    or not exists(select 1 from public.profiles where id=job.profile_id and auth_user_id is not null and email_verified and not active and review_status='pending') then
    update private.manual_registration_notices set completed_at=now(),http_status=0 where id=job.id;
    return jsonb_build_object('valid',false);
  end if;
  return jsonb_build_object('valid',true,'request_id',job.id,'recipient',recipient);
end;
$$;
create function public.claim_manual_registration_notice(p_token uuid)
returns jsonb language sql security invoker set search_path=''
as $$select private.claim_manual_registration_notice(p_token)$$;

create function private.complete_manual_registration_notice(p_token uuid,p_status integer)
returns void language plpgsql security definer set search_path=''
as $$
declare job private.manual_registration_notices%rowtype;
begin
  update private.manual_registration_notices set completed_at=now(),http_status=p_status
    where nonce=p_token and claimed_at is not null and completed_at is null and p_status between 0 and 599
    returning * into job;
  if found then
    insert into public.audit_log(actor_id,action,table_name,record_id,details)
      values(job.requested_by,'manual_registration_notice_completed','profiles',job.profile_id,
        jsonb_build_object('request_id',job.id,'provider_status',p_status));
  end if;
end;
$$;
create function public.complete_manual_registration_notice(p_token uuid,p_status integer)
returns void language sql security invoker set search_path=''
as $$select private.complete_manual_registration_notice(p_token,p_status)$$;

revoke all on function private.request_manual_registration_notice(uuid),public.request_manual_registration_notice(uuid),
  private.manual_registration_notice_status(uuid),public.manual_registration_notice_status(uuid),
  private.claim_manual_registration_notice(uuid),public.claim_manual_registration_notice(uuid),
  private.complete_manual_registration_notice(uuid,integer),public.complete_manual_registration_notice(uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function private.request_manual_registration_notice(uuid),public.request_manual_registration_notice(uuid),
  private.manual_registration_notice_status(uuid),public.manual_registration_notice_status(uuid) to authenticated;
grant execute on function private.claim_manual_registration_notice(uuid),public.claim_manual_registration_notice(uuid),
  private.complete_manual_registration_notice(uuid,integer),public.complete_manual_registration_notice(uuid,integer) to service_role;
