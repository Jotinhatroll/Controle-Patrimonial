import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase, hasSupabase, configurationError } from "./supabase";
import {
  Boxes,
  LayoutDashboard,
  Package,
  Wrench,
  FileBarChart,
  Users,
  Search,
  Plus,
  Bell,
  LogOut,
  ArrowRightLeft,
  CheckCircle2,
  X,
  Save,
  RefreshCw,
  Download,
  ClipboardCheck,
  Activity,
} from "lucide-react";
import importedAssets from "@inventory-seed";

import {
  money,
  norm,
  hasObs,
  missingTag,
  duplicateTags,
  downloadCsv,
  readLocalArray,
  validateEquipment,
  buildProductRows,
  filterEquipment,
  newId,
  canManage,
  canOperate,
  pendingRequest,
  requestLabels,
  mapAudit,
} from "./lib/domain.js";
import { fetchAll } from "./lib/data.js";
import AuditItem from "./components/AuditItem.jsx";
import {
  EquipmentTable,
  ProductTable,
  MovementTable,
} from "./components/InventoryTables.jsx";
import OverviewDashboard from "./components/OverviewDashboard.jsx";
import AssetAnalysis from "./components/AssetAnalysis.jsx";
import { validateAcquisition, todayISO } from "./lib/analysis.js";

const demo = importedAssets;
const localDemoRequests = [];
function exportCsv(items) {
  const cols = [
    ["id", "ID interno"],
    ["patrimonio", "Patrimônio"],
    ["nome", "Equipamento"],
    ["marca", "Marca"],
    ["obra", "Localização"],
    ["quantidade", "Quantidade"],
    ["emUso", "Em uso"],
    ["noEstoque", "No estoque"],
    ["status", "Situação"],
    ["condicao", "Condição"],
    ["observacao", "Observação"],
  ];
  downloadCsv(
    [cols.map((c) => c[1]), ...items.map((x) => cols.map((c) => x[c[0]]))],
    "patrimonio-" + new Date().toISOString().slice(0, 10) + ".csv",
  );
}
const initialEquipmentForm = {
  patrimonio: "",
  nome: "",
  descricao: "",
  detalhe: "",
  descricaoEtiqueta: "",
  referencia1: "",
  referencia2: "",
  marca: "",
  grupo: "",
  unidade: "Unidade",
  checklist: "",
  categoria: "Ferramenta",
  codigoBarras: "",
  ca: "",
  obra: "Almoxarifado central",
  setor: "",
  centroCusto: "",
  responsavel: "",
  valor: "",
  purchaseDate: "",
  usefulLifeMonths: "",
  purchaseLocation: "",
  condicao: "Boa",
  ativo: true,
  controladoPorItem: false,
  retiradaUnica: false,
  imagem: "",
};

const detailLabels = {
  descricao: "Descrição",
  detalhe: "Detalhe",
  descricaoEtiqueta: "Descrição da etiqueta",
  referencia1: "Referência 1",
  referencia2: "Referência 2",
  grupo: "Grupo",
  unidade: "Unidade",
  checklist: "Checklist",
  codigoBarras: "Código de barras",
  ca: "C.A.",
  cadastroOriginal: "Cadastro original",
};

const statusLabels = {
  disponivel: "Disponível",
  em_obra: "Em obra",
  em_manutencao: "Em manutenção",
  baixado: "Baixado",
};

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!hasSupabase);
  const [login, setLogin] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!hasSupabase) return;
    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setUser(session?.user || null);
        setReady(true);
      }
    });
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (active) {
          if (error) setError(error.message);
          setUser(data.session?.user || null);
          setReady(true);
        }
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          setReady(true);
        }
      });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);
  async function signIn(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: login.email.trim(),
        password: login.password,
      });
      if (error) throw error;
      setLogin({ email: "", password: "" });
    } catch (e) {
      setError(e.message || "Não foi possível entrar.");
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }
  if (configurationError)
    return (
      <div className="login">
        <div className="login-card">
          <h2>Configuração inválida</h2>
          <p role="alert">{configurationError}</p>
        </div>
      </div>
    );
  if (!ready) return <div className="loading">Verificando sessão...</div>;
  if (hasSupabase && !user)
    return (
      <div className="login">
        <div className="login-card">
          <div className="brand-mark">
            <Boxes />
          </div>
          <p className="eyebrow">DEPARTAMENTO DE SUPRIMENTOS</p>
          <h1>Gestão Patrimonial</h1>
          <p className="muted">Entre com seu usuário corporativo.</p>
          <form onSubmit={signIn}>
            <label>
              E-mail
              <input
                type="email"
                autoComplete="email"
                required
                value={login.email}
                onChange={(e) => setLogin({ ...login, email: e.target.value })}
              />
            </label>
            <label>
              Senha
              <input
                type="password"
                autoComplete="current-password"
                required
                value={login.password}
                onChange={(e) =>
                  setLogin({ ...login, password: e.target.value })
                }
              />
            </label>
            <button disabled={busy} className="primary full">
              {busy ? "Entrando..." : "Entrar"}
            </button>
          </form>
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    );
  return <Workspace key={user?.id || "demo"} user={user} signOut={signOut} />;
}

