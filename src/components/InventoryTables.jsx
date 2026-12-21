import React from "react";
import { norm } from "../lib/domain.js";

export function EquipmentTable({
  items,
  onSelect,
  dupTags = new Set(),
  compact = false,
}) {
  const open = (e, x) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(x);
    }
  };
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Patrimônio</th>
            <th>Equipamento</th>
            <th>Localização</th>
            <th>Situação</th>
            {!compact && <th>Observação</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((x) => (
            <tr
              key={x.id}
              tabIndex={0}
              onKeyDown={(e) => open(e, x)}
              onClick={() => onSelect(x)}
            >
              <td>
                <b>
                  {x.patrimonio ||
                    (x.quantidade !== undefined ? (
                      `${x.quantidade} un.`
                    ) : (
                      <span className="missing">Não identificado</span>
                    ))}
                </b>
                {x.quantidade === undefined &&
                  dupTags.has(norm(x.patrimonio).trim()) && (
                    <span className="pill amber dup-pill">repetida</span>
                  )}
              </td>
              <td>
                {x.nome}
                <small>
                  {x.marca ? x.marca + " • " : ""}
                  {x.categoria}
                </small>
              </td>
              <td>{x.obra}</td>
              <td>
                <span className="pill">{x.status}</span>
              </td>
              {!compact && <td>{x.observacao || x.condicao || "—"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {items.length === 0 && (
        <div className="empty">Nenhum equipamento encontrado.</div>
      )}
    </div>
  );
}

export function ProductTable({ items, onSelect }) {
  const dateLabel = (date) =>
    date
      ? new Date(date).toLocaleString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—";
  return (
    <div className="table-wrap product-table-wrap">
      <table className="product-table">
        <thead>
          <tr>
            <th>Produto</th>
            <th>Obra</th>
            <th>Total</th>
            <th>Ativo</th>
            <th>No Estoque</th>
            <th>Última Movimentação</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.key}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  onSelect(item);
                }
              }}
              onClick={() => onSelect(item)}
            >
              <td className="product-name">{item.nome}</td>
              <td>{item.obra}</td>
              <td>{item.total}</td>
              <td>
                <span
                  className={`product-active ${item.active ? "is-active" : "is-inactive"}`}
                >
                  {item.active ? "sim" : "não"}
                </span>
              </td>
              <td>{item.inventoryIsKnown ? item.inStock : "—"}</td>
              <td>{dateLabel(item.latestMovement)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {items.length === 0 && (
        <div className="empty">Nenhum produto encontrado.</div>
      )}
    </div>
  );
}

export function MovementTable({
  movements,
  emptyMessage = "Nenhuma movimentação registrada.",
  compact = false,
}) {
  const typeClass = (type) =>
    type === "Baixa"
      ? "pill red"
      : type === "Manutenção"
        ? "pill amber"
        : "pill green";
  return (
    <div className="table-wrap">
      <table className="movement-table">
        <thead>
          <tr>
            <th>Data</th>
            <th>Bem</th>
            <th>Tipo</th>
            {!compact && (
              <>
                <th>Origem</th>
                <th>Destino</th>
                <th>Observações</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {movements.map((movement) => (
            <tr key={movement.id}>
              <td>{new Date(movement.date).toLocaleString("pt-BR")}</td>
              <td>{movement.equipmentName || movement.equipmentId}</td>
              <td>
                <span className={typeClass(movement.type)}>
                  {movement.type}
                </span>
              </td>
              {!compact && (
                <>
                  <td>{movement.origin}</td>
                  <td>{movement.destination}</td>
                  <td>{movement.notes || "—"}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {movements.length === 0 && <div className="empty">{emptyMessage}</div>}
    </div>
  );
}
