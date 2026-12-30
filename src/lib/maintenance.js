import { newId, pendingRequest } from "./domain.js";
import { todayISO } from "./analysis.js";

export const activeMaintenance = (r) =>
  ["Aguardando suprimentos", "Em análise", "Aprovada", "Em execução"].includes(
    r.status,
  );

export function mapMaintenance(r) {
  return {
    equipmentId: r.equipment_id,
    assetTag: r.equipment?.asset_tag,
    supplier: r.supplier,
    expectedReturn: r.expected_return_date,
    estimatedCost: r.estimated_cost,
    actualCost: r.actual_cost,
    startedAt: r.started_at,
    completedAt: r.completed_at,
    executionNote: r.execution_note,
    completionNote: r.completion_note,
    reviewNote: r.review_note,
    startMovementId: r.start_movement_id,
    costRecordId: r.cost_record_id,
  };
}

export function localMaintenanceTransition(
  { requests, items, movements, records },
  id,
  action,
  data,
) {
  const r = requests.find((x) => x.id === id);
  if (!r) throw new Error("Solicitação não encontrada.");
  const asset = items.find((x) => x.id === r.equipmentId);
  if (!asset)
    throw new Error(
      "Equipamento não encontrado. Solicitações antigas devem ser conferidas.",
    );
  const note = (data.notes || "").trim();
  if (note.length > 2000) throw new Error("Observação muito longa.");
  const now = new Date().toISOString();
  const change = (patch) =>
    requests.map((x) => (x.id === id ? { ...x, ...patch } : x));
  if (action === "approve" || action === "reject") {
    if (!pendingRequest(r)) throw new Error("Solicitação já analisada.");
    return {
      requests: change({
        status: action === "approve" ? "Aprovada" : "Reprovada",
        reviewNote: note,
      }),
      items,
      movements,
      records,
    };
  }
  if (
    !Number.isFinite(data.cost) ||
    data.cost < 0 ||
    data.cost > 999999999999.99
  )
    throw new Error("Informe custo não negativo.");
  const cost = Number(data.cost.toFixed(2));
  const start = action === "start";
  if (!start && action !== "complete") throw new Error("Etapa inválida.");
  if (start) {
    if (
      r.status !== "Aprovada" ||
      !["Disponível", "Em obra"].includes(asset.status) ||
      asset.quantidade !== undefined
    )
      throw new Error("Equipamento indisponível para envio.");
    if (
      requests.some(
        (x) =>
          x.id !== id &&
          x.equipmentId === asset.id &&
          ["Aprovada", "Em execução"].includes(x.status),
      )
    )
      throw new Error("Outra manutenção está aprovada ou em execução.");
    if (
      !data.supplier?.trim() ||
      data.supplier.trim().length > 200 ||
      !data.expectedReturn ||
      data.expectedReturn < todayISO() ||
      !asset.obra ||
      asset.obra === "Não definida"
    )
      throw new Error("Informe fornecedor, local de retorno e prazo válidos.");
  } else if (
    r.status !== "Em execução" ||
    !r.startMovementId ||
    r.costRecordId ||
    asset.status !== "Em manutenção" ||
    asset.obra !== r.returnLocation ||
    !["Disponível", "Em obra"].includes(r.returnStatus) ||
    !note
  ) {
    throw new Error(
      "Confira o envio, situação e descrição do serviço antes de concluir.",
    );
  }
  const movement = {
    id: newId("MOV"),
    equipmentId: asset.id,
    equipmentName: asset.nome,
    type: start ? "Manutenção" : "Devolução",
    origin: asset.obra,
    destination: asset.obra,
    date: now,
    notes: start
      ? "Envio para manutenção: " + data.supplier.trim()
      : "Retorno da manutenção: " + note,
  };
  const next = items.map((x) =>
    x.id === asset.id
      ? { ...x, status: start ? "Em manutenção" : "Disponível" }
      : x,
  );
  if (start)
    return {
      requests: change({
        status: "Em execução",
        supplier: data.supplier.trim(),
        expectedReturn: data.expectedReturn,
        estimatedCost: cost,
        executionNote: note,
        startedAt: now,
        startMovementId: movement.id,
        returnStatus: asset.status,
        returnLocation: asset.obra,
      }),
      items: next,
      movements: [movement, ...movements],
      records,
    };
  const record = {
    id: newId("MAN"),
    equipmentId: asset.id,
    requestId: id,
    serviceDate: todayISO(),
    description: note,
    supplier: r.supplier,
    cost,
  };
  return {
    requests: change({
      status: "Concluída",
      actualCost: cost,
      completionNote: note,
      completedAt: now,
      returnMovementId: movement.id,
      costRecordId: record.id,
    }),
    items: next,
    movements: [movement, ...movements],
    records: [record, ...records],
  };
}