function Workspace({ user, signOut }) {
  const [page, setPage] = useState("Visão geral");
  const [items, setItems] = useState(() => {
    if (hasSupabase) return [];
    const saved = readLocalArray("patrimonio-equipment", demo);
    const ids = new Set(saved.map((x) => x.id));
    return [
      ...saved,
      ...demo.filter((x) => x.id.startsWith("EQ-EST") && !ids.has(x.id)),
    ];
  });
  const [movements, setMovements] = useState(() =>
    hasSupabase ? [] : readLocalArray("patrimonio-movements", []),
  );
  const [requests, setRequests] = useState(() =>
    hasSupabase ? [] : readLocalArray("patrimonio-requests", localDemoRequests),
  );
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState("");
  const [form, setForm] = useState(initialEquipmentForm);
  const [movementForm, setMovementForm] = useState({
    type: "Transferência",
    destination: "",
    notes: "",
  });
  const [notice, setNotice] = useState("");
  const [profiles, setProfiles] = useState([]);
  const [role, setRole] = useState(hasSupabase ? null : "admin");
  const [costTotal, setCostTotal] = useState(null);
  const [maintenanceRecords, setMaintenanceRecords] = useState(() =>
    hasSupabase ? [] : readLocalArray("patrimonio-maintenance-records-v1", []),
  );
  const [loaded, setLoaded] = useState(!hasSupabase);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const actionLock = useRef(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [productFilter, setProductFilter] = useState(null);
  const [requestForm, setRequestForm] = useState({
    equipmentId: "",
    description: "",
    urgency: "normal",
  });
  const manage = canManage(role),
    operate = canOperate(role);
  async function runAction(action) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setNotice(error?.message || "Não foi possível concluir a operação.");
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }
  async function refreshAfterWrite(load) {
    try {
      return await load();
    } catch (error) {
      setModal("");
      setSelected(null);
      setActiveAudit(null);
      setLoadError(
        "A operação foi gravada, mas a atualização da tela falhou. Tente recarregar os dados sem repetir a operação. " +
          (error.message || ""),
      );
      setLoaded(false);
      return null;
    }
  }
  const guarded =
    (fn) =>
    (...args) => {
      args[0]?.preventDefault?.();
      return runAction(() => fn(...args));
    };
  const [selected, setSelected] = useState(null);
  const [view, setView] = useState("produto");
  const [locFilter, setLocFilter] = useState("");
  const [issue, setIssue] = useState("");
  const [editForm, setEditForm] = useState({});
  const [audits, setAudits] = useState(() =>
    hasSupabase ? [] : readLocalArray("patrimonio-audits", []),
  );
  const [activeAudit, setActiveAudit] = useState(null);
  const [auditLocation, setAuditLocation] = useState("");
  const [auditNote, setAuditNote] = useState("");
  const [auditDrafts, setAuditDrafts] = useState({});

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !actionLock.current) {
        if (modal) setModal("");
        else setSelected(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (hasSupabase) return;
    try {
      localStorage.setItem("patrimonio-equipment", JSON.stringify(items));
      localStorage.setItem("patrimonio-movements", JSON.stringify(movements));
      localStorage.setItem("patrimonio-requests", JSON.stringify(requests));
      localStorage.setItem("patrimonio-audits", JSON.stringify(audits));
      localStorage.setItem(
        "patrimonio-maintenance-records-v1",
        JSON.stringify(maintenanceRecords),
      );
    } catch (error) {
      console.error(
        "Não foi possível salvar os dados demonstrativos neste navegador.",
        error,
      );
      setNotice(
        "Não foi possível salvar os dados neste navegador. Verifique o espaço disponível.",
      );
    }
  }, [items, movements, requests, audits, maintenanceRecords]);

  async function refreshAll() {
    setLoadError("");
    setLoaded(false);
    try {
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("role, active")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw error;
      if (!profile?.active)
        throw new Error(
          "Perfil não cadastrado ou inativo. Procure o administrador.",
        );
      setRole(profile.role);
      await Promise.all([
        loadEquipment(),
        loadRequests(),
        loadMovements(),
        loadProfiles(),
        loadAudits(),
        canManage(profile.role)
          ? loadMaintenanceCosts()
          : Promise.resolve(setCostTotal(null)),
      ]);
      setLoaded(true);
    } catch (error) {
      setLoadError(error.message || "Falha ao carregar os dados.");
    }
  }
  useEffect(() => {
    if (hasSupabase) refreshAll();
  }, []);
  async function loadMaintenanceCosts() {
    const rows = await fetchAll(() =>
      supabase
        .from("maintenance_records")
        .select("id,equipment_id,service_date,description,supplier,cost")
        .order("id"),
    );
    setCostTotal(rows.reduce((sum, r) => sum + Number(r.cost || 0), 0));
    setMaintenanceRecords(
      rows.map((r) => ({
        id: r.id,
        equipmentId: r.equipment_id,
        serviceDate: r.service_date,
        description: r.description,
        supplier: r.supplier || "",
        cost: Number(r.cost || 0),
      })),
    );
  }
  async function loadEquipment() {
    const data = await fetchAll(() =>
      supabase
        .from("equipment")
        .select(
          "*, jobs(name), responsible:profiles!equipment_responsible_profile_id_fkey(full_name)",
        )
        .order("created_at", { ascending: false })
        .order("id"),
    );
    if (data) {
      setItems(
        data.map((x) => ({
          ...(x.details || {}),
          id: x.id,
          patrimonio: x.asset_tag ?? x.serial_number ?? "",
          serialNumber: x.serial_number || "",
          nome: x.name,
          categoria: x.category || "Não informado",
          marca: x.brand || "",
          obra:
            x.status === "baixado"
              ? "Não definida"
              : x.jobs?.name || x.purchase_location || "Não definida",
          jobId: x.current_job_id || null,
          setor: x.sector || "",
          centroCusto: x.cost_center || "",
          responsavel: x.responsible?.full_name || "",
          status:
            x.details?.quantidade !== undefined
              ? "Cadastrado"
              : statusLabels[x.status] || "Não informado",
          condicao: x.condition || "Não avaliada",
          observacao: x.notes || "",
          valor: Number(x.purchase_value || 0),
          purchaseDate: x.purchase_date || "",
          usefulLifeMonths: x.useful_life_months ?? "",
          purchaseLocation: x.purchase_location || "",
          manutencoes: 0,
          custo: 0,
        })),
      );
    }
  }

  async function loadMovements() {
    const data = await fetchAll(() =>
      supabase
        .from("equipment_movements")
        .select("*, equipment(name, asset_tag, serial_number)")
        .order("movement_date", { ascending: false })
        .order("id"),
    );
    if (data)
      setMovements(
        data.map((m) => ({
          id: m.id,
          equipmentId: m.equipment_id,
          equipmentName: m.equipment?.name || "Bem",
          type: m.movement_type || m.reason || "Movimentação",
          origin: m.from_location || "—",
          destination: m.to_location || "—",
          notes: m.notes || "",
          date: m.movement_date,
        })),
      );
  }

  async function loadProfiles() {
    setProfiles(
      await fetchAll(() =>
        supabase
          .from("profiles")
          .select("id, full_name")
          .order("full_name")
          .order("id"),
      ),
    );
  }

  async function loadRequests() {
    const data = await fetchAll(() =>
      supabase
        .from("maintenance_requests")
        .select("*, equipment(name, asset_tag, serial_number), jobs(name)")
        .order("requested_at", { ascending: false })
        .order("id"),
    );
    if (data) {
      setRequests(
        data.map((r) => ({
          id: r.id,
          equipment: r.equipment?.name || "Equipamento não identificado",
          origin: r.jobs?.name || "Local não informado",
          description: r.description,
          date: r.requested_at
            ? new Date(r.requested_at).toLocaleDateString("pt-BR")
            : "",
          status: requestLabels[r.status] || "Situação desconhecida",
          urgency: r.urgency,
        })),
      );
    }
  }

  async function loadAudits() {
    const [sessions, rows] = await Promise.all([
      fetchAll(() =>
        supabase
          .from("asset_audits")
          .select("*, jobs(name)")
          .order("created_at", { ascending: false })
          .order("id"),
      ),
      fetchAll(() =>
        supabase
          .from("asset_audit_items")
          .select("*")
          .order("created_at")
          .order("id"),
      ),
    ]);
    const byAudit = new Map();
    for (const row of rows) {
      if (!byAudit.has(row.audit_id)) byAudit.set(row.audit_id, []);
      byAudit.get(row.audit_id).push(row);
    }
    const mapped = sessions.map((a) => mapAudit(a, byAudit.get(a.id) || []));
    setAudits(mapped);
    return mapped;
  }

  async function startAudit(e) {
    e.preventDefault();
    if (!operate) return;
    const location = auditLocation.trim();
    if (!location) {
      setNotice("Selecione uma obra para iniciar a conferência.");
      return;
    }
    const assets = items.filter(
      (x) =>
        x.obra === location &&
        x.quantidade === undefined &&
        x.status !== "Baixado",
    );
    if (!assets.length) {
      setNotice(
        "Não há equipamentos individuais cadastrados nessa localização.",
      );
      return;
    }
    const audit = {
      id: newId("AUD"),
      location,
      createdAt: new Date().toISOString(),
      status: "Em andamento",
      notes: auditNote,
      items: assets.map((x) => ({
        id: `AI-${x.id}`,
        equipmentId: x.id,
        patrimonio: x.patrimonio || "",
        nome: x.nome,
        expectedLocation: x.obra || location,
        status: "Pendente",
        notes: "",
        checkedAt: null,
      })),
    };
    if (hasSupabase && user) {
      try {
        const { data: id, error } = await supabase.rpc("start_asset_audit", {
          p_location: location,
          p_notes: auditNote.trim() || null,
        });
        if (error) throw error;
        const sessions = await refreshAfterWrite(loadAudits);
        if (!sessions) return;
        const fresh = sessions.find((a) => a.id === id);
        if (!fresh)
          throw new Error(
            "Conferência criada, mas não foi possível carregar seus dados. Atualize a página.",
          );
        setActiveAudit(fresh);
      } catch (error) {
        setNotice(`Não foi possível iniciar a conferência: ${error.message}`);
        return;
      }
    } else {
      setAudits((v) => [audit, ...v]);
      setActiveAudit(audit);
    }
    setAuditNote("");
    setAuditDrafts({});
    setNotice(`Conferência iniciada com ${assets.length} equipamentos.`);
  }

  async function updateAuditItem(itemId, status, notes = "") {
    if (!activeAudit || activeAudit.status === "Concluída" || !operate) return;
    if (hasSupabase && user) {
      const dbStatus =
        status === "Encontrado"
          ? "encontrado"
          : status === "Não encontrado"
            ? "nao_encontrado"
            : status === "Divergente"
              ? "divergente"
              : "pendente";
      const { error } = await supabase
        .from("asset_audit_items")
        .update({
          status: dbStatus,
          notes: notes || null,
          checked_at: status === "Pendente" ? null : new Date().toISOString(),
          checked_by: user.id,
        })
        .eq("id", itemId)
        .eq("audit_id", activeAudit.id)
        .select("id")
        .single();
      if (error) {
        setNotice(`Não foi possível atualizar o item: ${error.message}`);
        return;
      }
    }
    setAuditDrafts((d) => {
      const next = { ...d };
      delete next[itemId];
      return next;
    });
    const patch = (a) => ({
      ...a,
      items: a.items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status,
              notes,
              checkedAt:
                status === "Pendente" ? null : new Date().toISOString(),
            }
          : i,
      ),
    });
    setActiveAudit(patch);
    if (!hasSupabase)
      setAudits((v) => v.map((a) => (a.id === activeAudit.id ? patch(a) : a)));
    else {
      const fresh = await refreshAfterWrite(loadAudits);
      if (fresh)
        setActiveAudit(fresh.find((a) => a.id === activeAudit.id) || null);
    }
  }

  async function closeAudit() {
    if (!activeAudit || activeAudit.status === "Concluída" || !operate) return;
    if (Object.keys(auditDrafts).length) {
      setNotice(
        "Há observações não salvas. Use Salvar observação antes de encerrar.",
      );
      return;
    }
    const pendingItems = activeAudit.items.filter(
      (i) => i.status === "Pendente",
    ).length;
    if (
      pendingItems &&
      !window.confirm(
        `Ainda existem ${pendingItems} itens pendentes. Deseja encerrar mesmo assim?`,
      )
    )
      return;
    if (hasSupabase && user) {
      const { error } = await supabase
        .from("asset_audits")
        .update({ status: "concluida", closed_at: new Date().toISOString() })
        .eq("id", activeAudit.id)
        .eq("status", "em_andamento")
        .select("id")
        .single();
      if (error) {
        setNotice(`Não foi possível encerrar a conferência: ${error.message}`);
        return;
      }
    }
    const closed = {
      ...activeAudit,
      status: "Concluída",
      closedAt: new Date().toISOString(),
    };
    setActiveAudit(closed);
    if (!hasSupabase)
      setAudits((v) => v.map((a) => (a.id === closed.id ? closed : a)));
    else {
      const fresh = await refreshAfterWrite(loadAudits);
      if (fresh)
        setActiveAudit(fresh.find((a) => a.id === activeAudit.id) || null);
    }
    setNotice("Conferência encerrada. O histórico foi preservado.");
  }

  function exportAudit(audit) {
    if (!audit) return;
    const rows = [
      [
        "ID conferência",
        "Obra",
        "Início",
        "Encerramento",
        "ID bem",
        "Patrimônio",
        "Equipamento",
        "Localização esperada",
        "Resultado",
        "Observação",
        "Conferido em",
      ],
      ...audit.items.map((i) => [
        audit.id,
        audit.location,
        audit.createdAt,
        audit.closedAt,
        i.equipmentId,
        i.patrimonio,
        i.nome,
        i.expectedLocation,
        i.status,
        i.notes,
        i.checkedAt,
      ]),
    ];
    downloadCsv(
      rows,
      "conferencia-" +
        norm(audit.location).replace(/[^a-z0-9]+/g, "-") +
        "-" +
        new Date().toISOString().slice(0, 10) +
        ".csv",
    );
  }

  async function findOrCreateJob(name) {
    const cleanName = name.trim();
    if (!cleanName) return null;
    const { data: existing, error: lookupError } = await supabase
      .from("jobs")
      .select("id")
      .ilike("name", cleanName.replace(/[\\%_]/g, "\\$&"))
      .limit(1)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) return existing.id;
    const { data, error } = await supabase
      .from("jobs")
      .insert({
        code: cleanName
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .toUpperCase(),
        name: cleanName,
      })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  }

  async function addEquipment(e) {
    e.preventDefault();
    if (!manage) return;
    const validation = validateEquipment(form) || validateAcquisition(form);
    if (validation) {
      setNotice(validation);
      return;
    }
    if (hasSupabase && user) {
      let jobId;
      try {
        jobId = await findOrCreateJob(form.obra);
      } catch (error) {
        setNotice(error.message);
        return;
      }
      const payload = {
        asset_tag: form.patrimonio.trim() || null,
        name: form.nome.trim(),
        category: form.categoria,
        current_job_id: jobId,
        sector: form.setor || null,
        cost_center: form.centroCusto || null,
        responsible_profile_id: form.responsavel || null,
        purchase_value: Number(form.valor || 0),
        purchase_date: form.purchaseDate || null,
        useful_life_months: form.usefulLifeMonths
          ? Number(form.usefulLifeMonths)
          : null,
        purchase_location: form.purchaseLocation.trim() || null,
        condition: form.condicao,
        status: "disponivel",
        brand: form.marca || null,
        details: {
          ...Object.fromEntries(
            Object.keys(detailLabels)
              .filter((k) => form[k])
              .map((k) => [k, form[k]]),
          ),
          ativo: form.ativo,
          controladoPorItem: form.controladoPorItem,
          retiradaUnica: form.retiradaUnica,
        },
        created_by: user.id,
      };
      const { error } = await supabase.from("equipment").insert(payload);
      if (error) {
        setNotice(error.message);
        return;
      }
      await refreshAfterWrite(loadEquipment);
    } else {
      setItems((v) => [
        {
          id: newId("EQ"),
          patrimonio: form.patrimonio.trim(),
          nome: form.nome.trim(),
          categoria: form.categoria,
          descricao: form.descricao,
          detalhe: form.detalhe,
          descricaoEtiqueta: form.descricaoEtiqueta,
          referencia1: form.referencia1,
          referencia2: form.referencia2,
          marca: form.marca,
          grupo: form.grupo,
          unidade: form.unidade,
          checklist: form.checklist,
          codigoBarras: form.codigoBarras,
          ca: form.ca,
          ativo: form.ativo,
          controladoPorItem: form.controladoPorItem,
          retiradaUnica: form.retiradaUnica,
          imagem: form.imagem,
          obra: form.obra.trim(),
          setor: form.setor,
          centroCusto: form.centroCusto,
          responsavel: form.responsavel,
          status: "Disponível",
          condicao: form.condicao,
          valor: Number(form.valor || 0),
          purchaseDate: form.purchaseDate,
          usefulLifeMonths: form.usefulLifeMonths
            ? Number(form.usefulLifeMonths)
            : "",
          purchaseLocation: form.purchaseLocation.trim(),
          manutencoes: 0,
          custo: 0,
        },
        ...v,
      ]);
    }
    setModal("");
    setForm(initialEquipmentForm);
    setNotice("Equipamento cadastrado.");
  }

  async function updateAcquisition(form) {
    if (!manage) throw new Error("Perfil sem autorização.");
    const validation = validateAcquisition(form);
    if (validation) throw new Error(validation);
    const changes = {
      valor: Number(form.valor || 0),
      purchaseDate: form.purchaseDate || "",
      usefulLifeMonths: form.usefulLifeMonths
        ? Number(form.usefulLifeMonths)
        : "",
      purchaseLocation: form.purchaseLocation.trim(),
    };
    if (hasSupabase && user) {
      const { error } = await supabase
        .from("equipment")
        .update({
          purchase_value: changes.valor,
          purchase_date: changes.purchaseDate || null,
          useful_life_months: changes.usefulLifeMonths || null,
          purchase_location: changes.purchaseLocation || null,
        })
        .eq("id", form.id)
        .select("id")
        .single();
      if (error) throw error;
      await refreshAfterWrite(loadEquipment);
    } else
      setItems((v) =>
        v.map((i) => (i.id === form.id ? { ...i, ...changes } : i)),
      );
  }
  async function saveMaintenanceRecord(form) {
    if (!manage) throw new Error("Perfil sem autorização.");
    if (
      !items.some(
        (x) => x.id === form.equipmentId && x.quantidade === undefined,
      )
    )
      throw new Error("Selecione um equipamento individual.");
    if (
      !form.serviceDate ||
      form.serviceDate > todayISO() ||
      !form.description.trim() ||
      !Number.isFinite(form.cost) ||
      form.cost < 0
    )
      throw new Error("Dados de manutenção inválidos.");
    if (hasSupabase && user) {
      const payload = {
        equipment_id: form.equipmentId,
        service_date: form.serviceDate,
        description: form.description,
        supplier: form.supplier || null,
        cost: form.cost,
      };
      const result = form.id
        ? await supabase
            .from("maintenance_records")
            .update(payload)
            .eq("id", form.id)
            .select("id")
            .single()
        : await supabase
            .from("maintenance_records")
            .insert({ ...payload, recorded_by: user.id })
            .select("id")
            .single();
      if (result.error) throw result.error;
      await refreshAfterWrite(loadMaintenanceCosts);
    } else
      setMaintenanceRecords((v) =>
        form.id
          ? v.map((r) => (r.id === form.id ? { ...form } : r))
          : [{ ...form, id: newId("MAN") }, ...v],
      );
  }
  async function removeMaintenanceRecord(id) {
    if (!manage) throw new Error("Perfil sem autorização.");
    if (hasSupabase && user) {
      const { error } = await supabase
        .from("maintenance_records")
        .delete()
        .eq("id", id)
        .select("id")
        .single();
      if (error) throw error;
      await refreshAfterWrite(loadMaintenanceCosts);
    } else setMaintenanceRecords((v) => v.filter((r) => r.id !== id));
  }
  async function recordMovement(e) {
    e.preventDefault();
    const item = selected;
    if (
      !manage ||
      !item ||
      item.quantidade !== undefined ||
      item.status === "Baixado"
    )
      return;
    if (movementForm.type === "Baixa" && !movementForm.notes.trim()) {
      setNotice("Informe o motivo da baixa.");
      return;
    }
    const destination =
      movementForm.type === "Baixa" ? "" : movementForm.destination.trim();
    if (
      ["Transferência", "Empréstimo", "Devolução"].includes(
        movementForm.type,
      ) &&
      !destination
    ) {
      setNotice("Informe o destino da movimentação.");
      return;
    }
    const statusByType = {
      Transferência: "em_obra",
      Empréstimo: "em_obra",
      Devolução: "disponivel",
      Manutenção: "em_manutencao",
      Baixa: "baixado",
    };
    const nextStatus = statusByType[movementForm.type];
    if (hasSupabase && user) {
      let destinationJobId = null;
      try {
        if (destination) destinationJobId = await findOrCreateJob(destination);
        const { error } = await supabase.rpc("record_equipment_movement", {
          p_equipment_id: item.id,
          p_to_job_id: destinationJobId,
          p_movement_type: movementForm.type,
          p_new_status: nextStatus,
          p_notes: movementForm.notes.trim() || null,
        });
        if (error) throw error;
        await refreshAfterWrite(() =>
          Promise.all([loadEquipment(), loadMovements()]),
        );
        setSelected((current) =>
          current
            ? {
                ...current,
                obra:
                  movementForm.type === "Baixa"
                    ? "Não definida"
                    : destination || current.obra,
                status: statusLabels[nextStatus],
              }
            : current,
        );
      } catch (error) {
        setNotice(error.message);
        return;
      }
    } else {
      const nextStatusLabel = statusLabels[nextStatus];
      const movement = {
        id: newId("MOV"),
        equipmentId: item.id,
        equipmentName: item.nome,
        type: movementForm.type,
        origin: item.obra || "—",
        destination:
          destination || (movementForm.type === "Manutenção" ? item.obra : "—"),
        notes: movementForm.notes.trim(),
        date: new Date().toISOString(),
      };
      setItems((current) =>
        current.map((asset) =>
          asset.id === item.id
            ? {
                ...asset,
                obra:
                  movementForm.type === "Baixa"
                    ? "Não definida"
                    : destination || asset.obra,
                status: nextStatusLabel,
                jobId: null,
              }
            : asset,
        ),
      );
      setMovements((current) => [movement, ...current]);
      setSelected((current) =>
        current
          ? {
              ...current,
              obra:
                movementForm.type === "Baixa"
                  ? "Não definida"
                  : destination || current.obra,
              status: nextStatusLabel,
            }
          : current,
      );
    }
    setModal("");
    setMovementForm({ type: "Transferência", destination: "", notes: "" });
    setNotice("Movimentação registrada e incluída no histórico.");
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (!manage || !selected) return;
    const f = editForm;
    const validation = validateEquipment({ nome: f.nome, valor: f.valor });
    if (validation) {
      setNotice(validation);
      return;
    }
    const changes = {
      nome: f.nome.trim(),
      patrimonio: String(f.patrimonio ?? "").trim(),
      marca: f.marca || "",
      setor: f.setor || "",
      centroCusto: f.centroCusto || "",
      valor: Number(f.valor || 0),
      condicao: f.condicao || "",
      observacao: f.observacao || "",
    };
    if (hasSupabase && user) {
      const payload = {
        name: changes.nome,
        brand: changes.marca || null,
        sector: changes.setor || null,
        cost_center: changes.centroCusto || null,
        purchase_value: changes.valor,
        condition: changes.condicao,
        notes: changes.observacao || null,
      };
      if (changes.patrimonio !== selected.patrimonio)
        payload.asset_tag = changes.patrimonio || "";
      const { error } = await supabase
        .from("equipment")
        .update(payload)
        .eq("id", selected.id)
        .select("id")
        .single();
      if (error) {
        setNotice(error.message);
        return;
      }
      await refreshAfterWrite(loadEquipment);
    } else {
      setItems((v) =>
        v.map((x) => (x.id === selected.id ? { ...x, ...changes } : x)),
      );
    }
    setSelected((current) => ({ ...current, ...changes }));
    setModal("");
    setNotice("Alterações salvas.");
  }

  async function decide(id, status) {
    if (!manage || !pendingRequest(requests.find((r) => r.id === id) || {}))
      return;
    if (hasSupabase && user) {
      const supabaseStatus = status === "Aprovada" ? "aprovada" : "reprovada";
      const { error } = await supabase
        .from("maintenance_requests")
        .update({
          status: supabaseStatus,
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", id)
        .in("status", ["solicitada", "em_analise"])
        .select("id")
        .single();
      if (error) {
        setNotice(error.message);
        return;
      }
      await refreshAfterWrite(loadRequests);
    } else {
      setRequests((v) => v.map((r) => (r.id === id ? { ...r, status } : r)));
    }
    setNotice(
      status === "Aprovada"
        ? "Solicitação aprovada pelo Suprimentos."
        : "Solicitação reprovada pelo Suprimentos.",
    );
  }

  async function submitRequest(e) {
    e.preventDefault();
    if (!operate) return;
    const asset = items.find(
      (i) =>
        i.id === requestForm.equipmentId &&
        i.quantidade === undefined &&
        i.status !== "Baixado",
    );
    const description = requestForm.description.trim();
    if (!asset || !description) {
      setNotice("Selecione um equipamento e descreva o problema.");
      return;
    }
    if (hasSupabase) {
      const { error } = await supabase.from("maintenance_requests").insert({
        equipment_id: asset.id,
        job_id: asset.jobId || null,
        requested_by: user.id,
        description,
        urgency: requestForm.urgency,
      });
      if (error) throw error;
      await refreshAfterWrite(loadRequests);
    } else {
      setRequests((v) => [
        {
          id: newId("SOL"),
          equipment: asset.nome,
          origin: asset.obra,
          description,
          urgency: requestForm.urgency,
          date: new Date().toLocaleDateString("pt-BR"),
          status: "Aguardando suprimentos",
        },
        ...v,
      ]);
    }
    setModal("");
    setRequestForm({ equipmentId: "", description: "", urgency: "normal" });
    setNotice("Solicitação de manutenção registrada.");
  }
  const locations = useMemo(
    () =>
      [...new Set(items.map((x) => x.obra).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [items],
  );
  const dupTags = useMemo(() => duplicateTags(items), [items]);
  const clearFilters = () => {
    setSearch("");
    setLocFilter("");
    setIssue("");
    setStatusFilter("");
    setProductFilter(null);
  };
  const openList = (kind = "") => {
    clearFilters();
    setIssue(kind);
    setView("unidade");
    setPage("Patrimônio");
  };
  const pending = requests.filter(pendingRequest).length;
  const field = (f, set, key, label, props = {}) => (
    <label>
      {label}
      <input
        {...props}
        value={f[key] ?? ""}
        onChange={(e) => set({ ...f, [key]: e.target.value })}
      />
    </label>
  );
  const tagWarning = (tag, id) =>
    norm(tag).trim() &&
    items.some(
      (x) => x.id !== id && norm(x.patrimonio).trim() === norm(tag).trim(),
    ) && (
      <p className="tag-warning" role="alert">
        Já existe outro bem com a plaqueta {tag}.
      </p>
    );
  const filtered = useMemo(
    () =>
      filterEquipment(items, {
        query: search,
        location: locFilter,
        issue,
        status: statusFilter,
        product: productFilter,
        duplicates: dupTags,
      }),
    [items, search, locFilter, issue, statusFilter, productFilter, dupTags],
  );
  const duplicated = items.filter(
    (x) => x.quantidade === undefined && dupTags.has(norm(x.patrimonio).trim()),
  ).length;
  const withObs = items.filter(hasObs).length;
  const total = items.length,
    maintenance = items.filter((x) => x.status === "Em manutenção").length,
    noTag = items.filter(missingTag).length,
    costs = hasSupabase
      ? costTotal
      : maintenanceRecords.reduce((a, x) => a + (Number(x.cost) || 0), 0) +
        items.reduce((a, x) => a + (Number(x.custo) || 0), 0),
    acquisitionValue = items.reduce(
      (a, x) => a + (Number(x.valor ?? x.purchase_value) || 0),
      0,
    );
  const filteredProducts = useMemo(
    () =>
      view === "produto" && page === "Patrimônio"
        ? buildProductRows(filtered, movements)
        : [],
    [filtered, movements, view, page],
  );
  const nav = [
    ["Visão geral", LayoutDashboard],
    ["Patrimônio", Package],
    ["Movimentações", ArrowRightLeft],
    ["Conferência", ClipboardCheck],
    ["Manutenções", Wrench],
    ...(manage ? [["Análise patrimonial", Activity]] : []),
    ["Relatórios", FileBarChart],
    ["Usuários", Users],
  ];
  if (!loaded)
    return (
      <div className="login">
        <div className="login-card">
          <h2>
            {loadError
              ? "Não foi possível carregar o sistema"
              : "Carregando informações..."}
          </h2>
          {loadError && (
            <>
              <p role="alert">{loadError}</p>
              <button className="primary" onClick={refreshAll}>
                Tentar novamente
              </button>
            </>
          )}
          <button className="secondary" onClick={() => runAction(signOut)}>
            Sair
          </button>
          {notice && <p role="alert">{notice}</p>}
        </div>
      </div>
    );
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Boxes size={22} />
          </div>
          <div>
            <b>SUPRIMENTOS</b>
            <small>GESTÃO PATRIMONIAL</small>
          </div>
        </div>
        <div className="nav-label">MENU PRINCIPAL</div>
        <nav>
          {nav.map(([name, Icon]) => (
            <button
              key={name}
              className={page === name ? "nav-item active" : "nav-item"}
              disabled={busy}
              onClick={() => {
                setPage(name);
                setModal("");
                setSelected(null);
              }}
            >
              <Icon size={18} />
              {name}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="user-mini">
            <div className="avatar">S</div>
            <div>
              <b>{user?.email || "Equipe Suprimentos"}</b>
              <small>{hasSupabase ? "Perfil: " + role : "Modo local"}</small>
            </div>
          </div>
          {hasSupabase && (
            <button className="nav-item" onClick={guarded(signOut)}>
              <LogOut size={17} /> Sair
            </button>
          )}
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div>
            <span className="crumb">Suprimentos</span>
            <span className="slash">/</span>
            <b>{page}</b>
          </div>
          <div className="top-actions">
            <span className="connection">
              <i /> {hasSupabase ? "Conectado" : "Demonstração"}
            </span>
            <button
              className="icon-btn"
              title={`${pending} solicitações pendentes`}
              aria-label={`${pending} solicitações pendentes`}
              disabled={busy}
              onClick={() => setPage("Manutenções")}
            >
              <Bell size={18} />
              {pending > 0 && <span className="bell-badge">{pending}</span>}
            </button>
            {hasSupabase && (
              <button
                className="icon-btn mobile-logout"
                disabled={busy}
                aria-label="Sair"
                onClick={guarded(signOut)}
              >
                <LogOut size={18} />
              </button>
            )}
          </div>
        </header>{" "}
        <div className="content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">CONTROLE E INTELIGÊNCIA</p>
              <h1>{page}</h1>
              <p className="muted">
                {page === "Visão geral"
                  ? "Acompanhe o patrimônio e as movimentações."
                  : page === "Análise patrimonial"
                    ? "Vida útil, depreciação e histórico de manutenções por equipamento."
                    : "Consulte e gerencie as informações do departamento."}
              </p>
            </div>
            {page === "Patrimônio" && manage && (
              <button className="primary" onClick={() => setModal("equipment")}>
                <Plus size={17} /> Novo bem
              </button>
            )}
          </div>
          {page === "Visão geral" && (
            <OverviewDashboard
              dupCount={duplicated}
              obsCount={withObs}
              items={items}
              requests={requests}
              movements={movements}
              costs={costs}
              openList={openList}
              onSelect={setSelected}
              setPage={setPage}
              decide={guarded(decide)}
              manage={manage}
              busy={busy}
            />
          )}
          {page === "Análise patrimonial" && manage && (
            <AssetAnalysis
              items={items}
              records={maintenanceRecords}
              manage={manage}
              onUpdateAsset={updateAcquisition}
              onSaveMaintenance={saveMaintenanceRecord}
              onRemoveMaintenance={removeMaintenanceRecord}
              onNewAsset={() => {
                setForm(initialEquipmentForm);
                setModal("equipment");
              }}
            />
          )}
          {page === "Patrimônio" && (
            <section className="panel inventory-panel">
              <div className="panel-head">
                <div>
                  <h3>Ferramentas e bens</h3>
                  <p>
                    {filtered.length} de {items.length} registros
                    {locFilter ? ` em ${locFilter}` : ""}
                  </p>
                </div>
                <div
                  className="view-toggle"
                  role="group"
                  aria-label="Modo de visualização"
                >
                  <button
                    className={view === "produto" ? "active" : ""}
                    onClick={() => {
                      setView("produto");
                      setProductFilter(null);
                    }}
                  >
                    Por produto
                  </button>
                  <button
                    className={view === "unidade" ? "active" : ""}
                    onClick={() => setView("unidade")}
                  >
                    Por unidade
                  </button>
                </div>
              </div>
              <div className="toolbar">
                <div className="search">
                  <Search size={17} />
                  <input
                    aria-label="Buscar"
                    placeholder="Buscar produto, plaqueta, marca ou observação..."
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setProductFilter(null);
                    }}
                  />
                </div>
                <select
                  className="filter-select"
                  aria-label="Filtrar por localização"
                  value={locFilter}
                  onChange={(e) => {
                    setLocFilter(e.target.value);
                    setProductFilter(null);
                  }}
                >
                  <option value="">Todas as localizações</option>
                  {locations.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
                <select
                  className="filter-select"
                  aria-label="Filtrar por pendência"
                  value={issue}
                  onChange={(e) => {
                    setIssue(e.target.value);
                    if (e.target.value) setView("unidade");
                  }}
                >
                  <option value="">Todos os cadastros</option>
                  <option value="obs">Com observação</option>
                  <option value="dup">Plaqueta repetida</option>
                  <option value="notag">Sem plaqueta</option>
                  <option value="nomarca">Sem marca</option>
                </select>
                <select
                  className="filter-select"
                  aria-label="Filtrar por situação"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="">Todas as situações</option>
                  {[...new Set(items.map((i) => i.status))].sort().map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <button className="secondary" onClick={clearFilters}>
                  <RefreshCw size={15} /> Limpar
                </button>
                <button
                  className="secondary"
                  onClick={() => exportCsv(filtered)}
                  disabled={!filtered.length}
                >
                  <Download size={15} /> Exportar CSV
                </button>
              </div>
              {view === "produto" ? (
                <ProductTable
                  items={filteredProducts}
                  onSelect={(p) => {
                    setView("unidade");
                    setSearch(p.nome);
                    setProductFilter(p.nome);
                    setLocFilter(p.obra || "");
                  }}
                />
              ) : (
                <EquipmentTable
                  items={filtered}
                  onSelect={setSelected}
                  dupTags={dupTags}
                />
              )}
              <p className="muted note">
                {view === "produto"
                  ? "Clique em um produto para ver cada unidade e sua plaqueta."
                  : "Clique em uma unidade para abrir a ficha e registrar movimentações."}
              </p>
            </section>
          )}
          {page === "Movimentações" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Histórico de movimentações</h3>
                  <p>
                    Transferências, empréstimos, devoluções, manutenções e
                    baixas.
                  </p>
                </div>
              </div>
              <MovementTable movements={movements} />
            </section>
          )}
          {page === "Conferência" && (
            <section className="panel audit-panel">
              <div className="panel-head">
                <div>
                  <h3>Conferência de patrimônio</h3>
                  <p>
                    Confira fisicamente os equipamentos por obra e registre
                    divergências sem apagar o histórico.
                  </p>
                </div>
              </div>
              {!activeAudit ? (
                <>
                  {operate && (
                    <form
                      className="audit-start"
                      onSubmit={guarded(startAudit)}
                    >
                      <label>
                        Obra / localização
                        <select
                          aria-label="Obra / localização"
                          required
                          value={auditLocation}
                          onChange={(e) => setAuditLocation(e.target.value)}
                        >
                          <option value="">Selecione a obra</option>
                          {locations.map((l) => (
                            <option key={l} value={l}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Observação da conferência
                        <textarea
                          rows="2"
                          value={auditNote}
                          onChange={(e) => setAuditNote(e.target.value)}
                          placeholder="Ex.: conferência mensal, inventário de ferramentas..."
                        />
                      </label>
                      <button className="primary" disabled={busy}>
                        <ClipboardCheck size={16} /> Iniciar conferência
                      </button>
                    </form>
                  )}
                  <div className="audit-history">
                    <h3>Conferências anteriores</h3>
                    {audits.length ? (
                      audits.map((a) => (
                        <button
                          className="audit-history-row"
                          key={a.id}
                          onClick={() => {
                            setAuditDrafts({});
                            setActiveAudit(a);
                          }}
                        >
                          <span>
                            <b>{a.location}</b>
                            <small>
                              {new Date(a.createdAt).toLocaleString("pt-BR")} •{" "}
                              {a.items.length} equipamentos
                            </small>
                          </span>
                          <span
                            className={`pill ${a.status === "Concluída" ? "green" : "amber"}`}
                          >
                            {a.status}
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="empty">
                        Nenhuma conferência realizada ainda.
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="audit-active-head">
                    <div>
                      <p className="eyebrow">
                        CONFERÊNCIA EM {activeAudit.location.toUpperCase()}
                      </p>
                      <h3>{activeAudit.location}</h3>
                      <p className="muted">
                        Iniciada em{" "}
                        {new Date(activeAudit.createdAt).toLocaleString(
                          "pt-BR",
                        )}{" "}
                        • {activeAudit.items.length} equipamentos
                      </p>
                    </div>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => {
                        if (
                          !Object.keys(auditDrafts).length ||
                          window.confirm("Descartar observações não salvas?")
                        ) {
                          setAuditDrafts({});
                          setActiveAudit(null);
                        }
                      }}
                    >
                      Voltar ao histórico
                    </button>
                  </div>
                  <div className="audit-progress">
                    <span>
                      {
                        activeAudit.items.filter((i) => i.status !== "Pendente")
                          .length
                      }{" "}
                      / {activeAudit.items.length} conferidos ·{" "}
                      {activeAudit.status}
                    </span>
                    <progress
                      max={activeAudit.items.length || 1}
                      value={
                        activeAudit.items.filter((i) => i.status !== "Pendente")
                          .length
                      }
                    />
                  </div>
                  {activeAudit.notes && (
                    <p className="muted">Observação: {activeAudit.notes}</p>
                  )}
                  <div className="audit-stats">
                    <div>
                      <b>
                        {
                          activeAudit.items.filter(
                            (i) => i.status === "Encontrado",
                          ).length
                        }
                      </b>
                      <small>Encontrados</small>
                    </div>
                    <div>
                      <b>
                        {
                          activeAudit.items.filter(
                            (i) => i.status === "Não encontrado",
                          ).length
                        }
                      </b>
                      <small>Não encontrados</small>
                    </div>
                    <div>
                      <b>
                        {
                          activeAudit.items.filter(
                            (i) => i.status === "Divergente",
                          ).length
                        }
                      </b>
                      <small>Divergentes</small>
                    </div>
                    <div>
                      <b>
                        {
                          activeAudit.items.filter(
                            (i) => i.status === "Pendente",
                          ).length
                        }
                      </b>
                      <small>Pendentes</small>
                    </div>
                  </div>
                  <div className="audit-list">
                    {activeAudit.items.map((i) => (
                      <AuditItem
                        key={i.id}
                        item={i}
                        draft={auditDrafts[i.id]}
                        onDraft={(value) =>
                          setAuditDrafts((d) => {
                            const next = { ...d };
                            if (value === (i.notes || "")) delete next[i.id];
                            else next[i.id] = value;
                            return next;
                          })
                        }
                        disabled={
                          activeAudit.status === "Concluída" || !operate || busy
                        }
                        onUpdate={guarded(updateAuditItem)}
                      />
                    ))}
                  </div>
                  <div className="audit-footer">
                    <button
                      className="secondary"
                      onClick={() => {
                        if (Object.keys(auditDrafts).length) {
                          setNotice("Salve as observações antes de exportar.");
                          return;
                        }
                        exportAudit(activeAudit);
                      }}
                    >
                      <Download size={15} /> Exportar relatório CSV
                    </button>
                    {activeAudit.status !== "Concluída" && operate && (
                      <button
                        disabled={busy}
                        className="primary"
                        onClick={guarded(closeAudit)}
                      >
                        <CheckCircle2 size={15} /> Encerrar conferência
                      </button>
                    )}
                  </div>
                </>
              )}
            </section>
          )}
          {page === "Manutenções" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Fila de solicitações</h3>
                  <p>Somente Suprimentos pode aprovar ou reprovar.</p>
                  {manage && (
                    <button
                      className="text-button"
                      onClick={() => setPage("Análise patrimonial")}
                    >
                      Consultar manutenções realizadas e custos
                    </button>
                  )}
                </div>
                {operate && (
                  <button
                    className="primary"
                    onClick={() => setModal("request")}
                  >
                    <Plus size={16} /> Nova solicitação
                  </button>
                )}
              </div>
              {!requests.length && (
                <div className="empty">Nenhuma solicitação registrada.</div>
              )}
              {requests.map((r) => (
                <div className="request wide" key={r.id}>
                  <div className="request-top">
                    <b>
                      {r.id} — {r.equipment}
                    </b>
                    <span className="pill amber">{r.status}</span>
                  </div>
                  <p>{r.description}</p>
                  <small>
                    {r.origin} • {r.date}
                    {r.urgency ? " • Urgência: " + r.urgency : ""}
                  </small>
                  {manage && pendingRequest(r) && (
                    <div className="request-actions">
                      <button
                        className="approve"
                        disabled={busy}
                        onClick={() => guarded(decide)(r.id, "Aprovada")}
                      >
                        <CheckCircle2 size={14} /> Aprovar
                      </button>
                      <button
                        className="reject"
                        disabled={busy}
                        onClick={() => guarded(decide)(r.id, "Reprovada")}
                      >
                        Reprovar
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}
          {page === "Relatórios" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Resumo patrimonial</h3>
                  <p>Indicadores calculados com os registros disponíveis.</p>
                </div>
              </div>
              <div className="report-grid">
                <div>
                  <small>Registros cadastrados</small>
                  <b>{total}</b>
                </div>
                <div>
                  <small>Bens individuais</small>
                  <b>
                    {items.filter((i) => i.quantidade === undefined).length}
                  </b>
                </div>
                <div>
                  <small>Registros agrupados</small>
                  <b>
                    {items.filter((i) => i.quantidade !== undefined).length}
                  </b>
                </div>
                <div>
                  <small>Sem identificação</small>
                  <b>{noTag}</b>
                </div>
                <div>
                  <small>Em manutenção</small>
                  <b>{maintenance}</b>
                </div>
                <div>
                  <small>Valor de aquisição</small>
                  <b>{money(acquisitionValue)}</b>
                </div>
                <div>
                  <small>Com observação</small>
                  <b>{withObs}</b>
                </div>
                <div>
                  <small>Plaqueta repetida</small>
                  <b>{duplicated}</b>
                </div>
              </div>
              <div className="report-actions">
                <button className="primary" onClick={() => exportCsv(items)}>
                  <Download size={15} /> Exportar patrimônio completo (CSV)
                </button>
                <button className="secondary" onClick={() => openList()}>
                  Revisar bens
                </button>
              </div>
              <p className="muted note">
                O CSV abre direto no Excel. Exportação em PDF fica para a
                próxima etapa.
              </p>
            </section>
          )}
          {page === "Usuários" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Perfis e permissões</h3>
                  <p>Modelo inicial de acesso.</p>
                </div>
              </div>
              <div className="permissions">
                <p>
                  <b>Administrador</b>
                  <span>Gerencia usuários e configurações.</span>
                </p>
                <p>
                  <b>Suprimentos</b>
                  <span>Gerencia patrimônio e aprova/reprova manutenções.</span>
                </p>
                <p>
                  <b>Obra</b>
                  <span>
                    Consulta equipamentos e abre solicitações de manutenção.
                  </span>
                </p>
                <p>
                  <b>Consulta</b>
                  <span>Visualiza informações autorizadas.</span>
                </p>
              </div>
              <p className="muted note">
                A aplicação de permissões reais é controlada pelo banco de dados
                (RLS), não apenas pela interface.
              </p>
            </section>
          )}
        </div>
      </main>
      {modal === "equipment" && (
        <div className="overlay">
          <form
            className="modal product-modal"
            role="dialog"
            aria-modal="true"
            onSubmit={guarded(addEquipment)}
          >
            <div className="product-modal-title">
              <h2>Produto</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Fechar"
                onClick={() => {
                  if (!busy) setModal("");
                }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="product-form">
              <div className="product-form-columns">
                <div>
                  <label>
                    Nome
                    <input
                      required
                      value={form.nome}
                      onChange={(e) =>
                        setForm({ ...form, nome: e.target.value })
                      }
                      placeholder="Nome do produto"
                    />
                  </label>
                  <label>
                    Detalhe
                    <input
                      value={form.detalhe}
                      onChange={(e) =>
                        setForm({ ...form, detalhe: e.target.value })
                      }
                      placeholder="Ex.: 70 X 100 MM - 4 METROS"
                    />
                  </label>
                  <div className="form-row">
                    <label>
                      Descrição Etiqueta
                      <input
                        value={form.descricaoEtiqueta}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            descricaoEtiqueta: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Referência 1
                      <input
                        value={form.referencia1}
                        onChange={(e) =>
                          setForm({ ...form, referencia1: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Referência 2
                      <input
                        value={form.referencia2}
                        onChange={(e) =>
                          setForm({ ...form, referencia2: e.target.value })
                        }
                      />
                    </label>
                  </div>
                  <div className="form-row product-grid-4">
                    <label>
                      Marca
                      <input
                        value={form.marca}
                        onChange={(e) =>
                          setForm({ ...form, marca: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Grupo
                      <input
                        value={form.grupo}
                        onChange={(e) =>
                          setForm({ ...form, grupo: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Unidade
                      <select
                        value={form.unidade}
                        onChange={(e) =>
                          setForm({ ...form, unidade: e.target.value })
                        }
                      >
                        <option>Unidade</option>
                        <option>Metro</option>
                        <option>Pacote</option>
                        <option>Caixa</option>
                        <option>Conjunto</option>
                      </select>
                    </label>
                    <label>
                      Checklist
                      <input
                        value={form.checklist}
                        onChange={(e) =>
                          setForm({ ...form, checklist: e.target.value })
                        }
                      />
                    </label>
                  </div>
                  <div className="form-row product-grid-3">
                    <label>
                      Tipo de Produto
                      <select
                        value={form.categoria}
                        onChange={(e) =>
                          setForm({ ...form, categoria: e.target.value })
                        }
                      >
                        <option>Ferramenta</option>
                        <option>Máquina</option>
                        <option>Equipamento</option>
                        <option>Ferramenta elétrica</option>
                        <option>Informática</option>
                        <option>Mobiliário</option>
                        <option>Outro</option>
                      </select>
                    </label>
                    <label>
                      Código de Barras (Patrimônio)
                      <div className="barcode-field">
                        <input
                          value={form.codigoBarras}
                          onChange={(e) =>
                            setForm({ ...form, codigoBarras: e.target.value })
                          }
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              ...form,
                              codigoBarras: `PAT-${Date.now().toString().slice(-8)}`,
                            })
                          }
                        >
                          Gerar
                        </button>
                      </div>
                    </label>
                    <label>
                      C.A.
                      <input
                        value={form.ca}
                        onChange={(e) =>
                          setForm({ ...form, ca: e.target.value })
                        }
                      />
                    </label>
                  </div>
                </div>
                <div className="product-description">
                  <label>
                    Descrição
                    <textarea
                      rows="5"
                      value={form.descricao}
                      onChange={(e) =>
                        setForm({ ...form, descricao: e.target.value })
                      }
                    />
                  </label>
                </div>
              </div>
              <div className="form-row product-grid-4">
                {field(form, setForm, "patrimonio", "Plaqueta", {
                  placeholder: "Ex.: BB - 17",
                })}
                {field(form, setForm, "obra", "Localização *", {
                  required: true,
                  list: "locais",
                })}
                {field(form, setForm, "setor", "Setor")}
                {field(form, setForm, "centroCusto", "Centro de custo")}
              </div>
              <div className="form-row product-grid-3">
                {hasSupabase ? (
                  <label>
                    Responsável
                    <select
                      value={form.responsavel}
                      onChange={(e) =>
                        setForm({ ...form, responsavel: e.target.value })
                      }
                    >
                      <option value="">Não definido</option>
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  field(form, setForm, "responsavel", "Responsável")
                )}
                {field(form, setForm, "valor", "Valor (R$)", {
                  type: "number",
                  min: 0,
                  step: "0.01",
                })}
                {field(form, setForm, "condicao", "Condição", {
                  list: "condicoes",
                })}
              </div>
              <div className="form-row product-grid-3">
                {field(form, setForm, "purchaseDate", "Data de compra", {
                  type: "date",
                  max: todayISO(),
                })}
                {field(form, setForm, "usefulLifeMonths", "Vida útil (meses)", {
                  type: "number",
                  min: 1,
                  step: 1,
                })}
                {field(form, setForm, "purchaseLocation", "Alocação de compra")}
              </div>
              {tagWarning(form.patrimonio)}
              <div className="product-options">
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={form.ativo}
                    onChange={(e) =>
                      setForm({ ...form, ativo: e.target.checked })
                    }
                  />{" "}
                  Ativo
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={form.controladoPorItem}
                    onChange={(e) =>
                      setForm({ ...form, controladoPorItem: e.target.checked })
                    }
                  />{" "}
                  Controlado por item
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={form.retiradaUnica}
                    onChange={(e) =>
                      setForm({ ...form, retiradaUnica: e.target.checked })
                    }
                  />{" "}
                  Retirada única <span title="Retirada única">ⓘ</span>
                </label>
              </div>
              {!hasSupabase && (
                <>
                  <h3 className="product-images-title">
                    Imagem local (até 500 KB)
                  </h3>
                  <label className="product-image-drop">
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (
                          ![
                            "image/jpeg",
                            "image/png",
                            "image/webp",
                            "image/gif",
                          ].includes(file.type) ||
                          file.size > 500000
                        ) {
                          setNotice(
                            "Selecione uma imagem JPG, PNG, WEBP ou GIF de até 500 KB.",
                          );
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () =>
                          setForm((current) => ({
                            ...current,
                            imagem: String(reader.result),
                          }));
                        reader.readAsDataURL(file);
                      }}
                    />
                    {form.imagem ? (
                      <>
                        <img src={form.imagem} alt="Prévia do produto" />
                        <span>Imagem selecionada</span>
                      </>
                    ) : (
                      <span className="product-image-empty">
                        Nenhuma imagem selecionada
                      </span>
                    )}
                  </label>
                </>
              )}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  if (!busy) setModal("");
                }}
              >
                Cancelar
              </button>
              <button disabled={busy} className="primary">
                <Save size={16} /> Salvar bem
              </button>
            </div>
          </form>
        </div>
      )}
      {selected && (
        <div
          className="overlay"
          onClick={() => {
            if (!busy) setSelected(null);
          }}
        >
          <div className="modal detail" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">FICHA PATRIMONIAL</p>
                <h2>{selected.nome}</h2>
              </div>
              <button
                className="icon-btn"
                aria-label="Fechar ficha"
                onClick={() => {
                  if (!busy) setSelected(null);
                }}
              >
                <X />
              </button>
            </div>
            {selected.imagem && (
              <img
                className="asset-photo"
                src={selected.imagem}
                alt={selected.nome}
              />
            )}
            <div className="detail-grid">
              <div>
                <small>Código / plaqueta</small>
                <b>{selected.patrimonio || "Sem identificação"}</b>
              </div>
              <div>
                <small>Identificador interno</small>
                <b>{selected.id}</b>
              </div>
              <div>
                <small>Localização</small>
                <b>{selected.obra}</b>
              </div>
              <div>
                <small>Setor</small>
                <b>{selected.setor || "—"}</b>
              </div>
              <div>
                <small>Centro de custo</small>
                <b>{selected.centroCusto || "—"}</b>
              </div>
              <div>
                <small>Responsável</small>
                <b>{selected.responsavel || "—"}</b>
              </div>
              <div>
                <small>Situação</small>
                <b>{selected.status}</b>
              </div>
              <div>
                <small>Estado de conservação</small>
                <b>{selected.condicao || "—"}</b>
              </div>
              <div>
                <small>Valor de aquisição</small>
                <b>{money(selected.valor)}</b>
              </div>
              {selected.quantidade !== undefined &&
                [
                  ["Quantidade", selected.quantidade],
                  ["Em uso", selected.emUso],
                  ["No estoque", selected.noEstoque],
                ].map(([k, v]) => (
                  <div key={k}>
                    <small>{k}</small>
                    <b>{v}</b>
                  </div>
                ))}
              {Object.entries(detailLabels)
                .filter(([k]) => selected[k])
                .map(([k, label]) => (
                  <div key={k}>
                    <small>{label}</small>
                    <b style={{ whiteSpace: "pre-line" }}>{selected[k]}</b>
                  </div>
                ))}
            </div>
            <div className="modal-actions">
              {manage && (
                <button
                  className="secondary"
                  onClick={() => {
                    setEditForm({ ...selected });
                    setModal("edit");
                  }}
                >
                  Editar dados
                </button>
              )}
              {manage &&
                selected.quantidade === undefined &&
                selected.status !== "Baixado" && (
                  <button
                    className="secondary"
                    onClick={() => {
                      setMovementForm({
                        type: "Transferência",
                        destination: "",
                        notes: "",
                      });
                      setModal("movement");
                    }}
                  >
                    Registrar movimentação
                  </button>
                )}
            </div>
            <h3 className="history-title">Histórico deste bem</h3>
            <MovementTable
              movements={movements.filter((m) => m.equipmentId === selected.id)}
              emptyMessage="Nenhuma movimentação registrada."
            />
          </div>
        </div>
      )}
      {modal === "movement" && selected && (
        <div className="overlay">
          <form className="modal" onSubmit={guarded(recordMovement)}>
            <div className="modal-head">
              <div>
                <h2>Registrar movimentação</h2>
                <p>
                  {selected.nome} • {selected.patrimonio || "Sem plaqueta"}
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Fechar"
                onClick={() => {
                  if (!busy) setModal("");
                }}
              >
                <X />
              </button>
            </div>
            <label>
              Tipo de movimentação
              <select
                value={movementForm.type}
                onChange={(e) =>
                  setMovementForm({ ...movementForm, type: e.target.value })
                }
              >
                <option>Transferência</option>
                <option>Empréstimo</option>
                <option>Devolução</option>
                <option>Manutenção</option>
                <option>Baixa</option>
              </select>
            </label>
            {movementForm.type !== "Baixa" && (
              <label>
                {movementForm.type === "Manutenção"
                  ? "Local da manutenção"
                  : "Destino"}
                {["Transferência", "Empréstimo", "Devolução"].includes(
                  movementForm.type,
                ) && <span className="required-mark"> *</span>}
                <input
                  required={[
                    "Transferência",
                    "Empréstimo",
                    "Devolução",
                  ].includes(movementForm.type)}
                  list="locais"
                  value={movementForm.destination}
                  onChange={(e) =>
                    setMovementForm({
                      ...movementForm,
                      destination: e.target.value,
                    })
                  }
                  placeholder="Obra, setor ou almoxarifado"
                />
              </label>
            )}
            <label>
              Observações
              <textarea
                required={movementForm.type === "Baixa"}
                rows="3"
                value={movementForm.notes}
                onChange={(e) =>
                  setMovementForm({ ...movementForm, notes: e.target.value })
                }
                placeholder="Motivo, prazo ou detalhes adicionais"
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  if (!busy) setModal("");
                }}
              >
                Cancelar
              </button>
              <button disabled={busy} className="primary">
                <Save size={16} /> Registrar
              </button>
            </div>
          </form>
        </div>
      )}
      <datalist id="locais">
        {locations.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <datalist id="condicoes">
        {["Nova", "Boa", "Regular", "Ruim", "Não avaliada"].map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      {modal === "edit" && selected && (
        <div className="overlay">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            onSubmit={guarded(saveEdit)}
          >
            <div className="modal-head">
              <div>
                <h2>Editar dados</h2>
                <p>Para mudar local ou situação, registre uma movimentação.</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Fechar"
                onClick={() => {
                  if (!busy) setModal("");
                }}
              >
                <X />
              </button>
            </div>
            {field(editForm, setEditForm, "nome", "Nome", { required: true })}
            <div className="form-row">
              {field(editForm, setEditForm, "patrimonio", "Plaqueta")}
              {field(editForm, setEditForm, "marca", "Marca")}
              {field(editForm, setEditForm, "setor", "Setor")}
              {field(editForm, setEditForm, "centroCusto", "Centro de custo")}
              {field(editForm, setEditForm, "valor", "Valor (R$)", {
                type: "number",
                min: 0,
                step: "0.01",
              })}
              {field(editForm, setEditForm, "condicao", "Condição", {
                list: "condicoes",
              })}
            </div>
            {tagWarning(editForm.patrimonio, selected.id)}
            <label>
              Observação
              <textarea
                rows="3"
                value={editForm.observacao || ""}
                onChange={(e) =>
                  setEditForm({ ...editForm, observacao: e.target.value })
                }
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  if (!busy) setModal("");
                }}
              >
                Cancelar
              </button>
              <button disabled={busy} className="primary">
                <Save size={16} /> Salvar
              </button>
            </div>
          </form>
        </div>
      )}
      {modal === "request" && operate && (
        <div className="overlay">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Nova solicitação"
            onSubmit={guarded(submitRequest)}
          >
            <div className="modal-head">
              <h2>Solicitar manutenção</h2>
              <button
                type="button"
                aria-label="Fechar"
                className="icon-btn"
                onClick={() => {
                  if (!busy) setModal("");
                }}
              >
                <X />
              </button>
            </div>
            <label>
              Equipamento
              <select
                aria-label="Equipamento"
                required
                value={requestForm.equipmentId}
                onChange={(e) =>
                  setRequestForm({
                    ...requestForm,
                    equipmentId: e.target.value,
                  })
                }
              >
                <option value="">Selecione o equipamento</option>
                {items
                  .filter(
                    (i) => i.quantidade === undefined && i.status !== "Baixado",
                  )
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nome} • {i.patrimonio || "Sem plaqueta"} • {i.obra}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Urgência
              <select
                value={requestForm.urgency}
                onChange={(e) =>
                  setRequestForm({ ...requestForm, urgency: e.target.value })
                }
              >
                <option value="baixa">Baixa</option>
                <option value="normal">Normal</option>
                <option value="alta">Alta</option>
                <option value="urgente">Urgente</option>
              </select>
            </label>
            <label>
              Descrição do problema
              <textarea
                required
                rows="4"
                maxLength={2000}
                value={requestForm.description}
                onChange={(e) =>
                  setRequestForm({
                    ...requestForm,
                    description: e.target.value,
                  })
                }
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  if (!busy) setModal("");
                }}
              >
                Cancelar
              </button>
              <button disabled={busy} className="primary">
                <Save size={16} /> Enviar solicitação
              </button>
            </div>
          </form>
        </div>
      )}
      {notice && (
        <div className="toast" role="status" onClick={() => setNotice("")}>
          {notice} <X size={14} />
        </div>
      )}
    </div>
  );
}
