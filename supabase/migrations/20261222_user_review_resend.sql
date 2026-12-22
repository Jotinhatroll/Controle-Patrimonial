-- Queue dispatches through a private one-use token. Resend credentials stay
-- in the server-side Edge Function environment, never in pg_net or Vault.
create extension if not exists pg_net;
create extension if not exists pg_cron;
alter table private.registration_notifications add column if not exists delivery_nonce uuid;

create table private.registration_email_settings (
  singleton boolean primary key default true check(singleton),
  configured boolean not null default false,
  checked_at timestamptz
);
insert into private.registration_email_settings(singleton) values(true);
create table private.registration_dispatches (
  token uuid primary key default gen_random_uuid(),
  expires_at timestamptz not null default now()+interval '2 minutes'
);
alter table private.registration_email_settings enable row level security;
alter table private.registration_dispatches enable row level security;
revoke all on private.registration_email_settings,private.registration_dispatches from public,anon,authenticated;

create or replace function private.process_registration_notifications()
returns void language plpgsql security definer set search_path = ''
as $$
declare dispatch_token uuid;
begin
  if not pg_try_advisory_xact_lock(928414) then return; end if;
  delete from private.registration_dispatches where expires_at<now();
  update private.registration_notifications set delivery_nonce=null,last_status=0,
    next_attempt_at=now()+interval '5 minutes'
  where delivery_nonce is not null and last_attempt_at<now()-interval '5 minutes' and sent_at is null;
  update private.registration_notifications n set cancelled_at=now()
  where n.sent_at is null and n.cancelled_at is null and n.delivery_nonce is null
    and not exists(select 1 from public.profiles p where p.id=n.profile_id
      and p.auth_user_id is not null and p.email_verified and p.review_status='pending' and not p.active);
  -- Poll configuration at low frequency; with an active provider send only
  -- when there are eligible notifications. Do not dispatch overlapping jobs.
  if exists(select 1 from private.registration_dispatches) then return; end if;
  if not exists(select 1 from private.registration_email_settings where not configured and (checked_at is null or checked_at<now()-interval '10 minutes'))
    and not exists(select 1 from private.registration_notifications n
      where n.sent_at is null and n.cancelled_at is null and n.delivery_nonce is null and n.attempts<6 and n.next_attempt_at<=now()
        and exists(select 1 from private.registration_email_settings where configured or checked_at<now()-interval '10 minutes'))
  then return; end if;
  insert into private.registration_dispatches default values returning token into dispatch_token;
  -- The request contains only a short-lived, single-use nonce. Even if a
  -- client can inspect pg_net, it cannot read the Resend or service role key,
  -- choose a recipient, change the message, or create a notification.
  perform net.http_post(
    url:='https://sbphhztusqqyripfhsag.supabase.co/functions/v1/registration-notifications',
    headers:=jsonb_build_object('Content-Type','application/json'),
    body:=jsonb_build_object('token',dispatch_token),
    timeout_milliseconds:=15000
  );
end;
$$;
revoke all on function private.process_registration_notifications() from public,anon,authenticated;

create or replace function private.claim_registration_dispatch(p_token uuid,p_configured boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare recipient text; payload jsonb;
begin
  perform pg_advisory_xact_lock(928414);
  delete from private.registration_dispatches where token=p_token and expires_at>now();
  if not found then return jsonb_build_object('valid',false,'items','[]'::jsonb); end if;
  update private.registration_email_settings set configured=coalesce(p_configured,false),checked_at=now() where singleton;
  if not coalesce(p_configured,false) then return jsonb_build_object('valid',true,'items','[]'::jsonb); end if;
  select p.email into recipient from private.bootstrap_admin b
    join public.profiles p on p.id=b.claimed_by
    where p.active and p.email_verified and p.auth_user_id is not null and p.role='admin' and p.email is not null
    order by b.claimed_at limit 1;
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
create function public.claim_registration_dispatch(p_token uuid,p_configured boolean)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.claim_registration_dispatch(p_token,p_configured) $$;
create function private.complete_registration_delivery(p_token uuid,p_profile_id uuid,p_status integer)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update private.registration_notifications set
    sent_at=case when p_status between 200 and 299 then now() else null end,
    last_status=p_status,delivery_nonce=null,next_attempt_at=now()+interval '5 minutes'
  where profile_id=p_profile_id and delivery_nonce=p_token and sent_at is null;
end;
$$;
create function public.complete_registration_delivery(p_token uuid,p_profile_id uuid,p_status integer)
returns void language sql security invoker set search_path = ''
as $$ select private.complete_registration_delivery(p_token,p_profile_id,p_status) $$;
revoke all on function private.claim_registration_dispatch(uuid,boolean),public.claim_registration_dispatch(uuid,boolean),
  private.complete_registration_delivery(uuid,uuid,integer),public.complete_registration_delivery(uuid,uuid,integer) from public,anon,authenticated;
grant usage on schema private to service_role;
grant execute on function private.claim_registration_dispatch(uuid,boolean),public.claim_registration_dispatch(uuid,boolean),
  private.complete_registration_delivery(uuid,uuid,integer),public.complete_registration_delivery(uuid,uuid,integer) to service_role;

create or replace function private.registration_email_status()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.current_role() is distinct from 'admin'::public.app_role then raise exception 'Acesso restrito a administradores.'; end if;
  return jsonb_build_object(
    'configured', (select configured from private.registration_email_settings where singleton),
    'pending', (select count(*) from private.registration_notifications where sent_at is null and cancelled_at is null and attempts<6),
    'sent', (select count(*) from private.registration_notifications where sent_at is not null),
    'failed', (select count(*) from private.registration_notifications where sent_at is null and cancelled_at is null and attempts>=6 and delivery_nonce is null)
  );
end;
$$;
create or replace function public.registration_email_status()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.registration_email_status() $$;
revoke all on function private.registration_email_status(),public.registration_email_status() from public,anon,authenticated;
grant execute on function private.registration_email_status(),public.registration_email_status() to authenticated;
select cron.schedule('patrimonio-registration-notifications','* * * * *',
  $$select private.process_registration_notifications()$$);
