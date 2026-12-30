import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  Ellipsis,
  Layers,
  MapPin,
  Plus,
  ScanBarcode,
  Search,
  SearchX,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { buildProductRows, filterEquipment } from "../lib/domain.js";
import {
  categories,
  compare,
  displayName,
  groupName,
  inventoryWithCounts,
  labels,
  metrics,
  number,
  quantities,
  splitRows,
} from "../lib/inventory.js";
import { ArtworkDefs, GroupIcon, ProductIcon, pictures } from "./InventoryArt";
import { hasSupabase, supabase } from "../supabase";
import { fetchAll } from "../lib/data";
import { EquipmentTable } from "./InventoryTables";

const hiddenGroups = new Set([
  "Ferramentas manuais",
  "Acessórios e utensílios",
]);
const visibleCategories = categories.filter((name) => !hiddenGroups.has(name));

const modes = [
  ["grupo", "Por grupo", Layers],
  ["produto", "Por produto", Box],
  ["unidade", "Por unidade", ScanBarcode],
];
const issues = {
  obs: "Com observação",
  dup: "Plaqueta repetida",
  notag: "Sem plaqueta",
  nomarca: "Sem marca",
};
const reset = {
  query: "",
  location: "",
  issue: "",
  status: "",
  product: null,
  group: "",
  metric: 0,
  bySite: false,
};
const headers = [
  ["nome", "Produto"],
  ["obra", "Obra"],
  ["total", "Total"],
  ["inStock", "Em estoque"],
  ["active", "Cadastro"],
  ["latestMovement", "Última movimentação"],
];
const defaultSort = { key: "nome", order: 1 };
const dateFormat = new Intl.DateTimeFormat("pt-BR");
const timeFormat = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
});

function Select({ title, options, value, change }) {
  return (
    <span className="select-wrap">
      <select
        aria-label={title}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        <option value="">{title}</option>
        {options.map((v) => (
          <option key={v} value={v}>
            {title === "Todos os cadastros" ? issues[v] : v}
          </option>
        ))}
      </select>
      <ChevronDown size={16} />
    </span>
  );
}
function Filters({ filters, items, groups, apply, close }) {
  const [draft, setDraft] = useState(filters);
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  const field = (key, label, title, options) => (
    <label className="field wide">
      {label}
      <Select
        title={title}
        options={options}
        value={draft[key]}
        change={(value) => setDraft({ ...draft, [key]: value })}
      />
    </label>
  );
  return (
    <dialog
      ref={dialog}
      aria-label="Filtros"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply(draft);
        }}
      >
        <div className="dialog-heading">
          <h2>Filtros</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Fechar"
            onClick={close}
          >
            <X />
          </button>
        </div>
        <div className="fields">
          <label className="field wide">
            Agrupar por
            <span className="select-wrap">
              <select
                aria-label="Agrupar por"
                value={draft.bySite ? "obra" : "grupo"}
                onChange={(e) =>
                  setDraft({ ...draft, bySite: e.target.value === "obra" })
                }
              >
                <option value="grupo">Grupo de produtos</option>
                <option value="obra">Obra</option>
              </select>
              <ChevronDown size={16} />
            </span>
          </label>
          {field("group", "Grupo", "Todos os grupos", groups)}
          {field(
            "issue",
            "Cadastro",
            "Todos os cadastros",
            Object.keys(issues),
          )}
          {field(
            "status",
            "Situação",
            "Todas as situações",
            [...new Set(items.map((i) => i.status).filter(Boolean))].sort(
              compare,
            ),
          )}
        </div>
        <div className="dialog-footer">
          <button
            className="btn"
            type="button"
            onClick={() =>
              apply({
                ...reset,
                query: filters.query,
                location: filters.location,
              })
            }
          >
            Limpar filtros
          </button>
          <button className="btn primary">
            <Check size={16} />
            Aplicar filtros
          </button>
        </div>
      </form>
    </dialog>
  );
}

