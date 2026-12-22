-- Fresh installation. No company records, passwords, or user emails.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
grant usage on schema public to authenticated;
-- Gestão Patrimonial | Departamento de Suprimentos
-- Execute no SQL Editor do seu projeto Supabase.
create extension if not exists pgcrypto;

create type public.app_role as enum ('admin','suprimentos','obra','consulta');
create type public.equipment_status as enum ('disponivel','em_obra','em_manutencao','baixado');
create type public.maintenance_status as enum ('solicitada','em_analise','aprovada','reprovada','em_execucao','concluida','cancelada');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role public.app_role not null default 'consulta',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  address text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  asset_tag text,
  name text not null,
  category text,
  brand text,
  model text,
  serial_number text,
  purchase_date date,
  purchase_value numeric(14,2) not null default 0 check (purchase_value >= 0),
  useful_life_months integer check (useful_life_months is null or useful_life_months > 0),
  purchase_location text,
  sector text,
  cost_center text,
  responsible_profile_id uuid references public.profiles(id),
  current_job_id uuid references public.jobs(id),
  status public.equipment_status not null default 'disponivel',
  condition text,
  photo_path text,
  notes text,
  details jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index equipment_asset_tag_idx on public.equipment(asset_tag);
create index equipment_current_job_idx on public.equipment(current_job_id);
create table public.equipment_movements (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id),
  from_job_id uuid references public.jobs(id),
  to_job_id uuid references public.jobs(id),
  movement_date timestamptz not null default now(),
  movement_type text not null default 'Transferência',
  from_location text,
  to_location text,
  reason text,
  source text not null default 'manual' check (source in ('manual','almob_import','other_import')),
  external_reference text,
  recorded_by uuid references public.profiles(id),
  notes text
);
create table public.maintenance_requests (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id),
  job_id uuid references public.jobs(id),
  requested_by uuid references public.profiles(id),
  description text not null,
  urgency text not null default 'normal' check (urgency in ('baixa','normal','alta','urgente')),
  status public.maintenance_status not null default 'solicitada',
  requested_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  estimated_cost numeric(14,2),
  completed_at timestamptz
);
create table public.maintenance_records (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id),
  request_id uuid references public.maintenance_requests(id),
  service_date date not null default current_date,
  description text not null,
  supplier text,
  cost numeric(14,2) not null default 0 check (cost >= 0),
  invoice_reference text,
  document_path text,
  recorded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null,
  table_name text not null,
  record_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function private.current_role()
returns public.app_role language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = auth.uid() and active = true $$;

create or replace function private.is_supply()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(private.current_role() in ('admin','suprimentos'), false) $$;

-- RLS: usuários autenticados leem cadastros; somente suprimentos/admin gerencia patrimônio.
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.equipment enable row level security;
alter table public.equipment_movements enable row level security;
alter table public.maintenance_requests enable row level security;
alter table public.maintenance_records enable row level security;
alter table public.audit_log enable row level security;

create policy "profiles read own or supply" on public.profiles for select to authenticated
using (id = auth.uid() or private.is_supply());
create policy "supply manage profiles" on public.profiles for all to authenticated
using (private.is_supply()) with check (private.is_supply());

create policy "authenticated read jobs" on public.jobs for select to authenticated using (true);
create policy "supply manage jobs" on public.jobs for all to authenticated using (private.is_supply()) with check (private.is_supply());

create policy "authenticated read equipment" on public.equipment for select to authenticated using (true);
create policy "supply insert equipment" on public.equipment for insert to authenticated with check (private.is_supply());
create policy "supply update equipment" on public.equipment for update to authenticated using (private.is_supply()) with check (private.is_supply());
create policy "supply delete equipment" on public.equipment for delete to authenticated using (private.is_supply());

create policy "authenticated read movements" on public.equipment_movements for select to authenticated using (true);
create policy "supply create movements" on public.equipment_movements for insert to authenticated with check (private.is_supply());

