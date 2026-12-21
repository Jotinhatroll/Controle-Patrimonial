> **Distribuição GitHub:** este documento descreve a versão completa original, incluindo referências a registros e arquivos de importação privados. Neste ZIP, esses arquivos foram omitidos. A base de demonstração contém apenas três exemplos fictícios; o código e as migrações foram mantidos.

# Solução do erro 404 em `main.jsx`

O erro `Failed to load resource: the server responded with a status of 404` apontando para `main.jsx` significa que o navegador tentou carregar o arquivo de entrada do React e o servidor não o encontrou. Isso normalmente acontece quando o projeto é aberto como arquivos estáticos (por exemplo, com Live Server) em vez de ser iniciado pelo Vite, ou quando o GitHub Pages publica a pasta errada.

## Rodar localmente no VS Code

1. Extraia o ZIP e abra a pasta `Controle-Suprimentos-v6.0.1` no VS Code.
2. Abra o terminal nessa pasta (a mesma que contém `package.json`).
3. Execute `npm install`.
4. Execute `npm run dev`.
5. Abra o endereço local informado pelo Vite (normalmente `http://localhost:5173/`).

**Não use a extensão Live Server** para abrir `index.html`. O projeto usa React e JSX, que precisam ser processados pelo Vite.

## Publicar no GitHub Pages

1. Envie o conteúdo do projeto para a branch `main` do repositório `Controle-Suprimentos`.
2. No GitHub, abra **Settings > Pages**.
3. Em **Build and deployment**, selecione **GitHub Actions** como fonte.
4. Abra a aba **Actions** e confira se o workflow **Deploy to GitHub Pages** terminou com sucesso.
5. A publicação deve usar a pasta `dist`, gerada por `npm run build`.

Se o nome do repositório for diferente de `Controle-Suprimentos`, ajuste o caminho em `vite.config.js` no trecho de produção para `/<NOME-DO-REPOSITORIO>/`.

## Se continuar aparecendo 404

- Confira se o terminal está na pasta que contém `package.json`.
- Confirme que `npm run dev` está ativo e use exatamente o endereço exibido no terminal.
- No GitHub Actions, abra o log da etapa **Build** e depois a etapa de deploy.
- Faça uma atualização forçada do navegador (Ctrl + F5).
