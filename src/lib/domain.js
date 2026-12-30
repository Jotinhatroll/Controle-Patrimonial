export const money = (n) =>
  Number(n || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
export const norm = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export const hasObs = (item) =>
  Boolean(item.observacao && norm(item.observacao).trim() !== "ok");
export const missingTag = (item) =>
  item.quantidade === undefined && !String(item.patrimonio ?? "").trim();
export const canManage = (role) => ["admin", "suprimentos"].includes(role);
export const isWorkRole = (role) =>
  ["obra_praca", "obra_marista"].includes(role);
export const canOperate = (role) => canManage(role) || isWorkRole(role);
export const roleLabels = {
  admin: "Administrador",
  suprimentos: "Suprimentos",
  obra_praca: "Obra Praça",
  obra_marista: "Obra Marista",
  consulta: "Consulta",
  obra: "Obra (sem vínculo)",
};
export const pendingRequest = (request) =>
  ["Aguardando suprimentos", "Em análise"].includes(request.status);

export function duplicateTags(items) {
  const count = new Map();
  for (const item of items) {
    const key = norm(item.patrimonio).trim();
    if (key && item.quantidade === undefined)
      count.set(key, (count.get(key) || 0) + 1);
  }
  return new Set([...count].filter(([, n]) => n > 1).map(([key]) => key));
}

// CSV quoting alone does not prevent formula evaluation in spreadsheet software.
export function csvCell(value) {
  let str = String(value ?? "");
  if (typeof value !== "number" && /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(str))
    str = "'" + str;
  return '"' + str.replace(/"/g, '""') + '"';
}
export function makeCsv(rows) {
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
}
export function downloadCsv(rows, filename) {
  const url = URL.createObjectURL(
    new Blob([makeCsv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readLocalArray(key, fallback, storage) {
  let saved = null;
  try {
    saved = (storage ?? globalThis.localStorage).getItem(key);
    if (saved === null) return fallback;
    const parsed = JSON.parse(saved);
    if (
      !Array.isArray(parsed) ||
      parsed.some(
        (item) =>
          !item || typeof item !== "object" || typeof item.id !== "string",
      )
    ) {
      throw new Error("Formato de dados inválido");
    }
    if (
      key === "patrimonio-equipment" &&
      parsed.some((item) => typeof item.nome !== "string")
    )
      throw new Error("Cadastro inválido");
    if (
      key === "patrimonio-audits" &&
      parsed.some((item) => !Array.isArray(item.items))
    )
      throw new Error("Conferência inválida");
    return parsed;
  } catch (error) {
    console.warn("Falha ao ler dados locais:", key, error.message);
    // Preserve a recoverable copy before initialization replaces invalid state.
    if (saved !== null) {
      try {
        (storage ?? globalThis.localStorage).setItem?.(
          key + "-backup-invalido",
          saved,
        );
      } catch {}
    }
    return fallback;
  }
}

export function validateEquipment(form) {
  if (!String(form.nome ?? "").trim()) return "Informe o nome do equipamento.";
  if ("obra" in form && !String(form.obra ?? "").trim())
    return "Informe a localização.";
  const value = Number(form.valor || 0);
  if (!Number.isFinite(value) || value < 0 || value >= 1e12)
    return "Informe um valor de aquisição válido, maior ou igual a zero.";
  return "";
}

const dateTime = (value) => {
  const date = Date.parse(value ?? "");
  return Number.isFinite(date) ? date : -Infinity;
};
export function buildProductRows(items, movements, classify) {
  const latestByAsset = new Map();
  for (const m of movements) {
    if (dateTime(m.date) > dateTime(latestByAsset.get(m.equipmentId)))
      latestByAsset.set(m.equipmentId, m.date);
  }
  const groups = new Map();
  for (const item of items) {
    const key = JSON.stringify(
      classify
        ? [item.obra, item.nome, classify(item)]
        : [item.obra, item.nome],
    );
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const known = [
    "disponível",
    "disponivel",
    "em obra",
    "em_obra",
    "em manutenção",
    "em_manutencao",
    "baixado",
  ];
  const status = (item) => String(item.status || "").toLowerCase();
  return [...groups.entries()]
    .map(([key, group]) => {
      let latestMovement = null;
      for (const item of group) {
        for (const date of [latestByAsset.get(item.id), item.ultimaMov]) {
          if (dateTime(date) > dateTime(latestMovement)) latestMovement = date;
        }
      }
      return {
        ...group[0],
        key,
        recordCount: group.length,
        missingTotal: group.some((item) => item.missingTotal),
        total: group.reduce(
          (sum, item) => sum + Number(item.quantidade ?? 1),
          0,
        ),
        active: group.some(
          (item) => item.ativo !== false && status(item) !== "baixado",
        ),
        inUse: group.reduce(
          (sum, item) =>
            sum +
            Number(
              item.emUso ??
                (["em obra", "em_obra"].includes(status(item))
                  ? (item.quantidade ?? 1)
                  : 0),
            ),
          0,
        ),
        inStock: group.reduce(
          (sum, item) =>
            sum +
            Number(
              item.noEstoque ??
                (["disponível", "disponivel"].includes(status(item))
                  ? (item.quantidade ?? 1)
                  : 0),
            ),
          0,
        ),
        inventoryIsKnown: group.every(
          (item) => item.noEstoque != null || known.includes(status(item)),
        ),
        latestMovement,
      };
    })
    .sort(
      (a, b) =>
        a.nome.localeCompare(b.nome, "pt-BR") ||
        String(a.obra).localeCompare(String(b.obra), "pt-BR"),
    );
}
export function filterEquipment(
  items,
  {
    query = "",
    location = "",
    issue = "",
    status = "",
    product = null,
    duplicates = duplicateTags(items),
  } = {},
) {
  const search = norm(query).trim();
  return items.filter(
    (item) =>
      (!location || item.obra === location) &&
      (!status || item.status === status) &&
      (!product || item.nome === product) &&
      (!issue ||
        (issue === "obs"
          ? hasObs(item)
          : issue === "dup"
            ? item.quantidade === undefined &&
              duplicates.has(norm(item.patrimonio).trim())
            : issue === "notag"
              ? missingTag(item)
              : issue === "nomarca"
                ? !item.stockCount && !String(item.marca ?? "").trim()
                : true)) &&
      (!search ||
        norm(
          [
            item.patrimonio,
            item.nome,
            item.marca,
            item.obra,
            item.status,
            item.observacao,
            item.descricao,
            item.detalhe,
            item.codigoBarras,
            item.referencia1,
            item.referencia2,
            item.categoria,
            item.grupo,
            item.setor,
            item.responsavel,
          ].join(" "),
        ).includes(search)),
  );
}
export function newId(prefix) {
  return (
    prefix +
    "-" +
    (globalThis.crypto?.randomUUID?.() ??
      Date.now() + "-" + Math.random().toString(36).slice(2))
  );
}
export const requestLabels = {
  solicitada: "Aguardando suprimentos",
  em_analise: "Em análise",
  aprovada: "Aprovada",
  reprovada: "Reprovada",
  em_execucao: "Em execução",
  concluida: "Concluída",
  cancelada: "Cancelada",
};
export const auditItemLabels = {
  pendente: "Pendente",
  encontrado: "Encontrado",
  nao_encontrado: "Não encontrado",
  divergente: "Divergente",
};
export function mapAudit(a, rows = a.asset_audit_items || []) {
  return {
    id: a.id,
    location: a.location_name || a.jobs?.name || "Obra não informada",
    jobId: a.job_id,
    createdAt: a.created_at,
    createdBy: a.created_by,
    closedAt: a.closed_at,
    status: a.status === "concluida" ? "Concluída" : "Em andamento",
    notes: a.notes || "",
    items: rows.map((i) => ({
      id: i.id,
      equipmentId: i.equipment_id,
      patrimonio: i.asset_tag_snapshot || "",
      nome: i.equipment_name_snapshot || "Equipamento",
      expectedLocation: i.expected_location || "",
      status: auditItemLabels[i.status] || "Pendente",
      notes: i.notes || "",
      checkedAt: i.checked_at,
    })),
  };
}
