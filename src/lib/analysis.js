// Modelo de análise patrimonial inspirado nas três abas da planilha fornecida.
// Não contém dados de equipamentos da planilha.
export const healthLabels = ["OK", "ATENÇÃO", "SUBSTITUIR", "SEM DADOS"];
export function todayISO() {
  const d = new Date();
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
function dateParts(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return null;
  const [y, m, d] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() + 1 !== m ||
    parsed.getUTCDate() !== d
  )
    return null;
  return [y, m, d];
}
export function completedMonths(from, to = todayISO()) {
  const a = dateParts(from),
    b = dateParts(to);
  if (!a || !b || from > to) return null;
  return (b[0] - a[0]) * 12 + b[1] - a[1] - (b[2] < a[2] ? 1 : 0);
}
export function validateAcquisition(
  { purchaseDate, usefulLifeMonths, valor },
  asOf = todayISO(),
) {
  if (purchaseDate && completedMonths(purchaseDate, asOf) === null)
    return "Informe uma data de compra válida, não futura.";
  if (
    usefulLifeMonths !== "" &&
    usefulLifeMonths != null &&
    (!Number.isInteger(Number(usefulLifeMonths)) ||
      Number(usefulLifeMonths) <= 0)
  )
    return "A vida útil deve ser um número inteiro positivo de meses.";
  if (
    valor !== "" &&
    valor != null &&
    (!Number.isFinite(Number(valor)) || Number(valor) < 0)
  )
    return "Informe um valor de compra válido e não negativo.";
  return "";
}
export function analyzeAsset(item, records = [], asOf = todayISO()) {
  const history = records.filter((r) => r.equipmentId === item.id);
  const count = history.length,
    cost = history.reduce((sum, r) => sum + (Number(r.cost) || 0), 0);
  const age = completedMonths(item.purchaseDate, asOf),
    life = Number(item.usefulLifeMonths),
    purchase = Number(item.valor);
  const base = {
    item,
    count,
    cost,
    age,
    life: life > 0 ? life : null,
    purchase: purchase > 0 ? purchase : null,
  };
  if (
    age === null ||
    !Number.isInteger(life) ||
    life <= 0 ||
    !Number.isFinite(purchase) ||
    purchase <= 0
  ) {
    return {
      ...base,
      monthly: null,
      current: null,
      score: null,
      health: "SEM DADOS",
      recommendation: "Completar cadastro",
    };
  }
  // Fórmula da planilha, com valor contábil limitado a zero.
  const monthly = purchase / life,
    current = Math.max(0, purchase - monthly * age);
  const score =
    age / life +
    (age / 100) * 0.2 +
    (count / 10) * 0.2 +
    (cost / purchase) * 0.2;
  const health = score >= 1 ? "SUBSTITUIR" : score >= 0.7 ? "ATENÇÃO" : "OK";
  return {
    ...base,
    monthly,
    current,
    score,
    health,
    recommendation:
      health === "SUBSTITUIR"
        ? "Avaliar substituição"
        : "Manutenção recomendada",
  };
}