function Results({ rows, sort, sortBy, unit, grouped, select, dupTags }) {
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const table = useRef(null);
  const limit = grouped ? (more ? rows.length : 4) : 20;
  const current = Math.min(page, Math.floor((rows.length - 1) / limit));
  const shown = rows.slice(current * limit, current * limit + limit);
  function first() {
    const y = table.current.getBoundingClientRect().top;
    if (y < 0) window.scrollBy(0, y - 92);
  }
  return (
    <div ref={table}>
      {unit ? (
        <EquipmentTable items={shown} onSelect={select} dupTags={dupTags} />
      ) : (
        <div className="table-area">
          <table>
            <thead>
              <tr>
                {headers.map(([key, title]) => (
                  <th
                    className={key}
                    key={key}
                    aria-sort={
                      sort.key === key
                        ? sort.order === 1
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      onClick={() => {
                        setPage(0);
                        sortBy(key);
                      }}
                    >
                      {title}
                      {sort.key === key ? (
                        sort.order === 1 ? (
                          <ArrowUp />
                        ) : (
                          <ArrowDown />
                        )
                      ) : (
                        <ArrowUpDown />
                      )}
                    </button>
                  </th>
                ))}
                <th className="actions" aria-label="Ações" />
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const moved =
                  row.latestMovement && new Date(row.latestMovement);
                const name = displayName(row.nome);
                return (
                  <tr key={row.key} onClick={() => select(row)}>
                    <td className="nome">
                      <button className="product">
                        <ProductIcon name={name} group={row.group} />
                        <span>{name}</span>
                      </button>
                    </td>
                    <td className="obra">
                      <span className="location">
                        <MapPin size={15} />
                        {displayName(row.obra) || "—"}
                      </span>
                    </td>
                    <td className="total">
                      {number(row.total)}
                      {row.missingTotal && <sup>*</sup>}
                    </td>
                    <td className="inStock">
                      <span
                        className={
                          row.inventoryIsKnown && !row.inStock ? "no-stock" : ""
                        }
                      >
                        {row.inventoryIsKnown ? number(row.inStock) : "—"}
                      </span>
                    </td>
                    <td className="active">
                      <span className={"badge" + (row.active ? "" : " off")}>
                        <i />
                        {row.active ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td className="latestMovement">
                      <span className="stamp">
                        {moved ? dateFormat.format(moved) : "—"}
                        <span>{moved && timeFormat.format(moved)}</span>
                      </span>
                    </td>
                    <td className="actions">
                      <button
                        className="icon-button"
                        title="Ver detalhes e unidades"
                        aria-label={"Ver detalhes de " + name}
                      >
                        <Ellipsis size={20} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {grouped && rows.length > 4 && (
        <button
          className="all-rows"
          aria-expanded={more}
          onClick={() => {
            if (more) first();
            setMore(!more);
          }}
        >
          {more ? (
            <>
              Mostrar menos
              <ChevronUp size={16} />
            </>
          ) : (
            <>
              Ver todos os {number(rows.length)} produtos
              <ChevronDown size={16} />
            </>
          )}
        </button>
      )}
      {!grouped && rows.length > limit && (
        <div className="pager">
          <span>
            {number(current * limit + 1)}–
            {number(Math.min((current + 1) * limit, rows.length))} de{" "}
            {number(rows.length)}
          </span>
          <button
            className="icon-button"
            aria-label="Página anterior"
            disabled={!current}
            onClick={() => {
              setPage(current - 1);
              first();
            }}
          >
            <ChevronLeft />
          </button>
          <button
            className="icon-button"
            aria-label="Próxima página"
            disabled={(current + 1) * limit >= rows.length}
            onClick={() => {
              setPage(current + 1);
              first();
            }}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}

function CountDetails({ item, close }) {
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label="Contagem de estoque"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div className="dialog-heading">
        <h2>{displayName(item.nome)}</h2>
        <button
          className="icon-button"
          onClick={close}
          aria-label="Fechar contagem"
        >
          <X />
        </button>
      </div>
      <dl className="stock-detail">
        <dt>Obra</dt>
        <dd>{displayName(item.obra)}</dd>
        <dt>Grupo</dt>
        <dd>{groupName(item)}</dd>
        <dt>Quantidade total</dt>
        <dd>{item.missingTotal ? "Não informada" : number(item.quantidade)}</dd>
        <dt>Quantidade contada</dt>
        <dd>{number(item.noEstoque)}</dd>
        {!item.missingTotal && (
          <>
            <dt>Diferença entre total e contagem</dt>
            <dd>{number(item.quantidade - item.noEstoque)}</dd>
          </>
        )}
      </dl>
    </dialog>
  );
}

// Query the counted lots only while this page is open. All other modules still
// receive their original equipment list and continue to use its existing IDs.
export default function Inventory({ items: equipment, onSelect, ...props }) {
  const [counts, setCounts] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [lot, setLot] = useState(null);
  useEffect(() => {
    if (!hasSupabase) return;
    let active = true;
    fetchAll(() =>
      supabase
        .from("inventory_stock_counts")
        .select("id,job_id,product,total_quantity,counted_quantity,jobs(name)")
        .order("id"),
    )
      .then((rows) => {
        if (active) setCounts(rows);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const items = useMemo(
    () =>
      (counts === null
        ? equipment
        : inventoryWithCounts(equipment, counts)
      ).filter((item) => !hiddenGroups.has(groupName(item))),
    [equipment, counts],
  );
  const locations = useMemo(
    () => [...new Set(items.map((a) => a.obra).filter(Boolean))].sort(compare),
    [items],
  );
  if (hasSupabase && counts === null)
    return (
      <div className="inv-ui">
        <div className="shell canvas">
          <h1>Patrimônio</h1>
          {failed ? (
            <div className="empty" role="alert">
              <p>Não foi possível carregar as contagens de estoque.</p>
              <button
                className="btn"
                onClick={() => {
                  setFailed(false);
                  setAttempt((n) => n + 1);
                }}
              >
                Tentar novamente
              </button>
            </div>
          ) : (
            <p role="status">Carregando patrimônio…</p>
          )}
        </div>
      </div>
    );
  return (
    <>
      <InventoryList
        {...props}
        items={items}
        locations={locations}
        onSelect={(item) => (item.stockCount ? setLot(item) : onSelect(item))}
      />
      {lot && (
        <div className="inv-ui">
          <CountDetails item={lot} close={() => setLot(null)} />
        </div>
      )}
    </>
  );
}

function InventoryList({
  items,
  movements,
  locations,
  dupTags,
  onNew,
  onSelect,
  exportCsv,
  initialIssue,
}) {
  const [filters, setFilters] = useState({
    ...reset,
    issue: initialIssue || "",
  });
  const bySite = filters.bySite;
  const groups = useMemo(
    () => [...new Set(items.map(groupName))].sort(compare),
    [items],
  );
  const [expanded, setExpanded] = useState(null);
  const [view, setView] = useState(initialIssue != null ? "unidade" : "grupo");
  const [sort, setSort] = useState(defaultSort);
  const [showFilters, setShowFilters] = useState(false);
  const search = useRef(null);
  const unit = view === "unidade",
    grouped = view === "grupo";
  const totals = useMemo(() => metrics(items), [items]);
  const missingTotal = items.some((a) => a.missingTotal);
  const hasCounts = items.some((a) => a.stockCount);
  const filtered = useMemo(() => {
    return filterEquipment(items, { ...filters, duplicates: dupTags }).filter(
      (item) =>
        (!filters.group || groupName(item) === filters.group) &&
        (!filters.metric || quantities(item)[filters.metric] > 0),
    );
  }, [items, filters, dupTags]);
  const products = useMemo(
    () =>
      unit
        ? []
        : buildProductRows(
            filtered,
            movements,
            grouped && !bySite ? groupName : null,
          ).map((p) => ({ ...p, group: groupName(p) })),
    [filtered, movements, unit, grouped, bySite],
  );
  const rows = useMemo(() => {
    if (unit) return filtered;
    const value = (p) =>
      sort.key === "latestMovement"
        ? Date.parse(p.latestMovement) || 0
        : p[sort.key];
    return [...products].sort((a, b) => {
      const x = value(a),
        y = value(b);
      return (
        (typeof x === "string" ? compare(x, y) : Number(x) - Number(y)) *
        sort.order
      );
    });
  }, [filtered, products, sort, unit]);
  const sections = useMemo(
    () => (grouped ? splitRows(rows, bySite) : []),
    [rows, bySite, grouped],
  );
  const hasFilters = Object.entries(filters).some(
    ([key, value]) => key !== "bySite" && value,
  );
  const opened =
    expanded ??
    (hasFilters ? sections : sections.slice(0, 1)).map((g) => g.label);
  const allOpen = sections.every((g) => opened.includes(g.label));
  const extra = {
    group: filters.group,
    issue: issues[filters.issue],
    status: filters.status,
    metric: filters.metric ? labels[filters.metric] : "",
  };
  const chips = Object.entries(extra).filter(([, v]) => v);
  function apply(next) {
    if (showFilters && next.bySite !== bySite) setView("grupo");
    setFilters(next);
    setExpanded(null);
    setShowFilters(false);
  }
  function changeMode(next) {
    setView(next);
    setSort(defaultSort);
    apply(filters.product ? { ...reset, bySite } : filters);
  }
  function openProduct(row) {
    const matches = filtered.filter(
      (item) =>
        item.nome === row.nome &&
        item.obra === row.obra &&
        (!grouped || bySite || groupName(item) === row.group),
    );
    if (matches.length === 1) {
      onSelect(matches[0]);
      return;
    }
    setView("unidade");
    apply({
      ...filters,
      product: row.nome,
      query: row.nome,
      location: row.obra || "",
      group: grouped && !bySite ? row.group : filters.group,
    });
  }
  const results = {
    unit,
    grouped,
    sort,
    dupTags,
    select: unit ? onSelect : openProduct,
    sortBy: (key) =>
      setSort({
        key,
        order:
          sort.key === key ? -sort.order : key === "latestMovement" ? -1 : 1,
      }),
  };
  const version = JSON.stringify([filters, view]);
  useEffect(() => {
    function focus(e) {
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !document.querySelector(".overlay,dialog[open]") &&
        !e.target.matches("input,textarea,select")
      ) {
        e.preventDefault();
        search.current?.focus();
      }
    }
    document.addEventListener("keydown", focus);
    return () => document.removeEventListener("keydown", focus);
  }, []);
  return (
    <div className="inv-ui">
      <ArtworkDefs />
      <datalist id="inventory-groups">
        {[...new Set([...visibleCategories, ...groups])].map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="shell canvas">
        <div className="page-top">
          <div>
            <h1>Patrimônio</h1>
            <p>Gerencie as ferramentas e os bens das suas obras.</p>
          </div>
          <div className="page-actions">
            <button
              className="btn export"
              disabled={!filtered.length}
              onClick={() => exportCsv(filtered)}
              aria-label="Exportar CSV"
            >
              <Download size={17} />
              <span>Exportar CSV</span>
            </button>
            {onNew && (
              <button className="btn primary" onClick={onNew}>
                <Plus size={19} />
                Novo bem
              </button>
            )}
          </div>
        </div>
        <section className="metrics" aria-label="Resumo do patrimônio">
          {labels.map((name, i) => (
            <button
              key={name}
              className={"metric m" + i}
              aria-pressed={!!i && filters.metric === i}
              onClick={() =>
                apply(
                  i
                    ? { ...filters, metric: filters.metric === i ? 0 : i }
                    : reset,
                )
              }
            >
              <span>{name}</span>
              <strong>
                {number(totals[i])}
                {i === 0 && missingTotal && <sup>*</sup>}
              </strong>
              <img alt="" src={pictures[i]} />
            </button>
          ))}
        </section>
        {hasCounts && (
          <p className="stock-note">
            {missingTotal && (
              <span>
                * Onde falta o total, a soma usa a quantidade contada.{" "}
              </span>
            )}
            O estoque soma os bens disponíveis e as unidades contadas nos lotes.
          </p>
        )}
        <section className="panel">
          <div className="panel-controls">
            <div className="panel-top">
              <div className="panel-title">
                <h2>
                  {bySite && grouped ? "Bens por obra" : "Ferramentas e bens"}
                </h2>
                <span className="count" aria-live="polite">
                  {number(filtered.length)}{" "}
                  {filtered.length === 1 ? "registro" : "registros"}
                </span>
              </div>
              <div className="views" role="group" aria-label="Visualização">
                {modes.map(([mode, label, Icon]) => (
                  <button
                    key={mode}
                    aria-pressed={view === mode}
                    onClick={() => changeMode(mode)}
                  >
                    <Icon size={16} />
                    {bySite && mode === "grupo" ? "Por obra" : label}
                  </button>
                ))}
              </div>
            </div>
            <div className="toolbar">
              <div className="search">
                <Search size={18} />
                <input
                  aria-label="Buscar"
                  ref={search}
                  placeholder="Buscar produto, plaqueta, marca ou observação..."
                  value={filters.query}
                  onChange={(e) =>
                    apply({ ...filters, query: e.target.value, product: null })
                  }
                />
                {filters.query ? (
                  <button
                    className="icon-button"
                    aria-label="Limpar busca"
                    onClick={() =>
                      apply({ ...filters, query: "", product: null })
                    }
                  >
                    <X size={16} />
                  </button>
                ) : (
                  <kbd>/</kbd>
                )}
              </div>
              <div className="site-select">
                <MapPin size={17} />
                <Select
                  title="Todas as obras"
                  options={locations}
                  value={filters.location}
                  change={(location) =>
                    apply({ ...filters, location, product: null })
                  }
                />
              </div>
              <button
                className={"btn filters" + (chips.length ? " selected" : "")}
                onClick={() => setShowFilters(true)}
              >
                <SlidersHorizontal size={17} />
                Filtros {!!chips.length && <b>{chips.length}</b>}
              </button>
              {hasFilters && (
                <button className="clear" onClick={() => apply(reset)}>
                  <X size={15} />
                  Limpar
                </button>
              )}
              {grouped && !!sections.length && (
                <button
                  className="expand"
                  onClick={() =>
                    setExpanded(allOpen ? [] : sections.map((g) => g.label))
                  }
                >
                  {allOpen ? (
                    <>
                      <ChevronsDownUp size={17} />
                      Recolher todos
                    </>
                  ) : (
                    <>
                      <ChevronsUpDown size={17} />
                      Expandir todos
                    </>
                  )}
                </button>
              )}
            </div>
            {!!chips.length && (
              <div className="tags">
                {chips.map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => apply({ ...filters, [key]: reset[key] })}
                  >
                    {label}
                    <X size={14} />
                  </button>
                ))}
              </div>
            )}
          </div>
          {!rows.length ? (
            <div className="empty">
              <SearchX size={32} />
              <h3>Nenhum resultado encontrado</h3>
              <p>Confira a busca ou ajuste os filtros.</p>
              {hasFilters && (
                <button className="btn" onClick={() => apply(reset)}>
                  Limpar filtros
                </button>
              )}
            </div>
          ) : !grouped ? (
            <Results key={version} {...results} rows={rows} />
          ) : (
            sections.map((g) => {
              const open = opened.includes(g.label);
              return (
                <section className="group" key={g.label}>
                  <button
                    className={"group-head" + (open ? " open" : "")}
                    aria-expanded={open}
                    onClick={() =>
                      setExpanded(
                        open
                          ? opened.filter((t) => t !== g.label)
                          : [...opened, g.label],
                      )
                    }
                  >
                    <ChevronRight className="group-arrow" size={18} />
                    <GroupIcon group={g.label} site={bySite} />
                    <span className="group-name">{g.label}</span>
                    <span
                      className="group-count"
                      title={
                        g.records === 1
                          ? "1 registro"
                          : number(g.records) + " registros"
                      }
                    >
                      {number(g.records)}
                    </span>
                    <span className="group-summary">
                      <span>
                        <b>
                          {number(g.total)}
                          {g.missingTotal && <sup>*</sup>}
                        </b>{" "}
                        {g.total === 1 ? "bem" : "bens"}
                      </span>
                      <span
                        title={g.known ? "" : "Estoque parcialmente informado"}
                      >
                        <b>{g.known ? number(g.stock) : "—"}</b> em estoque
                      </span>
                    </span>
                  </button>
                  {open && <Results key={version} {...results} rows={g.rows} />}
                </section>
              );
            })
          )}
        </section>
      </div>
      {showFilters && (
        <Filters
          {...{ filters, items, groups, apply }}
          close={() => setShowFilters(false)}
        />
      )}
    </div>
  );
}
