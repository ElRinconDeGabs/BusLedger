"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import { api, FormDialog } from "@/components/dialog";
import Icon, { type IconName } from "@/components/icon";
import { Empty, ErrorState, Loading, Note } from "@/components/state";
import { Amount, CategoryMark, categoryLabel, type Tx } from "@/components/tx";
import { formatMoney } from "@/lib/display-settings";
import { useDisplaySettings } from "@/lib/use-display-settings";
import { useResource } from "@/lib/use-resource";
import { useOwners, type Owner } from "@/lib/use-owners";
import { formatDay, formatMonth, today } from "@/lib/dates";
import { canEditBusitos, seesOrg, type Role } from "@/lib/roles";
import { summarize } from "@/lib/report";
import { CATS } from "@/lib/categories";
import { ui } from "@/lib/ui";
import * as toast from "@/lib/toast";

type Status = "ACTIVO" | "INACTIVO" | "EN_MANTENIMIENTO";
type Busito = {
  id: number; name: string; description: string | null; plateNumber: string | null; capacity: number | null;
  model: string | null; year: number | null; status: Status; userId: number;
  user?: { name: string }; services: { id: number; name: string }[];
};

const STATUS: Record<Status, [string, IconName, string]> = {
  ACTIVO: ["Activo", "check", "bg-success-50 text-success"],
  INACTIVO: ["Inactivo", "alert", "bg-pending-50 text-pending"],
  EN_MANTENIMIENTO: ["En mantenimiento", "wrench", "bg-warning-50 text-warning"],
};
const FILTERS = [["ACTIVE", "Activos"], ["INACTIVE", "Inactivos"], ["ALL", "Todos"]] as const;

// Los últimos 24 meses, del actual hacia atrás
const monthOptions = () => {
  const [y, m] = today().split("-").map(Number);
  return Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
};
const monthRange = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return { from: `${month}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
};

function StatusBadge({ status }: { status: Status }) {
  const [label, icon, style] = STATUS[status];
  return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold ${style}`}><Icon name={icon} className="h-3.5 w-3.5" />{label}</span>;
}

const route = (b: Busito) => b.services.map((s) => s.name).join(", ");

