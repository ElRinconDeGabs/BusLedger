import test from "node:test";
import assert from "node:assert/strict";
import { summarize } from "../src/lib/report.ts";

const tx = (type, amount, date, busito = null, extra = {}) => ({ type, amount, date, busito, category: null, deductible: true, voidedAt: null, ...extra });
const b1 = { id: 1, name: "Busito 1" }, b2 = { id: 2, name: "Busito 2" };
const list = [
  tx("INGRESO", 1500, "2026-11-05"), tx("GASTO", 900, "2026-11-10"),
  tx("INGRESO", 1500, "2026-12-05"), tx("GASTO", 85.5, "2026-12-29", b1), tx("GASTO", 600, "2026-12-22", b1),
  tx("GASTO", 332, "2026-12-27", b2), tx("GASTO", 0.1, "2026-12-01", b2, { deductible: false }),
  tx("GASTO", 999, "2026-12-01", b1, { voidedAt: "2026-12-02" }),
];

test("la suma de los meses es el total del periodo", () => {
  const r = summarize(list);
  const sum = (k) => Math.round(r.months.reduce((s, m) => s + m[k] * 100, 0)) / 100;
  assert.deepEqual([sum("ingresos"), sum("gastos"), sum("balance")], [r.ingresos, r.gastos, r.balance]);
  assert.equal(r.months.at(-1).acumulado, r.balance);
});

test("empresa y unidades concilian sin contar dos veces los pagos", () => {
  const r = summarize(list);
  const sum = (k) => Math.round(r.units.reduce((s, u) => s + u[k] * 100, 0)) / 100;
  assert.deepEqual([sum("ingresos"), sum("gastos"), sum("directo")], [r.ingresos, r.gastos, r.balance]);
  assert.equal(r.ingresos, 3000);
  assert.equal(r.units.at(-1).name, "Empresa");
  assert.equal(r.units.at(-1).ingresos, 3000);
});

test("anulados fuera, deducibles aparte y sin error de coma flotante", () => {
  const r = summarize(list);
  assert.equal(r.gastos, 1917.6);
  assert.equal(r.deducibles, 1917.5);
  assert.equal(r.count, 7);
  assert.equal(summarize([tx("INGRESO", 1500, "2026-12-01"), tx("GASTO", 1017.5, "2026-12-01")]).balance, 482.5);
});

test("lista vacía", () => {
  const r = summarize([]);
  assert.deepEqual([r.ingresos, r.gastos, r.balance, r.months.length, r.units.length], [0, 0, 0, 0, 0]);
});
