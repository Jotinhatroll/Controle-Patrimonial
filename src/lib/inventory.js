import { norm } from "./domain.js";

export const categories = [
  "Ferramentas manuais",
  "Ferramentas elétricas",
  "Máquinas e equipamentos",
  "Equipamentos de proteção",
  "Andaimes e escoramentos",
  "Medição e nivelamento",
  "Acessórios e utensílios",
];

const patterns = [
  /^(alavanca|alicate|arco de serra|chave(?! de impacto)|colher|desempenadeira(?! eletrica| (?:com|a) bateria)|enxada|espatula|formao|grampo|lima|machado|marreta|martelo(?! rompedor)|pa |pe de cabra|picareta|ponteiro|serrote|talhadeira|tesoura|torques|enxadao|cavadeira|facao|torno.morsa|passa fio)/,
  /^(aparelho de solda|cortadora|esmerilhadeira|furadeira|lixadeira|martelete|parafusadeira|politriz|retifica|serra |soprador|tupia|vibrador|chave de impacto|rompedor eletrico|martelo rompedor|desempenadeira (?:eletrica|(?:com|a) bateria)|gravador eletrico|misturador eletrico|plaina|policorte|nivel (?:a )?la[sz]er)/,
  /^(aspirador|betoneira|bomba|compactador|compresss?or|cortador hidraulico|finca pino|gerador|guincho|lavadora|macarico|motor|maquina|talha |ventilador)/,
  /^(abafador|avental|bota |capacete|capuz|cinto|colete|luva|mascara|oculos|protetor|respirador|talabarte|trava.quedas|epi\b)/,
  /andaime|escora|barrote|mao francesa|guarda.corpo|forcado |piso metalico|plataforma de trabalho|sapata|viga metalica/,
  /^(esquadro|estacao total|medidor|multimetro|nivel|paquimetro|prumo|regua|teodolito|trena|tripe)/,
  /^(mangote|balde|caixa|carrinho|cavalete|cone|escada|extensao|luminaria|mangueira|peneira|refletor|rodo|tambor|vassoura)/,
];
const hiddenCountGroups = new Set([
  "Ferramentas manuais",
  "Acessórios e utensílios",
]);
const missing = new Set([
  "",
  "nao informado",
  "nao informada",
  "nao classificada",
  "sem grupo",
  "-",
  "—",
  "n/a",
  "geral",
]);
const generic = new Set([
  "ferramenta",
  "ferramentas",
  "equipamento",
  "equipamentos",
  "outro",
  "outros",
  "patrimonio",
  "ferramentas e bens",
]);
const aliases = new Map(categories.map((c, i) => [norm(c), i]));
for (const [key, idx] of [
  ["ferramenta manual", 0],
  ["ferramenta eletrica", 1],
  ["maquina", 2],
  ["maquinas", 2],
  ["epi", 3],
  ["epis", 3],
])
  aliases.set(key, idx);

export function displayName(value) {
  const label = String(value ?? "").trim();
  if (label !== label.toLocaleUpperCase("pt-BR") || label.length <= 3)
    return label;
  return label[0] + label.slice(1).toLocaleLowerCase("pt-BR");
}

// Never write a suggested group to equipment.details. Prefer explicit business groups.
export function groupName(item) {
  const group = String(item.grupo ?? "").trim();
  const key = norm(group);
  const name = norm(item.nome).trim();
  // An electric wire puller is not a manual tool, even if the older
  // classification used the generic manual group. Preserve custom groups.
  if (
    /^passa[ -]?fio\s+eletric[oa]\b/.test(name) &&
    (missing.has(key) || generic.has(key) || aliases.get(key) === 0)
  )
    return categories[1];
  if (aliases.has(key)) return categories[aliases.get(key)];
  if (!missing.has(key) && !generic.has(key)) return displayName(group);
  const category = String(item.categoria ?? "").trim();
  const kind = norm(category);
  if (aliases.has(kind)) return categories[aliases.get(kind)];
  if (item.stockCount && /^(suporte .*bandeja|protecoes de laje)/.test(name))
    return categories[4];
  if (/\b(a gasolina|a diesel|a combustao)\b/.test(name)) return categories[2];
  const idx = patterns.findIndex((pattern) => pattern.test(name));
  if (idx >= 0) return categories[idx];
  if (key.startsWith("ferramenta") || kind.startsWith("ferramenta"))
    return categories[0];
  if (key.startsWith("equipamento") || kind.startsWith("equipamento"))
    return categories[2];
  if (!missing.has(kind) && !generic.has(kind)) return displayName(category);
  return "Outros bens";
}
// Individually registered assets remain visible in their proper groups.
// Bulk manual tools/accessories keep the existing visibility policy.
export function isInventoryVisible(item) {
  return (
    item.quantidade === undefined || !hiddenCountGroups.has(groupName(item))
  );
}
export const compare = new Intl.Collator("pt-BR", {
  numeric: true,
  sensitivity: "base",
}).compare;
export const number = new Intl.NumberFormat("pt-BR").format;
export const labels = [
  "Total de bens",
  "Em estoque",
  "Em uso",
  "Em manutenção",
];
export function quantities(item) {
  const status = norm(item.status).replaceAll("_", " ");
  const total = Number(item.quantidade ?? 1);
  return [
    total,
    Number(item.noEstoque ?? (status === "disponivel" ? total : 0)),
    Number(item.emUso ?? (status === "em obra" ? total : 0)),
    Number(item.emManutencao ?? (status === "em manutencao" ? total : 0)),
  ];
}
export function metrics(items) {
  const values = [0, 0, 0, 0];
  for (const item of items)
    quantities(item).forEach((v, i) => {
      if (Number.isFinite(v)) values[i] += v;
    });
  return values;
}

export function splitRows(rows, bySite) {
  const sections = new Map();
  for (const row of rows) {
    const label = bySite ? row.obra || "Não definida" : row.group;
    if (!sections.has(label))
      sections.set(label, {
        label,
        rows: [],
        records: 0,
        stock: 0,
        total: 0,
        known: true,
      });
    const entry = sections.get(label);
    entry.rows.push(row);
    entry.records += row.recordCount ?? 1;
    entry.total += row.total;
    if (row.missingTotal) entry.missingTotal = true;
    entry.stock += row.inStock;
    entry.known &&= row.inventoryIsKnown;
  }
  const order = (name) =>
    categories.includes(name) ? categories.indexOf(name) : categories.length;
  return [...sections.values()].sort(
    (a, b) =>
      (bySite ? 0 : order(a.label) - order(b.label)) ||
      compare(a.label, b.label),
  );
}

// The count sheet replaces legacy quantity rows only in the inventory tab.
// Preserve individual IDs, including duplicate serials and untagged units.
export function inventoryWithCounts(equipment, counts) {
  const units = equipment.filter((item) => item.quantidade === undefined);
  const lots = counts.map((row) => ({
    id: row.id,
    stockCount: true,
    nome: row.product,
    obra: row.jobs?.name || "Não definida",
    jobId: row.job_id,
    categoria: "Lote de estoque",
    quantidade: row.total_quantity ?? row.counted_quantity,
    missingTotal: row.total_quantity == null,
    noEstoque: row.counted_quantity,
    status: "Contado",
    observacao:
      row.total_quantity == null
        ? "Total não informado. Quantidade contada: " +
          number(row.counted_quantity)
        : "",
  }));
  return [...units, ...lots];
}
