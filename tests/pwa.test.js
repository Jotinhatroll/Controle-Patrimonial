import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url));

test("manifest has relative scope and valid Android/iPhone PNG icons", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest"));
  assert.equal(manifest.id, "./");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  for (const icon of [...manifest.icons, {src: "icons/apple-touch-icon.png", sizes: "180x180"}]) {
    const png = read("public/" + icon.src);
    const [width, height] = icon.sizes.split("x").map(Number);
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
  }
  assert.match(read("index.html").toString(), /%BASE_URL%manifest\.webmanifest/);
});

function worker(fetch) {
  const listeners = {};
  runInNewContext(read("public/sw.js").toString(), {
    self: {
      registration: { scope: "https://example.com/Controle-Patrimonial/" },
      addEventListener: (type, fn) => { listeners[type] = fn; },
    },
    fetch, URL, Response,
  });
  return (request) => {
    let response;
    listeners.fetch({request, respondWith: (value) => { response = value; }});
    return response;
  };
}

test("worker forwards online navigation, never intercepts API, POST or neighboring projects", async () => {
  const reply = new Response("online");
  const dispatch = worker(async () => reply);
  const req = { url: "https://example.com/Controle-Patrimonial/?redirect=1", method: "GET", mode: "navigate" };
  assert.equal(await dispatch(req), reply);
  for (const patch of [
    {method: "POST"},
    {mode: "cors"},
    {url: "https://supabase.example.com/rest/v1/assets"},
    {url: "https://example.com/Finance-Control/"},
  ]) assert.equal(dispatch({...req, ...patch}), undefined);
});

test("offline fallback is generic and not cacheable", async () => {
  const dispatch = worker(async () => { throw new Error("offline"); });
  const response = await dispatch({url: "https://example.com/Controle-Patrimonial/", method: "GET", mode:"navigate"});
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(await response.text(), /Sem conexão/);
});
