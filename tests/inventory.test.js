import test from "node:test";
import assert from "node:assert/strict";
import { buildProductRows } from "../src/lib/domain.js";
import {
  categories,
  groupName,
  inventoryWithCounts,
  isInventoryVisible,
  metrics,
  splitRows,
} from "../src/lib/inventory.js";

test("grupo cadastrado é prioritário e itens genéricos são classificados sem alterar o cadastro", () => {
  const a = Object.freeze({
    nome: "ALICATE",
    grupo: "Elétrica predial",
    categoria: "Ferramenta",
  });
  assert.equal(groupName(a), "Elétrica predial");
  const names = [
    "ALAVANCA DE FERRO",
    "Furadeira",
    "Betoneira",
    "Capacete",
    "BARROTE METÁLICO DE ESCORAMENTO",
    "Nível de bolha",
    "BALDE - AÇO 12 LITROS",
  ];
  assert.deepEqual(
    names.map((nome) => groupName({ nome, categoria: "Ferramenta" })),
    categories,
  );
  assert.equal(
    groupName({ nome: "Mesa", categoria: "Mobiliário" }),
    "Mobiliário",
  );
});
const items = [
  {
    id: "1",
    nome: "Chave",
    obra: "Praça",
    status: "Disponível",
    grupo: "Oficina",
  },
  {
    id: "2",
    nome: "Chave",
    obra: "Praça",
    status: "Cadastrado",
    grupo: "Almoxarifado",
    quantidade: 8,
    noEstoque: 5,
    emUso: 3,
  },
  {
    id: "3",
    nome: "Chave",
    obra: "Marista",
    status: "Em obra",
    grupo: "Oficina",
  },
  {
    id: "4",
    nome: "Chave",
    obra: "Praça",
    status: "Em manutenção",
    grupo: "Oficina",
  },
];
test("produto, grupo e obra preservam as quantidades de bens com e sem plaqueta", () => {
  assert.deepEqual(metrics(items), [11, 6, 4, 1]);
  assert.equal(buildProductRows(items, []).length, 2);
  const rows = buildProductRows(items, [], groupName).map((r) => ({
    ...r,
    group: groupName(r),
  }));
  assert.equal(rows.length, 3);
  assert.deepEqual(
    splitRows(rows, true).map((g) => g.records),
    [1, 3],
  );
  assert.deepEqual(
    splitRows(rows, false).map((g) => [g.label, g.total, g.stock]),
    [
      ["Almoxarifado", 8, 5],
      ["Oficina", 3, 1],
    ],
  );
  assert.deepEqual(
    splitRows(rows, true).map((g) => [g.label, g.total, g.stock]),
    [
      ["Marista", 1, 0],
      ["Praça", 10, 6],
    ],
  );
});
test("somente obras recebidas aparecem e saldo desconhecido permanece desconhecido", () => {
  const rows = buildProductRows(
    [
      {
        id: "9",
        nome: "Teste",
        obra: "Marista",
        status: "Cadastrado",
        quantidade: 0,
      },
    ],
    [],
  );
  const sections = splitRows(rows, true);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].known, false);
  assert.equal(sections[0].total, 0);
});

test("a aba troca os saldos antigos pelos lotes sem perder bens com plaquetas repetidas ou ausentes", () => {
  const units = ["A", "A", ""].map((patrimonio, index) => ({
    ...items[0],
    id: String(index),
    patrimonio,
  }));
  const source = Object.freeze([...units, { ...items[1], id: "old" }]);
  const counted = inventoryWithCounts(source, [
    {
      id: "lot",
      product: "Escora",
      jobs: { name: "Obra A" },
      total_quantity: 20,
      counted_quantity: 17,
    },
  ]);
  assert.deepEqual(
    counted.map((x) => x.id),
    ["0", "1", "2", "lot"],
  );
  assert.equal(counted[3].obra, "Obra A");
  assert.deepEqual(metrics(counted), [23, 20, 0, 0]);
  assert.deepEqual(metrics(source), [11, 8, 3, 0]);
  assert.deepEqual(inventoryWithCounts(source, []), units);
});

test("a ausência do total é indicada e usa a contagem, preservando total zero", () => {
  const counted = inventoryWithCounts(
    [],
    [
      {
        id: "x",
        product: "Peça",
        jobs: { name: "Obra A" },
        total_quantity: null,
        counted_quantity: 8,
      },
      {
        id: "y",
        product: "Peça",
        jobs: { name: "Obra B" },
        total_quantity: 0,
        counted_quantity: 2,
      },
    ],
  );
  assert.deepEqual(metrics(counted), [8, 10, 0, 0]);
  const groups = splitRows(buildProductRows(counted, []), true);
  assert.equal(groups[0].missingTotal, true);
  assert.equal(groups[0].total, 8);
  assert.equal(counted[1].missingTotal, false);
  assert.equal(groups[1].total, 0);
  assert.equal(groups[1].stock, 2);
});

test("fonte de energia distingue ferramentas e máquinas quando não há grupo definido", () => {
  assert.equal(groupName({ nome: "Desempenadeira" }), categories[0]);
  assert.equal(
    groupName({ nome: "Desempenadeira com bateria" }),
    categories[1],
  );
  assert.equal(groupName({ nome: "Vibrador a gasolina" }), categories[2]);
});

test("níveis a laser são elétricos e proteções de laje e suportes ficam com os andaimes", () => {
  for (const nome of ["Nível a laser giratório", "NIVEL LAZER - GRL"])
    assert.equal(groupName({ nome }), "Ferramentas elétricas");
  for (const nome of [
    "Proteções de laje",
    "Suporte metálico para bandeja salva vida",
  ])
    assert.equal(
      groupName({ nome, stockCount: true }),
      "Andaimes e escoramentos",
    );
});

test("patrimônios individuais de grupos antes ocultos aparecem sem liberar lotes excluídos", () => {
  const individual = [
    { id: "u1", nome: "Torno/morsa de bancada fixo" },
    { id: "u2", nome: "Alicate hidráulico" },
    { id: "u3", nome: "Mangote 5 x 45mm" },
    { id: "u4", nome: "Mangote 5 x 45mm" },
    { id: "u5", nome: "Passa fio elétrico", grupo: "Ferramentas manuais" },
  ].map((item) =>
    Object.freeze({ ...item, status: "Disponível", obra: "Obra A" }),
  );
  const counted = inventoryWithCounts(individual, [
    {
      id: "manual",
      product: "Alicate",
      total_quantity: 20,
      counted_quantity: 17,
    },
    {
      id: "acessorio",
      product: "Mangote",
      total_quantity: 6,
      counted_quantity: 5,
    },
    {
      id: "escora",
      product: "Escora",
      total_quantity: 10,
      counted_quantity: 8,
    },
  ]);
  const visible = counted.filter(isInventoryVisible);
  assert.deepEqual(
    visible.map((item) => item.id),
    ["u1", "u2", "u3", "u4", "u5", "escora"],
  );
  assert.deepEqual(individual.map(groupName), [
    categories[0],
    categories[0],
    categories[6],
    categories[6],
    categories[1],
  ]);
  assert.equal(groupName({ nome: "Passa-fio elétrico" }), categories[1]);
  assert.equal(groupName({ nome: "Passa fio manual" }), categories[0]);
  assert.equal(individual[4].grupo, "Ferramentas manuais");
  assert.deepEqual(metrics(visible), [15, 13, 0, 0]);
});
