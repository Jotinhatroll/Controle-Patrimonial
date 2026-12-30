import React from "react";
import {
  Package,
  MapPin,
  AlertTriangle,
  Copy,
  ArrowUpRight,
  CheckCircle2,
} from "lucide-react";
import { money, pendingRequest } from "../lib/domain.js";
import { EquipmentTable, MovementTable } from "./InventoryTables.jsx";

export default function OverviewDashboard({
  dupCount,
  obsCount,
  items,
  requests,
  movements,
  costs,
  onSelect,
  setPage,
  decide,
  openList,
  manage,
  busy,
}) {
  const total = items.length;
  const placeCount = new Set(items.map((i) => i.obra).filter(Boolean)).size;
  const locationCounts = new Map();
  items.forEach((item) =>
    locationCounts.set(
      item.obra || "Não definida",
      (locationCounts.get(item.obra || "Não definida") || 0) + 1,
    ),
  );
  const locations = [...locationCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const maxLocationCount = Math.max(...locations.map(([, count]) => count), 1);
  const latestMovements = [...movements]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 5);

  return (
    <>
      <div className="dashboard-stats">
        <DashboardStat
          icon={Package}
          label="Cadastros gerais"
          value={total}
          tone="blue"
          onClick={() => openList()}
        />
        <DashboardStat
          icon={MapPin}
          label="Localizações"
          value={placeCount}
          tone="green"
        />
        <DashboardStat
          icon={AlertTriangle}
          label="Com observação a revisar"
          value={obsCount}
          tone="amber"
          onClick={() => openList("obs")}
        />
        <DashboardStat
          icon={Copy}
          label="Plaquetas repetidas"
          value={dupCount}
          tone="purple"
          onClick={() => openList("dup")}
        />
      </div>
      <div className="dashboard-grid first-row">
        <section className="panel overview-panel">
          <div className="panel-head">
            <div>
              <h3>Patrimônio recente</h3>
              <p>Últimos bens cadastrados</p>
            </div>
            <button className="text-btn" onClick={() => openList()}>
              Ver todos <ArrowUpRight size={14} />
            </button>
          </div>
          <EquipmentTable
            compact
            items={items.slice(0, 5)}
            onSelect={onSelect}
          />
        </section>
        <section className="panel overview-panel maintenance-panel">
          <div className="panel-head">
            <div>
              <h3>Solicitações de manutenção</h3>
              <p>Acompanhe e revise as solicitações</p>
            </div>
            <button className="text-btn" onClick={() => setPage("Manutenções")}>
              Ver todas <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="maintenance-list">
            {requests.slice(0, 3).map((request) => (
              <div className="request" key={request.id}>
                <div className="request-top">
                  <b>{request.id}</b>
                  <span
                    className={
                      request.status === "Aprovada"
                        ? "pill green"
                        : request.status === "Reprovada"
                          ? "pill red"
                          : "pill amber"
                    }
                  >
                    {request.status}
                  </span>
                </div>
                <strong>{request.equipment}</strong>
                <p>{request.description}</p>
                <small>
                  {request.origin} • {request.date}
                  {request.urgency ? " • Urgência: " + request.urgency : ""}
                </small>
                {manage && pendingRequest(request) && (
                  <div className="request-actions">
                    <button
                      className="approve"
                      disabled={busy}
                      onClick={() => decide(request.id, "Aprovada")}
                    >
                      <CheckCircle2 size={14} /> Aprovar
                    </button>
                    <button
                      className="reject"
                      disabled={busy}
                      onClick={() => decide(request.id, "Reprovada")}
                    >
                      Reprovar
                    </button>
                  </div>
                )}
              </div>
            ))}
            {requests.length === 0 && (
              <div className="empty">Nenhuma solicitação registrada.</div>
            )}
          </div>
        </section>
      </div>
      <div className="dashboard-grid second-row">
        <section className="panel overview-panel">
          <div className="panel-head">
            <div>
              <h3>Patrimônio por localização</h3>
              <p>
                Distribuição de cadastros gerais por localização (não é contagem
                física).
              </p>
            </div>
          </div>
          <div className="dashboard-bars">
            {locations.map(([location, count]) => (
              <div className="dashboard-bar-row" key={location}>
                <span>{location}</span>
                <div>
                  <i
                    style={{
                      width: `${Math.round((count / maxLocationCount) * 100)}%`,
                    }}
                  />
                </div>
                <b>{count}</b>
              </div>
            ))}
          </div>
          {locations.length === 0 && (
            <div className="empty">Nenhum equipamento cadastrado.</div>
          )}
        </section>
        <section className="panel overview-panel">
          <div className="panel-head">
            <div>
              <h3>Últimas movimentações</h3>
              <p>Transferências e alterações recentes</p>
            </div>
            <button
              className="text-btn"
              onClick={() => setPage("Movimentações")}
            >
              Ver todas <ArrowUpRight size={14} />
            </button>
          </div>
          <MovementTable
            compact
            movements={latestMovements}
            emptyMessage="Nenhuma movimentação registrada."
          />
        </section>
        <section className="panel overview-panel cost-panel">
          <div className="panel-head">
            <div>
              <h3>Custos de manutenção</h3>
              <p>Total registrado</p>
            </div>
          </div>
          <strong className="dashboard-cost">
            {costs === null ? "Restrito" : money(costs)}
          </strong>
          <p className="muted">
            {costs === null
              ? "Disponível para Suprimentos e Administração."
              : "O valor considera somente custos lançados no sistema."}
          </p>
        </section>
      </div>
    </>
  );
}

function DashboardStat({ icon: Icon, label, value, tone, onClick }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className="dashboard-stat" onClick={onClick}>
      <div className={"dashboard-stat-icon " + tone}>
        <Icon size={22} />
      </div>
      <div className="dashboard-stat-copy">
        <strong>{value}</strong>
        <span>{label}</span>
      </div>
    </Tag>
  );
}
