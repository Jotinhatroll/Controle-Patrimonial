import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";

test("o aplicativo completo renderiza a visão geral no modo demonstração", async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), "patrimonio-render-"));
  const storage = new Map();
  const localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  globalThis.localStorage = localStorage;
  globalThis.window = { location: { search: "" }, localStorage };
  process.env.VITE_SUPABASE_URL = "";
  process.env.VITE_SUPABASE_ANON_KEY = "";
  let server;
  try {
    server = await createServer({
      mode: "test",
      optimizeDeps: { noDiscovery: true, include: [] },
      cacheDir,
      server: { middlewareMode: true },
      appType: "custom",
    });
    const supabase = await server.ssrLoadModule("/src/supabase.js");
    assert.equal(supabase.hasSupabase, false);
    const { default: App } = await server.ssrLoadModule("/src/App.jsx");
    const html = renderToString(React.createElement(App));
    assert.match(html, /Cadastros gerais/);
    assert.match(html, /Manutenções/);
  } finally {
    if (server) await server.close();
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("a ficha oferece galeria e câmera somente a perfis gestores", async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), "patrimonio-photo-"));
  let server;
  try {
    server = await createServer({
      mode: "test",
      optimizeDeps: { noDiscovery: true, include: [] },
      cacheDir,
      server: { middlewareMode: true },
      appType: "custom",
    });
    const { default: AssetPhoto } = await server.ssrLoadModule(
      "/src/components/AssetPhoto.jsx",
    );
    const props = {
      client: {},
      asset: {
        id: "00000000-0000-0000-0000-000000000001",
        nome: "Equipamento de teste",
      },
      busy: false,
      runAction: () => {},
    };
    const manager = renderToString(
      React.createElement(AssetPhoto, { ...props, canEdit: true }),
    );
    assert.match(manager, /Adicionar foto/);
    assert.match(manager, /Tirar foto/);
    assert.match(manager, /capture="environment"/);
    const reader = renderToString(
      React.createElement(AssetPhoto, { ...props, canEdit: false }),
    );
    assert.match(reader, /Foto do patrimônio/);
    assert.doesNotMatch(reader, /Adicionar foto|Tirar foto|type="file"/);
  } finally {
    if (server) await server.close();
    rmSync(cacheDir, { recursive: true, force: true });
  }
});
