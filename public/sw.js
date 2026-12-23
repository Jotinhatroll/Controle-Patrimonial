// Network-only service worker: no Cache Storage, no offline business data.
// Only document navigation within this application's scope is handled.
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;

  const scope = new URL(self.registration.scope);
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  event.respondWith(
    fetch(request).catch(() => new Response(
      '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sem conexão</title></head><body style="font:16px system-ui,sans-serif;margin:0;padding:2rem;background:#f1f5f9;color:#19324f"><main style="max-width:32rem;margin:4rem auto"><h1>Sem conexão</h1><p>Conecte-se à internet para acessar o Controle Patrimonial com segurança.</p><p>Os dados e as movimentações não são armazenados para uso offline.</p><button style="padding:.7rem 1rem;font:inherit;background:#315783;color:white;border:0;border-radius:.5rem" onclick="location.reload()">Tentar novamente</button></main></body></html>',
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
    ))
  );
});
