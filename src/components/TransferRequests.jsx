import React, { useEffect, useState } from "react";
import { RefreshCw, ArrowRightLeft } from "lucide-react";
import { fetchAll } from "../lib/data.js";
import { canManage, isWorkRole } from "../lib/domain.js";

const labels = {
  pending: "Aguardando Suprimentos",
  approved: "Aprovada",
  rejected: "Recusada",
};
export default function TransferRequests({
  supabase,
  role,
  items,
  onReviewed,
}) {
  const [requests, setRequests] = useState([]);
  const [asset, setAsset] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const siteUser = isWorkRole(role);
  const manage = canManage(role);
  const destination = role === "obra_praca" ? "MARISTA" : "PRACA";
  const destinationName = destination === "PRACA" ? "PRAÇA" : "MARISTA";
  const load = async () => {
    const data = await fetchAll(() =>
      supabase
        .from("transfer_requests")
        .select(
          "id,equipment_label,from_location,to_location,notes,status,requested_at,reviewed_at",
        )
        .order("requested_at", { ascending: false })
        .order("id"),
    );
    setRequests(data);
  };
  useEffect(() => {
    if (!supabase) return;
    load().catch((e) =>
      setError(e.message || "Não foi possível consultar as transferências."),
    );
  }, [role]);
  const execute = async (action) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (e) {
      setError(e.message || "Não foi possível concluir a operação.");
    } finally {
      setBusy(false);
    }
  };
  const request = (e) => {
    e.preventDefault();
    if (!asset || !notes.trim() || !siteUser) return;
    if (
      !window.confirm(
        `Solicitar a transferência para ${destinationName}? O patrimônio permanece na origem até aprovação.`,
      )
    )
      return;
    execute(async () => {
      const { error } = await supabase.rpc("request_work_transfer", {
        p_equipment_id: asset,
        p_destination_code: destination,
        p_notes: notes.trim(),
      });
      if (error) throw error;
      setAsset("");
      setNotes("");
      setMessage("Solicitação registrada. Aguarde a aprovação de Suprimentos.");
      await load();
    });
  };
  const review = (id, approve) => {
    if (
      !manage ||
      !window.confirm(
        approve
          ? "Aprovar e realizar a transferência deste patrimônio?"
          : "Recusar esta solicitação de transferência?",
      )
    )
      return;
    execute(async () => {
      const { error } = await supabase.rpc("review_work_transfer", {
        p_request_id: id,
        p_approve: approve,
      });
      if (error) throw error;
      setMessage(
        approve
          ? "Transferência aprovada e patrimônio movimentado."
          : "Solicitação recusada. O patrimônio não foi movimentado.",
      );
      await load();
      if (approve) await onReviewed?.();
    });
  };
  if (!supabase)
    return (
      <section className="panel">
        <p>Conecte o banco para registrar transferências.</p>
      </section>
    );
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3>Solicitações de transferência</h3>
          <p>
            O equipamento só muda de obra após aprovação de Suprimentos ou
            Administrador.
          </p>
        </div>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => execute(load)}
        >
          <RefreshCw size={15} /> Atualizar
        </button>
      </div>
      {siteUser && (
        <form className="transfer-request-form" onSubmit={request}>
          <label>
            Equipamento da sua obra
            <select
              required
              value={asset}
              disabled={busy}
              onChange={(e) => setAsset(e.target.value)}
            >
              <option value="">Selecione um equipamento</option>
              {items
                .filter(
                  (i) =>
                    i.quantidade === undefined &&
                    !["Baixado", "Em manutenção"].includes(i.status) &&
                    i.jobId,
                )
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nome} — {i.patrimonio || "Sem etiqueta"}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Obra de destino
            <input readOnly value={destinationName} />
          </label>
          <label>
            Motivo
            <textarea
              required
              maxLength={2000}
              value={notes}
              disabled={busy}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Descreva o motivo da transferência"
            />
          </label>
          <div>
            <button
              className="primary"
              disabled={busy || !asset || !notes.trim()}
              type="submit"
            >
              <ArrowRightLeft size={16} /> Solicitar transferência
            </button>
          </div>
        </form>
      )}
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
      {!requests.length && (
        <div className="empty">Nenhuma solicitação de transferência.</div>
      )}
      {requests.map((r) => (
        <div className="request wide" key={r.id}>
          <div className="request-top">
            <b>{r.equipment_label}</b>
            <span
              className={`pill ${r.status === "approved" ? "green" : "amber"}`}
            >
              {labels[r.status]}
            </span>
          </div>
          <p>
            {r.from_location} → {r.to_location}
          </p>
          <p>{r.notes}</p>
          <small>{new Date(r.requested_at).toLocaleString("pt-BR")}</small>
          {manage && r.status === "pending" && (
            <div className="request-actions">
              <button
                className="approve"
                disabled={busy}
                onClick={() => review(r.id, true)}
              >
                Aprovar transferência
              </button>
              <button
                className="reject"
                disabled={busy}
                onClick={() => review(r.id, false)}
              >
                Recusar
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
