import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeAsset,
  completedMonths,
  validateAcquisition,
} from "../src/lib/analysis.js";
const asset = {
  id: "one",
  valor: 1000,
  purchaseDate: "2025-01-15",
  usefulLifeMonths: 36,
};
test("idade usa meses completos e data válida", () => {
  assert.equal(completedMonths("2025-01-15", "2025-10-14"), 8);
  assert.equal(completedMonths("2025-01-15", "2025-10-15"), 9);
  assert.equal(completedMonths("2025-02-30", "2025-10-15"), null);
  assert.equal(completedMonths("2026-01-01", "2025-10-15"), null);
});
test("fórmula de análise da planilha, apenas manutenções do próprio ID", () => {
  const a = analyzeAsset(
    asset,
    [
      { equipmentId: "one", cost: 200 },
      { equipmentId: "other", cost: 10000 },
    ],
    "2025-10-15",
  );
  assert.equal(a.age, 9);
  assert.equal(a.count, 1);
  assert.equal(a.cost, 200);
  assert.ok(
    Math.abs(
      a.score -
        (9 / 36 + (9 / 100) * 0.2 + (1 / 10) * 0.2 + (200 / 1000) * 0.2),
    ) < 1e-10,
  );
  assert.equal(a.current, 750);
  assert.equal(a.health, "OK");
});
test("limiares e depreciação não negativa", () => {
  const x = { ...asset, usefulLifeMonths: 10 };
  assert.equal(analyzeAsset(x, [], "2025-08-15").health, "ATENÇÃO");
  const y = analyzeAsset(x, [], "2026-02-15");
  assert.equal(y.health, "SUBSTITUIR");
  assert.equal(y.current, 0);
});
test("não calcula score financeiro com dados incompletos", () => {
  assert.equal(
    analyzeAsset({ ...asset, valor: 0 }, [], "2025-10-15").health,
    "SEM DADOS",
  );
  assert.equal(
    analyzeAsset({ ...asset, purchaseDate: "" }, [], "2025-10-15").score,
    null,
  );
  assert.ok(validateAcquisition({ ...asset, usefulLifeMonths: "2.5" }));
});
