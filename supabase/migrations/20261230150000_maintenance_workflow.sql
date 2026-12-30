-- Standalone maintenance lifecycle. Additive; existing records remain intact.
begin;
alter table public.maintenance_requests
 add column supplier text,
 add column expected_return_date date,
 add column started_at timestamptz,
 add column actual_cost numeric(14,2) check (actual_cost >= 0),
 add column execution_note text,
 add column completion_note text,
 add column start_movement_id uuid references public.equipment_movements(id),
 add column return_movement_id uuid references public.equipment_movements(id),
 add column return_job_id uuid references public.jobs(id),
 add column return_status public.equipment_status,
 add column cost_record_id uuid references public.maintenance_records(id);
create index maintenance_active_equipment_idx on public.maintenance_requests(equipment_id)
 where status in ('solicitada','em_analise','aprovada','em_execucao');

-- New requests must originate from an individual asset in scope. Serialize
-- creation using the asset lock, preserving any pre-existing duplicate history.
create function private.guard_new_maintenance_request() returns trigger
 language plpgsql security definer set search_path='' as $$
declare item public.equipment%rowtype;
begin
 select * into item from public.equipment where id=new.equipment_id for update;
 if not found or not (private.is_supply() or
  (private.current_role() in ('obra_praca','obra_marista') and item.current_job_id=private.work_job_id()))
  or item.current_job_id is distinct from new.job_id or new.requested_by is distinct from auth.uid()
 then raise exception 'Solicitação fora da obra autorizada ou equipamento inexistente.'; end if;
 if item.status in ('baixado','em_manutencao') or item.details ? 'quantidade' then
   raise exception 'Equipamento indisponível para uma nova manutenção.';
 end if;
 if new.status <> 'solicitada' or new.reviewed_by is not null or new.reviewed_at is not null
 or new.review_note is not null or new.estimated_cost is not null or new.completed_at is not null
 or new.supplier is not null or new.expected_return_date is not null or new.started_at is not null
 or new.actual_cost is not null or new.execution_note is not null or new.completion_note is not null
 or new.start_movement_id is not null or new.return_movement_id is not null
 or new.return_job_id is not null or new.return_status is not null or new.cost_record_id is not null
 then raise exception 'Uma solicitação deve começar aguardando Suprimentos.'; end if;
 if exists(select 1 from public.maintenance_requests where equipment_id=item.id
 and status in ('solicitada','em_analise','aprovada','em_execucao')) then
   raise exception 'Já existe uma manutenção pendente deste equipamento.';
 end if;
 new.requested_at:=now();
 return new;
end $$;
create trigger maintenance_new_guard before insert on public.maintenance_requests
 for each row execute function private.guard_new_maintenance_request();

-- A lifecycle-owned asset cannot be moved independently. Completing uses the
-- same atomic transaction and updates the request before returning the asset.
create function private.guard_maintenance_asset_movement() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if (new.status is distinct from old.status or new.current_job_id is distinct from old.current_job_id)
 and exists(select 1 from public.maintenance_requests where equipment_id=old.id
 and status='em_execucao' and start_movement_id is not null) then
 raise exception 'Equipamento em manutenção: conclua o fluxo de manutenção antes de movimentá-lo.';
 end if;
 return new;
end $$;
create trigger maintenance_asset_movement_guard before update on public.equipment
 for each row execute function private.guard_maintenance_asset_movement();

-- Guard the ledger too: a same-status movement must not bypass the asset guard.
create function private.guard_maintenance_movement_entry() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.movement_type='Transferência' and new.from_job_id is not null
    and new.from_job_id is not distinct from new.to_job_id then
   raise exception 'A transferência exige uma obra de destino diferente da origem.';
 end if;
 if exists(select 1 from public.maintenance_requests where equipment_id=new.equipment_id
   and status='em_execucao' and start_movement_id is not null) then
   raise exception 'Equipamento em manutenção: conclua o fluxo de manutenção antes de movimentá-lo.';
 end if;
 return new;
end $$;
create trigger maintenance_movement_entry_guard before insert on public.equipment_movements
 for each row execute function private.guard_maintenance_movement_entry();

-- Only the controlled RPC can change the lifecycle or create a linked cost.
-- Ordinary non-linked historical cost entries remain editable.
revoke update on public.maintenance_requests from authenticated;
create policy "keep workflow maintenance records immutable" on public.maintenance_records
 as restrictive for all to authenticated using(request_id is null or private.is_supply())
 with check(request_id is null);
create policy "prevent workflow record edits" on public.maintenance_records
 as restrictive for update to authenticated using(request_id is null) with check(request_id is null);
create policy "prevent workflow record deletion" on public.maintenance_records
 as restrictive for delete to authenticated using(request_id is null);

create function private.advance_maintenance(
 p_request_id uuid,p_action text,p_supplier text,p_cost numeric,p_expected_return date,p_notes text
) returns uuid language plpgsql security definer set search_path='' as $$
declare req public.maintenance_requests%rowtype; item public.equipment%rowtype;
 m_id uuid; c_id uuid; note text:=nullif(trim(p_notes),'');
