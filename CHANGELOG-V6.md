> **Distribuição GitHub:** este documento descreve a versão completa original, incluindo referências a registros e arquivos de importação privados. Neste ZIP, esses arquivos foram omitidos. A base de demonstração contém apenas três exemplos fictícios; o código e as migrações foram mantidos.

# Controle de Suprimentos — v6.0 (primeira entrega operacional)

## Implementado nesta versão

- Novo módulo **Conferência de Patrimônio** no menu.
- Abertura de conferência por obra/localização.
- Criação de uma lista de bens individuais da localização selecionada.
- Marcação de cada item como Encontrado, Divergente, Não encontrado ou Pendente.
- Campo de observação por item.
- Indicadores de andamento da conferência.
- Encerramento da sessão sem apagar o histórico.
- Exportação do resultado da conferência em CSV compatível com Excel.
- Persistência local no modo demonstração.
- Integração do módulo com tabelas Supabase por meio de migração SQL e políticas RLS.

## Ainda não implementado

- Leitura/geração de QR Code pela câmera.
- Upload de fotos para Supabase Storage.
- Fluxo completo de execução de manutenção, fornecedor, custo e conclusão.
- Campos de entrega/recebimento com assinatura nas movimentações.
- Relatórios PDF e notificações externas.
- Associação de usuários de obra às obras por tabela de vínculo. A política inicial de conferência permite ao usuário consultar suas próprias sessões e Suprimentos/Admin consultar todas.

## Antes de usar com Supabase

1. Faça backup do banco.
2. Execute `supabase/migrations/20261221_asset_audits.sql` no SQL Editor.
3. Confirme que cada usuário autenticado possui perfil ativo em `public.profiles`.
4. Teste com uma conta de Suprimentos e outra de obra.
5. Não use o modo demonstração como base oficial: ele salva no navegador local.
