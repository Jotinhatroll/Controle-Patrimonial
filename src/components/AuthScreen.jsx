import React, { useState } from "react";
import { Boxes, LockKeyhole, ShieldCheck } from "lucide-react";
const translate = (e) => {
  const m = e?.message || "";
  if (/invalid login credentials/i.test(m))
    return "E-mail ou senha incorretos.";
  if (/email not confirmed/i.test(m))
    return "Confirme seu e-mail antes de acessar.";
  if (/rate limit|too many requests/i.test(m))
    return "Muitas tentativas. Aguarde alguns minutos.";
  return m || "Não foi possível concluir. Tente novamente.";
};
const redirectTo = () =>
  new URL(import.meta.env.BASE_URL, window.location.origin).href;
export default function AuthScreen({ supabase, recovery, onRecoveryComplete }) {
  const [mode, setMode] = useState("login"),
    [email, setEmail] = useState(""),
    [name, setName] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const view = recovery ? "recovery" : mode;
  function switchMode(next) {
    setMode(next);
    setPassword("");
    setConfirm("");
    setError("");
    setMessage("");
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (view === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      } else if (view === "signup") {
        if (password.length < 12 || password !== confirm)
          throw new Error(
            "Use pelo menos 12 caracteres e confirme a mesma senha.",
          );
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: redirectTo(),
          },
        });
        if (error) throw error;
        setMessage(
          "Se o cadastro foi aceito, confirme o e-mail enviado. Novos acessos precisam de aprovação do administrador.",
        );
        setPassword("");
        setConfirm("");
        setMode("login");
      } else if (view === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          { redirectTo: redirectTo() },
        );
        if (error) throw error;
        setMessage(
          "Se o e-mail estiver cadastrado, você receberá um link de recuperação.",
        );
        setMode("login");
      } else {
        if (password.length < 12 || password !== confirm)
          throw new Error(
            "Use pelo menos 12 caracteres e confirme a mesma senha.",
          );
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        await supabase.auth.signOut();
        onRecoveryComplete();
        setMode("login");
        setMessage("Senha alterada. Entre novamente.");
      }
    } catch (e) {
      setError(translate(e));
    } finally {
      setBusy(false);
    }
  }
  const title = {
    login: "Entre na sua conta",
    signup: "Solicitar acesso",
    forgot: "Recuperar senha",
    recovery: "Definir nova senha",
  }[view];
  return (
    <div className="login secure-login">
      <div className="login-card">
        <div className="brand-mark">
          <Boxes />
        </div>
        <p className="eyebrow">DEPARTAMENTO DE SUPRIMENTOS</p>
        <h1>Gestão Patrimonial</h1>
        <h2>{title}</h2>
        <p className="muted">
          {view === "login"
            ? "Área restrita a usuários autorizados."
            : view === "signup"
              ? "Após confirmar o e-mail, aguarde a liberação do administrador."
              : view === "forgot"
                ? "Enviaremos um link de recuperação para o seu e-mail."
                : "Escolha uma senha forte para proteger seu acesso."}
        </p>
        <form onSubmit={submit}>
          {view === "signup" && (
            <label>
              Nome completo
              <input
                autoComplete="name"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          {view !== "recovery" && (
            <label>
              E-mail
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          )}
          {view !== "forgot" && (
            <label>
              {view === "recovery" ? "Nova senha" : "Senha"}
              <input
                type="password"
                autoComplete={
                  view === "login" ? "current-password" : "new-password"
                }
                required
                minLength={view === "login" ? undefined : 12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {(view === "signup" || view === "recovery") && (
            <label>
              Confirmar senha
              <input
                type="password"
                autoComplete="new-password"
                minLength={12}
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
          )}
          <button disabled={busy} className="primary full">
            {busy
              ? "Aguarde..."
              : {
                  login: "Entrar",
                  signup: "Solicitar acesso",
                  forgot: "Enviar link",
                  recovery: "Alterar senha",
                }[view]}
          </button>
        </form>
        {error && (
          <p className="analysis-error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="analysis-message" role="status">
            {message}
          </p>
        )}
        {view === "login" ? (
          <div className="auth-links">
            <button onClick={() => switchMode("signup")} type="button">
              Solicitar acesso
            </button>
            <button onClick={() => switchMode("forgot")} type="button">
              Esqueci minha senha
            </button>
          </div>
        ) : (
          view !== "recovery" && (
            <button
              className="auth-back"
              type="button"
              onClick={() => switchMode("login")}
            >
              Voltar para o login
            </button>
          )
        )}
        <div className="auth-footer">
          <ShieldCheck size={15} /> Autenticação e permissões protegidas pelo
          Supabase
        </div>
      </div>
    </div>
  );
}
