// Independent manual notice; the automatic worker and its queue are untouched.
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), {
  status, headers: {"Content-Type": "application/json", "Cache-Control": "no-store"},
});
async function rpc(name: string, args: object) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("missing_server_configuration");
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST", headers: {apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json"},
    body: JSON.stringify(args), signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error("database_rpc_failed");
  const data = await res.text();
  return data ? JSON.parse(data) : null;
}
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply({error: "method_not_allowed"}, 405);
  let token: string;
  try {
    const raw = await req.text();
    if (raw.length > 256) return reply({error: "invalid_request"}, 400);
    token = JSON.parse(raw).token;
    if (typeof token !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) return reply({error: "invalid_request"}, 400);
  } catch { return reply({error: "invalid_request"}, 400); }
  try {
    const claim = await rpc("claim_manual_registration_notice", {p_token: token});
    if (!claim?.valid) return reply({error: "unauthorized"}, 403);
    const key = Deno.env.get("RESEND_API_KEY")?.trim();
    const from = Deno.env.get("RESEND_FROM")?.trim() || "Controle Patrimonial <onboarding@resend.dev>";
    const url = "https://jotinhatroll.github.io/Controle-Patrimonial/?tab=usuarios";
    let status = 0;
    if (key) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `patrimonio-manual-registration/${claim.request_id}`},
          body: JSON.stringify({from, to: [claim.recipient],
            subject: "Aviso manual — Cadastro aguardando aprovação",
            text: `Um aviso manual foi solicitado no Controle Patrimonial para um cadastro pendente. Entre como administrador para revisar a solicitação: ${url}`,
            html: `<h2>Solicitação de acesso pendente</h2><p>Este aviso foi solicitado manualmente.</p><p><a href="${url}">Revisar cadastros pendentes</a></p><p>É necessário entrar como administrador para aprovar ou recusar.</p>`,
          }), signal: AbortSignal.timeout(10000),
        });
        status = res.status;
      } catch { status = 0; }
    }
    await rpc("complete_manual_registration_notice", {p_token: token, p_status: status});
    return reply({accepted: status >= 200 && status < 300});
  } catch {
    return reply({error: "dispatch_failed"}, 500);
  }
});