create or replace function private.record_equipment_movement(
  p_equipment_id uuid,
  p_to_job_id uuid,
  p_movement_type text,
  p_new_status public.equipment_status,
  p_notes text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_job uuid;
  resulting_job uuid;
  old_location text;
  new_location text;
  expected_status public.equipment_status;
  movement_id uuid;
begin
  if not private.is_supply() then
    raise exception 'Somente Suprimentos pode registrar movimentações.';
  end if;
  expected_status := case p_movement_type
    when 'Transferência' then 'em_obra'::public.equipment_status
    when 'Empréstimo' then 'em_obra'::public.equipment_status
    when 'Devolução' then 'disponivel'::public.equipment_status
    when 'Manutenção' then 'em_manutencao'::public.equipment_status
    when 'Baixa' then 'baixado'::public.equipment_status
    else null
  end;
  if expected_status is null then
    raise exception 'Tipo de movimentação inválido.';
  end if;
  if p_new_status is distinct from expected_status then
    raise exception 'Situação inválida para o tipo de movimentação informado.';
  end if;
  if p_movement_type in ('Transferência','Empréstimo','Devolução') and p_to_job_id is null then
    raise exception 'Informe o destino da movimentação.';
  end if;

  select current_job_id into current_job
  from public.equipment
  where id = p_equipment_id
  for update;
  if not found then
    raise exception 'Bem não encontrado.';
  end if;

  select name into old_location from public.jobs where id = current_job;
  resulting_job := case
    when p_movement_type = 'Manutenção' and p_to_job_id is null then current_job
    else p_to_job_id
  end;
  select name into new_location from public.jobs where id = resulting_job;
  if p_movement_type = 'Manutenção' and p_to_job_id is null then
    new_location := coalesce(old_location, 'Manutenção');
  end if;

  insert into public.equipment_movements (
    equipment_id, from_job_id, to_job_id, movement_type, from_location, to_location,
    reason, notes, recorded_by
  ) values (
    p_equipment_id, current_job, resulting_job, p_movement_type, old_location,
    new_location, p_movement_type, p_notes, auth.uid()
  ) returning id into movement_id;

  update public.equipment
  set current_job_id = resulting_job, status = p_new_status
  where id = p_equipment_id;

  insert into public.audit_log (actor_id, action, table_name, record_id, details)
  values (
    auth.uid(), 'movement_recorded', 'equipment', p_equipment_id,
    jsonb_build_object('movement_id', movement_id, 'type', p_movement_type, 'from', old_location, 'to', new_location)
  );
  return movement_id;
end;
$$;
grant execute on function private.record_equipment_movement(uuid, uuid, text, public.equipment_status, text) to authenticated;

-- Obras abrem solicitações; suprimentos/admin revisa. Obra não altera decisão.
create policy "read maintenance requests" on public.maintenance_requests for select to authenticated
using (private.is_supply() or requested_by = auth.uid());
create policy "job users create requests" on public.maintenance_requests for insert to authenticated
with check (requested_by = auth.uid() and private.current_role() in ('obra','suprimentos','admin'));
create policy "only supply review requests" on public.maintenance_requests for update to authenticated
using (private.is_supply()) with check (private.is_supply());

create policy "read maintenance records" on public.maintenance_records for select to authenticated using (private.is_supply());
create policy "supply manage maintenance records" on public.maintenance_records for all to authenticated
using (private.is_supply()) with check (private.is_supply());

create policy "supply read audit" on public.audit_log for select to authenticated using (private.is_supply());
create policy "authenticated write audit" on public.audit_log for insert to authenticated with check (actor_id = auth.uid());

-- Protege a aprovação mesmo contra chamadas diretas à API.
create or replace function private.guard_maintenance_review()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (new.status is distinct from old.status or new.reviewed_by is distinct from old.reviewed_by
      or new.reviewed_at is distinct from old.reviewed_at or new.review_note is distinct from old.review_note)
     and not private.is_supply() then
    raise exception 'Somente o departamento de Suprimentos pode aprovar ou reprovar manutenções.';
  end if;
  if new.status in ('aprovada','reprovada') then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;
  return new;
end; $$;
create trigger maintenance_review_guard before update on public.maintenance_requests
for each row execute function private.guard_maintenance_review();

-- Atualiza timestamp do equipamento.
create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end; $$;
create trigger equipment_touch before update on public.equipment
for each row execute function private.touch_updated_at();

-- IMPORTANTE: criar usuários em Authentication e inserir perfil correspondente em profiles.
-- Primeiro usuário admin deve ser promovido manualmente pelo SQL Editor, após cadastro:
-- update public.profiles set role='admin' where id='UUID_DO_USUARIO';


alter table public.equipment
  add column if not exists sector text,
  add column if not exists cost_center text,
  add column if not exists responsible_profile_id uuid references public.profiles(id);

alter table public.equipment_movements
  add column if not exists movement_type text not null default 'Transferência',
  add column if not exists from_location text,
  add column if not exists to_location text;

create or replace function private.record_equipment_movement(
  p_equipment_id uuid,
  p_to_job_id uuid,
  p_movement_type text,
  p_new_status public.equipment_status,
  p_notes text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_job uuid;
  resulting_job uuid;
  old_location text;
  new_location text;
  expected_status public.equipment_status;
  movement_id uuid;
begin
  if not private.is_supply() then
    raise exception 'Somente Suprimentos pode registrar movimentações.';
  end if;

  expected_status := case p_movement_type
    when 'Transferência' then 'em_obra'::public.equipment_status
    when 'Empréstimo' then 'em_obra'::public.equipment_status
    when 'Devolução' then 'disponivel'::public.equipment_status
    when 'Manutenção' then 'em_manutencao'::public.equipment_status
    when 'Baixa' then 'baixado'::public.equipment_status
    else null
  end;
  if expected_status is null then
    raise exception 'Tipo de movimentação inválido.';
  end if;
  if p_new_status is distinct from expected_status then
    raise exception 'Situação inválida para o tipo de movimentação informado.';
  end if;
  if p_movement_type in ('Transferência','Empréstimo','Devolução') and p_to_job_id is null then
    raise exception 'Informe o destino da movimentação.';
  end if;

  select current_job_id into current_job
  from public.equipment
  where id = p_equipment_id
  for update;
  if not found then
    raise exception 'Bem não encontrado.';
  end if;

  select name into old_location from public.jobs where id = current_job;
  resulting_job := case
    when p_movement_type = 'Manutenção' and p_to_job_id is null then current_job
    else p_to_job_id
  end;
  select name into new_location from public.jobs where id = resulting_job;
  if p_movement_type = 'Manutenção' and p_to_job_id is null then
    new_location := coalesce(old_location, 'Manutenção');
  end if;

  insert into public.equipment_movements (
    equipment_id, from_job_id, to_job_id, movement_type, from_location, to_location,
    reason, notes, recorded_by
  ) values (
    p_equipment_id, current_job, resulting_job, p_movement_type, old_location,
    new_location, p_movement_type, p_notes, auth.uid()
  ) returning id into movement_id;

  update public.equipment
  set current_job_id = resulting_job, status = p_new_status
  where id = p_equipment_id;

  insert into public.audit_log (actor_id, action, table_name, record_id, details)
  values (
    auth.uid(), 'movement_recorded', 'equipment', p_equipment_id,
    jsonb_build_object('movement_id', movement_id, 'type', p_movement_type, 'from', old_location, 'to', new_location)
  );
  return movement_id;
end;
$$;

grant execute on function private.record_equipment_movement(uuid, uuid, text, public.equipment_status, text) to authenticated;


-- Conferência física de patrimônio por obra.
-- Execute no SQL Editor do Supabase após o schema.sql.
create table if not exists public.asset_audits (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.jobs(id),
  location_name text not null,
  notes text,
  status text not null default 'em_andamento' check (status in ('em_andamento','concluida')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create table if not exists public.asset_audit_items (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references public.asset_audits(id) on delete cascade,
  equipment_id uuid not null references public.equipment(id),
  asset_tag_snapshot text,
  equipment_name_snapshot text not null,
  expected_location text,
  status text not null default 'pendente' check (status in ('pendente','encontrado','nao_encontrado','divergente')),
  notes text,
  checked_by uuid references public.profiles(id),
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (audit_id, equipment_id)
);

create index if not exists asset_audits_job_created_idx on public.asset_audits(job_id, created_at desc);
create index if not exists asset_audit_items_audit_idx on public.asset_audit_items(audit_id);

alter table public.asset_audits enable row level security;
alter table public.asset_audit_items enable row level security;

-- Cada usuário autenticado pode iniciar e conduzir a própria conferência;
-- Suprimentos/Admin pode consultar e administrar todas.
drop policy if exists "read own audits or supply" on public.asset_audits;
drop policy if exists "create own audit" on public.asset_audits;
drop policy if exists "update own audit or supply" on public.asset_audits;
drop policy if exists "read items from own audit or supply" on public.asset_audit_items;
drop policy if exists "insert items into own audit or supply" on public.asset_audit_items;
drop policy if exists "update items from own audit or supply" on public.asset_audit_items;

create policy "read own audits or supply" on public.asset_audits for select to authenticated
using (created_by = auth.uid() or private.is_supply());
create policy "create own audit" on public.asset_audits for insert to authenticated
with check (created_by = auth.uid());
create policy "update own audit or supply" on public.asset_audits for update to authenticated
using (created_by = auth.uid() or private.is_supply())
with check (created_by = auth.uid() or private.is_supply());

create policy "read items from own audit or supply" on public.asset_audit_items for select to authenticated
using (exists (select 1 from public.asset_audits a where a.id = audit_id and (a.created_by = auth.uid() or private.is_supply())));
create policy "insert items into own audit or supply" on public.asset_audit_items for insert to authenticated
with check (exists (select 1 from public.asset_audits a where a.id = audit_id and (a.created_by = auth.uid() or private.is_supply())));
create policy "update items from own audit or supply" on public.asset_audit_items for update to authenticated
using (exists (select 1 from public.asset_audits a where a.id = audit_id and (a.created_by = auth.uid() or private.is_supply())))
with check (exists (select 1 from public.asset_audits a where a.id = audit_id and (a.created_by = auth.uid() or private.is_supply())));

-- O histórico de itens não deve ser apagado pela interface; exclusões não recebem policy.


-- Impede alteração de uma sessão concluída, inclusive por chamadas diretas à API.
create or replace function private.guard_asset_audit_changes()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'asset_audits' then
    if old.status = 'concluida' then
      raise exception 'Conferência concluída não pode ser alterada.';
    end if;
  else
    if not exists (select 1 from public.asset_audits a where a.id = new.audit_id and a.status = 'em_andamento') then
      raise exception 'Itens de conferência concluída não podem ser alterados.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists asset_audit_lock_closed on public.asset_audits;
create trigger asset_audit_lock_closed before update on public.asset_audits
for each row execute function private.guard_asset_audit_changes();
drop trigger if exists asset_audit_item_lock_closed on public.asset_audit_items;
create trigger asset_audit_item_lock_closed before insert or update on public.asset_audit_items
for each row execute function private.guard_asset_audit_changes();


-- Separa os dados do produto das observações. Execute antes de publicar o site.

alter table public.equipment
  add column if not exists details jsonb not null default '{}'::jsonb;

-- Só bens cadastrados pelo site (a importação não preenche created_by).
-- O texto é movido para "Cadastro original" na ficha, sem ser apagado.
update public.equipment
set details = jsonb_build_object('cadastroOriginal', notes),
    notes = null
where created_by is not null
  and details = '{}'::jsonb
  and notes ~ '(^|\n)(Unidade|Metro|Pacote|Caixa|Conjunto)(\n|$)';

-- v6.1: execute depois das três migrações anteriores, em banco de teste primeiro.
-- Não altera nem exclui cadastros existentes. Execute como proprietário no SQL Editor.

-- Usuários sem perfil ativo não devem consultar os cadastros.
drop policy if exists "authenticated read jobs" on public.jobs;
create policy "authenticated read jobs" on public.jobs for select to authenticated
using (private.current_role() is not null);
drop policy if exists "authenticated read equipment" on public.equipment;
create policy "authenticated read equipment" on public.equipment for select to authenticated
using (private.current_role() is not null);
drop policy if exists "authenticated read movements" on public.equipment_movements;
create policy "authenticated read movements" on public.equipment_movements for select to authenticated
using (private.current_role() is not null);

-- Apenas administradores gerenciam perfis; Suprimentos não pode se promover.
drop policy if exists "supply manage profiles" on public.profiles;
drop policy if exists "admin manage profiles" on public.profiles;
create policy "admin manage profiles" on public.profiles for all to authenticated
using (private.current_role() = 'admin') with check (private.current_role() = 'admin');

-- Impede que uma obra crie uma solicitação já aprovada por chamada direta à API.
drop policy if exists "job users create requests" on public.maintenance_requests;
create policy "job users create requests" on public.maintenance_requests for insert to authenticated
with check (
 requested_by = auth.uid() and private.current_role() in ('obra','suprimentos','admin')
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
using (private.is_supply() or (private.current_role() is not null and requested_by = auth.uid()));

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

create or replace function private.record_equipment_movement(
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
 if not private.is_supply() then raise exception 'Somente Suprimentos pode registrar movimentações.'; end if;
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
revoke all on function private.record_equipment_movement(uuid,uuid,text,public.equipment_status,text) from public, anon;
grant execute on function private.record_equipment_movement(uuid,uuid,text,public.equipment_status,text) to authenticated;
-- A trilha acima só é criada pela RPC (o cliente não pode forjar eventos).
drop policy if exists "authenticated write audit" on public.audit_log;
revoke insert, update, delete on public.audit_log from authenticated, anon;

-- Conferências: criação atômica, com a fotografia dos registros atuais
-- calculada no banco. Nenhum item parcial se a operação falhar.
drop policy if exists "create own audit" on public.asset_audits;
drop policy if exists "insert items into own audit or supply" on public.asset_audit_items;
revoke insert, delete on public.asset_audits, public.asset_audit_items from authenticated, anon;
create or replace function private.start_asset_audit(p_location text,p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
 new_audit uuid;
 n integer;
 chosen_location text := trim(p_location);
begin
 if not coalesce(private.current_role() in ('admin','suprimentos','obra'),false) then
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
revoke all on function private.start_asset_audit(text,text) from public, anon;
grant execute on function private.start_asset_audit(text,text) to authenticated;

drop policy if exists "read own audits or supply" on public.asset_audits;
create policy "read own audits or supply" on public.asset_audits for select to authenticated
using (private.is_supply() or (private.current_role() is not null and created_by=auth.uid()));
drop policy if exists "update own audit or supply" on public.asset_audits;
create policy "update own audit or supply" on public.asset_audits for update to authenticated
using (private.is_supply() or (private.current_role()='obra' and created_by=auth.uid()))
with check (private.is_supply() or (private.current_role()='obra' and created_by=auth.uid()));

drop policy if exists "read items from own audit or supply" on public.asset_audit_items;
create policy "read items from own audit or supply" on public.asset_audit_items for select to authenticated
using (exists(select 1 from public.asset_audits a where a.id=audit_id));
drop policy if exists "update items from own audit or supply" on public.asset_audit_items;
create policy "update items from own audit or supply" on public.asset_audit_items for update to authenticated
using (exists(select 1 from public.asset_audits a where a.id=audit_id and (private.is_supply() or (private.current_role()='obra' and a.created_by=auth.uid()))))
with check (exists(select 1 from public.asset_audits a where a.id=audit_id and (private.is_supply() or (private.current_role()='obra' and a.created_by=auth.uid()))));

-- Privilégios de coluna protegem identidade e fotografia da conferência.
revoke update on public.asset_audits, public.asset_audit_items from authenticated, anon;
grant update (status,closed_at) on public.asset_audits to authenticated;
grant update (status,notes,checked_at,checked_by) on public.asset_audit_items to authenticated;

-- Sincroniza o encerramento com a edição de um item (bloqueio da sessão).
create or replace function private.guard_asset_audit_changes()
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

-- Execute após a migração v6.1 para permitir editar a alocação original da compra.
-- A política RLS existente continua restringindo atualizações a Admin/Suprimentos.
grant update (purchase_location) on public.equipment to authenticated;

-- Explicit, least privilege Data API grants.
revoke all on all tables in schema public from public, anon, authenticated;
grant select on public.profiles, public.jobs, public.equipment, public.equipment_movements, public.maintenance_requests, public.maintenance_records, public.audit_log, public.asset_audits, public.asset_audit_items to authenticated;
grant insert, update, delete on public.jobs, public.maintenance_records to authenticated;
grant insert on public.equipment, public.maintenance_requests to authenticated;
grant update on public.maintenance_requests to authenticated;
grant update (asset_tag,name,category,brand,model,serial_number,purchase_date,purchase_value,purchase_location,useful_life_months,sector,cost_center,responsible_profile_id,condition,photo_path,notes) on public.equipment to authenticated;
grant update (status,closed_at) on public.asset_audits to authenticated;
grant update (status,notes,checked_at,checked_by) on public.asset_audit_items to authenticated;

-- New registrations are inactive; only a verified, one-time bootstrap email
-- can claim initial admin. The email is configured privately by the owner.
alter table public.profiles alter column active set default false;
create table private.bootstrap_admin (
  email text primary key check (email = lower(trim(email))),
  claimed_by uuid references auth.users(id),
  claimed_at timestamptz
);
alter table private.bootstrap_admin enable row level security;
revoke all on private.bootstrap_admin from public, anon, authenticated;
alter table public.profiles add column email text;
alter table public.profiles add column updated_at timestamptz not null default now();
alter table public.profiles add column email_verified boolean not null default false;
create or replace function private.sync_auth_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare assigned_admin boolean := false;
begin
  -- Auth is the source of email and confirmation; metadata is display-only.
  insert into public.profiles(id,full_name,email,email_verified,role,active)
  values(new.id,coalesce(nullif(left(trim(new.raw_user_meta_data->>'full_name'),100),''),'Novo usuário'),lower(new.email),new.email_confirmed_at is not null,'consulta',false)
  on conflict(id) do update set email=excluded.email,email_verified=excluded.email_verified,updated_at=now();
  if new.email_confirmed_at is not null and new.email is not null then
    update private.bootstrap_admin set claimed_by=new.id,claimed_at=now()
    where email=lower(trim(new.email)) and claimed_by is null;
    assigned_admin := found;
    if assigned_admin then
      update public.profiles set role='admin',active=true,updated_at=now() where id=new.id;
    end if;
  end if;
  return new;
end;
$$;
create trigger controle_patrimonial_profile_sync
after insert or update of email,email_confirmed_at on auth.users
for each row execute function private.sync_auth_profile();

-- Only administrators may manage access. The UI cannot grant itself a role,
-- alter its verified email or remove its own administrative access.
drop policy if exists "profiles read own or supply" on public.profiles;
create policy "profiles own or administrator" on public.profiles for select to authenticated
using(id=auth.uid() or private.current_role()='admin');
-- Users with an active role need names for equipment joins; a safe name-only view
-- would require rewriting joins, so expose only the existing columns with RLS.
-- Suprimentos can read active profiles for assignment, including emails? email
-- must stay administrator-only, so use RPC for administrative user list.
-- Email is private to own account and admin; do not grant direct email column.
revoke select on public.profiles from authenticated;
grant select (id,full_name,role,active,created_at,updated_at,email_verified) on public.profiles to authenticated;
drop policy if exists "profiles own or administrator" on public.profiles;
create policy "profiles read permitted" on public.profiles for select to authenticated
using(id=auth.uid() or private.current_role()='admin' or (private.is_supply() and active));
drop policy if exists "admin manage profiles" on public.profiles;
create policy "admin update profiles" on public.profiles for update to authenticated
using(private.current_role()='admin' and id<>auth.uid())
with check(private.current_role()='admin' and id<>auth.uid() and (not active or email_verified));
grant update (role,active,full_name) on public.profiles to authenticated;

-- Privileged listing is filtered by caller role, not user metadata.
create function private.list_user_profiles()
returns table(id uuid,full_name text,email text,role public.app_role,active boolean,email_verified boolean,created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.current_role() is distinct from 'admin'::public.app_role then raise exception 'Acesso restrito a administradores.'; end if;
  return query select p.id,p.full_name,p.email,p.role,p.active,p.email_verified,p.created_at from public.profiles p order by p.created_at,p.id;
end;
$$;
create function public.list_user_profiles()
returns table(id uuid,full_name text,email text,role public.app_role,active boolean,email_verified boolean,created_at timestamptz)
language sql stable security invoker set search_path = ''
as $$ select * from private.list_user_profiles() $$;

-- Log all changes to access decisions, and serialize administrator changes.
revoke update on public.profiles from authenticated;
revoke update (role,active,full_name) on public.profiles from authenticated;
create function private.set_user_access(p_user_id uuid,p_role public.app_role,p_active boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare target public.profiles%rowtype;
begin
  -- Serialize decisions, so concurrent administrators cannot disable one another.
  perform pg_advisory_xact_lock(928413);
  if private.current_role() is distinct from 'admin'::public.app_role then raise exception 'Acesso restrito a administradores.'; end if;
  if p_user_id=auth.uid() then raise exception 'Não é permitido alterar o próprio acesso.'; end if;
  if p_role is null or p_active is null then raise exception 'Perfil inválido.'; end if;
  select * into target from public.profiles where id=p_user_id for update;
  if not found then raise exception 'Usuário não encontrado.'; end if;
  if p_active and not target.email_verified then raise exception 'O usuário deve confirmar o e-mail antes da liberação.'; end if;
  update public.profiles set role=p_role,active=p_active,updated_at=now() where id=p_user_id;
  insert into public.audit_log(actor_id,action,table_name,record_id,details)
  values(auth.uid(),'profile_access_changed','profiles',p_user_id,jsonb_build_object('old_role',target.role,'new_role',p_role,'old_active',target.active,'new_active',p_active));
end;
$$;
create function public.set_user_access(p_user_id uuid,p_role public.app_role,p_active boolean)
returns void language sql security invoker set search_path = ''
as $$ select private.set_user_access(p_user_id,p_role,p_active) $$;

create function public.record_equipment_movement(p_equipment_id uuid,p_to_job_id uuid,p_movement_type text,p_new_status public.equipment_status,p_notes text default null)
returns uuid language sql security invoker set search_path = ''
as $$ select private.record_equipment_movement(p_equipment_id,p_to_job_id,p_movement_type,p_new_status,p_notes) $$;
create function public.start_asset_audit(p_location text,p_notes text default null)
returns uuid language sql security invoker set search_path = ''
as $$ select private.start_asset_audit(p_location,p_notes) $$;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.current_role(),private.is_supply(),private.record_equipment_movement(uuid,uuid,text,public.equipment_status,text),private.start_asset_audit(text,text),private.list_user_profiles(),private.set_user_access(uuid,public.app_role,boolean) to authenticated;
revoke all on function public.record_equipment_movement(uuid,uuid,text,public.equipment_status,text),public.start_asset_audit(text,text),public.list_user_profiles(),public.set_user_access(uuid,public.app_role,boolean) from public,anon,authenticated;
grant execute on function public.record_equipment_movement(uuid,uuid,text,public.equipment_status,text),public.start_asset_audit(text,text),public.list_user_profiles(),public.set_user_access(uuid,public.app_role,boolean) to authenticated;
