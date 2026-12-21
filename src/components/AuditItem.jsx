import React from "react";

export default function AuditItem({
  item,
  onUpdate,
  disabled,
  draft,
  onDraft,
}) {
  const notes = draft ?? item.notes ?? "";
  return (
    <article className="audit-item">
      <div className="audit-item-main">
        <div>
          <b>{item.nome}</b>
          <small>
            {item.patrimonio || "Sem plaqueta"} • Local esperado:{" "}
            {item.expectedLocation || "—"}
          </small>
        </div>
        <span
          className={`pill ${item.status === "Encontrado" ? "green" : item.status === "Divergente" || item.status === "Não encontrado" ? "amber" : ""}`}
        >
          {item.status}
        </span>
      </div>
      <label className="audit-note">
        Observação
        <input
          value={notes}
          disabled={disabled}
          onChange={(e) => onDraft(e.target.value)}
          placeholder="Descreva a divergência, se houver"
        />
      </label>
      {draft !== undefined && (
        <small className="muted">Observação ainda não salva</small>
      )}
      <div className="audit-item-actions">
        <button
          disabled={disabled || notes === (item.notes || "")}
          className="secondary"
          onClick={() => onUpdate(item.id, item.status, notes)}
        >
          Salvar observação
        </button>
        <button
          disabled={disabled}
          className={item.status === "Encontrado" ? "approve" : "secondary"}
          onClick={() => onUpdate(item.id, "Encontrado", notes)}
        >
          Encontrado
        </button>
        <button
          disabled={disabled}
          className={item.status === "Divergente" ? "reject" : "secondary"}
          onClick={() => onUpdate(item.id, "Divergente", notes)}
        >
          Divergente
        </button>
        <button
          disabled={disabled}
          className={item.status === "Não encontrado" ? "reject" : "secondary"}
          onClick={() => onUpdate(item.id, "Não encontrado", notes)}
        >
          Não encontrado
        </button>
        <button
          disabled={disabled}
          className="text-button"
          onClick={() => onUpdate(item.id, "Pendente", notes)}
        >
          Limpar
        </button>
      </div>
    </article>
  );
}
