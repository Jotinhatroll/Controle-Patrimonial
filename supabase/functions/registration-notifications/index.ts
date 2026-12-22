// No user-supplied recipient, message or API key is accepted by this endpoint.
// A one-use nonce created in private Postgres is the only valid dispatch.
const reply = (body: object, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const rpc = async (name: string, args: object) => {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) throw new Error("missing_server_configuration");
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    const code = typeof err.code === "string" && /^[A-Z0-9]+$/.test(err.code) ? err.code : "unknown";
    console.error("registration RPC failed", name, response.status, code);
    throw new Error("database_rpc_failed");
  }
  const data = await response.text();
  return data ? JSON.parse(data) : null;
};

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  let token: string;
  try {
    const raw = await req.text();
    if (raw.length > 256) return reply({ error: "invalid_request" }, 400);
    const body = JSON.parse(raw);
    token = body.token;
    if (typeof token !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token))
      return reply({ error: "invalid_request" }, 400);
  } catch {
    return reply({ error: "invalid_request" }, 400);
  }

  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  const from = Deno.env.get("RESEND_FROM")?.trim() ||
    "Controle Patrimonial <onboarding@resend.dev>";
  try {
    const claim = await rpc("claim_registration_dispatch", {
      p_token: token,
      p_configured: Boolean(apiKey),
    });
    if (!claim?.valid) return reply({ error: "unauthorized" }, 403);
    if (!apiKey) return reply({ configured: false });
    const url = "https://jotinhatroll.github.io/Controle-Patrimonial/?tab=usuarios";
    const items = Array.isArray(claim.items) ? claim.items : [];
    await Promise.all(items.map(async (item: { profile_id: string; recipient: string; is_test?: boolean }) => {
      let status = 0;
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": `patrimonio-registration/${item.profile_id}`,
          },
          body: JSON.stringify({
            from,
            to: [item.recipient],
            subject: item.is_test ? "Teste de aviso — Controle Patrimonial" : "Novo cadastro aguardando sua aprovação",
            text: item.is_test ? `Este é um teste do envio automático de avisos do Controle Patrimonial. Nenhum usuário foi criado ou aprovado neste teste. Acesse o painel: ${url}` : `Uma nova conta confirmou o e-mail e aguarda sua decisão no Controle Patrimonial. Entre como administrador para aprovar ou recusar: ${url}`,
            html: item.is_test ? `<h2>Teste de aviso por e-mail</h2><p>A integração do Controle Patrimonial está enviando este teste. Nenhum usuário foi criado ou aprovado.</p><p><a href="${url}">Acessar painel de usuários</a></p>` : `<h2>Nova solicitação de acesso</h2><p>Uma nova conta confirmou o e-mail e aguarda sua decisão.</p><p><a href="${url}">Revisar cadastro: aprovar ou recusar</a></p><p>Entre com sua conta de administrador. Nenhum acesso será liberado automaticamente.</p>`,
          }),
          signal: AbortSignal.timeout(10000),
        });
        status = response.status;
        // Do not log the provider response, recipient, key, or payload.
      } catch {
        status = 0;
      }
      await rpc("complete_registration_delivery", {
        p_token: token,
        p_profile_id: item.profile_id,
        p_status: status,
      });
    }));
    return reply({ configured: true, processed: items.length });
  } catch {
    return reply({ error: "dispatch_failed" }, 500);
  }
});
