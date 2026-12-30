import React, { useMemo, useState } from "react";
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Wrench,
  Plus,
  Download,
  Search,
  X,
  Pencil,
  Trash2,
  Wallet,
  BarChart3,
  FileText,
} from "lucide-react";
import {
  analyzeAsset,
  healthLabels,
  todayISO,
  validateAcquisition,
} from "../lib/analysis.js";
import { downloadCsv, money, norm } from "../lib/domain.js";
const colors = {
  OK: "#168467",
  ATENÇÃO: "#d88a16",
  SUBSTITUIR: "#cb4f48",
  "SEM DADOS": "#9aa7ba",
};
const badgeClass = {
  OK: "green",
  ATENÇÃO: "amber",
  SUBSTITUIR: "red",
  "SEM DADOS": "gray",
};
const fmt = (n) => (n == null ? "—" : money(n));
const dateDisplay = (s) => (s ? s.split("-").reverse().join("/") : "—");
const round = (v) => (v == null ? "—" : v.toFixed(2).replace(".", ","));
const blankMaintenance = () => ({
  equipmentId: "",
  serviceDate: todayISO(),
  description: "",
  supplier: "",
  cost: "",
});
export default function AssetAnalysis({
  items,
  records,
  manage,
  onUpdateAsset,
  onSaveMaintenance,
  onRemoveMaintenance,
  onNewAsset,
}) {
  const [tab, setTab] = useState("analysis"),
    [query, setQuery] = useState(""),
    [location, setLocation] = useState(""),
    [health, setHealth] = useState(""),
    [asOf, setAsOf] = useState(todayISO);
  const [assetEditor, setAssetEditor] = useState(null),
    [maintenanceEditor, setMaintenanceEditor] = useState(null),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const individual = useMemo(
    () =>
      items.filter((i) => i.quantidade === undefined && i.status !== "Baixado"),
    [items],
  );
  const analyzed = useMemo(
    () =>
      individual.map((i) =>
        analyzeAsset(
          i,
          records.filter((r) => !r.serviceDate || r.serviceDate <= asOf),
          asOf,
        ),
      ),
    [individual, records, asOf],
  );
  const places = useMemo(
    () => [...new Set(individual.map((i) => i.obra).filter(Boolean))].sort(),
    [individual],
  );
  const assetMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const shown = analyzed.filter(
    (a) =>
      (!query ||
        norm([a.item.nome, a.item.patrimonio, a.item.obra].join(" ")).includes(
          norm(query),
        )) &&
      (!location || a.item.obra === location) &&
      (!health || a.health === health),
  );
  const complete = shown.filter((a) => a.score !== null),
    totalAcquisition = shown.reduce((s, a) => s + (a.purchase || 0), 0),
    current = complete.reduce((s, a) => s + a.current, 0),
    costs = shown.reduce((s, a) => s + a.cost, 0);
  const countBy = Object.fromEntries(
    healthLabels.map((h) => [h, shown.filter((x) => x.health === h).length]),
  );
  const top = [...shown]
    .filter((x) => x.cost > 0)
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 5);
  const maintenanceShown = records
    .filter((r) => {
      const a = assetMap.get(r.equipmentId);
      return (
        (!query ||
          norm(
            [a?.nome, a?.patrimonio, r.description, r.supplier].join(" "),
          ).includes(norm(query))) &&
        (!location || a?.obra === location)
      );
    })
    .sort((a, b) => (b.serviceDate || "").localeCompare(a.serviceDate || ""));
  const editAsset = (a) => {
    setError("");
    setAssetEditor({
      id: a.id,
      nome: a.nome,
      patrimonio: a.patrimonio,
      valor: a.valor || "",
      purchaseDate: a.purchaseDate || "",
      usefulLifeMonths: a.usefulLifeMonths || "",
      purchaseLocation: a.purchaseLocation || "",
    });
  };
  const addMaintenance = (equipmentId = "") => {
    setError("");
    setMaintenanceEditor({ ...blankMaintenance(), equipmentId });
  };
  async function execute(fn, close) {
    if (saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await fn();
      close?.();
      setMessage("Alterações salvas.");
    } catch (e) {
      setError(e.message || "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }
  function saveAsset(e) {
    e.preventDefault();
    const validation = validateAcquisition(assetEditor);
    if (validation) {
      setError(validation);
      return;
    }
    execute(
      () => onUpdateAsset(assetEditor),
      () => setAssetEditor(null),
    );
  }
  function saveMaintenance(e) {
    e.preventDefault();
    let d = maintenanceEditor;
    if (
      !d.equipmentId ||
      !d.serviceDate ||
      d.serviceDate > todayISO() ||
      !d.description.trim() ||
      d.cost === "" ||
      !Number.isFinite(Number(d.cost)) ||
      Number(d.cost) < 0
    ) {
      setError(
        "Informe equipamento, data válida, serviço e valor não negativo.",
      );
      return;
    }
    execute(
      () =>
        onSaveMaintenance({
          ...d,
          cost: Number(d.cost),
          description: d.description.trim(),
        }),
      () => setMaintenanceEditor(null),
    );
  }
  function exportData() {
    if (tab === "maintenance") {
      downloadCsv(
        [
          [
            "Patrimônio",
            "Equipamento",
            "Data",
            "Serviço",
            "Fornecedor",
            "Valor",
          ],
          ...maintenanceShown.map((r) => [
            assetMap.get(r.equipmentId)?.patrimonio || "",
            assetMap.get(r.equipmentId)?.nome || "",
            r.serviceDate,
            r.description,
            r.supplier,
            r.cost,
          ]),
        ],
        "manutencoes-realizadas.csv",
      );
      return;
    }
    downloadCsv(
      [
        [
          "Patrimônio",
          "Equipamento",
          "Alocação compra",
          "Alocação atual",
          "Data compra",
          "Valor compra",
          "Vida útil (meses)",
          "Idade (meses)",
          "Depreciação mensal",
          "Valor atual",
          "Qtd manutenções",
          "Custo manutenção",
          "Score",
          "Saúde",
          "Recomendação",
        ],
        ...shown.map((a) => [
          a.item.patrimonio,
          a.item.nome,
          a.item.purchaseLocation,
          a.item.obra,
          a.item.purchaseDate,
          a.purchase ?? "",
          a.life ?? "",
          a.age ?? "",
          a.monthly ?? "",
          a.current ?? "",
          a.count,
          a.cost,
          a.score ?? "",
          a.health,
          a.recommendation,
        ]),
      ],
      "analise-patrimonial.csv",
    );
  }
  const cellAsset = (a) => (
    <>
      <b className="analysis-equipment-name">
        {a?.nome || "Equipamento não localizado"}
      </b>
      <small className="analysis-sub">
        {a?.patrimonio || "Sem plaqueta"} · {a?.obra || "Não definida"}
      </small>
    </>
  );
  const stats = [
    ["Valor de aquisição", fmt(totalAcquisition), Wallet, "Valores informados"],
    [
      "Valor atual estimado",
      complete.length ? fmt(current) : "—",
      BarChart3,
      `${complete.length} equipamentos avaliados`,
    ],
    ["Custo de manutenção", fmt(costs), Wrench, "Histórico registrado"],
    [
      "Avaliar substituição",
      countBy.SUBSTITUIR,
      AlertTriangle,
      `${countBy["SEM DADOS"]} sem dados completos`,
    ],
  ];
  return (
    <div className="asset-analysis">
      <div
        className="analysis-tabs"
        role="group"
        aria-label="Seções da análise"
      >
        {[
          ["analysis", "Análise de saúde", Activity],
          ["registration", "Cadastro financeiro", FileText],
          ["maintenance", "Manutenções realizadas", Wrench],
        ].map(([id, label, Icon]) => (
          <button
            key={id}
            className={tab === id ? "selected" : ""}
            onClick={() => {
              setTab(id);
              setQuery("");
              setHealth("");
              setError("");
            }}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </div>
      {message && (
        <div className="analysis-message" role="status">
          {message}
        </div>
      )}
      {error && !assetEditor && !maintenanceEditor && (
        <div className="analysis-error" role="alert">
          {error}
        </div>
      )}
      <div className="analysis-toolbar panel">
        <div className="search">
          <Search size={17} />
          <input
            aria-label="Buscar equipamento"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar equipamento, plaqueta..."
          />
        </div>
        <select
          aria-label="Filtrar por localização"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
        >
          <option value="">Todas as localizações</option>
          {places.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        {tab === "analysis" && (
          <>
            <select
              aria-label="Filtrar saúde"
              value={health}
              onChange={(e) => setHealth(e.target.value)}
            >
              <option value="">Todas as classificações</option>
              {healthLabels.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
            <label className="analysis-date">
              Data de referência
              <input
                type="date"
                max={todayISO()}
                value={asOf}
                onChange={(e) => e.target.value && setAsOf(e.target.value)}
              />
            </label>
          </>
        )}
        <button className="secondary" onClick={exportData}>
          <Download size={16} /> Exportar CSV
        </button>
        {manage && tab === "registration" && (
          <button className="primary" onClick={onNewAsset}>
            <Plus size={16} /> Novo bem
          </button>
        )}
        {manage && tab === "maintenance" && (
          <button className="primary" onClick={() => addMaintenance()}>
            <Plus size={16} /> Registrar manutenção
          </button>
        )}
      </div>
      {tab === "analysis" && (
        <>
          <div className="analysis-kpis">
            {stats.map(([label, value, Icon, sub]) => (
              <div className="analysis-stat panel" key={label}>
                <span className="analysis-icon">
                  <Icon size={20} />
                </span>
                <small>{label}</small>
                <b>{value}</b>
                <span>{sub}</span>
              </div>
            ))}
          </div>
          <div className="analysis-charts">
            <section className="panel analysis-chart">
              <div className="panel-head">
                <div>
                  <h3>Saúde do patrimônio</h3>
                  <p>{shown.length} bens individuais ativos</p>
                </div>
              </div>
              <div className="analysis-health-bars">
                {healthLabels.map((h) => (
                  <div className="analysis-bar-row" key={h}>
                    <span>
                      <i style={{ background: colors[h] }} />
                      {h === "SEM DADOS" ? "Sem dados" : h}
                    </span>
                    <div className="analysis-bar-track">
                      <div
                        style={{
                          width: `${shown.length ? (countBy[h] / shown.length) * 100 : 0}%`,
                          background: colors[h],
                        }}
                      />
                    </div>
                    <b>{countBy[h]}</b>
                  </div>
                ))}
              </div>
            </section>
            <section className="panel analysis-chart">
              <div className="panel-head">
                <div>
                  <h3>Maior custo em manutenção</h3>
                  <p>Até cinco equipamentos com maior gasto</p>
                </div>
              </div>
              {top.length ? (
                top.map((a) => (
                  <div className="analysis-cost-row" key={a.item.id}>
                    <div>
                      <b>{a.item.nome}</b>
                      <span>{fmt(a.cost)}</span>
                    </div>
                    <div className="analysis-bar-track">
                      <div
                        style={{
                          width: `${(a.cost / top[0].cost) * 100}%`,
                          background: "#2F7853",
                        }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty">
                  Nenhum custo de manutenção registrado.
                </div>
              )}
            </section>
          </div>
        </>
      )}
      {tab !== "maintenance" ? (
        <section className="panel analysis-table">
          <div className="panel-head">
            <div>
              <h3>
                {tab === "analysis"
                  ? "Análise por equipamento"
                  : "Dados de aquisição"}
              </h3>
              <p>
                {shown.length} registros ·{" "}
                {tab === "analysis"
                  ? "Score calculado pelo critério da planilha"
                  : "Complete as informações para calcular a vida útil"}
              </p>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                {tab === "analysis" ? (
                  <tr>
                    <th>Equipamento</th>
                    <th>Idade</th>
                    <th>Deprec./mês</th>
                    <th>Valor atual</th>
                    <th>Manut.</th>
                    <th>Custo manut.</th>
                    <th>Score</th>
                    <th>Saúde</th>
                    <th>Recomendação</th>
                    <th>Ações</th>
                  </tr>
                ) : (
                  <tr>
                    <th>Equipamento</th>
                    <th>Data de compra</th>
                    <th>Valor de compra</th>
                    <th>Vida útil</th>
                    <th>Alocação de compra</th>
                    <th>Alocação atual</th>
                    <th>Ações</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.item.id}>
                    <td>{cellAsset(a.item)}</td>
                    {tab === "analysis" ? (
                      <>
                        <td>{a.age == null ? "—" : a.age + " m"}</td>
                        <td>{fmt(a.monthly)}</td>
                        <td>{fmt(a.current)}</td>
                        <td>{a.count}</td>
                        <td>{fmt(a.cost)}</td>
                        <td>
                          <b>{round(a.score)}</b>
                        </td>
                        <td>
                          <span className={"pill " + badgeClass[a.health]}>
                            {a.health}
                          </span>
                        </td>
                        <td>{a.recommendation}</td>
                      </>
                    ) : (
                      <>
                        <td>{dateDisplay(a.item.purchaseDate)}</td>
                        <td>{fmt(a.purchase)}</td>
                        <td>{a.life ? a.life + " meses" : "—"}</td>
                        <td>{a.item.purchaseLocation || "—"}</td>
                        <td>{a.item.obra || "—"}</td>
                      </>
                    )}
                    <td>
                      {manage && (
                        <button
                          className="secondary analysis-action"
                          onClick={() => editAsset(a.item)}
                        >
                          <Pencil size={14} /> Editar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!shown.length && (
              <div className="empty">
                Nenhum equipamento individual encontrado.
              </div>
            )}
          </div>
          {tab === "analysis" && (
            <div className="analysis-rule">
              <b>Critério de saúde:</b> OK abaixo de 0,70 · ATENÇÃO de 0,70 a
              menos de 1 · SUBSTITUIR a partir de 1. O score combina idade/vida
              útil, idade em meses, quantidade e custo de manutenções. Valor
              atual limitado a zero; recomendação não aprova ou rejeita
              automaticamente uma solicitação.
            </div>
          )}
        </section>
      ) : (
        <section className="panel analysis-table">
          <div className="panel-head">
            <div>
              <h3>Histórico de manutenções efetuadas</h3>
              <p>
                {maintenanceShown.length} lançamentos ·{" "}
                {fmt(
                  maintenanceShown.reduce((s, r) => s + Number(r.cost || 0), 0),
                )}
              </p>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Equipamento</th>
                  <th>Data</th>
                  <th>Serviço realizado</th>
                  <th>Fornecedor</th>
                  <th>Valor</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {maintenanceShown.map((r) => (
                  <tr key={r.id}>
                    <td>{cellAsset(assetMap.get(r.equipmentId))}</td>
                    <td>{dateDisplay(r.serviceDate)}</td>
                    <td>{r.description}</td>
                    <td>{r.supplier || "—"}</td>
                    <td>
                      <b>{fmt(r.cost)}</b>
                    </td>
                    <td>
                      {manage && r.requestId && (
                        <small>Vinculado à solicitação</small>
                      )}
                      {manage && !r.requestId && (
                        <div className="analysis-row-actions">
                          <button
                            className="secondary analysis-action"
                            onClick={() => {
                              setError("");
                              setMaintenanceEditor({ ...r });
                            }}
                          >
                            <Pencil size={14} /> Editar
                          </button>
                          <button
                            className="secondary analysis-action danger"
                            disabled={saving}
                            onClick={() => {
                              if (
                                window.confirm(
                                  "Excluir este lançamento de manutenção?",
                                )
                              )
                                execute(() => onRemoveMaintenance(r.id));
                            }}
                            aria-label="Excluir manutenção"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!maintenanceShown.length && (
              <div className="empty">
                Nenhuma manutenção realizada registrada. Registre um serviço
                para atualizar os indicadores e o score.
              </div>
            )}
          </div>
        </section>
      )}
      {assetEditor && (
        <div className="overlay">
          <form
            className="modal"
            onSubmit={saveAsset}
            role="dialog"
            aria-modal="true"
            aria-label="Editar cadastro financeiro"
          >
            <div className="modal-head">
              <div>
                <h2>Dados de aquisição</h2>
                <p>{assetEditor.nome}</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                disabled={saving}
                onClick={() => setAssetEditor(null)}
                aria-label="Fechar"
              >
                <X />
              </button>
            </div>
            <div className="form-row">
              <label>
                Data de compra
                <input
                  type="date"
                  max={todayISO()}
                  value={assetEditor.purchaseDate}
                  onChange={(e) =>
                    setAssetEditor({
                      ...assetEditor,
                      purchaseDate: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                Valor de compra (R$)
                <input
                  type="number"
                  min="0"
                  step=".01"
                  value={assetEditor.valor}
                  onChange={(e) =>
                    setAssetEditor({ ...assetEditor, valor: e.target.value })
                  }
                />
              </label>
              <label>
                Vida útil (meses)
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={assetEditor.usefulLifeMonths}
                  onChange={(e) =>
                    setAssetEditor({
                      ...assetEditor,
                      usefulLifeMonths: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                Alocação de compra
                <input
                  value={assetEditor.purchaseLocation}
                  onChange={(e) =>
                    setAssetEditor({
                      ...assetEditor,
                      purchaseLocation: e.target.value,
                    })
                  }
                />
              </label>
            </div>
            {error && (
              <div className="analysis-error" role="alert">
                {error}
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                disabled={saving}
                onClick={() => setAssetEditor(null)}
              >
                Cancelar
              </button>
              <button className="primary" disabled={saving}>
                {saving ? "Salvando..." : "Salvar dados"}
              </button>
            </div>
          </form>
        </div>
      )}
      {maintenanceEditor && (
        <div className="overlay">
          <form
            className="modal"
            onSubmit={saveMaintenance}
            role="dialog"
            aria-modal="true"
            aria-label="Registrar manutenção"
          >
            <div className="modal-head">
              <div>
                <h2>
                  {maintenanceEditor.id
                    ? "Editar manutenção"
                    : "Registrar manutenção realizada"}
                </h2>
                <p>O custo e a quantidade atualizam automaticamente o score.</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                disabled={saving}
                aria-label="Fechar"
                onClick={() => setMaintenanceEditor(null)}
              >
                <X />
              </button>
            </div>
            <label>
              Equipamento *
              <select
                required
                value={maintenanceEditor.equipmentId}
                onChange={(e) =>
                  setMaintenanceEditor({
                    ...maintenanceEditor,
                    equipmentId: e.target.value,
                  })
                }
              >
                <option value="">Selecione um equipamento</option>
                {items
                  .filter((i) => i.quantidade === undefined)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.patrimonio || "Sem plaqueta"} — {i.nome} ({i.obra})
                    </option>
                  ))}
              </select>
            </label>
            <div className="form-row">
              <label>
                Data do serviço *
                <input
                  type="date"
                  required
                  max={todayISO()}
                  value={maintenanceEditor.serviceDate}
                  onChange={(e) =>
                    setMaintenanceEditor({
                      ...maintenanceEditor,
                      serviceDate: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                Valor (R$) *
                <input
                  required
                  type="number"
                  min="0"
                  step=".01"
                  value={maintenanceEditor.cost}
                  onChange={(e) =>
                    setMaintenanceEditor({
                      ...maintenanceEditor,
                      cost: e.target.value,
                    })
                  }
                />
              </label>
            </div>
            <label>
              Fornecedor
              <input
                value={maintenanceEditor.supplier || ""}
                onChange={(e) =>
                  setMaintenanceEditor({
                    ...maintenanceEditor,
                    supplier: e.target.value,
                  })
                }
              />
            </label>
            <label>
              Descrição do serviço *
              <textarea
                required
                rows="3"
                value={maintenanceEditor.description}
                onChange={(e) =>
                  setMaintenanceEditor({
                    ...maintenanceEditor,
                    description: e.target.value,
                  })
                }
              />
            </label>
            {error && (
              <div className="analysis-error" role="alert">
                {error}
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                disabled={saving}
                onClick={() => setMaintenanceEditor(null)}
              >
                Cancelar
              </button>
              <button className="primary" disabled={saving}>
                {saving ? "Salvando..." : "Salvar manutenção"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
