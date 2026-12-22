-- One administrator-initiated infrastructure test without creating a fictitious user.
alter table private.registration_dispatches add column is_test boolean not null default false;
alter table private.registration_email_settings add column test_nonce uuid;
alter table private.registration_email_settings add column last_test_requested_at timestamptz;
alter table private.registration_email_settings add column last_test_completed_at timestamptz;
alter table private.registration_email_settings add column last_test_status integer;
create or replace function private.claim_registration_dispatch(p_token uuid,p_configured boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare recipient text; payload jsonb; is_test_dispatch boolean;
begin
  perform pg_advisory_xact_lock(928414);
  delete from private.registration_dispatches where token=p_token and expires_at>now() returning is_test into is_test_dispatch;
  if not found then return jsonb_build_object('valid',false,'items','[]'::jsonb); end if;
  update private.registration_email_settings set configured=coalesce(p_configured,false),checked_at=now() where singleton;
  if not coalesce(p_configured,false) then
    if is_test_dispatch then
      update private.registration_email_settings set last_test_status=0,last_test_completed_at=now(),test_nonce=null
      where singleton and test_nonce=p_token;
    end if;
    return jsonb_build_object('valid',true,'items','[]'::jsonb);
  end if;
  select p.email into recipient from private.bootstrap_admin b
    join public.profiles p on p.id=b.claimed_by
    where p.active and p.email_verified and p.auth_user_id is not null and p.role='admin' and p.email is not null
    order by b.claimed_at limit 1;
  if is_test_dispatch then
    if recipient is null then
      update private.registration_email_settings set last_test_status=0,last_test_completed_at=now(),test_nonce=null
      where singleton and test_nonce=p_token;
      return jsonb_build_object('valid',true,'items','[]'::jsonb);
    end if;
    if not exists(select 1 from private.registration_email_settings where singleton and test_nonce=p_token) then
      return jsonb_build_object('valid',false,'items','[]'::jsonb);
    end if;
    return jsonb_build_object('valid',true,'items',jsonb_build_array(
      jsonb_build_object('profile_id',p_token,'recipient',recipient,'is_test',true)));
  end if;
  if recipient is null or (select count(*) from private.registration_notifications where last_attempt_at>now()-interval '24 hours')>=90
  then return jsonb_build_object('valid',true,'items','[]'::jsonb); end if;
  with batch as (
    select n.profile_id from private.registration_notifications n
    join public.profiles p on p.id=n.profile_id
    where n.sent_at is null and n.cancelled_at is null and n.delivery_nonce is null and n.attempts<6 and n.next_attempt_at<=now()
      and p.review_status='pending' and p.email_verified and p.auth_user_id is not null and not p.active
    order by n.created_at limit 3 for update of n skip locked
  ), claimed as (
    update private.registration_notifications n set delivery_nonce=p_token, attempts=attempts+1,last_attempt_at=now()
    from batch where n.profile_id=batch.profile_id returning n.profile_id
  ) select coalesce(jsonb_agg(jsonb_build_object('profile_id',profile_id,'recipient',recipient)),'[]'::jsonb) into payload from claimed;
  return jsonb_build_object('valid',true,'items',payload);
end;
$$;
create or replace function private.complete_registration_delivery(p_token uuid,p_profile_id uuid,p_status integer)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_token=p_profile_id then
    update private.registration_email_settings set last_test_status=p_status,last_test_completed_at=now(),test_nonce=null
    where singleton and test_nonce=p_token;
    if found then return; end if;
  end if;
  update private.registration_notifications set
    sent_at=case when p_status between 200 and 299 then now() else null end,
    last_status=p_status,delivery_nonce=null,next_attempt_at=now()+interval '5 minutes'
  where profile_id=p_profile_id and delivery_nonce=p_token and sent_at is null;
end;
$$;

-- Only the database operator may request this test; no client RPC is exposed.
create function private.request_registration_email_test()
returns void language plpgsql security invoker set search_path=''
as $$
declare dispatch_token uuid;
begin
  perform pg_advisory_xact_lock(928414);
  if not exists(select 1 from private.registration_email_settings where singleton and configured) then
    raise exception 'Configure a chave de envio antes de testar.';
  end if;
  if exists(select 1 from private.registration_email_settings where singleton and last_test_requested_at>now()-interval '2 minutes') then
    raise exception 'Aguarde dois minutos antes de repetir o teste.';
  end if;
  if not exists(select 1 from private.bootstrap_admin b join public.profiles p on p.id=b.claimed_by
    where p.active and p.email_verified and p.auth_user_id is not null and p.role='admin' and p.email is not null) then
    raise exception 'Administrador verificado não encontrado.';
  end if;
  insert into private.registration_dispatches(is_test) values(true) returning token into dispatch_token;
  update private.registration_email_settings set test_nonce=dispatch_token,last_test_requested_at=now(),
    last_test_completed_at=null,last_test_status=null where singleton;
  perform net.http_post(url:='https://sbphhztusqqyripfhsag.supabase.co/functions/v1/registration-notifications',
    headers:=jsonb_build_object('Content-Type','application/json'),body:=jsonb_build_object('token',dispatch_token),timeout_milliseconds:=15000);
end;
$$;
revoke all on function private.request_registration_email_test() from public,anon,authenticated,service_role;
