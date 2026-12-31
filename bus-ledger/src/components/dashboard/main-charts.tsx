"use client";

import { ResponsiveContainer, BarChart, Bar, XAxis, Tooltip, CartesianGrid } from "recharts";

type Row = { label: string; ingresos: number; egresos: number };

export default function MonthlyChart({ rows, money }: { rows: Row[]; money: (n: number) => string }) {
  if (!rows.length) return <p className="py-10 text-center text-sm text-muted">Aún no hay movimientos para graficar.</p>;
  return (
    <>
      <div className="h-44" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} barGap={4} maxBarSize={22}>
            <CartesianGrid vertical={false} stroke="#DFDFEA" />
            <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#605E70" }} axisLine={false} tickLine={false} />
            <Tooltip formatter={(v) => money(Number(v))} cursor={{ fill: "#F4F4F8" }} />
            <Bar dataKey="ingresos" name="Ingresos" fill="#6334C5" radius={[3, 3, 0, 0]} />
            <Bar dataKey="egresos" name="Gastos" fill="#8C899F" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Ingresos y gastos por mes</caption>
        <thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.label}><td>{r.label}</td><td>{money(r.ingresos)}</td><td>{money(r.egresos)}</td></tr>)}</tbody>
      </table>
    </>
  );
}
