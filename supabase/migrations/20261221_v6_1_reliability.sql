-- v6.1: execute depois das três migrações anteriores, em banco de teste primeiro.
-- Não altera nem exclui cadastros existentes. Execute como proprietário no SQL Editor.
begin;

-- Usuários sem perfil ativo não devem consultar os cadastros.
drop policy if exists "authenticated read jobs" on public.jobs;
create policy "authenticated read jobs" on public.jobs for select to authenticated
using (public.current_role() is not null);
drop policy if exists "authenticated read equipment" on public.equipment;
create policy "authenticated read equipment" on public.equipment for select to authenticated
using (public.current_role() is not null);
drop policy if exists "authenticated read movements" on public.equipment_movements;
create policy "authenticated read movements" on public.equipment_movements for select to authenticated
using (public.current_role() is not null);

-- Apenas administradores gerenciam perfis; Suprimentos não pode se promover.
drop policy if exists "supply manage profiles" on public.profiles;
drop policy if exists "admin manage profiles" on public.profiles;
create policy "admin manage profiles" on public.profiles for all to authenticated
using (public.current_role() = 'admin') with check (public.current_role() = 'admin');

-- Impede que uma obra crie uma solicitação já aprovada por chamada direta à API.
drop policy if exists "job users create requests" on public.maintenance_requests;
create policy "job users create requests" on public.maintenance_requests for insert to authenticated
with check (
 requested_by = auth.uid() and public.current_role() in ('obra','suprimentos','admin')
 and status = 'solicitada' and reviewed_by is null and reviewed_at is null
 and review_note is null and estimated_cost is null and completed_at is null
 and length(trim(description)) between 1 and 2000
 and exists (
  select 1 from public.equipment e where e.id = equipment_id
  and e.current_job_id is not distinct from job_id
  and e.status <> 'baixado' and not (e.details ? 'quantidade')
 )
);
drop policy if exists "read maintenance requests" on public.maintenance_requests;
create policy "read maintenance requests" on public.maintenance_requests for select to authenticated
using (public.is_supply() or (public.current_role() is not null and requested_by = auth.uid()));

-- Movimentações oficiais só pela RPC; os campos de situação/localização não
-- podem ser atualizados diretamente pelo cliente.
drop policy if exists "supply create movements" on public.equipment_movements;
revoke insert, update, delete on public.equipment_movements from authenticated, anon;
revoke update on public.equipment from authenticated, anon;
grant update (asset_tag, name, category, brand, model, serial_number, purchase_date,
 purchase_value, useful_life_months, sector, cost_center, responsible_profile_id,
 condition, photo_path, notes) on public.equipment to authenticated;
-- Sem exclusão física pela API: a baixa é uma movimentação rastreável.
drop policy if exists "supply delete equipment" on public.equipment;

