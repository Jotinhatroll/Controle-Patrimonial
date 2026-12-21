> **Distribuição GitHub:** este documento descreve a versão completa original, incluindo referências a registros e arquivos de importação privados. Neste ZIP, esses arquivos foram omitidos. A base de demonstração contém apenas três exemplos fictícios; o código e as migrações foram mantidos.

# Correção do 404 no GitHub Pages

O repositório informado pelo terminal é `Controle-Patrimonial`, mas a configuração anterior apontava o Vite para `/Controle-Suprimentos/`. Isso faz o navegador procurar os arquivos no caminho errado quando o site é publicado.

## Correções nesta versão
- `vite.config.js`: usa `/` no Codespaces e `/Controle-Patrimonial/` no GitHub Actions.
- `index.html`: mantém `/src/main.jsx` como entrada do Vite, que será processada no build.
- O workflow publica a pasta `dist` gerada pelo Vite.

## Aplicar no Codespaces
1. Substitua os arquivos do projeto pelos arquivos desta versão, preservando seu `.env` e demais segredos locais.
2. Confirme que `src/main.jsx`, `src/App.jsx` e `src/style.css` existem.
3. Execute `npm ci`.
4. Execute `npm run build`.
5. Se o build passar, execute:
   ```bash
   git add index.html vite.config.js docs/CORRECAO_GITHUB_PAGES_404.md
   git commit -m "Corrige caminho do GitHub Pages"
   git push origin main
   ```
6. No GitHub, abra Settings > Pages e selecione GitHub Actions como Source.
7. Em Actions, confirme que `Deploy to GitHub Pages` terminou com sucesso.

## Importante
Não copie `node_modules` nem publique a pasta `src` diretamente como site estático. O GitHub Actions deve executar `npm ci`, `npm run build` e publicar `dist`.
