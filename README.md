# Controle Patrimonial — v6.1.0 (distribuição para GitHub)

Projeto completo em React + Vite + Supabase, com a mesma interface e funcionalidades da v6.1.0. Esta distribuição contém código-fonte, migrações, testes, workflow e uma base de demonstração sintética, mas **não** contém as planilhas e os dados patrimoniais reais do pacote privado original.

## Executar
Node.js 22 ou superior:
```bash
npm ci
npm test
npm run dev -- --host 0.0.0.0
```

## Publicar no GitHub Pages
1. Preserve a estrutura de diretórios: `src/main.jsx`, `src/components/`, `public/`, `tests/`, `supabase/` e `.github/workflows/deploy.yml` devem estar na raiz correta do repositório.
2. Em Settings → Pages, configure Source como GitHub Actions.
3. O workflow compila, testa e publica a pasta `dist` quando houver commit em main. Também pode ser executado manualmente na aba Actions.

### Usando Codespaces para transferir sem perder pastas
Carregue somente o ZIP desta distribuição para a raiz do Codespaces. No terminal, a partir da raiz do repositório:
```bash
mkdir -p /tmp/controle-v61
unzip -o Controle-Patrimonial-Estrutura-Completa.zip -d /tmp/controle-v61
cp -a /tmp/controle-v61/Controle-Patrimonial/. .
npm ci
npm test
npm run build
```
Confira o git status antes de fazer commit. Não adicione o ZIP, node_modules, dist, credenciais ou arquivos de importação reais. Se os arquivos reais já foram versionados, tornar o repositório privado e remover os dados dos commits anteriores são ações distintas; trate isso com o responsável pelos dados.

## Supabase
O modo local e o site sem configuração do banco usam apenas três exemplos sintéticos. Para utilização multiusuário:
1. Faça backup e homologue em um banco de testes.
2. Configure o schema e as migrações conforme docs/ATUALIZACAO_V6.1.md.
3. Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` publicável em Settings → Secrets and variables → Actions → Variables. Use a chave pública, nunca service_role.
4. Faça a importação **privadamente**, com os arquivos do pacote original e autorização da empresa. Não reimporte os dados se já existirem.

Esta versão não possui vínculo de acesso por obra, integração ALMOB ou fluxo completo de execução de manutenção. O banco real precisa ser homologado.

## Análise patrimonial
Use o menu **Análise patrimonial** para preencher data, valor, vida útil e alocação de compra, registrar manutenções realizadas e acompanhar custo, depreciação mensal, valor atual e score. A análise utiliza somente os bens individuais cadastrados; dados da planilha de referência não foram incluídos.

Em Supabase, execute também a migração `supabase/migrations/20261221_v6_2_analysis_purchase_location.sql` após a migração de confiabilidade v6.1. Sem Supabase, os registros permanecem no navegador. A recomendação de substituir/manter é um indicador gerencial, não uma aprovação automática de manutenção.

## Segurança e perfis
A produção exige autenticação no Supabase, sem fallback para modo demonstração. Instalações novas podem usar `supabase/bootstrap_secure.sql` (uma única vez em banco vazio; não execute em paralelo com schema/migrações anteriores). Não inclui usuários reais ou dados importados. O administrador inicial é reservado no esquema privado e somente assume acesso após confirmar seu e-mail no Auth. Novos usuários são criados com perfil de consulta inativo. Um administrador libera, altera ou bloqueia o acesso pelo menu Usuários; as alterações são registradas em auditoria. Configure a URL do site e os redirecionamentos autorizados em Authentication > URL Configuration para confirmação e recuperação de senha. Nunca publique chaves secretas, senhas, dados reais ou e-mails de bootstrap.

### Exclusão de usuários
Após o bootstrap seguro, aplique a migração `supabase/migrations/20261222_user_deletion.sql`. Administradores podem excluir outras contas mediante confirmação. A conta de autenticação e suas sessões são removidas; o perfil histórico permanece inativo, sem e-mail, para manter referências de equipamentos, movimentações, manutenção e auditoria. Não é permitido excluir a própria conta, reativar perfis excluídos ou apagar automaticamente arquivos de propriedade do usuário. O mesmo e-mail poderá solicitar novo acesso, sujeito à aprovação.

### Avisos de novos cadastros
Após a migração de exclusão, aplique `20261222_user_review_notifications.sql` e `20261222_user_review_resend.sql` e publique a Edge Function `registration-notifications` com a verificação própria de nonce (verify_jwt=false). O banco enfileira um aviso após a primeira confirmação do e-mail de uma conta pendente. Configure **Edge Functions → Secrets** com `RESEND_API_KEY` (chave de envio Resend), apenas no servidor. Opcionalmente configure `RESEND_FROM` com remetente de domínio autorizado. Sem remetente próprio usa o remetente de testes, que só entrega ao e-mail da própria conta Resend. O destinatário é o administrador inicial ativo e verificado. A fila usa um nonce de uso único e validade curta, nunca chaves secretas. O agendamento processa novos pedidos e registra a aceitação pelo provedor. O link abre a página Usuários e exige login; decisões são auditadas.

Após a migração Resend, aplique também `20261222_user_review_test_email.sql` para habilitar o teste operacional restrito ao operador do banco. O teste não cria usuário fictício nem altera a fila real. Para a estrutura completa, ordem de instalação em banco vazio, limitações de e-mail e manutenção, consulte [docs/ESTRUTURA_DO_SITE.md](docs/ESTRUTURA_DO_SITE.md).

### Avisos manuais (independentes do automático)
Após as migrações anteriores, aplique `20261222_manual_registration_notice.sql` e publique a Edge Function `manual-registration-notice` (verificação de nonce próprio, verify_jwt=false). Em Usuários → **Enviar aviso**, um administrador solicita um aviso sobre um cadastro confirmado e pendente. Envio manual e fila automática são independentes. Veja o guia de estrutura para os limites e a auditoria.

### Obras e transferências
Aplique `20261222_work_role_enum.sql` em uma transação separada, depois `20261222_work_permissions_transfers.sql`. Em Usuários, selecione Obra Praça ou Obra Marista. A obra consulta apenas os próprios bens, solicita manutenção e solicita transferências para a outra obra. Suprimentos ou Administrador aprova ou recusa; apenas a aprovação efetiva a movimentação. O guia de estrutura detalha as regras.

## Instalar no celular (PWA)

Acesse o site publicado em HTTPS: https://jotinhatroll.github.io/Controle-Patrimonial/

- **Android (Chrome):** abra o menu ⋮ e escolha **Instalar app** ou **Adicionar à tela inicial**.
- **iPhone (Safari):** toque em **Compartilhar**, depois **Adicionar à Tela de Início**; mantenha a opção de abrir como app da web, quando disponível.
- Abra pelo novo ícone Patrimônio e entre com a sua conta normal. A instalação não cria outro banco, nem depende da Play Store.

O aplicativo usa a mesma versão publicada e o mesmo Supabase. Precisa de internet para acessar e movimentar os patrimônios. O service worker não guarda dados, respostas da API ou sessões no Cache Storage; se a conexão falhar, apresenta apenas uma tela informativa. Nenhuma migração é necessária para esta atualização.