begin
 if not private.is_supply() then raise exception 'Somente Suprimentos ou administrador pode avançar manutenções.'; end if;
 -- Always acquire the equipment lock before the request lock.
 select * into req from public.maintenance_requests where id=p_request_id;
 if not found then raise exception 'Solicitação não encontrada.'; end if;
 select * into item from public.equipment where id=req.equipment_id for update;
 if not found then raise exception 'Equipamento não encontrado.'; end if;
 select * into req from public.maintenance_requests where id=p_request_id for update;
 if length(coalesce(note,''))>2000 or length(coalesce(trim(p_supplier),''))>200
 then raise exception 'Texto excede o limite permitido.'; end if;
 if p_action in ('approve','reject') then
   if req.status not in ('solicitada','em_analise') then raise exception 'Solicitação já analisada.'; end if;
   update public.maintenance_requests set status=(case when p_action='approve' then 'aprovada' else 'reprovada' end)::public.maintenance_status,
   reviewed_by=auth.uid(), reviewed_at=now(),review_note=note where id=req.id;
 elsif p_action='start' then
   if req.status<>'aprovada' then raise exception 'A manutenção precisa estar aprovada antes do envio.'; end if;
   if item.status not in ('disponivel','em_obra') or item.details ? 'quantidade'
      or not exists(select 1 from public.jobs where id=item.current_job_id and active)
   then raise exception 'Equipamento ou local de retorno indisponível.'; end if;
   if exists(select 1 from public.maintenance_requests where equipment_id=item.id and id<>req.id
       and status in ('aprovada','em_execucao')) then
     raise exception 'Há outra manutenção aprovada ou em execução para este equipamento.';
   end if;
   if coalesce(trim(p_supplier),'')='' or p_expected_return is null or p_expected_return<current_date
     or p_cost is null or p_cost<0 or p_cost>999999999999.99
   then raise exception 'Informe fornecedor, prazo válido e custo previsto não negativo.'; end if;
   m_id:=private.record_equipment_movement(item.id,null,'Manutenção','em_manutencao',
     'Manutenção '||req.id::text||' · '||trim(p_supplier));
   update public.maintenance_requests set status='em_execucao',supplier=trim(p_supplier),
    expected_return_date=p_expected_return,estimated_cost=round(p_cost,2),started_at=now(),
    execution_note=note,start_movement_id=m_id,return_job_id=item.current_job_id,return_status=item.status
    where id=req.id;
 elsif p_action='complete' then
   if req.status<>'em_execucao' or req.start_movement_id is null or req.return_movement_id is not null
      or req.cost_record_id is not null then raise exception 'Manutenção sem envio registrado ou já concluída.'; end if;
   if item.status<>'em_manutencao' or item.current_job_id is distinct from req.return_job_id
      or req.return_status not in ('disponivel','em_obra') then
      raise exception 'Situação ou localização divergente. Confira o patrimônio antes de concluir.';
   end if;
   if p_cost is null or p_cost<0 or p_cost>999999999999.99 or note is null then
      raise exception 'Informe custo efetivo não negativo e descrição do serviço realizado.';
   end if;
   -- Status first so the guarded movement is only allowed inside this transaction.
   update public.maintenance_requests set status='concluida', completed_at=now(),
   actual_cost=round(p_cost,2),completion_note=note where id=req.id;
   m_id:=private.record_equipment_movement(item.id,req.return_job_id,
     'Devolução','disponivel','Retorno da manutenção '||req.id::text);
   insert into public.maintenance_records(equipment_id,request_id,service_date,description,supplier,cost,recorded_by)
   values(item.id,req.id,current_date,note,req.supplier,round(p_cost,2),auth.uid()) returning id into c_id;
   update public.maintenance_requests set return_movement_id=m_id,cost_record_id=c_id where id=req.id;
 else raise exception 'Etapa de manutenção inválida.'; end if;
 insert into public.audit_log(actor_id,action,table_name,record_id,details)
 values(auth.uid(),'maintenance_'||p_action,'maintenance_requests',req.id,
 jsonb_build_object('equipment_id',item.id,'movement_id',m_id,'cost_record_id',c_id));
 return req.id;
end $$;

create function public.advance_maintenance(p_request_id uuid,p_action text,p_supplier text default null,
 p_cost numeric default null,p_expected_return date default null,p_notes text default null)
 returns uuid language sql security invoker set search_path='' as $$
 select private.advance_maintenance(p_request_id,p_action,p_supplier,p_cost,p_expected_return,p_notes)
$$;
revoke all on function private.guard_new_maintenance_request(),private.guard_maintenance_asset_movement(),private.guard_maintenance_movement_entry()
 from public,anon,authenticated;
revoke all on function private.advance_maintenance(uuid,text,text,numeric,date,text),
 public.advance_maintenance(uuid,text,text,numeric,date,text) from public,anon,authenticated;
grant execute on function private.advance_maintenance(uuid,text,text,numeric,date,text),
 public.advance_maintenance(uuid,text,text,numeric,date,text) to authenticated;
commit;
