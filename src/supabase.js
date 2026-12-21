import { createClient } from "@supabase/supabase-js";
const url = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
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
export const configurationError = error;
export const hasSupabase = Boolean(client);
export const supabase = client;
