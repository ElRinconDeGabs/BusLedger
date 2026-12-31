"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import Dialog, { api, FormDialog } from "@/components/dialog";
import Icon from "@/components/icon";
import { TX_CHANGED } from "@/components/quick-entry";
import { Amount, categoryLabel, Status, type Tx } from "@/components/tx";
import { formatMoney } from "@/lib/display-settings";
import { useDisplaySettings } from "@/lib/use-display-settings";
import { uploadInvoice } from "@/lib/upload";
import { ui } from "@/lib/ui";
import { CATS, type TxType } from "@/lib/categories";
import { formatDay, today } from "@/lib/dates";
import { useMe } from "@/lib/use-me";
import { canReview, canVoid, seesOrg } from "@/lib/roles";
import * as toast from "@/lib/toast";

type Busito = { id: number; name: string };
type Log = { id: number; userName: string; action: string; detail: string; createdAt: string };
type View = "detail" | "edit" | "history" | "observe" | "void" | "restore";

const PAGE_SIZE = 50;
const TABS = [["", "Todos"], ["SIN_FACTURA", "Sin factura"], ["OBSERVADO", "Observados"], ["PENDIENTE", "Por revisar"], ["ANULADO", "Anulados"]] as const;
const NO_FILTERS = { type: "", cat: "", bus: "", from: "", to: "" };
const allCategories = [...new Map([...CATS.GASTO, ...CATS.INGRESO].map((c) => [c.value, c])).values()];

const statusParams = (status: string) => {
  const q = new URLSearchParams();
  if (status === "SIN_FACTURA") q.set("sinFactura", "1");
  else if (status === "ANULADO") q.set("voided", "1");
  else if (status) q.set("review", status);
  return q;
};

// useSearchParams exige un límite de Suspense
export default function TransaccionesPage() {
  return <Suspense><Movements /></Suspense>;
}

