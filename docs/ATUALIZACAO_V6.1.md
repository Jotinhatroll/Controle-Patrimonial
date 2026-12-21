> **Distribuição GitHub:** este documento descreve a versão completa original, incluindo referências a registros e arquivos de importação privados. Neste ZIP, esses arquivos foram omitidos. A base de demonstração contém apenas três exemplos fictícios; o código e as migrações foram mantidos.

# Guia de atualização — v6.1.0

## 1. Executar em ambiente local

Recomendado Node.js 22 ou superior (Node 24 se disponível).

```bash
npm ci
npm test
npm run dev
```

Abra o endereço do Vite. Sem credenciais, o desenvolvimento usa os registros entregues na base original. O navegador salva as alterações em localStorage. Ao configurar Supabase, os dados locais não são transferidos automaticamente. A build sem Supabase usa exemplos sintéticos, para não levar o inventário ao JavaScript publicado.

## 2. Banco Supabase

Faça backup/exportação e teste em um projeto separado; não execute a carga inicial de importação novamente em um banco existente.

- Banco novo: execute `supabase/schema.sql` uma vez.
- Banco novo ou existente: confirme que as migrações abaixo já foram executadas, nesta ordem:
  1. `20261217_equipment_registration_and_movements.sql`
  2. `20261221_equipment_details.sql`
  3. `20261221_asset_audits.sql`
  4. **`20261221_v6_1_reliability.sql`** (nova)
- A migração nova é transacional e não exclui os cadastros. Ela altera a API de gravação: conferências começam pela RPC `start_asset_audit`, localização e situação mudam pela RPC `record_equipment_movement`.
- As versões frontend e banco precisam ser atualizadas em conjunto: a v6.0 não consegue iniciar conferência pela API após a nova migração.
- O primeiro administrador deve ter perfil ativo em `public.profiles`. Não use a interface para cadastrar usuários (ainda não implementado).
- Revise permissões personalizadas e integrações antes de aplicar: inserção direta de movimentações, atualização direta do status/local e edição de uma conferência concluída agora são impedidas para clientes autenticados.
- Não há isolamento por obra nesta versão. Se isso for necessário, não libere o sistema para todos os usuários até implementar vínculo de obra e revisar RLS.

## 3. Publicação

Use as variáveis públicas de Actions `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`; nunca use service_role ou chave secreta. Execute o build e publique somente a pasta `dist`. Não publique o ZIP ou o código-fonte em repositório público com dados reais: os arquivos de importação continuam incluídos.

## 4. Checklist de homologação

- [ ] Login sem perfil e perfil inativo bloqueados.
- [ ] Consulta não consegue criar ou alterar bens, nem iniciar conferências.
- [ ] Obra consegue solicitar manutenção, mas não consegue aprovar nem forjar aprovações.
- [ ] Suprimentos consegue transferir, emprestar e devolver bens; baixa exige motivo.
- [ ] Histórico de movimentação corresponde ao local e status atuais.
- [ ] Conferência contém bens individuais ativos; não contém linhas agrupadas.
- [ ] Observações são salvas antes de encerrar; após encerramento, os registros não podem ser alterados.
- [ ] Recarregar a página recupera os dados esperados; testar em dois navegadores.
- [ ] CSV contém IDs internos, observações e resultados.
- [ ] Testar simultaneidade de dois usuários, RLS com os perfis reais e recuperação por backup.
