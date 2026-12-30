-- Physical counts are separate from equipment, its movement ledger and audit history.
create table public.inventory_stock_counts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id),
  product text not null check (length(btrim(product)) > 0),
  total_quantity integer check (total_quantity >= 0),
  counted_quantity integer not null check (counted_quantity >= 0),
  unique (job_id, product)
);

alter table public.inventory_stock_counts enable row level security;
revoke all on public.inventory_stock_counts from public, anon, authenticated;
grant select on public.inventory_stock_counts to authenticated;
create policy "Read stock counts for permitted jobs"
  on public.inventory_stock_counts for select to authenticated
  using (private.can_read_work(job_id));
