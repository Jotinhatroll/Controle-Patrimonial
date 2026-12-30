import React, { useState } from "react";
import { Plus, CheckCircle2, Wrench, ArrowRightLeft } from "lucide-react";
import { money, pendingRequest } from "../lib/domain.js";
import { todayISO } from "../lib/analysis.js";
import { activeMaintenance } from "../lib/maintenance.js";

const dateLabel = (d) =>
  d
    ? new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString(
        "pt-BR",
      )
    : "—";
export default function MaintenanceWorkflow({
  requests,
  manage,
  operate,
  busy,
  onCreate,
  onAdvance,
  onAnalysis,
}) {
  const [filter, setFilter] = useState("active");
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState({
    supplier: "",
    cost: "",
    expectedReturn: "",
    notes: "",
  });
  const start = (r, action) => {
    setForm({
      supplier: r.supplier || "",
      cost: action === "complete" ? "" : (r.estimatedCost ?? ""),
      expectedReturn: todayISO(),
      notes: "",
    });
    setEditor({ id: r.id, action });
  };
  const submit = async (e, r) => {
    e.preventDefault();
    const result = await onAdvance(r.id, editor.action, {
      ...form,
      cost: form.cost === "" ? null : Number(form.cost),
    });
    if (result === true) setEditor(null);
  };
  const visible = requests.filter(
    (r) =>
      filter === "all" ||
      (filter === "active" ? activeMaintenance(r) : !activeMaintenance(r)),
  );
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3>Manutenções</h3>
          <p>
            Solicitação, aprovação, envio ao fornecedor e retorno do
            equipamento.
          </p>
          {manage && (
            <button className="text-button" onClick={onAnalysis}>
              Consultar manutenções realizadas e custos
            </button>
          )}
        </div>
        {operate && (
          <button className="primary" onClick={onCreate}>
            <Plus size={16} /> Nova solicitação
          </button>
        )}
      </div>
      <div className="report-grid">
        <div>
          <small>Aguardando aprovação</small>
          <b>{requests.filter(pendingRequest).length}</b>
        </div>
        <div>
          <small>Aprovadas</small>
          <b>{requests.filter((r) => r.status === "Aprovada").length}</b>
        </div>
        <div>
          <small>Em execução</small>
          <b>{requests.filter((r) => r.status === "Em execução").length}</b>
        </div>
        <div>
          <small>Concluídas</small>
          <b>{requests.filter((r) => r.status === "Concluída").length}</b>
        </div>
      </div>
      <div className="request-actions" style={{ margin: "16px 0" }}>
        <label>
          Exibir{" "}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="active">Em aberto</option>
            <option value="closed">Encerradas</option>
            <option value="all">Todas</option>
          </select>
        </label>
      </div>
      {!visible.length && (
        <div className="empty">Nenhuma solicitação neste filtro.</div>
      )}
      {visible.map((r) => (
        <div className="request wide" key={r.id}>
          <div className="request-top">
            <b>
              {r.assetTag ? r.assetTag + " — " : ""}
              {r.equipment}
            </b>
            <span className="pill amber">{r.status}</span>
          </div>
          <p>{r.description}</p>
          <small>
            {r.origin} • {r.date}
            {r.urgency ? " • Urgência: " + r.urgency : ""}
          </small>
          {r.reviewNote && <p>Observação da análise: {r.reviewNote}</p>}
          {r.startedAt && (
            <div className="report-grid">
              <div>
                <small>Fornecedor / envio</small>
                <b>
                  {r.supplier} · {dateLabel(r.startedAt)}
                </b>
              </div>
              <div>
                <small>Prazo de retorno</small>
                <b>
                  {dateLabel(r.expectedReturn)}
                  {r.status === "Em execução" && r.expectedReturn < todayISO()
                    ? " (atrasado)"
                    : ""}
                </b>
              </div>
              <div>
                <small>Custo previsto</small>
                <b>{money(Number(r.estimatedCost))}</b>
              </div>
              {r.completedAt && (
                <div>
                  <small>Custo efetivo / retorno</small>
                  <b>
                    {money(Number(r.actualCost))} · {dateLabel(r.completedAt)}
                  </b>
                </div>
              )}
            </div>
          )}
          {r.executionNote && <p>Envio: {r.executionNote}</p>}
          {r.completionNote && <p>Serviço realizado: {r.completionNote}</p>}
          {manage && editor?.id !== r.id && (
            <div className="request-actions">
              {pendingRequest(r) && (
                <>
                  <button
                    className="approve"
                    disabled={busy}
                    onClick={() => start(r, "approve")}
                  >
                    <CheckCircle2 size={14} /> Aprovar
                  </button>
                  <button
                    className="reject"
                    disabled={busy}
                    onClick={() => start(r, "reject")}
                  >
                    Reprovar
                  </button>
                </>
              )}
              {r.status === "Aprovada" && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => start(r, "start")}
                >
                  <Wrench size={14} /> Registrar envio para conserto
                </button>
              )}
              {r.status === "Em execução" &&
                (r.startMovementId ? (
                  <button
                    className="approve"
                    disabled={busy}
                    onClick={() => start(r, "complete")}
                  >
                    <ArrowRightLeft size={14} /> Registrar retorno e concluir
                  </button>
                ) : (
                  <small>
                    Registro antigo sem envio vinculado. Confira o histórico
                    antes de movimentar.
                  </small>
                ))}
            </div>
          )}
          {editor?.id === r.id && manage && (
            <form className="request" onSubmit={(e) => submit(e, r)}>
              <h4>
                {
                  {
                    approve: "Aprovar solicitação",
                    reject: "Reprovar solicitação",
                    start: "Envio para conserto",
                    complete: "Retorno ao estoque de origem",
                  }[editor.action]
                }
              </h4>
              {editor.action === "start" && (
                <>
                  <label>
                    Fornecedor
                    <input
                      required
                      maxLength={200}
                      value={form.supplier}
                      onChange={(e) =>
                        setForm({ ...form, supplier: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Prazo previsto de retorno
                    <input
                      type="date"
                      required
                      min={todayISO()}
                      value={form.expectedReturn}
                      onChange={(e) =>
                        setForm({ ...form, expectedReturn: e.target.value })
                      }
                    />
                  </label>
                </>
              )}
              {["start", "complete"].includes(editor.action) && (
                <label>
                  {editor.action === "start"
                    ? "Custo previsto (R$)"
                    : "Custo efetivo (R$)"}
                  <input
                    type="number"
                    min="0"
                    max="999999999999.99"
                    step="0.01"
                    required
                    value={form.cost}
                    onChange={(e) => setForm({ ...form, cost: e.target.value })}
                  />
                </label>
              )}
              <label>
                {editor.action === "complete"
                  ? "Serviço realizado"
                  : "Observações (opcional)"}
                <textarea
                  required={editor.action === "complete"}
                  maxLength={2000}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </label>
              {editor.action === "complete" && (
                <p>
                  Confirme o recebimento físico: o equipamento ficará disponível
                  no estoque da obra de origem. O custo será lançado uma única
                  vez.
                </p>
              )}
              <div className="request-actions">
                <button className="primary" disabled={busy} type="submit">
                  Confirmar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditor(null)}
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      ))}
    </section>
  );
}
