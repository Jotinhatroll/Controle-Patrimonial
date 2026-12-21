-- Execute após a migração v6.1 para permitir editar a alocação original da compra.
-- A política RLS existente continua restringindo atualizações a Admin/Suprimentos.
grant update (purchase_location) on public.equipment to authenticated;
