-- Separa os dados do produto das observações. Execute antes de publicar o site.
begin;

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

commit;
