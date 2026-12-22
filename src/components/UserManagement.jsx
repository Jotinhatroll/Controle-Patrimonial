import React, { useEffect, useState, useMemo } from "react";
import {
  ShieldCheck,
  Users,
  Search,
  RefreshCw,
  UserCheck,
  LockKeyhole,
  Trash2,
  Mail,
} from "lucide-react";
import { norm } from "../lib/domain.js";
const roles = {
  admin: "Administrador",
  suprimentos: "Suprimentos",
  obra_praca: "Obra Praça",
  obra_marista: "Obra Marista",
  consulta: "Consulta",
};
const descriptions = {
  admin: "Gerencia usuários, patrimônio e decisões de manutenção.",
  suprimentos: "Cadastra equipamentos, movimenta bens e aprova manutenções.",
  obra_praca:
    "Somente Praça: consulta bens e solicita manutenção ou transferência.",
  obra_marista:
    "Somente Marista: consulta bens e solicita manutenção ou transferência.",
  consulta: "Acesso de leitura às informações permitidas.",
};
export default function UserManagement({ supabase, user, role, hasSupabase }) {
  const [rows, setRows] = useState([]),
    [drafts, setDrafts] = useState({}),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(""),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [emailStatus, setEmailStatus] = useState(null);
  const canAdmin = hasSupabase && role === "admin";
  const load = async () => {
    if (!canAdmin) return;
    setLoading(true);
    setError("");
    try {
      const [usersResult, statusResult] = await Promise.all([
        supabase.rpc("list_user_profiles"),
        supabase.rpc("registration_email_status"),
      ]);
      if (usersResult.error) throw usersResult.error;
      setRows(usersResult.data || []);
      setEmailStatus(statusResult.error ? null : statusResult.data);
      setDrafts({});
    } catch (e) {
      setError(e.message || "Falha ao carregar usuários.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, [canAdmin]);
  const update = (row, key, value) =>
    setDrafts((old) => ({
      ...old,
      [row.id]: {
        role: row.role,
        active: row.active,
        ...old[row.id],
        [key]: value,
      },
    }));
  const save = async (row, decision) => {
    if (saving || (!decision && !drafts[row.id])) return;
    const d = { role: row.role, active: row.active, ...drafts[row.id] };
    if (decision) d.active = decision === "approve";
    if (d.role === "obra") {
      setError("Selecione Obra Praça ou Obra Marista.");
      return;
    }
    if (d.active && !row.email_verified) {
      setError("O usuário ainda não confirmou o e-mail.");
      return;
    }
    if (row.id === user.id) return;
    if (
      !window.confirm(
        decision === "reject"
          ? `Recusar a solicitação de acesso de ${row.full_name} (${row.email})?`
          : `Salvar acesso de ${row.full_name} como ${roles[d.role]} (${d.active ? "ativo" : "bloqueado"})?`,
      )
    )
      return;
    setSaving(row.id);
    setError("");
    setMessage("");
    try {
      const { error } = await supabase.rpc("set_user_access", {
        p_user_id: row.id,
        p_role: d.role,
        p_active: d.active,
      });
      if (error) throw error;
      const reviewStatus = d.active
        ? "approved"
        : row.review_status === "pending"
          ? "rejected"
          : row.active
            ? "blocked"
            : row.review_status;
      setRows((v) =>
        v.map((x) =>
          x.id === row.id ? { ...x, ...d, review_status: reviewStatus } : x,
        ),
      );
      setDrafts((v) => {
        const n = { ...v };
        delete n[row.id];
        return n;
      });
      setMessage(
        decision === "approve"
          ? "Solicitação aprovada. Acesso liberado."
          : decision === "reject"
            ? "Solicitação recusada. O acesso permanece bloqueado."
            : "Permissões atualizadas com registro de auditoria.",
      );
    } catch (e) {
      setError(e.message || "Falha ao salvar.");
    } finally {
      setSaving("");
    }
  };
  const remove = async (row) => {
    if (!canAdmin || saving || row.id === user.id) return;
    if (
      !window.confirm(
        `Excluir definitivamente a conta de ${row.full_name} (${row.email || "sem e-mail"})?\n\nO acesso será encerrado. Movimentações, auditorias e demais registros históricos serão preservados. Esta ação não pode ser desfeita.`,
      )
    )
      return;
    setSaving("delete:" + row.id);
    setError("");
    setMessage("");
    try {
      const { error } = await supabase.rpc("delete_user_account", {
        p_user_id: row.id,
      });
      if (error) throw error;
      setRows((v) => v.filter((x) => x.id !== row.id));
      setDrafts((v) => {
        const n = { ...v };
        delete n[row.id];
        return n;
      });
      setMessage("Conta excluída. O histórico operacional foi preservado.");
    } catch (e) {
      setError(e.message || "Falha ao excluir a conta.");
    } finally {
      setSaving("");
    }
  };
  const sendNotice = async (row) => {
    if (
      !canAdmin ||
      saving ||
      row.review_status !== "pending" ||
      !row.email_verified
    )
      return;
    if (
      !window.confirm(
        `Enviar um aviso ao e-mail do administrador sobre a solicitação de ${row.full_name}?`,
      )
    )
      return;
    setSaving("mail:" + row.id);
    setError("");
    setMessage("");
    try {
      const { data: requestId, error } = await supabase.rpc(
        "request_manual_registration_notice",
        { p_user_id: row.id },
      );
      if (error) throw error;
      setMessage(
        "Aviso manual solicitado. Aguardando confirmação do serviço de envio.",
      );
      for (let i = 0; i < 8; i++) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const { data, error: statusError } = await supabase.rpc(
          "manual_registration_notice_status",
          { p_request_id: requestId },
        );
        if (statusError) {
          setMessage(
            "Aviso solicitado, mas não foi possível consultar o resultado. Aguarde antes de reenviar.",
          );
          return;
        }
        if (data === "accepted") {
          setMessage(
            "Aviso manual aceito pelo serviço de e-mail. Confira a caixa de entrada e o spam.",
          );
          return;
        }
        if (data === "failed" || data === "expired" || data === "not_found") {
          setMessage("");
          setError(
            "Não foi possível confirmar o envio manual. Aguarde dois minutos antes de tentar novamente.",
          );
          return;
        }
      }
      setMessage(
        "Aviso manual solicitado. O serviço ainda não confirmou o envio.",
      );
    } catch (e) {
      setMessage("");
      setError(e.message || "Falha ao solicitar aviso manual.");
    } finally {
      setSaving("");
    }
  };
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!query || norm(r.full_name + " " + r.email).includes(norm(query))) &&
          (!filter ||
            (filter === "active" ? r.active : r.review_status === filter)),
      ),
    [rows, query, filter],
  );
  return (
    <div className="user-security">
      <section className="panel user-account">
        <div className="user-account-icon">
          <ShieldCheck size={26} />
        </div>
        <div>
          <h3>Seu acesso</h3>
          <p>{user?.email || "Modo demonstração"}</p>
          <span className="pill green">{roles[role] || "Não autenticado"}</span>
        </div>
        <div className="user-account-note">
          {hasSupabase
            ? "Acesso autenticado. As permissões são verificadas no banco de dados."
            : "Conecte o banco para habilitar o cadastro de usuários."}
        </div>
      </section>
      {canAdmin && (
        <>
          <div className="user-stat-grid">
            {[
              ["Usuários cadastrados", rows.length, Users],
              [
                "Acessos ativos",
                rows.filter((r) => r.active).length,
                UserCheck,
              ],
              [
                "Solicitações pendentes",
                rows.filter((r) => r.review_status === "pending").length,
                LockKeyhole,
                Trash2,
              ],
            ].map(([label, value, Icon]) => (
              <div className="panel user-stat" key={label}>
                <Icon size={19} />
                <small>{label}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
          <section className="panel user-table">
            <div className="panel-head">
              <div>
                <h3>Gerenciar usuários</h3>
                <p>
                  Usuários solicitam acesso pela tela de login. Libere o perfil
                  após a confirmação do e-mail.
                </p>
              </div>
              <button
                className="secondary"
                onClick={load}
                disabled={loading || !!saving}
              >
                <RefreshCw size={16} /> Atualizar
              </button>
            </div>
            {emailStatus && (
              <div className="user-email-status">
                <span
                  className={`pill ${emailStatus.configured ? "green" : "amber"}`}
                >
                  {emailStatus.configured
                    ? "Avisos por e-mail configurados"
                    : "Avisos por e-mail: ativação pendente"}
                </span>
                {emailStatus.pending > 0 && (
                  <small>{emailStatus.pending} aviso(s) na fila</small>
                )}
                {emailStatus.failed > 0 && (
                  <small className="missing">
                    {emailStatus.failed} aviso(s) com falha de envio
                  </small>
                )}
              </div>
            )}
            <div className="user-filter">
              <div className="search">
                <Search size={16} />
                <input
                  placeholder="Buscar por nome ou e-mail"
                  aria-label="Buscar usuário"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <select
                aria-label="Situação do acesso"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">Todos os acessos</option>
                <option value="active">Ativos</option>
                <option value="pending">Pendentes</option>
                <option value="blocked">Bloqueados</option>
                <option value="rejected">Recusados</option>
              </select>
            </div>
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
            {loading ? (
              <div className="empty">Carregando usuários...</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Usuário</th>
                      <th>E-mail</th>
                      <th>Perfil de acesso</th>
                      <th>Situação</th>
                      <th>Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => {
                      const d = drafts[r.id] || r,
                        own = r.id === user.id,
                        pendingReview = r.review_status === "pending";
                      return (
                        <tr key={r.id}>
                          <td>
                            <b>{r.full_name}</b>
                            {own && (
                              <small className="analysis-sub">Seu perfil</small>
                            )}
                          </td>
                          <td>
                            {r.email || "—"}
                            <small className="analysis-sub">
                              {r.email_verified
                                ? "E-mail confirmado"
                                : "Aguardando confirmação"}
                            </small>
                          </td>
                          <td>
                            <select
                              aria-label={"Perfil de " + r.full_name}
                              disabled={own || !!saving}
                              value={d.role}
                              onChange={(e) =>
                                update(r, "role", e.target.value)
                              }
                            >
                              {d.role === "obra" && (
                                <option value="obra" disabled>
                                  Obra — selecione o local
                                </option>
                              )}
                              {Object.entries(roles).map(([id, label]) => (
                                <option key={id} value={id}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            {pendingReview ? (
                              <span className="pill amber">
                                {r.email_verified
                                  ? "Pendente"
                                  : "Aguardando e-mail"}
                              </span>
                            ) : (
                              <label className="user-toggle">
                                <input
                                  type="checkbox"
                                  checked={!!d.active}
                                  disabled={
                                    own || !r.email_verified || !!saving
                                  }
                                  onChange={(e) =>
                                    update(r, "active", e.target.checked)
                                  }
                                />
                                <span>
                                  {d.active
                                    ? "Ativo"
                                    : r.review_status === "rejected"
                                      ? "Recusado"
                                      : "Bloqueado"}
                                </span>
                              </label>
                            )}
                          </td>
                          <td>
                            <div className="user-row-actions">
                              {pendingReview && !own ? (
                                <>
                                  <button
                                    className="secondary"
                                    title="Enviar aviso ao e-mail do administrador"
                                    disabled={
                                      !r.email_verified ||
                                      !!saving ||
                                      !emailStatus?.configured
                                    }
                                    onClick={() => sendNotice(r)}
                                  >
                                    <Mail size={14} />
                                    {saving === "mail:" + r.id
                                      ? "Enviando..."
                                      : "Enviar aviso"}
                                  </button>
                                  <button
                                    className="approve"
                                    disabled={!r.email_verified || !!saving}
                                    onClick={() => save(r, "approve")}
                                  >
                                    Aprovar
                                  </button>
                                  <button
                                    className="reject"
                                    disabled={!!saving}
                                    onClick={() => save(r, "reject")}
                                  >
                                    Recusar
                                  </button>
                                </>
                              ) : (
                                <button
                                  className="primary"
                                  disabled={own || !drafts[r.id] || !!saving}
                                  onClick={() => save(r)}
                                >
                                  {saving === r.id ? "Salvando..." : "Salvar"}
                                </button>
                              )}
                              {!own && (
                                <button
                                  className="user-delete"
                                  disabled={!!saving}
                                  onClick={() => remove(r)}
                                  aria-label={`Excluir usuário ${r.full_name} (${r.email || "sem e-mail"})`}
                                >
                                  <Trash2 size={14} />
                                  {saving === "delete:" + r.id
                                    ? "Excluindo..."
                                    : "Excluir"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {!filtered.length && (
                  <div className="empty">Nenhum usuário encontrado.</div>
                )}
              </div>
            )}
            <p className="muted note">
              Não é possível alterar ou excluir a própria conta. Exclusões e
              alterações de acesso são auditadas; o histórico operacional é
              preservado.
            </p>
          </section>
        </>
      )}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Perfis e permissões</h3>
            <p>
              Os direitos de acesso são validados pelo banco, não apenas pelo
              menu.
            </p>
          </div>
        </div>
        <div className="permissions">
          {Object.entries(roles).map(([id, label]) => (
            <p key={id}>
              <b>{label}</b>
              <span>{descriptions[id]}</span>
            </p>
          ))}
        </div>
      </section>
    </div>
  );
}
