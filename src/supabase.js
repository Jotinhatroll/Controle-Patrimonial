import { createClient } from "@supabase/supabase-js";
const deployedUrl = "https://sbphhztusqqyripfhsag.supabase.co"; // Public project endpoint, not a secret.
const deployedKey = "sb_publishable_ebliNIFz_hcQN94PAKQiEA_zxnbbHuI"; // Publishable API key; permissions are enforced by RLS.
const url = (
  import.meta.env.VITE_SUPABASE_URL || (import.meta.env.PROD ? deployedUrl : "")
).trim();
const key = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  (import.meta.env.PROD ? deployedKey : "")
).trim();
const placeholder =
  url.includes("SEU-PROJETO") && key === "sua-chave-anonima-publica";
let error = "";
let client = null;
if (!placeholder && (url || key)) {
  try {
    if (
      !url ||
      !key ||
      url.includes("SEU-PROJETO") ||
      key === "sua-chave-anonima-publica"
    )
      throw new Error("Preencha a URL e a chave pública do Supabase.");
    if (key.startsWith("sb_secret_"))
      throw new Error(
        "Use exclusivamente uma chave pública (anon ou publishable), nunca a chave secreta.",
      );
    if (key.split(".").length === 3) {
      const payload = JSON.parse(
        atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
      );
      if (payload.role !== "anon")
        throw new Error(
          "O navegador deve utilizar somente uma chave anon pública.",
        );
    }
    client = createClient(url, key);
  } catch (e) {
    error = e.message || "Não foi possível inicializar o Supabase.";
  }
}
if (import.meta.env.PROD && !client && !error)
  error = "A autenticação não está configurada. Contate o administrador.";
export const configurationError = error;
export const hasSupabase = Boolean(client);
export const supabase = client;
