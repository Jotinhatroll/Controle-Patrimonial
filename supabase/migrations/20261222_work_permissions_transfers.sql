-- Legacy unscoped "obra" is no longer authorized. Select a specific work role.
create or replace function private.current_role()
returns public.app_role language sql stable security definer set search_path=''
as $$ select p.role from public.profiles p
where p.id=auth.uid() and p.auth_user_id=auth.uid() and p.active
  and p.email_verified and p.deleted_at is null and p.role<>'obra' $$;

-- Work identity comes from the authenticated profile, not editable metadata.
-- Stable unique job codes used in production and in a fresh installation.
create function private.work_job_id()
returns uuid language sql stable security definer set search_path=''
as $$ select j.id from public.jobs j where j.active and j.code=case private.current_role()
  when 'obra_praca' then 'PRACA' when 'obra_marista' then 'MARISTA' else null end $$;
create function private.can_read_work(p_job_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select coalesce(private.current_role() in ('admin','suprimentos','consulta') or
  (private.current_role() in ('obra_praca','obra_marista') and p_job_id=private.work_job_id()),false) $$;
revoke all on function private.work_job_id(),private.can_read_work(uuid) from public,anon,authenticated;
grant execute on function private.work_job_id(),private.can_read_work(uuid) to authenticated;

alter policy "authenticated read equipment" on public.equipment using(private.can_read_work(current_job_id));
alter policy "authenticated read jobs" on public.jobs using(private.can_read_work(id));
-- Job users can read their own requests, not unrelated movement/audit records.
alter policy "authenticated read movements" on public.equipment_movements using(private.current_role() in ('admin','suprimentos','consulta'));
alter policy "read own audits or supply" on public.asset_audits using(private.is_supply() or (private.current_role()='consulta' and created_by=auth.uid()));
alter policy "update own audit or supply" on public.asset_audits using(private.is_supply()) with check(private.is_supply());
alter policy "update items from own audit or supply" on public.asset_audit_items using(private.is_supply()) with check(private.is_supply());
alter policy "read maintenance requests" on public.maintenance_requests using(
  private.is_supply() or (requested_by=auth.uid() and
    (private.current_role()='consulta' or (private.current_role() in ('obra_praca','obra_marista') and job_id=private.work_job_id()))));
alter policy "job users create requests" on public.maintenance_requests with check(
  requested_by=auth.uid() and (private.is_supply() or (private.current_role() in ('obra_praca','obra_marista') and job_id=private.work_job_id()))
  and status='solicitada' and reviewed_by is null and reviewed_at is null and review_note is null and estimated_cost is null and completed_at is null
  and length(trim(description)) between 1 and 2000
  and exists(select 1 from public.equipment e where e.id=equipment_id and e.current_job_id is not distinct from job_id
    and e.status<>'baixado' and not(e.details ? 'quantidade')));
-- Login and roles are changed only via the audited admin RPC.
revoke update(role,active) on public.profiles from authenticated;

create or replace function private.set_user_access(p_user_id uuid,p_role public.app_role,p_active boolean)
returns void language plpgsql security definer set search_path=''
as $$
declare target public.profiles%rowtype; decision text; job_code text;
begin
  perform pg_advisory_xact_lock(928413);
  if private.current_role() is distinct from 'admin'::public.app_role then raise exception 'Acesso restrito a administradores.'; end if;
  if p_user_id=auth.uid() then raise exception 'Não é permitido alterar o próprio acesso.'; end if;
  if p_role is null or p_active is null or p_role='obra' then raise exception 'Selecione um perfil válido, com a obra específica quando aplicável.'; end if;
  job_code := case p_role when 'obra_praca' then 'PRACA' when 'obra_marista' then 'MARISTA' else null end;
  if job_code is not null and not exists(select 1 from public.jobs where code=job_code and active) then raise exception 'Obra inexistente ou inativa.'; end if;
  select * into target from public.profiles where id=p_user_id and auth_user_id is not null and deleted_at is null for update;
  if not found then raise exception 'Usuário não encontrado ou excluído.'; end if;
  if p_active and not target.email_verified then raise exception 'O usuário deve confirmar o e-mail antes da liberação.'; end if;
  decision:=case when p_active then 'approved' when target.review_status='pending' then 'rejected' when target.active then 'blocked' else target.review_status end;
  update public.profiles set role=p_role,active=p_active,review_status=decision,updated_at=now() where id=p_user_id;
  insert into public.audit_log(actor_id,action,table_name,record_id,details)
  values(auth.uid(),'profile_access_changed','profiles',p_user_id,
    jsonb_build_object('old_role',target.role,'new_role',p_role,'old_active',target.active,'new_active',p_active,'old_review_status',target.review_status,'new_review_status',decision));
end;
$$;

create table public.transfer_requests (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id),
  from_job_id uuid not null references public.jobs(id),
  to_job_id uuid not null references public.jobs(id),
  equipment_label text not null,
  from_location text not null,
  to_location text not null,
  requested_by uuid not null references public.profiles(id),
  notes text not null check(length(trim(notes)) between 1 and 2000),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id),
  movement_id uuid references public.equipment_movements(id),
  check(from_job_id<>to_job_id),
  check((status='approved')=(movement_id is not null))
);
create unique index transfer_requests_one_pending on public.transfer_requests(equipment_id) where status='pending';
create index transfer_requests_requester_idx on public.transfer_requests(requested_by,requested_at);
alter table public.transfer_requests enable row level security;
revoke all on public.transfer_requests from public,anon,authenticated;
grant select on public.transfer_requests to authenticated;
create policy "supply or origin requester reads transfers" on public.transfer_requests for select to authenticated using(
  private.is_supply() or (private.current_role() in ('obra_praca','obra_marista') and requested_by=auth.uid() and from_job_id=private.work_job_id()));

