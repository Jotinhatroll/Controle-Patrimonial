> **Distribuição GitHub:** este documento descreve a versão completa original, incluindo referências a registros e arquivos de importação privados. Neste ZIP, esses arquivos foram omitidos. A base de demonstração contém apenas três exemplos fictícios; o código e as migrações foram mantidos.

# Guia rápido — Conferência de Patrimônio (v6)

## Modo demonstração

1. Abra **Conferência** no menu lateral.
2. Escolha a obra/localização.
3. Inclua uma observação opcional e clique em **Iniciar conferência**.
4. Para cada bem, marque **Encontrado**, **Divergente** ou **Não encontrado**.
5. Registre uma observação quando houver divergência.
6. Use **Exportar relatório CSV** para abrir o resultado no Excel.
7. Encerre a conferência quando terminar. Sessões anteriores continuam disponíveis no histórico do navegador.

Os dados do modo demonstração ficam no `localStorage` do navegador e não são compartilhados entre computadores.

## Supabase

Antes de abrir o módulo com Supabase configurado:

1. Faça backup do banco de dados.
2. Execute `supabase/migrations/20261221_asset_audits.sql` no SQL Editor.
3. Verifique se o usuário possui registro ativo em `public.profiles`.
4. Faça um teste de abertura, atualização e encerramento com usuários de teste.

A migração cria `asset_audits` e `asset_audit_items`, com políticas RLS. Cada usuário pode consultar suas próprias sessões; usuários de Suprimentos/Admin podem consultar todas. A política de acesso por obra ainda precisa de uma tabela de vínculo entre perfis e obras antes da implantação ampla.

## Limites conhecidos desta entrega

- A conferência inclui bens individuais que possuem registro de equipamento; linhas de planilha agrupadas por quantidade são excluídas para evitar conferir uma quantidade como se fosse um bem individual.
- O QR Code e a captura de fotos ainda não fazem parte desta entrega.
- A exportação é CSV; PDF fica para uma etapa posterior.
- Faça a conferência piloto em uma obra e valide os dados antes de adotar o processo oficialmente.