function Movements() {
  const params = useSearchParams();
  const settings = useDisplaySettings();
  const me = useMe();
  const [busitos, setBusitos] = useState<Busito[]>([]);
  const [txs, setTxs]         = useState<Tx[]>([]);
  const [search, setSearch]   = useState("");
  const [status, setStatus]   = useState(() => params.get("ver") ?? "");
  // Busitos y Reportes abren esta lista ya filtrada
  const [filters, setFilters] = useState(() => ({
    type: params.get("type") ?? "", cat: params.get("category") ?? "", bus: params.get("busitoId") ?? "",
    from: params.get("from") ?? "", to: params.get("to") ?? "",
  }));
  const [draft, setDraft]     = useState<typeof NO_FILTERS | null>(null);
  const [page, setPage]       = useState(1);
  const [total, setTotal]     = useState(0);
  const [counts, setCounts]   = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [open, setOpen]       = useState<{ tx: Tx; view: View } | null>(null);
  const [logs, setLogs]       = useState<Log[]>([]);
  const [reason, setReason]   = useState("");
  const [edit, setEdit]       = useState({ description: "", amount: "", type: "GASTO" as TxType, category: "", date: "", busitoId: "", vendor: "", invoiceNumber: "", deductible: true });

  const money = (n: number) => formatMoney(n, settings);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    void fetch("/api/busitos").then(async (r) => { if (r.ok) setBusitos(await r.json()); });
    window.addEventListener(TX_CHANGED, reload);
    return () => window.removeEventListener(TX_CHANGED, reload);
  }, []);

  useEffect(() => {
    void Promise.all(TABS.map(async ([key]) => {
      const r = await fetch(`/api/transactions?limit=1&${statusParams(key)}`);
      return [key, Number(r.headers.get("X-Total-Count") ?? 0)] as const;
    })).then((list) => setCounts(Object.fromEntries(list)));
  }, [version]);

  useEffect(() => {
    const query = statusParams(status);
    query.set("limit", String(PAGE_SIZE));
    query.set("page", String(page));
    if (search) query.set("search", search);
    if (filters.type) query.set("type", filters.type);
    if (filters.bus) query.set("busitoId", filters.bus);
    if (filters.cat) query.set("category", filters.cat);
    if (filters.from) query.set("from", filters.from);
    if (filters.to) query.set("to", filters.to);
    let stale = false;
    void fetch(`/api/transactions?${query}`).then(async (r) => {
      if (!r.ok || stale) return;
      const count = Number(r.headers.get("X-Total-Count") ?? 0);
      const list = (await r.json()) as Tx[];
      if (stale) return;
      setTotal(count);
      setTxs(list);
      setLoading(false);
      // el detalle abierto se mantiene al día
      setOpen((o) => o && { ...o, tx: list.find((t) => t.id === o.tx.id) ?? o.tx });
      if (page > 1 && (page - 1) * PAGE_SIZE >= count) setPage(page - 1);
    });
    return () => { stale = true; };
  }, [page, search, status, filters, version]);

  // El detalle se actualiza aunque el movimiento ya no entre en el filtro actual
  const changed = (message: string, patch: Partial<Tx> & { id: number }) => {
    toast.success(message);
    setOpen((o) => o && (o.tx.id === patch.id ? { ...o, tx: { ...o.tx, ...patch } } : o));
    reload();
  };
  const closed = (tx: Tx) => !!me?.closedThrough && tx.date.slice(0, 10) <= me.closedThrough.slice(0, 10);
  const view = (v: View) => setOpen((o) => o && { ...o, view: v });
  const show = (tx: Tx) => setOpen({ tx, view: "detail" });

  const upload = async (id: number, file: File | undefined) => {
    if (!file) return;
    const message = await uploadInvoice(id, file);
    if (message) toast.error(message); else changed("Factura guardada", { id, hasAttachment: true });
  };

  const startEdit = (tx: Tx) => {
    setEdit({ description: tx.description, amount: String(tx.amount), type: tx.type, category: tx.category ?? "", date: tx.date.slice(0, 10), busitoId: String(tx.busito?.id ?? ""), vendor: tx.vendor ?? "", invoiceNumber: tx.invoiceNumber ?? "", deductible: tx.deductible });
    view("edit");
  };

  const openHistory = async (tx: Tx) => {
    const res = await fetch(`/api/transactions/${tx.id}/history`);
    if (!res.ok) { toast.error("No se pudo leer el historial"); return; }
    setLogs((await res.json()) as Log[]);
    view("history");
  };

  const markReviewed = async (tx: Tx) => {
    const message = await api(`/api/transactions/${tx.id}`, "PUT", { review: "REVISADO" });
    if (message) toast.error(message); else changed("Marcado como revisado", { id: tx.id, review: "REVISADO", reviewNote: null });
  };

  const activeFilters = Object.values(filters).filter(Boolean).length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const who = (tx: Tx) => tx.busito?.name ?? "Empresa";
  const applied = [
    filters.type && (filters.type === "INGRESO" ? "Ingresos" : "Gastos"),
    filters.cat && (filters.cat === "none" ? "Sin categoría" : allCategories.find((c) => c.value === filters.cat)?.label),
    filters.bus && (filters.bus === "none" ? "Empresa" : busitos.find((b) => String(b.id) === filters.bus)?.name),
    filters.from && `Desde ${formatDay(filters.from)}`,
    filters.to && `Hasta ${formatDay(filters.to)}`,
  ].filter(Boolean);

  const invoiceCell = (tx: Tx) => tx.hasAttachment
    ? <a href={`/api/transactions/${tx.id}/attachment`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-brand"><Icon name="clip" />Adjunta</a>
    : tx.voidedAt || closed(tx) ? <span className="text-sm text-muted">Sin factura</span> : (
      <label onClick={(e) => e.stopPropagation()} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-bold text-brand focus-within:outline focus-within:outline-2 focus-within:outline-mark">
        Adjuntar <Icon name="plus" className="h-4 w-4" />
        <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => { void upload(tx.id, e.target.files?.[0]); e.target.value = ""; }} />
      </label>
    );

  const action = (label: string, run: () => void, danger = false) => (
    <button type="button" onClick={run} className={`flex min-h-12 w-full items-center justify-between gap-3 text-sm font-bold ${danger ? "text-danger" : "hover:text-brand"}`}>
      {label}<Icon name="right" className="h-4 w-4 text-muted" />
    </button>
  );

  const tx = open?.tx;
  const close = () => setOpen(null);
  const back = () => view("detail");

  return (
    <DashboardShell title="Movimientos" currentPath="/transacciones">
      <div className="flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">Buscar por descripción o proveedor</span>
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"><Icon name="search" /></span>
          <input type="search" name="buscar" autoComplete="off" placeholder="Buscar por descripción o proveedor…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className={`${ui.input} pl-10`} />
        </label>
        <button type="button" onClick={() => setDraft(filters)} className={ui.btn.secondary}>Filtros{activeFilters > 0 && ` (${activeFilters})`}</button>
      </div>

      {applied.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
          <span>Filtrando: <b className="text-ink">{applied.join(" · ")}</b></span>
          <button type="button" onClick={() => { setFilters(NO_FILTERS); setPage(1); }} className="min-h-11 font-bold text-brand">Quitar filtros</button>
        </p>
      )}

      <div className={`${ui.card} overflow-hidden`}>
        <div className="flex overflow-x-auto border-b border-border px-2" role="group" aria-label="Accesos rápidos">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={status === key} onClick={() => { setStatus(key); setPage(1); }}
              className={`min-h-12 shrink-0 border-b-[3px] px-3 text-sm font-bold ${status === key ? "border-mark text-brand" : "border-transparent text-muted"}`}>
              {label} · {counts[key] ?? "…"}
            </button>
          ))}
        </div>

        <table className="hidden w-full text-sm lg:table">
          <thead className="bg-surface-2 text-xs text-muted">
            <tr>{["Fecha", "Descripción", "Categoría", "Busito", "Factura", "Revisión", "Monto", ""].map((h, i) => <th key={i} scope="col" className={`px-4 py-2.5 font-normal ${h === "Monto" ? "text-right" : "text-left"}`}>{h || <span className="sr-only">Acciones</span>}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-border">
            {txs.map((t) => (
              <tr key={t.id} onClick={() => show(t)} className="cursor-pointer hover:bg-surface-2">
                <td className="whitespace-nowrap px-4 py-2">{formatDay(t.date)}</td>
                <td className="max-w-[260px] truncate px-4 py-2 font-bold">{t.description}</td>
                <td className="px-4 py-2">{categoryLabel(t)}</td>
                <td className="px-4 py-2">{who(t)}</td>
                <td className="px-4 py-2">{invoiceCell(t)}</td>
                <td className="px-4 py-2"><Status tx={t} /></td>
                <td className="px-4 py-2 text-right"><Amount tx={t} money={money} /></td>
                <td className="pr-2">
                  <button type="button" onClick={(e) => { e.stopPropagation(); show(t); }} aria-label={`Acciones de ${t.description}`} className="grid h-11 w-11 place-items-center rounded-lg hover:bg-brand-50"><Icon name="dots" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <ul className="divide-y divide-border lg:hidden">
          {txs.map((t) => (
            <li key={t.id} className="px-4 py-3">
              <button type="button" onClick={() => show(t)} className="block w-full text-left">
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0 break-words text-sm font-bold">{t.description}</span>
                  <Amount tx={t} money={money} className="text-sm" />
                </span>
                <span className="mt-0.5 block text-xs text-muted">{formatDay(t.date)} · {categoryLabel(t)} · {who(t)}</span>
              </button>
              <div className="mt-1 flex items-center justify-between gap-3"><Status tx={t} />{invoiceCell(t)}</div>
            </li>
          ))}
        </ul>

        {!loading && txs.length === 0 && <p className="px-4 py-12 text-center text-sm text-muted">{search || status || activeFilters ? "Nada coincide con la búsqueda o los filtros." : "Sin movimientos todavía. Usa «Registrar» para anotar el primero."}</p>}
        {loading && <p className="px-4 py-12 text-center text-sm text-muted">Cargando…</p>}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2 text-xs text-muted">
          <span className="tabular-nums">{total ? `${(page - 1) * PAGE_SIZE + 1} a ${Math.min(page * PAGE_SIZE, total)} de ${total}` : "0"} movimientos</span>
          <span className="flex items-center gap-1">
            <button type="button" onClick={() => setPage(page - 1)} disabled={page <= 1} aria-label="Página anterior" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-surface-2 disabled:opacity-40"><Icon name="back" /></button>
            <span className="tabular-nums">{page} / {pages}</span>
            <button type="button" onClick={() => setPage(page + 1)} disabled={page >= pages} aria-label="Página siguiente" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-surface-2 disabled:opacity-40"><Icon name="right" /></button>
          </span>
        </div>
      </div>

      {draft && (
        <Dialog side title="Filtros" onClose={() => setDraft(null)} footer={<>
          <button type="button" onClick={() => { setFilters(NO_FILTERS); setPage(1); setDraft(null); }} className={ui.btn.secondary}>Limpiar</button>
          <button type="button" onClick={() => { setFilters(draft); setPage(1); setDraft(null); }} className={`${ui.btn.primary} flex-1`}>Aplicar</button>
        </>}>
          <div className="space-y-3">
            <label className="block text-sm font-bold">Tipo
              <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value, cat: "" })} className={ui.select}><option value="">Todos</option><option value="INGRESO">Ingresos</option><option value="GASTO">Gastos</option></select>
            </label>
            <label className="block text-sm font-bold">Categoría
              <select value={draft.cat} onChange={(e) => setDraft({ ...draft, cat: e.target.value })} className={ui.select}>
                <option value="">Todas</option>
                <option value="none">Sin categoría</option>
                {(draft.type ? CATS[draft.type as TxType] ?? [] : allCategories).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-bold">Busito
              <select value={draft.bus} onChange={(e) => setDraft({ ...draft, bus: e.target.value })} className={ui.select}>
                <option value="">Todos</option>
                {me && seesOrg(me.role) && <option value="none">Empresa (sin busito)</option>}
                {busitos.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-bold">Desde<input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} className={ui.input} /></label>
            <label className="block text-sm font-bold">Hasta<input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} className={ui.input} /></label>
          </div>
        </Dialog>
      )}

      {tx && open.view === "detail" && (
        <Dialog side title="Detalle del movimiento" onClose={close}>
          <div className="flex items-center justify-between gap-2"><span className="text-sm text-muted">{formatDay(tx.date)}</span><Status tx={tx} /></div>
          <p className="mt-2 break-words font-bold">{tx.description}</p>
          <p className="text-3xl"><Amount tx={tx} money={money} /></p>
          <p className="mt-1 text-sm text-muted">{categoryLabel(tx)} · {who(tx)}</p>
          <p className="text-xs text-muted">Registrado por {tx.createdBy}{tx.vendor ? ` · ${tx.vendor}` : ""}{tx.invoiceNumber ? ` · Factura ${tx.invoiceNumber}` : ""}{!tx.deductible ? " · No deducible" : ""}</p>
          {tx.voidedAt && <p className="mt-3 rounded-lg bg-danger-50 p-3 text-sm text-danger"><b>Anulado.</b> {tx.voidReason}</p>}
          {!tx.voidedAt && tx.review === "OBSERVADO" && <p className="mt-3 rounded-lg bg-danger-50 p-3 text-sm text-danger"><b>Motivo de la observación:</b> {tx.reviewNote}</p>}
          {closed(tx) && <p className="mt-3 rounded-lg bg-warning-50 p-3 text-sm text-warning">Periodo cerrado hasta el {formatDay(me!.closedThrough!)}. Solo se puede consultar.</p>}

          <div className="mt-4 grid gap-2">
            {tx.hasAttachment && <a href={`/api/transactions/${tx.id}/attachment`} target="_blank" rel="noreferrer" className={ui.btn.secondary}><Icon name="doc" />Ver factura</a>}
            {!tx.voidedAt && !closed(tx) && (
              <label className={`${ui.btn.primary} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-mark`}>
                <Icon name="clip" />{tx.hasAttachment ? "Cambiar factura" : "Adjuntar factura"}
                <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => { void upload(tx.id, e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            )}
          </div>
          <div className="mt-4 divide-y divide-border border-y border-border">
            {!tx.voidedAt && !closed(tx) && action("Editar movimiento", () => startEdit(tx))}
            {!tx.voidedAt && !closed(tx) && me && canReview(me.role) && tx.review !== "REVISADO" && action("Marcar como revisado", () => void markReviewed(tx))}
            {!tx.voidedAt && !closed(tx) && me && canReview(me.role) && action("Observar", () => { setReason(""); view("observe"); })}
            {action("Ver historial", () => void openHistory(tx))}
            {!closed(tx) && me && canVoid(me.role) && (tx.voidedAt
              ? action("Restaurar movimiento", () => view("restore"))
              : action("Anular movimiento", () => { setReason(""); view("void"); }, true))}
          </div>
        </Dialog>
      )}

      {tx && open.view === "history" && (
        <Dialog side title="Historial de cambios" subtitle={tx.description} onClose={back}>
          <ul className="divide-y divide-border text-sm">
            {logs.map((l) => (
              <li key={l.id} className="py-3">
                <p className="font-bold">{l.action}</p>
                <p className="break-words text-muted">{l.detail}</p>
                <p className="text-xs text-faint">{l.userName} · {new Date(l.createdAt).toLocaleString("es-PA")}</p>
              </li>
            ))}
            {logs.length === 0 && <li className="py-3 text-muted">Sin cambios desde que se registró.</li>}
          </ul>
        </Dialog>
      )}

      {tx && open.view === "observe" && (
        <FormDialog title="Observar movimiento" subtitle={`${tx.description} · ${who(tx)} · ${money(tx.amount)}`} submitLabel="Guardar observación" onClose={back}
          onSubmit={async () => {
            if (!reason.trim()) return "Escribe qué falta o qué está mal.";
            const message = await api(`/api/transactions/${tx.id}`, "PUT", { review: "OBSERVADO", reviewNote: reason.trim() });
            if (!message) changed("Observación guardada", { id: tx.id, review: "OBSERVADO", reviewNote: reason.trim() });
            return message;
          }}>
          <label className="block text-sm font-bold">Motivo de la observación<textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={`${ui.textarea} mt-1 font-normal`} /></label>
          <p className="text-xs text-muted">El motivo quedará en el historial.</p>
        </FormDialog>
      )}

      {tx && open.view === "void" && (
        <FormDialog title="Anular movimiento" subtitle={`${tx.description} · ${who(tx)} · ${formatDay(tx.date)}`} submitLabel={`Anular ${tx.type === "GASTO" ? "gasto" : "ingreso"}`} danger onClose={back}
          onSubmit={async () => {
            if (!reason.trim()) return "Escribe el motivo de la anulación.";
            const message = await api(`/api/transactions/${tx.id}/void`, "POST", { reason: reason.trim() });
            if (!message) changed("Movimiento anulado", { id: tx.id, voidedAt: new Date().toISOString(), voidReason: reason.trim() });
            return message;
          }}>
          <p className="flex justify-between rounded-lg bg-surface-2 p-3 text-sm"><span>Monto que dejará de contar</span><Amount tx={tx} money={money} /></p>
          <label className="block text-sm font-bold">Motivo<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={`${ui.textarea} mt-1 font-normal`} /></label>
          <p className="text-sm text-muted">No se borra: queda en el historial y se puede restaurar mientras el periodo esté abierto.</p>
        </FormDialog>
      )}

      {tx && open.view === "restore" && (
        <FormDialog title="Restaurar movimiento" subtitle={tx.description} submitLabel="Restaurar" onClose={back}
          onSubmit={async () => {
            const message = await api(`/api/transactions/${tx.id}/void`, "POST", { restore: true });
            if (!message) changed("Movimiento restaurado", { id: tx.id, voidedAt: null, voidReason: null });
            return message;
          }}>
          <p className="text-sm">Volverá a {tx.type === "GASTO" ? "restar" : "sumar"} <b className="tabular-nums">{money(tx.amount)}</b> en el balance.</p>
        </FormDialog>
      )}

      {tx && open.view === "edit" && (
        <FormDialog side title="Editar movimiento" submitLabel="Guardar cambios" onClose={back}
          onSubmit={async () => {
            const busitoId = edit.busitoId === String(tx.busito?.id ?? "") ? undefined : edit.busitoId ? Number(edit.busitoId) : null;
            const message = await api(`/api/transactions/${tx.id}`, "PUT", { ...edit, amount: Number(edit.amount), category: edit.category || null, busitoId });
            if (!message) changed("Cambios guardados", {
              id: tx.id, description: edit.description, amount: Number(edit.amount), type: edit.type, category: edit.category || null, date: edit.date,
              vendor: edit.vendor || null, invoiceNumber: edit.invoiceNumber || null, deductible: edit.deductible,
              busito: busitos.find((b) => String(b.id) === edit.busitoId) ?? (edit.busitoId ? tx.busito : null),
            });
            return message;
          }}>
          <label className="block text-sm font-bold">Tipo
            <select value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value as TxType, category: "" })} className={ui.select}><option value="GASTO">Gasto</option><option value="INGRESO">Ingreso</option></select>
          </label>
          <label className="block text-sm font-bold">Descripción<input required value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} className={ui.input} /></label>
          <label className="block text-sm font-bold">Monto<input required type="number" inputMode="decimal" min="0.01" step="0.01" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} className={ui.input} /></label>
          <label className="block text-sm font-bold">Categoría
            <select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} className={ui.select}>
              <option value="">Sin categoría</option>
              {CATS[edit.type].map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </label>
          {me && seesOrg(me.role) && (
            <label className="block text-sm font-bold">Busito
              <select value={edit.busitoId} onChange={(e) => setEdit({ ...edit, busitoId: e.target.value })} className={ui.select}>
                <option value="">Empresa (sin busito)</option>
                {tx.busito && !busitos.some((b) => b.id === tx.busito?.id) && <option value={tx.busito.id}>{tx.busito.name} (de baja)</option>}
                {busitos.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          )}
          <label className="block text-sm font-bold">Fecha<input type="date" max={today()} value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} className={ui.input} /></label>
          <label className="block text-sm font-bold">Proveedor<input maxLength={100} value={edit.vendor} onChange={(e) => setEdit({ ...edit, vendor: e.target.value })} className={ui.input} /></label>
          <label className="block text-sm font-bold">N.º de factura<input maxLength={100} value={edit.invoiceNumber} onChange={(e) => setEdit({ ...edit, invoiceNumber: e.target.value })} className={ui.input} /></label>
          {me && canReview(me.role) && (
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={edit.deductible} onChange={(e) => setEdit({ ...edit, deductible: e.target.checked })} /> Válido para impuestos</label>
          )}
        </FormDialog>
      )}
    </DashboardShell>
  );
}
