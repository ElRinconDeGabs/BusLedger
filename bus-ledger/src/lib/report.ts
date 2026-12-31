// Cálculos de reportes y de cada busito. Sin imports para poder probarlos con node.
export type ReportTx = {
  amount: number; type: "INGRESO" | "GASTO"; category?: string | null; date: string;
  busito?: { id: number; name: string } | null; deductible: boolean; voidedAt: string | null;
};

type Pair = { ingresos: number; gastos: number };
const add = (p: Pair, t: ReportTx, cents: number) => { if (t.type === "INGRESO") p.ingresos += cents; else p.gastos += cents; };

// Todo se suma en centavos para no acumular error de punto flotante
export function summarize(list: ReportTx[]) {
  const total: Pair = { ingresos: 0, gastos: 0 };
  let deducibles = 0;
  const months = new Map<string, Pair>();
  const categories = new Map<string, { type: "INGRESO" | "GASTO"; category: string | null; cents: number }>();
  const units = new Map<number, Pair & { id: number | null; name: string }>();
  let count = 0;

  for (const t of list) {
    if (t.voidedAt) continue;
    count++;
    const cents = Math.round(t.amount * 100);
    add(total, t, cents);
    if (t.type === "GASTO" && t.deductible) deducibles += cents;

    const month = t.date.slice(0, 7);
    if (!months.has(month)) months.set(month, { ingresos: 0, gastos: 0 });
    add(months.get(month)!, t, cents);

    const key = `${t.type}|${t.category ?? ""}`;
    if (!categories.has(key)) categories.set(key, { type: t.type, category: t.category || null, cents: 0 });
    categories.get(key)!.cents += cents;

    // Cada movimiento cae en una sola fila: su busito o la empresa
    const unit = t.busito?.id ?? 0;
    if (!units.has(unit)) units.set(unit, { id: t.busito?.id ?? null, name: t.busito?.name ?? "Empresa", ingresos: 0, gastos: 0 });
    add(units.get(unit)!, t, cents);
  }

  let running = 0;
  return {
    count,
    ingresos: total.ingresos / 100,
    gastos: total.gastos / 100,
    balance: (total.ingresos - total.gastos) / 100,
    deducibles: deducibles / 100,
    months: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, m]) => {
      running += m.ingresos - m.gastos;
      return { month, ingresos: m.ingresos / 100, gastos: m.gastos / 100, balance: (m.ingresos - m.gastos) / 100, acumulado: running / 100 };
    }),
    categories: [...categories.values()].sort((a, b) => b.cents - a.cents).map((c) => ({ type: c.type, category: c.category, total: c.cents / 100 })),
    // La empresa siempre al final
    units: [...units.values()].sort((a, b) => Number(a.id === null) - Number(b.id === null) || a.name.localeCompare(b.name))
      .map((u) => ({ id: u.id, name: u.name, ingresos: u.ingresos / 100, gastos: u.gastos / 100, directo: (u.ingresos - u.gastos) / 100 })),
  };
}
