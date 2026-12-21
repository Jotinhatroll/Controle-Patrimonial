> **Distribuição GitHub:** este documento descreve a versão completa original, incluindo referências a registros e arquivos de importação privados. Neste ZIP, esses arquivos foram omitidos. A base de demonstração contém apenas três exemplos fictícios; o código e as migrações foram mantidos.

# Controle Patrimonial — v6.1.0

## Melhorias implementadas
- Dados do Supabase isolados dos dados locais, com carregamento explícito, erro persistente e nova tentativa. Sessões de usuários distintos têm estados independentes.
- Consultas paginadas para evitar truncamento de listas de patrimônio, movimentações, solicitações e conferências.
- Fila de manutenção com criação de solicitação, descrição e urgência; aprovação/reprovação para Suprimentos e Administrador, inclusive solicitações em análise.
- Cadastro e edição com validação; filtros combinados por situação, localização, marca ausente e pendências; exportação CSV com ID interno e neutralização de fórmulas.
- Conferência criada em transação no banco, com fotografia dos bens individuais, progresso, observação salva explicitamente e relatório com metadados. Bens baixados e linhas agrupadas não participam.
- Movimentações protegidas contra alterações diretas de localização/status; motivo obrigatório na baixa; trilha gerada pela RPC.
- Controle de perfis na interface e reforço de RLS e privilégios de coluna; apenas administrador gerencia perfis.
- A base original de 307 registros permanece nos arquivos importados. A build pública contém somente três exemplos sintéticos, não a planilha importada.
- Componentes de tabelas, dashboard e conferência extraídos; funções de domínio testáveis, código formatado e bundle dividido por dependências.
- Testes automatizados de domínio e simulação PostgreSQL com PGlite; CI testa antes de publicar.
- Configuração do GitHub Pages acompanha o nome real do repositório; variáveis públicas configuráveis no GitHub Actions.

## Antes de atualizar
Faça backup e teste em uma cópia do Supabase. Aplique a nova migração **depois** das migrações anteriores:
`supabase/migrations/20261221_v6_1_reliability.sql`.

## Limitações
Ainda não há vínculo de acesso por obra (perfis ativos podem consultar o catálogo conforme a política original), upload para Supabase Storage, integração ALMOB, QR Code, execução/conclusão completa de manutenção, nem gestão de usuários pela interface. A migração foi validada em PostgreSQL local simulado, não no banco de produção.
