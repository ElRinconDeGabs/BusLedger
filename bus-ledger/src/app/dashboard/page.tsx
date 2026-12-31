"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import MonthlyChart from "@/components/dashboard/main-charts";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import Icon, { type IconName } from "@/components/icon";
import { TX_CHANGED } from "@/components/quick-entry";
import { Amount, CategoryMark, type Tx } from "@/components/tx";
import { formatMoney } from "@/lib/display-settings";
import { useDisplaySettings } from "@/lib/use-display-settings";
import { useMe } from "@/lib/use-me";
import { canBill, canReview } from "@/lib/roles";
import { formatDay, formatMonth, MONTHS, today } from "@/lib/dates";
import { ui } from "@/lib/ui";

type Month = { month: string; ingresos: number; egresos: number; balance: number };

const count = async (query: string) => {
  const r = await fetch(`/api/transactions?limit=1&${query}`);
  return r.ok ? Number(r.headers.get("X-Total-Count") ?? 0) : 0;
};

export default function DashboardPage() {
  const settings = useDisplaySettings();
  const me = useMe();
  const [month, setMonth]     = useState(today().slice(0, 7));
  const [recent, setRecent]   = useState<Tx[]>([]);
  const [costs, setCosts]     = useState<Tx[]>([]);
  const [months, setMonths]   = useState<Month[]>([]);
  const [pending, setPending] = useState({ sinFactura: 0, observados: 0, porRevisar: 0 });
  const [owed, setOwed]       = useState(0);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const refresh = () => setVersion((v) => v + 1);
    window.addEventListener(TX_CHANGED, refresh);
    return () => window.removeEventListener(TX_CHANGED, refresh);
  }, []);

  useEffect(() => {
    void (async () => {
      const [txRes, sumRes, sinFactura, observados, porRevisar] = await Promise.all([
        fetch("/api/transactions?limit=5"), fetch("/api/dashboard/summary"),
        count("sinFactura=1"), count("review=OBSERVADO"), count("review=PENDIENTE"),
      ]);
      if (txRes.ok) setRecent((await txRes.json()) as Tx[]);
      if (sumRes.ok) setMonths(((await sumRes.json()) as { monthly: Month[] }).monthly);
      setPending({ sinFactura, observados, porRevisar });
      setLoading(false);
    })();
  }, [version]);

  useEffect(() => {
    const [y, m] = month.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    void fetch(`/api/transactions?type=GASTO&from=${month}-01&to=${month}-${last}`).then(async (r) => {
      if (r.ok) setCosts(((await r.json()) as Tx[]).filter((t) => !t.voidedAt));
    });
  }, [month, version]);

  useEffect(() => {
    if (!me || !canBill(me.role)) return;
    void fetch("/api/services/billing").then(async (r) => {
      if (r.ok) setOwed(((await r.json()) as { balance: number }[]).reduce((s, x) => s + Math.round(x.balance * 100), 0) / 100);
    });
  }, [me, version]);

  const money = (n: number) => formatMoney(n, settings);
  const current = months.find((m) => m.month === month) ?? { month, ingresos: 0, egresos: 0, balance: 0 };
  const chart = months.filter((m) => m.month <= month).slice(-6).map((m) => ({ ...m, label: MONTHS[Number(m.month.slice(5)) - 1] }));
  const options = [...new Set([today().slice(0, 7), ...months.map((m) => m.month)])].sort().reverse();

  const byBus = new Map<string, number>();
  let company = 0;
  for (const t of costs) {
    if (t.busito) byBus.set(t.busito.name, (byBus.get(t.busito.name) ?? 0) + Math.round(t.amount * 100));
    else company += Math.round(t.amount * 100);
  }
  const units = [...byBus].sort((a, b) => b[1] - a[1]);
  const top = Math.max(1, ...units.map((u) => u[1]), company);

  const todo: { icon: IconName; label: string; value: string; href: string }[] = [
    ...(me && canBill(me.role) ? [{ icon: "money" as const, label: "Por cobrar", value: money(owed), href: "/cobros" }] : []),
    { icon: "doc", label: "Gastos sin factura", value: String(pending.sinFactura), href: "/transacciones?ver=SIN_FACTURA" },
    { icon: "alert", label: "Observados", value: String(pending.observados), href: "/transacciones?ver=OBSERVADO" },
    { icon: "clock", label: me && canReview(me.role) ? "Por revisar" : "En revisión", value: String(pending.porRevisar), href: "/transacciones?ver=PENDIENTE" },
  ];

  const selector = (
    <label className="relative">
      <span className="sr-only">Mes</span>
      <select value={month} onChange={(e) => setMonth(e.target.value)} className={`${ui.select} w-auto pr-8 font-bold`}>
        {options.map((o) => <option key={o} value={o}>{formatMonth(o)}</option>)}
      </select>
    </label>
  );

  const card = `${ui.card} min-w-0 p-5`;
  return (
    <DashboardShell title="Inicio" currentPath="/dashboard" actions={selector}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className={`${card} order-1 grid gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] max-sm:contents max-sm:p-0`}>
          <div className={`min-w-0 max-sm:order-1 ${"max-sm:rounded-[10px] max-sm:border max-sm:border-border max-sm:bg-surface max-sm:p-5"}`}>
            <h2 className="text-sm font-bold">Balance del mes</h2>
            <p className="mt-2 break-words text-[40px] font-bold leading-tight tabular-nums xl:text-[52px]">{loading ? "…" : money(current.balance)}</p>
            <dl className="mt-3 divide-y divide-border border-t border-border text-sm">
              {([["Ingresos", current.ingresos, "bg-mark"], ["Gastos", current.egresos, "bg-[#8C899F]"]] as const).map(([label, value, dot]) => (
                <div key={label} className="flex items-center justify-between gap-2 py-3">
                  <dt className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-sm ${dot}`} />{label}</dt>
                  <dd className="font-bold tabular-nums">{money(value)}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="min-w-0 max-sm:order-4 max-sm:rounded-[10px] max-sm:border max-sm:border-border max-sm:bg-surface max-sm:p-5 sm:border-l sm:border-border sm:pl-5">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-bold">Ingresos y gastos</h2>
              <span className="text-xs text-muted">Hasta 6 meses</span>
            </div>
            <MonthlyChart rows={chart} money={money} />
          </div>
        </section>

        <section className={`${card} order-2 max-sm:order-2`}>
          <h2 className="text-lg font-bold">Por atender</h2>
          <ul className="mt-2 divide-y divide-border">
            {todo.map((t) => (
              <li key={t.label}>
                <Link href={t.href} className="flex min-h-14 items-center gap-3 text-sm hover:text-brand">
                  <Icon name={t.icon} className="h-5 w-5 text-muted" />
                  <span className="flex-1">{t.label}</span>
                  <span className="font-bold tabular-nums">{loading ? "…" : t.value}</span>
                  <Icon name="right" className="h-4 w-4 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${card} order-3 max-sm:order-3`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Últimos movimientos</h2>
            <Link href="/transacciones" className="flex min-h-11 items-center gap-1 text-sm font-bold text-brand">Ver todos <Icon name="right" className="h-4 w-4" /></Link>
          </div>
          <ul className="divide-y divide-border">
            {recent.map((tx) => (
              <li key={tx.id} className="flex items-center gap-3 py-2.5">
                <CategoryMark tx={tx} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{tx.description}</p>
                  <p className="truncate text-xs text-muted">{formatDay(tx.date)} · {tx.busito?.name ?? "Empresa"}</p>
                </div>
                <Amount tx={tx} money={money} className="text-sm" />
              </li>
            ))}
          </ul>
          {!loading && recent.length === 0 && <p className="py-8 text-center text-sm text-muted">Sin movimientos todavía. Usa «Registrar» para anotar el primero.</p>}
        </section>

        <section className={`${card} order-4 max-sm:order-5`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Gastos por busito</h2>
            <Link href="/reportes" className="flex min-h-11 items-center gap-1 text-sm font-bold text-brand">Reporte <Icon name="right" className="h-4 w-4" /></Link>
          </div>
          {units.length === 0 && <p className="py-3 text-sm text-muted">Sin gastos de busitos en {formatMonth(month)}.</p>}
          <ul className="space-y-4">
            {units.map(([name, cents]) => (
              <li key={name}>
                <div className="flex items-center gap-2 text-sm font-bold"><Icon name="bus" /><span className="min-w-0 flex-1 truncate">{name}</span><span className="tabular-nums">{money(cents / 100)}</span></div>
                <div className="mt-2 h-2 rounded-sm bg-surface-2"><div className="h-full rounded-sm bg-[#756090]" style={{ width: `${(cents / top) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-lg bg-surface-2 p-3 text-xs leading-relaxed text-muted">Los pagos de escuelas y empresas entran a la cuenta de la empresa. Aquí solo se muestran los gastos de cada busito.</p>
          <p className="mt-3 flex justify-between text-sm font-bold"><span>Gastos de la empresa</span><span className="tabular-nums">{money(company / 100)}</span></p>
        </section>
      </div>
    </DashboardShell>
  );
}
