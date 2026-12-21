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
using (created_by = auth.uid() or public.is_supply());
create policy "create own audit" on public.asset_audits for insert to authenticated
with check (created_by = auth.uid());
create policy "update own audit or supply" on public.asset_audits for update to authenticated
using (created_by = auth.uid() or public.is_supply())
with check (created_by = auth.uid() or public.is_supply());

create policy "read items from own audit or supply" on public.asset_audit_items for select to authenticated
using (exists (select 1 from public.asset_audits a where a.id = audit_id and (a.created_by = auth.uid() or public.is_supply())));
create policy "insert items into own audit or supply" on public.asset_audit_items for insert to authenticated
with check (exists (select 1 from public.asset_audits a where a.id = audit_id and (a.created_by = auth.uid() or public.is_supply())));
create policy "update items from own audit or supply" on public.asset_audit_items for update to authenticated
using (exists (select 1 from public.asset_audits a where a.id = audit_id and (a.created_by = auth.uid() or public.is_supply())))
with check (exists (select 1 from public.asset_audits a where a.id = audit_id and (a.created_by = auth.uid() or public.is_supply())));

-- O histórico de itens não deve ser apagado pela interface; exclusões não recebem policy.


-- Impede alteração de uma sessão concluída, inclusive por chamadas diretas à API.
create or replace function public.guard_asset_audit_changes()
returns trigger language plpgsql security definer set search_path = public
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
for each row execute function public.guard_asset_audit_changes();
drop trigger if exists asset_audit_item_lock_closed on public.asset_audit_items;
create trigger asset_audit_item_lock_closed before insert or update on public.asset_audit_items
for each row execute function public.guard_asset_audit_changes();