export default function BusitosView({ initialId = null }: { initialId?: number | null }) {
  const params = useSearchParams();
  const urlId = Number(params.get("id")) || initialId;
  const me = useResource<{ role: Role }>("/api/me");
  const list = useResource<Busito[]>("/api/busitos");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("ACTIVE");
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [last, setLast] = useState<number | null>(initialId);
  const [form, setForm] = useState<{ busito: Busito | null } | null>(null);
  const [leaving, setLeaving] = useState<Busito | null>(null);

  const busitos = list.data ?? [];
  const role = me.data?.role;
  const canEdit = !!role && canEditBusitos(role);
  const needle = query.trim().toLowerCase();
  const visible = busitos.filter((b) =>
    (filter === "ALL" || (filter === "ACTIVE") === (b.status === "ACTIVO")) &&
    `${b.name} ${b.plateNumber ?? ""} ${route(b)}`.toLowerCase().includes(needle));
  // Si se pidió uno concreto nunca se sustituye por otro: se editaría el equivocado
  const wanted = urlId ?? last;
  const selected = wanted ? busitos.find((b) => b.id === wanted) : visible[0];
  // En móvil el detalle se muestra cuando la URL nombra un busito
  const showDetail = !!urlId && selected?.id === urlId;

  const open = (id: number) => { setLast(id); window.history.pushState(null, "", `/busitos?id=${id}`); };
  const back = () => { setLast(selected?.id ?? null); window.history.pushState(null, "", "/busitos"); };
  const active = busitos.filter((b) => b.status === "ACTIVO").length;

  return (
    <DashboardShell title="Busitos" currentPath="/busitos" actions={canEdit && (
      <button type="button" onClick={() => setForm({ busito: null })} className={ui.btn.primary}><Icon name="plus" />Nuevo busito</button>
    )}>
      {role && !canEdit && <Note icon="lock">Tu rol solo puede consultar los busitos.</Note>}

      {list.failed ? <ErrorState onRetry={list.reload} />
        : list.loading || !role ? <Loading label="Cargando busitos…" />
        : busitos.length === 0 ? (
          <Empty title="Todavía no hay busitos">
            <p>{canEdit ? "Registra la primera unidad para asignarle gastos." : "Cuando se registre una unidad aparecerá aquí."}</p>
            {canEdit && <button type="button" onClick={() => setForm({ busito: null })} className={ui.btn.primary}>Registrar primer busito</button>}
          </Empty>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
            <section aria-label="Lista de busitos" className={`${ui.card} p-4 ${showDetail ? "hidden lg:block" : ""}`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">{seesOrg(role) ? "Unidades" : "Mis unidades"}</h2>
                <span className="text-xs text-muted">{active} {active === 1 ? "activa" : "activas"}</span>
              </div>
              <label className="relative mt-3 block">
                <span className="sr-only">Buscar busito por nombre, placa o ruta</span>
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"><Icon name="search" /></span>
                <input type="search" name="buscar-busito" autoComplete="off" placeholder="Buscar busito…" value={query} onChange={(e) => setQuery(e.target.value)} className={`${ui.input} pl-10`} />
              </label>
              <div role="group" aria-label="Estado" className="mt-2 flex gap-1">
                {FILTERS.map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
                    className={`min-h-11 flex-1 rounded-lg text-sm font-bold ${filter === key ? "bg-brand-50 text-brand" : "text-muted hover:bg-surface-2"}`}>{label}</button>
                ))}
              </div>
              <ul className="mt-2 space-y-1">
                {visible.map((b) => (
                  <li key={b.id}>
                    <button type="button" onClick={() => open(b.id)} aria-current={selected?.id === b.id ? "true" : undefined}
                      className={`flex min-h-14 w-full items-center gap-3 rounded-lg border px-2 py-2 text-left ${selected?.id === b.id ? "border-brand-200 bg-brand-50" : "border-transparent hover:bg-surface-2"}`}>
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface text-brand"><Icon name="bus" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">{b.name}</span>
                        <span className="block truncate text-xs text-muted">{b.status === "ACTIVO" ? route(b) || "Sin ruta asignada" : STATUS[b.status][0]}</span>
                      </span>
                      <Icon name="right" className="h-4 w-4 text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
              {visible.length === 0 && <p className="py-6 text-center text-sm text-muted">Ningún busito coincide con la búsqueda.</p>}
            </section>

            <div className={`min-w-0 space-y-4 ${showDetail ? "" : "hidden lg:block"}`}>
              <button type="button" onClick={back} className="flex min-h-11 items-center gap-1 text-sm font-bold text-brand lg:hidden"><Icon name="back" />Cambiar busito</button>
              {selected
                ? <Detail key={selected.id} busito={selected} role={role} month={month} onMonth={setMonth} onEdit={canEdit ? () => setForm({ busito: selected }) : undefined} />
                : <Empty title="Elige un busito de la lista" />}
            </div>
          </div>
        )}

      {form && role && (
        <BusitoForm busito={form.busito} role={role} onClose={() => setForm(null)}
          onSaved={(id) => { list.reload(); if (id) open(id); }}
          onRemove={form.busito ? () => { setLeaving(form.busito); setForm(null); } : undefined} />
      )}
      {leaving && (
        <FormDialog title="Dar de baja el busito" subtitle={leaving.name} submitLabel="Dar de baja" danger onClose={() => setLeaving(null)}
          onSubmit={async () => {
            const error = await api(`/api/busitos/${leaving.id}`, "DELETE");
            if (!error) { toast.success("Busito dado de baja"); setLast(null); window.history.pushState(null, "", "/busitos"); list.reload(); }
            return error;
          }}>
          <p className="text-sm">Deja de aparecer en la lista. Sus movimientos se conservan en el historial y en los reportes.</p>
        </FormDialog>
      )}
    </DashboardShell>
  );
}

function Detail({ busito, role, month, onMonth, onEdit }: { busito: Busito; role: Role; month: string; onMonth: (m: string) => void; onEdit?: () => void }) {
  const settings = useDisplaySettings();
  const money = (n: number) => formatMoney(n, settings);
  const range = month === "all" ? null : monthRange(month);
  const base = new URLSearchParams({ busitoId: String(busito.id), ...range });
  const txs = useResource<Tx[]>(`/api/transactions?${base}`);
  const data = summarize(txs.data ?? []);
  const latest = (txs.data ?? []).filter((t) => !t.voidedAt).slice(0, 5);
  const expenses = data.categories.filter((c) => c.type === "GASTO");
  const top = expenses[0]?.total ?? 1;
  const link = (extra: Record<string, string> = {}) => `/transacciones?${new URLSearchParams({ ...Object.fromEntries(base), ...extra })}`;
  const totals: [string, number, string, string][] = [
    ["Ingresos", data.ingresos, link({ type: "INGRESO" }), "text-success"],
    ["Gastos", data.gastos, link({ type: "GASTO" }), ""],
    ["Resultado", data.balance, link(), data.balance < 0 ? "text-danger" : "text-success"],
  ];

  return (
    <>
      <section className={`${ui.card} p-4 lg:p-5`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 break-words text-xl font-bold">{busito.name}</h2>
          <StatusBadge status={busito.status} />
          {onEdit && <button type="button" onClick={onEdit} className={`${ui.btn.secondary} ml-auto`}><Icon name="pencil" />Editar busito</button>}
        </div>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted"><Icon name="route" />{route(busito) ? `Ruta habitual · ${route(busito)}` : "Sin ruta habitual asignada"}</p>
        {(busito.plateNumber || busito.model || busito.capacity || busito.user) && (
          <p className="mt-1 text-xs text-muted">{[busito.plateNumber && `Placa ${busito.plateNumber}`, busito.model, busito.year, busito.capacity && `${busito.capacity} pasajeros`, busito.user && `Responsable: ${busito.user.name}`].filter(Boolean).join(" · ")}</p>
        )}
        {busito.description && <p className="mt-1 break-words text-sm">{busito.description}</p>}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Resultado directo</h3>
          <label>
            <span className="sr-only">Periodo</span>
            <select value={month} onChange={(e) => onMonth(e.target.value)} className={`${ui.select} w-auto`}>
              {monthOptions().map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
              <option value="all">Todo el historial</option>
            </select>
          </label>
        </div>

        {txs.failed ? <div className="mt-3"><ErrorState onRetry={txs.reload} /></div>
          : txs.loading ? <div className="mt-3"><Loading /></div>
          : (
            <dl className="mt-3 grid rounded-lg border border-border bg-surface-2 sm:grid-cols-3 sm:divide-x sm:divide-border">
              {totals.map(([label, value, href, color]) => (
                <div key={label}>
                  <Link href={href} aria-label={`${label}: ${money(value)}. Ver movimientos`} className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 py-2 hover:bg-brand-50 sm:block">
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className={`text-lg font-bold tabular-nums ${color}`}>{money(value)}</dd>
                  </Link>
                </div>
              ))}
            </dl>
          )}
        <div className="mt-3">
          <Note>
            Los pagos de escuelas y empresas entran a la cuenta de la empresa. Este resultado solo suma lo asignado a este busito y no es su rentabilidad total: todavía no hay una regla para repartir ingresos y gastos de la empresa.
            {!seesOrg(role) && " Incluye únicamente los movimientos que registraste tú."}
          </Note>
        </div>
      </section>

      {!txs.loading && !txs.failed && (
        <section className={`${ui.card} p-4 lg:p-5`}>
          <h3 className="text-base font-bold">Gastos por categoría</h3>
          {expenses.length === 0 && <p className="py-3 text-sm text-muted">Sin gastos en este periodo.</p>}
          <ul className="mt-1">
            {expenses.map((c) => {
              const label = CATS.GASTO.find((x) => x.value === c.category)?.label ?? "Sin categoría";
              return (
                <li key={label}>
                  <Link href={link({ type: "GASTO", category: c.category ?? "none" })} className="block min-h-11 rounded-lg py-2 hover:bg-surface-2">
                    <span className="flex justify-between gap-3 text-sm"><span>{label}</span><b className="tabular-nums">{money(c.total)}</b></span>
                    <span className="mt-1 block h-1.5 rounded-full bg-surface-2" aria-hidden="true"><span className="block h-full rounded-full bg-mark" style={{ width: `${(c.total / top) * 100}%` }} /></span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
            <h3 className="text-base font-bold">Movimientos</h3>
            <Link href={link()} className="flex min-h-11 items-center gap-1 text-sm font-bold text-brand">Ver todos<Icon name="right" className="h-4 w-4" /></Link>
          </div>
          {latest.length === 0 && <p className="py-3 text-sm text-muted">Sin movimientos en este periodo.</p>}
          <ul className="divide-y divide-border">
            {latest.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2">
                <CategoryMark tx={t} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{t.description}</span>
                  <span className="block text-xs text-muted">{formatDay(t.date)} · {categoryLabel(t)}</span>
                </span>
                <Amount tx={t} money={money} className="text-sm" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

type FormProps = { busito: Busito | null; role: Role; onClose: () => void; onSaved: (id: number | null) => void; onRemove?: () => void };

function BusitoForm({ busito, role, onClose, onSaved, onRemove }: FormProps) {
  const owners: Owner[] = useOwners();
  const [form, setForm] = useState({
    name: busito?.name ?? "", plateNumber: busito?.plateNumber ?? "", status: busito?.status ?? ("ACTIVO" as Status),
    model: busito?.model ?? "", year: String(busito?.year ?? ""), capacity: String(busito?.capacity ?? ""),
    description: busito?.description ?? "", userId: String(busito?.userId ?? ""),
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const field = "block text-sm font-bold";

  return (
    <FormDialog side title={busito ? "Editar busito" : "Nuevo busito"} submitLabel={busito ? "Guardar cambios" : "Guardar busito"} onClose={onClose}
      onSubmit={async () => {
        const res = await fetch(busito ? `/api/busitos/${busito.id}` : "/api/busitos", {
          method: busito ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...form, name: form.name.trim(), userId: form.userId || undefined, capacity: form.capacity ? Number(form.capacity) : null, year: form.year ? Number(form.year) : null }),
        });
        const d = (await res.json().catch(() => ({}))) as { id?: number; error?: string };
        if (!res.ok) return d.error ?? "No se pudo guardar";
        toast.success(busito ? "Cambios guardados" : "Busito registrado");
        onSaved(d.id ?? null);
        return null;
      }}>
      <label className={field}>Nombre<input required value={form.name} onChange={set("name")} className={ui.input} /></label>
      <label className={field}>Placa<input value={form.plateNumber} onChange={set("plateNumber")} autoCapitalize="characters" className={ui.input} /></label>
      <label className={field}>Estado
        <select value={form.status} onChange={set("status")} className={ui.select}>
          {(Object.keys(STATUS) as Status[]).map((s) => <option key={s} value={s}>{STATUS[s][0]}</option>)}
        </select>
      </label>
      {role === "ADMIN" && owners.length > 0 && (
        <label className={field}>Responsable
          <select value={form.userId} onChange={set("userId")} className={ui.select}>
            {!busito && <option value="">Yo</option>}
            {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
      )}
      <label className={field}>Modelo<input value={form.model} onChange={set("model")} className={ui.input} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className={field}>Año<input type="number" inputMode="numeric" min={1980} max={2100} value={form.year} onChange={set("year")} className={ui.input} /></label>
        <label className={field}>Capacidad<input type="number" inputMode="numeric" min={1} max={200} value={form.capacity} onChange={set("capacity")} className={ui.input} /></label>
      </div>
      <label className={field}>Descripción<textarea rows={2} value={form.description} onChange={set("description")} className={ui.textarea} /></label>
      {onRemove && <button type="button" onClick={onRemove} className={`${ui.btn.danger} w-full`}>Dar de baja este busito</button>}
    </FormDialog>
  );
}
