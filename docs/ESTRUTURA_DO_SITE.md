# Estrutura do Controle Patrimonial — Suprimentos

## Arquitetura

- **GitHub Pages:** hospeda a aplicação web estática, compilada pelo Vite.
- **React:** interface, formulários, filtros, painéis e gestão de usuários.
- **Supabase Auth:** cadastro, login, confirmação de e-mail, recuperação de senha e sessões.
- **Supabase PostgreSQL:** patrimônios, obras, perfis, movimentações, manutenções e auditorias. Políticas RLS e funções de banco controlam o acesso.
- **Supabase Edge Function + Resend:** envio de avisos ao administrador inicial ativo e verificado, após confirmação de e-mail de novos cadastros pendentes.

## Organização do código

```text
Controle-Patrimonial/
├── .github/workflows/deploy.yml  # Testes, build e publicação
├── .env.example                 # Modelo de configuração pública
├── index.html                   # Página de entrada
├── package.json                 # Dependências e comandos
├── package-lock.json            # Versões fixadas
├── vite.config.js               # Compilação e caminho do Pages
├── public/                      # Recursos estáticos
├── src/
│   ├── main.jsx                 # Entrada React
│   ├── App.jsx                  # Navegação e regras da interface
│   ├── style.css                # Estilos
│   ├── supabase.js              # Cliente de acesso ao banco
│   ├── components/
│   │   ├── AuthScreen.jsx       # Autenticação
│   │   ├── UserManagement.jsx    # Aprovação e exclusão de contas
│   │   ├── OverviewDashboard.jsx # Indicadores
│   │   ├── InventoryTables.jsx   # Inventário
│   │   ├── AuditItem.jsx         # Conferência patrimonial
│   │   └── AssetAnalysis.jsx     # Análise de bens
│   ├── lib/                     # Regras de domínio e dados
│   └── data/demo_public.json     # Exemplos sintéticos, não operacionais
├── supabase/
│   ├── bootstrap_secure.sql      # Esquema inicial seguro
│   ├── schema.sql               # Esquema histórico de referência
│   ├── migrations/              # Histórico de atualizações SQL
│   └── functions/
│       ├── registration-notifications/index.ts  # Envio automático
│       └── manual-registration-notice/index.ts  # Envio manual independente
├── tests/                       # Testes automatizados
├── docs/                        # Guias e documentação
└── README.md                    # Instruções de execução
```

## Banco de dados e perfis

| Tabela pública | Finalidade |
| --- | --- |
| profiles | Perfis, papéis e situação do acesso |
| jobs | Obras e locais |
| equipment | Cadastro e localização dos bens |
| equipment_movements | Histórico de movimentações |
| maintenance_requests | Solicitações de manutenção |
| maintenance_records | Registros de manutenção |
| asset_audits / asset_audit_items | Conferências e itens conferidos |
| audit_log | Histórico de ações auditadas |

O esquema privado contém a reserva do administrador inicial e a infraestrutura de avisos. Não é acessível diretamente por usuários da aplicação.

| Perfil | Finalidade |
| --- | --- |
| Administrador | Gerenciar usuários, patrimônio e decisões de manutenção |
| Suprimentos | Cadastrar equipamentos, movimentar bens e aprovar manutenções |
| Obra Praça | Consultar bens da Praça e solicitar manutenção ou transferência |
| Obra Marista | Consultar bens da Marista e solicitar manutenção ou transferência |
| Consulta | Leitura das informações permitidas |

O cadastro não libera acesso automaticamente. O usuário confirma o e-mail e aguarda aprovação. O aviso contém um link para a área de usuários; o administrador precisa autenticar-se para decidir. É possível bloquear ou excluir outras contas; a exclusão preserva o perfil histórico inativo e sem e-mail para integridade referencial.

## Executar e manter

Com Node.js 22, na raiz do projeto:

```bash
npm ci
npm test
npm run dev
npm run build
```

O GitHub Pages deve usar a fonte **GitHub Actions**, não a publicação direta dos arquivos React. Alterações devem preservar as pastas e passar nos testes antes de serem publicadas. A pasta `dist` resultante não precisa ser versionada.

## Banco existente: não reinstalar

O pacote é uma cópia do código e da estrutura de banco, não um backup dos registros operacionais, contas de autenticação ou segredos. Não contém os 307 patrimônios reais armazenados no banco online. Não recrie o esquema, importe dados duplicados ou execute novamente migrações aplicadas. Faça backup privado antes de qualquer alteração de banco.

Para uma instalação **nova, vazia e separada**, execute `bootstrap_secure.sql` uma vez e, em seguida, estas migrações em ordem:

1. `20261222_user_deletion.sql`
2. `20261222_user_review_notifications.sql`
3. `20261222_user_review_resend.sql`
4. `20261222_user_review_test_email.sql`
5. `20261222_manual_registration_notice.sql`
6. `20261222_work_role_enum.sql` (confirme a transação antes da próxima)
7. `20261222_work_permissions_transfers.sql`

