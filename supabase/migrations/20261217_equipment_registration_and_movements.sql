alter table public.equipment
  add column if not exists sector text,
  add column if not exists cost_center text,
  add column if not exists responsible_profile_id uuid references public.profiles(id);

alter table public.equipment_movements
  add column if not exists movement_type text not null default 'Transferência',
  add column if not exists from_location text,
  add column if not exists to_location text;

create or replace function public.record_equipment_movement(
  p_equipment_id uuid,
  p_to_job_id uuid,
  p_movement_type text,
  p_new_status public.equipment_status,
  p_notes text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  current_job uuid;
  resulting_job uuid;
  old_location text;
  new_location text;
  expected_status public.equipment_status;
  movement_id uuid;
begin
  if not public.is_supply() then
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

grant execute on function public.record_equipment_movement(uuid, uuid, text, public.equipment_status, text) to authenticated;
