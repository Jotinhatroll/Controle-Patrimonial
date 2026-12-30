import test from "node:test";
import assert from "node:assert/strict";
import {
  duplicateTags,
  makeCsv,
  csvCell,
  filterEquipment,
  buildProductRows,
  validateEquipment,
  readLocalArray,
  canManage,
  canOperate,
  pendingRequest,
  mapAudit,
} from "../src/lib/domain.js";
import { fetchAll } from "../src/lib/data.js";
import { readFileSync } from "node:fs";

const assets = [
  {
    id: "1",
    nome: "Furadeira",
    patrimonio: "P-1",
    obra: "Praça",
    marca: "Marca",
    status: "Disponível",
  },
  {
    id: "2",
    nome: "Furadeira",
    patrimonio: "p-1 ",
    obra: "Praça",
    status: "Cadastrado",
    observacao: "Revisar",
  },
  {
    id: "3",
    nome: "Martelo",
    patrimonio: "  ",
    obra: "Marista",
    status: "Em obra",
  },
  {
    id: "4",
    nome: "Furadeira",
    patrimonio: "P-1",
    obra: "Praça",
    quantidade: 5,
    noEstoque: 3,
    emUso: 2,
    status: "Cadastrado",
  },
];
test("plaquetas repetidas não mesclam registros; agrupados não contam como bens individuais", () => {
  assert.deepEqual([...duplicateTags(assets)], ["p-1"]);
  assert.equal(filterEquipment(assets, { issue: "notag" }).length, 1);
  assert.equal(filterEquipment(assets, { issue: "dup" }).length, 2);
});
test("busca ignora acentos, combina filtros e seleciona produto exatamente", () => {
  assert.deepEqual(
    filterEquipment(assets, { query: "PRACA", issue: "obs" }).map((x) => x.id),
    ["2"],
  );
  assert.deepEqual(
    filterEquipment(assets, { query: "MARTELO", status: "Em obra" }).map(
      (x) => x.id,
    ),
    ["3"],
  );
  assert.deepEqual(
    filterEquipment(assets, { product: "Furadeira", location: "Praça" }).map(
      (x) => x.id,
    ),
    ["1", "2", "4"],
  );
});
test("agrupamento soma quantidade e uso, não inventa saldo desconhecido", () => {
  const product = buildProductRows(assets, [
    { equipmentId: "1", date: "2026-12-01" },
    { equipmentId: "1", date: "2026-12-02" },
  ]).find((x) => x.nome === "Furadeira");
  assert.equal(product.total, 7);
  assert.equal(product.inUse, 2);
  assert.equal(product.inStock, 4);
  assert.equal(product.inventoryIsKnown, false);
  assert.equal(product.latestMovement, "2026-12-02");
});
test("CSV impede fórmulas, preserva aspas, delimitador, unicode e valores numéricos", () => {
  assert.equal(csvCell("=1+1"), '"\'=1+1"');
  assert.equal(csvCell("  @SUM(A1)"), '"\'  @SUM(A1)"');
  assert.equal(csvCell('text;"test"'), '"text;""test"""');
  assert.equal(csvCell(-2), '"-2"');
  assert.equal(
    makeCsv([
      ["Nome", "Observação"],
      ["Praça", "A;B"],
    ]),
    '\uFEFF"Nome";"Observação"\r\n"Praça";"A;B"',
  );
});
test("validação rejeita campos em branco e valores negativos ou infinitos", () => {
  assert.ok(validateEquipment({ nome: "  ", obra: "Praça", valor: 0 }));
  assert.ok(validateEquipment({ nome: "Bem", obra: " ", valor: 0 }));
  assert.ok(validateEquipment({ nome: "Bem", obra: "Praça", valor: -1 }));
  assert.ok(validateEquipment({ nome: "Bem", obra: "Praça", valor: Infinity }));
  assert.equal(
    validateEquipment({ nome: "Bem", obra: "Praça", valor: "99.99" }),
    "",
  );
});
test("armazenamento inválido não interrompe a aplicação", () => {
  assert.deepEqual(
    readLocalArray("patrimonio-equipment", assets, { getItem: () => "{" }),
    assets,
  );
  assert.deepEqual(
    readLocalArray("patrimonio-equipment", assets, {
      getItem: () => JSON.stringify(assets.slice(0, 1)),
    }),
    assets.slice(0, 1),
  );
  assert.deepEqual(
    readLocalArray("patrimonio-equipment", assets, {
      getItem: () => JSON.stringify({ nome: "teste" }),
    }),
    assets,
  );
});
test("perfis e estados de manutenção", () => {
  assert.equal(canManage("obra"), false);
  assert.equal(canManage("suprimentos"), true);
  assert.equal(canOperate("consulta"), false);
  assert.equal(canOperate("obra"), false);
  assert.equal(canOperate("obra_praca"), true);
  assert.equal(canOperate("obra_marista"), true);
  assert.equal(canManage("obra_praca"), false);
  assert.equal(pendingRequest({ status: "Em análise" }), true);
  assert.equal(pendingRequest({ status: "Concluída" }), false);
});
test("conferência usa fotografia e mantém data de encerramento", () => {
  const audit = mapAudit(
    {
      id: "a",
      location_name: "Local antigo",
      jobs: { name: "Local novo" },
      status: "concluida",
      closed_at: "2026-12-21",
    },
    [
      {
        id: "i",
        equipment_id: "1",
        equipment_name_snapshot: "Nome antigo",
        status: "divergente",
      },
    ],
  );
  assert.equal(audit.location, "Local antigo");
  assert.equal(audit.status, "Concluída");
  assert.equal(audit.closedAt, "2026-12-21");
  assert.equal(audit.items[0].status, "Divergente");
});
test("paginação busca todos os registros mesmo com limite do servidor inferior ao solicitado", async () => {
  const source = Array.from({ length: 1203 }, (_, i) => ({ id: i }));
  const rows = await fetchAll(() => ({
    range: async (from, to) => ({
      data: source.slice(from, Math.min(to + 1, from + 130)),
      error: null,
    }),
  }));
  assert.deepEqual(rows, source);
  await assert.rejects(
    fetchAll(() => ({
      range: async () => ({ error: new Error("Erro de rede") }),
    })),
    /Erro de rede/,
  );
});
test("a base de demonstração contém somente exemplos sintéticos com IDs distintos", () => {
  const data = JSON.parse(
    readFileSync(
      new URL("../src/data/demo_public.json", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(data.length, 3);
  assert.equal(new Set(data.map((i) => i.id)).size, 3);
  assert.ok(data.every((i) => i.id.startsWith("DEMO-")));
});

test("filtro de marca não considera um lote contado como cadastro incompleto", () => {
  const records = [
    { id: "lot", nome: "Lote", stockCount: true, quantidade: 2 },
    { id: "ind", nome: "Bem sem marca" },
    { id: "marked", nome: "Bem com marca", marca: "Teste" },
  ];
  assert.deepEqual(
    filterEquipment(records, { issue: "nomarca" }).map((item) => item.id),
    ["ind"],
  );
});