O bootstrap já incorpora as atualizações anteriores; não reaplique o esquema histórico ou as migrações anteriores sobre ele. Reserve o e-mail do administrador inicial, de forma privada, antes do cadastro e confirmação (exemplo genérico abaixo; substitua pelo endereço autorizado):

```sql
insert into private.bootstrap_admin(email) values ('admin@example.com');
```

Configure as variáveis públicas do Supabase no ambiente e no GitHub Actions, revise o endereço do projeto e do site nas funções, cliente, agendamento e configurações de autenticação para a instalação nova. Nunca coloque uma chave service_role, senha, token de autenticação ou chave Resend no código público. A chave publicável do Supabase não substitui as políticas de acesso.

## Avisos por e-mail

- Publique a Edge Function `registration-notifications` com `verify_jwt=false`, mantendo a validação servidor a servidor do nonce de uso único, gerado no banco. Não desative essa validação.
- Configure `RESEND_API_KEY` em Edge Functions → Secrets. Use `RESEND_FROM` apenas com um remetente autorizado; sem ele, o remetente de teste Resend envia somente para o endereço da conta Resend.
- A confirmação de e-mail dos novos usuários depende da configuração separada do Supabase Auth. Para confirmação de endereços externos, pode ser necessário configurar SMTP personalizado e um domínio verificado.
- Não inclua links que aprovem ou recusem automaticamente sem autenticação.
- Para testar o envio, o operador autorizado do banco pode executar `select private.request_registration_email_test();`. Não é preciso cadastrar um usuário fictício. O teste tem intervalo mínimo de dois minutos e não altera a fila de cadastros reais.
- A aceitação HTTP 200 pelo provedor não garante entrega na caixa de entrada. Confirme recebimento e verifique os registros de envio.

## Proteção dos dados

Mantenha dados reais e backups em armazenamento privado aprovado pela empresa. Revise as políticas RLS e permissões ao introduzir novas tabelas. Não exponha planilhas, senhas ou segredos no GitHub. Os perfis Obra Praça e Obra Marista são isolados por políticas de banco e só consultam seus patrimônios e próprios pedidos. As sugestões de análise patrimonial são indicadores gerenciais e não substituem uma decisão humana.

### SMTP temporário para homologação

Os avisos administrativos do Resend são independentes das confirmações de cadastro. Para testar com uma conta Gmail dedicada, configure o SMTP personalizado em Authentication → Emails → SMTP Settings: host `smtp.gmail.com`, porta 587, nome do remetente Controle Patrimonial, e-mail e usuário iguais à conta autorizada. Ative a verificação em duas etapas e gere uma senha de aplicativo exclusiva. Salve a senha diretamente nas configurações privadas do Supabase, nunca no repositório. O administrador continua com o login e o endereço de aviso originais. Valide o recebimento da confirmação e do aviso, a aprovação e a impossibilidade de acessar os dados antes da aprovação. Para uso corporativo definitivo, prefira o provedor autorizado pelo TI e um remetente dedicado em domínio verificado.


### Envio manual de avisos

Na lista Usuários, o administrador pode clicar em **Enviar aviso** para um cadastro com e-mail confirmado e ainda pendente. O envio é dirigido ao mesmo administrador inicial autorizado; não confunde confirmação do Gmail com aviso administrativo, não libera acesso e não modifica a fila, registros ou agendamento automático. O limite independente é de dez solicitações manuais em 24 horas e intervalo de dois minutos por cadastro. As solicitações e os resultados do provedor são auditados. A confirmação de aceitação pelo Resend não garante entrega na caixa de entrada. Publique a função `manual-registration-notice` com verificação própria do nonce de uso único (`verify_jwt=false`); ela usa as mesmas variáveis privadas RESEND_API_KEY e RESEND_FROM. O cliente não pode selecionar destinatário, conteúdo nem chave de envio.


### Permissões por obra e transferências

Os perfis `obra_praca` e `obra_marista` correspondem aos códigos únicos PRACA e MARISTA em jobs. Não altere esses códigos; em instalações vazias cadastre as duas obras com esses códigos antes de atribuir acesso. O antigo perfil genérico obra não autoriza acesso e precisa de atribuição específica. Administrador e Suprimentos mantêm acesso global, Consulta mantém leitura geral. Para usuários de obra, o menu restringe-se a Patrimônio, Manutenções e Transferências. Não podem editar bens, iniciar conferências, movimentar diretamente ou aprovar pedidos.

Cada obra pode solicitar a transferência de um bem individual ativo da própria obra para a outra, informando motivo. Bens baixados, agrupados ou em manutenção são excluídos. Uma solicitação pendente por bem é permitida. A decisão de Suprimentos/Administrador é transacional: a aprovação valida novamente a origem e situação, grava movimentação e altera localização; a recusa não altera o bem. As solicitações e decisões ficam auditadas. Se o bem mudou desde a solicitação, recuse-a e faça uma nova.
