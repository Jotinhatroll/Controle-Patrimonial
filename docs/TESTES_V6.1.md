> **Distribuição GitHub:** este documento descreve a versão completa original, incluindo referências a registros e arquivos de importação privados. Neste ZIP, esses arquivos foram omitidos. A base de demonstração contém apenas três exemplos fictícios; o código e as migrações foram mantidos.

# Validação da v6.1.0

## Resultado

- `npm test`: 16 testes e subtestes passaram, 0 falhas.
- `npm run format:check`: aprovado.
- `npm run build`: aprovado, sem alerta de tamanho de chunk.
- Os 307 registros de origem e os arquivos de importação foram comparados com o ZIP original; conteúdo preservado byte a byte.
- Verificação do bundle: nenhum dos identificadores de referência da importação está presente na build; exemplos sintéticos confirmados ao abrir o site compilado.

## Verificação funcional em Chromium (modo local)

Em contexto isolado, sem gravar no banco do usuário, foram executados os seguintes fluxos:

1. Abrir dashboard e verificar 307 registros.
2. Buscar plaqueta, abrir e fechar ficha.
3. Cadastrar um bem de teste, transferir para outra localização e consultar a ficha.
4. Criar solicitação de manutenção, informar descrição e aprovar.
5. Iniciar conferência, salvar observação, marcar como encontrado, exportar CSV, encerrar e verificar bloqueio de edição.
6. Recarregar a aplicação e verificar o histórico concluído.
7. Verificar ausência de rolagem horizontal da página em viewport de 390 px.
8. Abrir o build publicado em modo de exemplos sintéticos, verificar navegação mobile e ausência de erro JavaScript.

## Validação SQL

Os testes `tests/database.test.js` aplicam o schema e as migrações em PostgreSQL local via PGlite, com funções de autenticação/papéis simulados; incluem uma reaplicação da migração v6.1.

**Não realizado:** testes contra o Supabase de produção, autenticação real, homologação por obra, Restore de backup e testes de concorrência com sessões PostgreSQL independentes. Execute o checklist de `ATUALIZACAO_V6.1.md` antes da implantação.