create or replace function public.record_equipment_movement(
 p_equipment_id uuid, p_to_job_id uuid, p_movement_type text,
 p_new_status public.equipment_status, p_notes text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
 current_asset public.equipment%rowtype;
 resulting_job uuid;
 old_location text;
 new_location text;
 expected_status public.equipment_status;
 movement_id uuid;
begin
 if not public.is_supply() then raise exception 'Somente Suprimentos pode registrar movimentações.'; end if;
 expected_status := case p_movement_type
  when 'Transferência' then 'em_obra'::public.equipment_status
  when 'Empréstimo' then 'em_obra'::public.equipment_status
  when 'Devolução' then 'disponivel'::public.equipment_status
  when 'Manutenção' then 'em_manutencao'::public.equipment_status
  when 'Baixa' then 'baixado'::public.equipment_status else null end;
 if expected_status is null or p_new_status is distinct from expected_status then
  raise exception 'Tipo ou situação da movimentação inválida.';
 end if;
 if p_movement_type in ('Transferência','Empréstimo','Devolução') and p_to_job_id is null then
  raise exception 'Informe o destino da movimentação.';
 end if;
 if p_movement_type = 'Baixa' and (p_to_job_id is not null or coalesce(trim(p_notes),'') = '') then
  raise exception 'Informe o motivo da baixa e não informe destino.';
 end if;
 select * into current_asset from public.equipment where id = p_equipment_id for update;
 if not found then raise exception 'Bem não encontrado.'; end if;
 if current_asset.status = 'baixado' or current_asset.details ? 'quantidade' then
  raise exception 'Não é permitido movimentar bens baixados ou registros agrupados.';
 end if;
 select name into old_location from public.jobs where id = current_asset.current_job_id;
 old_location := coalesce(old_location,current_asset.purchase_location,'Não definida');
 resulting_job := case when p_movement_type = 'Manutenção' and p_to_job_id is null
  then current_asset.current_job_id else p_to_job_id end;
 if p_to_job_id is not null then
  select name into new_location from public.jobs where id = p_to_job_id and active;
  if not found then raise exception 'Localização de destino inválida ou inativa.'; end if;
 elsif p_movement_type = 'Manutenção' then new_location := old_location;
 end if;
 insert into public.equipment_movements (
  equipment_id, from_job_id, to_job_id, movement_type, from_location, to_location, reason, notes, recorded_by
 ) values (
  current_asset.id, current_asset.current_job_id, resulting_job, p_movement_type, old_location, new_location,
  p_movement_type, nullif(trim(p_notes),''), auth.uid()
 ) returning id into movement_id;
 update public.equipment set current_job_id = resulting_job, status = expected_status where id = current_asset.id;
 insert into public.audit_log (actor_id, action, table_name, record_id, details)
 values (auth.uid(),'movement_recorded','equipment',current_asset.id,
  jsonb_build_object('movement_id',movement_id,'type',p_movement_type,'from',old_location,'to',new_location));
 return movement_id;
end;
$$;
revoke all on function public.record_equipment_movement(uuid,uuid,text,public.equipment_status,text) from public, anon;
grant execute on function public.record_equipment_movement(uuid,uuid,text,public.equipment_status,text) to authenticated;
-- A trilha acima só é criada pela RPC (o cliente não pode forjar eventos).
drop policy if exists "authenticated write audit" on public.audit_log;
revoke insert, update, delete on public.audit_log from authenticated, anon;

-- Conferências: criação atômica, com a fotografia dos registros atuais
-- calculada no banco. Nenhum item parcial se a operação falhar.
drop policy if exists "create own audit" on public.asset_audits;
drop policy if exists "insert items into own audit or supply" on public.asset_audit_items;
revoke insert, delete on public.asset_audits, public.asset_audit_items from authenticated, anon;
create or replace function public.start_asset_audit(p_location text,p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
 new_audit uuid;
 n integer;
 chosen_location text := trim(p_location);
begin
 if not coalesce(public.current_role() in ('admin','suprimentos','obra'),false) then
  raise exception 'Perfil sem permissão para iniciar conferências.';
 end if;
 if chosen_location is null or chosen_location = '' then raise exception 'Informe a localização.'; end if;
 -- O nome é uma fotografia do local exibido na aplicação, inclusive cadastros legados sem job_id.
 insert into public.asset_audits (job_id,location_name,notes,created_by)
 values (
  (select id from public.jobs where name = chosen_location order by id limit 1),
  chosen_location,nullif(trim(p_notes),''),auth.uid()
 ) returning id into new_audit;
 insert into public.asset_audit_items (audit_id,equipment_id,asset_tag_snapshot,equipment_name_snapshot,expected_location)
 select new_audit,e.id,coalesce(e.asset_tag,e.serial_number),e.name,chosen_location
 from public.equipment e left join public.jobs j on j.id=e.current_job_id
 where coalesce(j.name,e.purchase_location,'Não definida')=chosen_location
   and e.status <> 'baixado' and not (e.details ? 'quantidade');
 get diagnostics n = row_count;
 if n = 0 then raise exception 'Não há bens individuais ativos nesta localização.'; end if;
 return new_audit;
end;
$$;
revoke all on function public.start_asset_audit(text,text) from public, anon;
grant execute on function public.start_asset_audit(text,text) to authenticated;

drop policy if exists "read own audits or supply" on public.asset_audits;
create policy "read own audits or supply" on public.asset_audits for select to authenticated
using (public.is_supply() or (public.current_role() is not null and created_by=auth.uid()));
drop policy if exists "update own audit or supply" on public.asset_audits;
create policy "update own audit or supply" on public.asset_audits for update to authenticated
using (public.is_supply() or (public.current_role()='obra' and created_by=auth.uid()))
with check (public.is_supply() or (public.current_role()='obra' and created_by=auth.uid()));

drop policy if exists "read items from own audit or supply" on public.asset_audit_items;
create policy "read items from own audit or supply" on public.asset_audit_items for select to authenticated
using (exists(select 1 from public.asset_audits a where a.id=audit_id));
drop policy if exists "update items from own audit or supply" on public.asset_audit_items;
create policy "update items from own audit or supply" on public.asset_audit_items for update to authenticated
using (exists(select 1 from public.asset_audits a where a.id=audit_id and (public.is_supply() or (public.current_role()='obra' and a.created_by=auth.uid()))))
with check (exists(select 1 from public.asset_audits a where a.id=audit_id and (public.is_supply() or (public.current_role()='obra' and a.created_by=auth.uid()))));

-- Privilégios de coluna protegem identidade e fotografia da conferência.
revoke update on public.asset_audits, public.asset_audit_items from authenticated, anon;
grant update (status,closed_at) on public.asset_audits to authenticated;
grant update (status,notes,checked_at,checked_by) on public.asset_audit_items to authenticated;

-- Sincroniza o encerramento com a edição de um item (bloqueio da sessão).
create or replace function public.guard_asset_audit_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare parent_status text;
begin
 if tg_table_name = 'asset_audits' then
  if old.status = 'concluida' then raise exception 'Conferência concluída não pode ser alterada.'; end if;
  if new.status = 'concluida' then new.closed_at := now(); else new.closed_at := null; end if;
 else
  select status into parent_status from public.asset_audits where id=new.audit_id for update;
  if parent_status is distinct from 'em_andamento' then raise exception 'Itens de conferência concluída não podem ser alterados.'; end if;
  if tg_op = 'UPDATE' then
   if new.audit_id is distinct from old.audit_id or new.equipment_id is distinct from old.equipment_id then
    raise exception 'Não é permitido alterar a identidade de um item.';
   end if;
   new.checked_by := case when new.status='pendente' then null else auth.uid() end;
   new.checked_at := case when new.status='pendente' then null else now() end;
  end if;
 end if;
 return new;
end;
$$;
commit;
