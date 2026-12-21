> **Distribuição GitHub:** este documento descreve a versão completa original, incluindo referências a registros e arquivos de importação privados. Neste ZIP, esses arquivos foram omitidos. A base de demonstração contém apenas três exemplos fictícios; o código e as migrações foram mantidos.

# Roadmap de evolução — Controle de Suprimentos

Este documento atualiza a recomendação técnica para a próxima versão do sistema. A prioridade é confiabilidade operacional, rastreabilidade e integração entre as obras e o departamento de Suprimentos.

> **Importante:** este roadmap documenta o escopo recomendado. Os módulos descritos como próximos passos ainda não estão implementados nesta versão. Não considerar QR Code, conferência física ou fluxo completo de manutenção como funcionalidades prontas.

## Objetivo

Consolidar o sistema como ferramenta de gestão patrimonial e de acompanhamento de solicitações, mantendo o ALMOB como referência para estoque e requisições enquanto não houver integração autorizada por API ou exportação estruturada.

## Ordem de prioridade

### P0 — Confiabilidade da base patrimonial

- Revisar os registros importados por obra e categoria.
- Preservar cada bem como registro individual; nunca mesclar automaticamente itens por nome, marca ou número de série.
- Tratar plaquetas duplicadas como pendência de conferência, sem excluir registros.
- Criar fila de bens sem plaqueta, sem foto, sem marca ou com dados incompletos.
- Validar importações antes de gravar: pré-visualização, resumo de inclusões/alterações/duplicidades e confirmação do usuário.

**Critério de aceite:** nenhuma importação altera ou exclui silenciosamente um bem; o usuário consegue identificar todas as divergências antes de confirmar.

### P1 — Movimentações rastreáveis

Toda movimentação deve guardar:

- bem e identificador interno;
- tipo da movimentação;
- origem e destino;
- responsável pela entrega e pelo recebimento;
- data e hora;
- justificativa/observação;
- usuário que registrou a operação.

**Critério de aceite:** o histórico é imutável para usuários comuns e toda correção gera um novo registro ou trilha de auditoria.

### P2 — Conferência física por obra

Criar o módulo **Conferência de Patrimônio** com o fluxo:

1. Selecionar obra e iniciar uma sessão de conferência.
2. Carregar a relação de bens vinculados à obra.
3. Marcar cada bem como encontrado, não encontrado ou divergente.
4. Registrar observação e foto da divergência.
5. Permitir registrar um bem encontrado sem identificação, sem criar duplicidade automaticamente.
6. Encerrar a conferência e gerar relatório de divergências.

**Critério de aceite:** cada sessão mantém responsável, data, obra, itens conferidos e pendências; uma nova sessão não sobrescreve o histórico anterior.

### P3 — Manutenção com aprovação de Suprimentos

- Obra abre solicitação vinculada a um equipamento.
- Solicitação exige descrição e permite anexar fotos.
- Definir urgência: baixa, normal, alta ou urgente.
- Suprimentos analisa, aprova ou reprova com justificativa.
- Após aprovação, acompanhar execução, fornecedor, custo, nota/documento e conclusão.
- Notificar solicitante quando houver mudança de status.

**Regra de segurança:** usuários de obra não podem aprovar/reprovar solicitações nem alterar a decisão por chamada direta à API. A regra deve existir no banco (RLS/trigger), não apenas na interface.

### P4 — Identificação por QR Code e fotos

- Gerar QR Code com URL interna e identificador estável do bem.
- Ao ler, abrir a ficha patrimonial autenticada.
- Permitir foto principal e fotos de conferência/manutenção.
- Para peças metálicas ou ambientes agressivos, prever gravação ou plaqueta resistente; o QR Code não deve ser a única identificação.

### P5 — Relatórios gerenciais

- Patrimônio por obra, categoria e situação.
- Bens sem plaqueta, sem foto e com dados incompletos.
- Plaquetas duplicadas.
- Divergências das conferências físicas.
- Movimentações por período e obra.
- Manutenções por equipamento, fornecedor, custo e frequência.
- Exportação Excel/CSV e PDF com filtros aplicados.

### P6 — Implantação e governança

- Revisar papéis: administrador, Suprimentos, obra e consulta.
- Aplicar menor privilégio no Supabase (RLS em todas as tabelas novas).
- Testar usuários de cada perfil e tentativas de acesso indevido.
- Configurar backup e procedimento de restauração.
- Registrar auditoria de operações críticas.
- Testar uso simultâneo e recuperação após falhas.

## Decisões técnicas recomendadas

- Manter React + Vite + Supabase; não reescrever o sistema sem necessidade comprovada.
- Centralizar dados operacionais no Supabase; evitar que recursos críticos dependam apenas do `localStorage` do navegador.
- Criar tabelas próprias para sessões de conferência e seus itens, preservando histórico por sessão.
- Guardar fotos no Supabase Storage com políticas de acesso por perfil/obra.
- Não presumir integração com ALMOB: primeiro confirmar disponibilidade de API, credenciais e autorização; como alternativa, definir layout de importação/exportação.
- Não tratar uma solicitação aprovada como manutenção concluída: manter estados distintos para análise, aprovação, execução e conclusão.

## Plano de entrega sugerido

| Entrega | Escopo | Dependência |
|---|---|---|
| 1 | Saneamento e validação da importação | Base patrimonial revisada |
| 2 | Histórico completo de movimentações | Campos de responsáveis e auditoria |
| 3 | Conferência física por obra | Tabelas de sessões e itens + Storage |
| 4 | Fluxo completo de manutenção | RLS, anexos e estados de execução |
| 5 | QR Code e ficha móvel | Identificadores estáveis e autenticação |
| 6 | Relatórios e implantação | Dados consistentes e testes de perfil |

## Checklist antes de produção

- [ ] Confirmar que não há dados demonstrativos misturados com dados reais.
- [ ] Revisar plaquetas duplicadas e itens sem identificação.
- [ ] Confirmar política de acesso por perfil e por obra.
- [ ] Testar aprovação/reprovação por Suprimentos e bloqueio para obra.
- [ ] Testar movimentação com origem, destino e responsáveis.
- [ ] Configurar backup e testar restauração.
- [ ] Validar importação com uma cópia da base antes de importar dados oficiais.
- [ ] Homologar com pelo menos um usuário de Suprimentos e um de obra.
