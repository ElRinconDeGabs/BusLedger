"use client";

import { useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import Icon from "@/components/icon";
import { Empty, ErrorState, Loading, Note } from "@/components/state";
import type { Tx } from "@/components/tx";
import { formatMoney } from "@/lib/display-settings";
import { useDisplaySettings } from "@/lib/use-display-settings";
import { useResource } from "@/lib/use-resource";
import { formatDay, formatMonth, today } from "@/lib/dates";
import { canBill, seesOrg, type Role } from "@/lib/roles";
import { summarize } from "@/lib/report";
import { downloadCsv } from "@/lib/csv";
import { CATS } from "@/lib/categories";
import { ui } from "@/lib/ui";

const PERIODS = [["1", "Este mes"], ["3", "Últimos 3 meses"], ["6", "Últimos 6 meses"], ["12", "Últimos 12 meses"], ["all", "Todo el historial"], ["custom", "Fechas a elegir"]] as const;

// Primer día del mes que abre un periodo de N meses naturales
const startOf = (months: number) => {
  const [y, m] = today().split("-").map(Number);
  return new Date(Date.UTC(y, m - months, 1)).toISOString().slice(0, 10);
};
const label = (type: "INGRESO" | "GASTO", value: string | null) => CATS[type].find((c) => c.value === value)?.label ?? "Sin categoría";

export default function ReportesPage() {
  const settings = useDisplaySettings();
  const money = (n: number) => formatMoney(n, settings);
  const [period, setPeriod] = useState<string>("12");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [scope, setScope] = useState("");
  const [charts, setCharts] = useState(false);

  const from = period === "custom" ? custom.from : period === "all" ? "" : startOf(Number(period));
  const to = period === "custom" ? custom.to : "";
  const invalid = !!from && !!to && from > to;

  const me = useResource<{ role: Role }>("/api/me");
  const role = me.data?.role;
  const query = new URLSearchParams({ ...(from && { from }), ...(to && { to }), ...(scope && { busitoId: scope }) });
  const txs = useResource<Tx[]>(invalid ? null : `/api/transactions?${query}`);
  const busitos = useResource<{ id: number; name: string }[]>("/api/busitos");
  const history = useResource<{ totals: { balance: number } }>("/api/dashboard/summary");
  const services = useResource<{ balance: number }[]>(role && canBill(role) ? "/api/services/billing" : null);

  const list = (txs.data ?? []).filter((t) => !t.voidedAt);
  const data = summarize(list);
  const receivable = services.data ? services.data.reduce((s, x) => s + Math.round(x.balance * 100), 0) / 100 : null;
  const expenses = data.categories.filter((c) => c.type === "GASTO");
  const incomes = data.categories.filter((c) => c.type === "INGRESO");
  const rows = data.months.map((m) => ({ ...m, label: formatMonth(m.month) }));
  const scopeName = scope === "" ? (role && !seesOrg(role) ? "Tus movimientos" : "Empresa y todos los busitos")
    : scope === "none" ? "Solo cuenta de la empresa" : busitos.data?.find((b) => String(b.id) === scope)?.name ?? "Busito";
  const rangeName = `${from ? formatDay(from) : "Desde el inicio"} – ${to ? formatDay(to) : "en adelante"}`;
  const unitLink = (id: number | null) => `/transacciones?${new URLSearchParams({ busitoId: id === null ? "none" : String(id), ...(from && { from }), ...(to && { to }) })}`;
  const categoryLink = (type: string, category: string | null) => `/transacciones?${new URLSearchParams({ ...Object.fromEntries(query), type, category: category ?? "none" })}`;

  const exportCsv = () => downloadCsv(`movimientos_${from || "inicio"}_${to || today()}.csv`, [
    ["Fecha", "Tipo", "Categoría", "Descripción", "Busito", "Monto", "Registrado por", "Proveedor", "Factura", "Deducible"],
    ...list.map((t) => [t.date.slice(0, 10), t.type, t.category ?? "", t.description, t.busito?.name ?? "", t.amount.toFixed(2), t.createdBy, t.vendor ?? "", t.invoiceNumber ?? "", t.deductible ? "SI" : "NO"]),
  ]);

  const bars = (items: typeof data.categories) => {
    const top = items[0]?.total ?? 1;
    return (
      <ul>
        {items.map((c) => (
          <li key={`${c.type}${c.category}`}>
            <Link href={categoryLink(c.type, c.category)} className="block min-h-11 rounded-lg py-2 hover:bg-surface-2">
              <span className="flex justify-between gap-3 text-sm"><span>{label(c.type, c.category)}</span><b className="tabular-nums">{money(c.total)}</b></span>
              <span className="mt-1 block h-1.5 rounded-full bg-surface-2" aria-hidden="true"><span className="block h-full rounded-full bg-mark" style={{ width: `${(c.total / top) * 100}%` }} /></span>
            </Link>
          </li>
        ))}
      </ul>
    );
  };
  const axis = { tick: { fontSize: 11, fill: "#605E70" }, axisLine: false, tickLine: false } as const;
  const compact = (v: number) => new Intl.NumberFormat(settings.locale, { notation: "compact", maximumFractionDigits: 1 }).format(v);
  const th = "px-1 sm:px-2 py-2 text-right font-normal first:pl-0 first:text-left last:pr-0";
  const td = "whitespace-nowrap px-1 sm:px-2 py-3 text-right tabular-nums first:pl-0 first:text-left last:pr-0";

  return (
    <DashboardShell title="Reportes" currentPath="/reportes" actions={
      <button type="button" onClick={exportCsv} disabled={txs.loading || list.length === 0} className={ui.btn.secondary}><Icon name="download" />Exportar CSV</button>
    }>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[200px] flex-1 text-sm font-bold sm:flex-none">Periodo
          <select value={period} onChange={(e) => { setPeriod(e.target.value); if (e.target.value === "custom") setCustom({ from: from || startOf(1), to: to || today() }); }} className={ui.select}>
            {PERIODS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        {period === "custom" && (
          <>
            <label className="min-w-[150px] flex-1 text-sm font-bold sm:flex-none">Desde<input type="date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className={ui.input} /></label>
            <label className="min-w-[150px] flex-1 text-sm font-bold sm:flex-none">Hasta<input type="date" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className={ui.input} /></label>
          </>
        )}
        {role && seesOrg(role) && (
          <label className="min-w-[200px] flex-1 text-sm font-bold sm:ml-auto sm:flex-none">Alcance
            <select value={scope} onChange={(e) => setScope(e.target.value)} className={ui.select}>
              <option value="">Todos los busitos</option>
              <option value="none">Solo empresa</option>
              {busitos.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="text-sm text-muted" aria-live="polite">Viendo <b className="text-ink">{rangeName}</b> · <b className="text-ink">{scopeName}</b></p>

      {invalid ? <Empty title="La fecha «Desde» es posterior a «Hasta»"><p>Corrige el rango para ver el reporte.</p></Empty>
        : txs.failed ? <ErrorState onRetry={txs.reload} />
        : txs.loading || !role ? <Loading label="Preparando el reporte…" />
        : data.count === 0 ? <Empty title="Sin movimientos en este periodo"><p>Cambia las fechas o el alcance.</p></Empty>
        : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-4">
              <section className={`${ui.card} p-4 lg:p-5`}>
                <h2 className="text-base font-bold">Estado de cuenta</h2>
                <p className="mt-2 text-xs text-muted">Balance del periodo</p>
                <p className={`text-3xl font-bold tabular-nums ${data.balance < 0 ? "text-danger" : ""}`}>{money(data.balance)}</p>
                <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-1 text-sm">
                  <div className="flex gap-2"><dt className="text-muted">Ingresos</dt><dd className="font-bold tabular-nums text-success">{money(data.ingresos)}</dd></div>
                  <div className="flex gap-2"><dt className="text-muted">Gastos</dt><dd className="font-bold tabular-nums">{money(data.gastos)}</dd></div>
                </dl>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <caption className="sr-only">Estado de cuenta por mes</caption>
                    <thead className="border-b border-border text-xs text-muted">
                      <tr><th scope="col" className={th}>Mes</th><th scope="col" className={th}>Ingresos</th><th scope="col" className={th}>Gastos</th><th scope="col" className={th}>Balance</th><th scope="col" className={`${th} ${charts ? "" : "hidden lg:table-cell"}`}>Acumulado</th></tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rows.map((m) => (
                        <tr key={m.month}>
                          <th scope="row" className={`${td} font-bold`}>{m.label}</th>
                          <td className={td}>{money(m.ingresos)}</td>
                          <td className={td}>{money(m.gastos)}</td>
                          <td className={`${td} font-bold`}>{money(m.balance)}</td>
                          <td className={`${td} ${charts ? "" : "hidden lg:table-cell"}`}>{money(m.acumulado)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-1 text-xs text-muted">El acumulado empieza en cero al inicio del periodo elegido.</p>
                <button type="button" aria-expanded={charts} onClick={() => setCharts((v) => !v)} className="mt-1 min-h-11 text-sm font-bold text-brand lg:hidden">{charts ? "Ocultar acumulado y gráficas" : "Ver acumulado y gráficas"}</button>
                <div className={`${charts ? "" : "hidden lg:block"} mt-4 space-y-4`} aria-hidden="true">
                  <p className="text-xs text-muted"><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-mark" />Ingresos <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-sm bg-[#8C899F]" />Gastos</p>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={rows} barGap={4} accessibilityLayer={false}>
                        <CartesianGrid vertical={false} stroke="#DFDFEA" />
                        <XAxis dataKey="label" {...axis} />
                        <YAxis width={44} tickFormatter={compact} {...axis} />
                        <Tooltip formatter={(v) => money(Number(v))} />
                        <Bar dataKey="ingresos" name="Ingresos" fill="#6334C5" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                        <Bar dataKey="gastos" name="Gastos" fill="#8C899F" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  {rows.length > 1 && (
                    <>
                      <p className="text-xs text-muted">Balance acumulado del periodo</p>
                      <div className="h-44">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={rows} accessibilityLayer={false}>
                            <CartesianGrid vertical={false} stroke="#DFDFEA" />
                            <XAxis dataKey="label" {...axis} />
                            <YAxis width={44} tickFormatter={compact} {...axis} />
                            <Tooltip formatter={(v) => money(Number(v))} />
                            <Line dataKey="acumulado" name="Acumulado" stroke="#502497" strokeWidth={2.5} isAnimationActive={false} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </>
                  )}
                </div>
              </section>

              <section className={`${ui.card} p-4 lg:p-5`}>
                <h2 className="text-base font-bold">Resultado por busito</h2>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <thead className="border-b border-border text-xs text-muted">
                      <tr>{["Unidad", "Ingresos", "Gastos", "Directo"].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.units.map((u) => (
                        <tr key={u.id ?? "empresa"}>
                          <th scope="row" className="py-0 pr-2 text-left font-normal"><Link href={unitLink(u.id)} className="flex min-h-11 items-center font-bold text-brand">{u.name}</Link></th>
                          <td className={td}>{money(u.ingresos)}</td>
                          <td className={td}>{money(u.gastos)}</td>
                          <td className={`${td} font-bold ${u.directo < 0 ? "text-danger" : ""}`}>{money(u.directo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-2"><Note>Los pagos de escuelas y empresas quedan en la cuenta de la empresa. El resultado directo de un busito no es su rentabilidad total.</Note></div>
              </section>
            </div>

            <div className="min-w-0 space-y-4">
              <section className={`${ui.card} p-4 lg:p-5`}>
                <h2 className="text-base font-bold">Gastos por categoría</h2>
                {expenses.length ? bars(expenses) : <p className="py-2 text-sm text-muted">Sin gastos en el periodo.</p>}
                <p className="flex justify-between gap-3 border-t border-border pt-3 text-sm font-bold"><span>Gastos deducibles</span><span className="tabular-nums">{money(data.deducibles)}</span></p>
              </section>
              {incomes.length > 0 && (
                <section className={`${ui.card} p-4 lg:p-5`}>
                  <h2 className="text-base font-bold">Ingresos por categoría</h2>
                  {bars(incomes)}
                </section>
              )}
              <section className={`${ui.card} p-4 lg:p-5`}>
                <h2 className="text-base font-bold">Fuera del periodo</h2>
                <dl className="mt-2 space-y-3 text-sm">
                  {scope === "" && history.data && (
                    <div className="flex justify-between gap-3"><dt className="text-muted">Saldo de todo el historial</dt><dd className="font-bold tabular-nums">{money(history.data.totals.balance)}</dd></div>
                  )}
                  {receivable !== null && (
                    <div className="flex justify-between gap-3"><dt className="text-muted">Por cobrar hoy (no suma al balance)</dt><dd className="font-bold tabular-nums">{money(receivable)}</dd></div>
                  )}
                </dl>
                {receivable !== null && <Link href="/cobros" className="mt-1 flex min-h-11 items-center gap-1 text-sm font-bold text-brand">Ver cobros<Icon name="right" className="h-4 w-4" /></Link>}
              </section>
            </div>
          </div>
        )}
    </DashboardShell>
  );
}