create function private.request_work_transfer(p_equipment_id uuid,p_destination_code text,p_notes text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare origin uuid; destination public.jobs%rowtype; item public.equipment%rowtype; origin_name text; request_id uuid;
begin
  if private.current_role() not in ('obra_praca','obra_marista') or private.current_role() is null then raise exception 'Somente perfis de obra podem solicitar transferências.'; end if;
  origin:=private.work_job_id();
  if origin is null then raise exception 'Obra de origem não disponível.'; end if;
  if p_destination_code is null or p_destination_code<>(case private.current_role() when 'obra_praca' then 'MARISTA' else 'PRACA' end) then raise exception 'Destino inválido para sua obra.'; end if;
  if p_notes is null or length(trim(p_notes)) not between 1 and 2000 then raise exception 'Informe o motivo da transferência (até 2000 caracteres).'; end if;
  select * into destination from public.jobs where code=p_destination_code and active;
  if not found or destination.id=origin then raise exception 'Obra de destino indisponível.'; end if;
  select * into item from public.equipment where id=p_equipment_id and current_job_id=origin for update;
  if not found then raise exception 'Equipamento não encontrado na sua obra.'; end if;
  if item.status in ('baixado','em_manutencao') or item.details ? 'quantidade' then raise exception 'O equipamento não está disponível para transferência.'; end if;
  if exists(select 1 from public.transfer_requests where equipment_id=item.id and status='pending') then raise exception 'Já existe uma transferência pendente deste equipamento.'; end if;
  select name into origin_name from public.jobs where id=origin;
  insert into public.transfer_requests(equipment_id,from_job_id,to_job_id,equipment_label,from_location,to_location,requested_by,notes)
  values(item.id,origin,destination.id,concat_ws(' — ',item.name,coalesce(item.asset_tag,item.serial_number)),origin_name,destination.name,auth.uid(),trim(p_notes))
  returning id into request_id;
  insert into public.audit_log(actor_id,action,table_name,record_id,details)
    values(auth.uid(),'transfer_requested','transfer_requests',request_id,jsonb_build_object('equipment_id',item.id,'from',origin,'to',destination.id));
  return request_id;
end;
$$;
create function public.request_work_transfer(p_equipment_id uuid,p_destination_code text,p_notes text)
returns uuid language sql security invoker set search_path=''
as $$select private.request_work_transfer(p_equipment_id,p_destination_code,p_notes)$$;

create function private.review_work_transfer(p_request_id uuid,p_approve boolean)
returns void language plpgsql security definer set search_path=''
as $$
declare req public.transfer_requests%rowtype; item public.equipment%rowtype; movement uuid;
begin
  if not private.is_supply() then raise exception 'Somente Suprimentos ou Administrador pode decidir transferências.'; end if;
  if p_approve is null then raise exception 'Decisão inválida.'; end if;
  select * into req from public.transfer_requests where id=p_request_id and status='pending' for update;
  if not found then raise exception 'Solicitação não encontrada ou já decidida.'; end if;
  if p_approve then
    select * into item from public.equipment where id=req.equipment_id for update;
    if not found or item.current_job_id is distinct from req.from_job_id or item.status in ('baixado','em_manutencao') or item.details ? 'quantidade' then
      raise exception 'O patrimônio mudou de localização ou situação. Recuse esta solicitação e solicite novamente.';
    end if;
    movement:=private.record_equipment_movement(req.equipment_id,req.to_job_id,'Transferência','em_obra',req.notes);
  end if;
  update public.transfer_requests set status=case when p_approve then 'approved' else 'rejected' end,
    reviewed_at=now(),reviewed_by=auth.uid(),movement_id=movement where id=req.id;
  insert into public.audit_log(actor_id,action,table_name,record_id,details)
    values(auth.uid(),case when p_approve then 'transfer_approved' else 'transfer_rejected' end,
      'transfer_requests',req.id,jsonb_build_object('equipment_id',req.equipment_id,'movement_id',movement));
end;
$$;
create function public.review_work_transfer(p_request_id uuid,p_approve boolean)
returns void language sql security invoker set search_path=''
as $$select private.review_work_transfer(p_request_id,p_approve)$$;
revoke all on function private.request_work_transfer(uuid,text,text),public.request_work_transfer(uuid,text,text),
 private.review_work_transfer(uuid,boolean),public.review_work_transfer(uuid,boolean) from public,anon,authenticated;
grant execute on function private.request_work_transfer(uuid,text,text),public.request_work_transfer(uuid,text,text),
 private.review_work_transfer(uuid,boolean),public.review_work_transfer(uuid,boolean) to authenticated;
