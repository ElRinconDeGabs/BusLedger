"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import { formatMoney } from "@/lib/display-settings";
import { useDisplaySettings } from "@/lib/use-display-settings";
import { ui } from "@/lib/ui";
import { CATS, type TxType } from "@/lib/categories";
import { formatDay, today } from "@/lib/dates";
import { useMe } from "@/lib/use-me";
import { canReview, canVoid, seesOrg } from "@/lib/roles";
import * as toast from "@/lib/toast";

type Busito = { id: number; name: string };
type Transaction = { id: number; amount: number; description: string; type: TxType; category?: string; date: string; busito?: { id: number; name: string }; createdBy: string; hasAttachment: boolean; voidedAt: string | null; voidReason: string | null; review: string; reviewNote: string | null; vendor: string | null; invoiceNumber: string | null; deductible: boolean };
type Log = { id: number; userName: string; action: string; detail: string; createdAt: string };

const PAGE_SIZE = 50;

export default function TransaccionesPage() {
  const settings = useDisplaySettings();
  const [busitos, setBusitos] = useState<Busito[]>([]);
  const [txs, setTxs]         = useState<Transaction[]>([]);
  const [form, setForm]       = useState({ description: "", amount: "", type: "INGRESO" as TxType, busitoId: "", category: "", date: today(), vendor: "", invoiceNumber: "" });
  const [creating, setCreating] = useState(false);
  const [search, setSearch]   = useState("");
  const [typeFilter, setType] = useState("all");
  const [busFilter, setBus]   = useState("all");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [editForm, setEdit]   = useState({ description: "", amount: "", type: "INGRESO" as TxType, category: "", date: "", busitoId: "", vendor: "", invoiceNumber: "", deductible: true });
  const [logs, setLogs]       = useState<Log[] | null>(null);
  const [saving, setSaving]   = useState(false);
  const [page, setPage]       = useState(1);
  const [total, setTotal]     = useState(0);
  const [from, setFrom]       = useState("");
  const [to, setTo]           = useState("");
  const [status, setStatus]   = useState("");
  const me = useMe();

  useEffect(() => { void load(); }, [page, search, typeFilter, busFilter, from, to, status]);

  const load = async () => {
    const query = new URLSearchParams({ limit: String(PAGE_SIZE), page: String(page) });
    if (search) query.set("search", search);
    if (typeFilter !== "all") query.set("type", typeFilter);
    if (busFilter !== "all") query.set("busitoId", busFilter);
    if (from) query.set("from", from);
    if (to) query.set("to", to);
    if (status === "SIN_FACTURA") query.set("sinFactura", "1");
    else if (status) query.set("review", status);
    const [bRes, tRes] = await Promise.all([fetch("/api/busitos"), fetch(`/api/transactions?${query}`)]);
    if (bRes.ok) { const d = (await bRes.json()) as Busito[]; setBusitos(d); setForm((f) => ({ ...f, busitoId: f.busitoId || (f.description || f.amount ? "" : String(d[0]?.id ?? "")) })); }
    if (tRes.ok) {
      const count = Number(tRes.headers.get("X-Total-Count") ?? 0);
      setTotal(count);
      setTxs((await tRes.json()) as Transaction[]);
      // Si se borró lo último de una página, retrocede
      if (page > 1 && (page - 1) * PAGE_SIZE >= count) setPage(page - 1);
    }
  };

  const fmt = (n: number) => formatMoney(n, settings);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.description.trim() || !form.amount || (!form.busitoId && !(me && seesOrg(me.role)))) return;
    setCreating(true);
    try {
      const res = await fetch("/api/transactions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, amount: Number(form.amount), busitoId: form.busitoId ? Number(form.busitoId) : null, category: form.category || null }) });
      if (!res.ok) { const d = await res.json() as { error?: string }; toast.error(d.error ?? "Error"); return; }
      toast.success("Transacción registrada");
      setForm((f) => ({ ...f, description: "", amount: "", category: "", date: today(), vendor: "", invoiceNumber: "" }));
      await load();
    } finally { setCreating(false); }
  };

  const voidTx = async (tx: Transaction) => {
    const reason = prompt(`Motivo para anular "${tx.description}" (quedará en el historial):`);
    if (!reason) return;
    const res = await fetch(`/api/transactions/${tx.id}/void`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
    if (res.ok) { toast.success("Anulada"); await load(); }
    else { const d = await res.json() as { error?: string }; toast.error(d.error ?? "Error"); }
  };

  const restore = async (id: number) => {
    const res = await fetch(`/api/transactions/${id}/void`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restore: true }) });
    if (res.ok) { toast.success("Restaurada"); await load(); }
    else { const d = await res.json() as { error?: string }; toast.error(d.error ?? "Error"); }
  };

  const setReview = async (tx: Transaction, review: string) => {
    const reviewNote = review === "OBSERVADO" ? prompt("¿Qué falta o qué está mal?") : null;
    if (review === "OBSERVADO" && !reviewNote) return;
    const res = await fetch(`/api/transactions/${tx.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ review, reviewNote }) });
    if (res.ok) await load();
    else { const d = await res.json() as { error?: string }; toast.error(d.error ?? "Error"); }
  };

  const upload = async (id: number, file: File | undefined) => {
    if (!file) return;
    const body = new FormData();
    body.set("file", file);
    const res = await fetch(`/api/transactions/${id}/attachment`, { method: "POST", body });
    if (res.ok) { toast.success("Factura guardada"); await load(); }
    else { const d = await res.json().catch(() => ({})) as { error?: string }; toast.error(d.error ?? "Error al subir"); }
  };

  const actions = (tx: Transaction) => (
    <div className="flex flex-wrap items-center gap-1.5">
      {tx.hasAttachment && <a href={`/api/transactions/${tx.id}/attachment`} target="_blank" rel="noreferrer" className={ui.btn.secondary + " py-1 px-2.5 text-xs"}>Ver factura</a>}
      <button onClick={() => void openLogs(tx.id)} className={ui.btn.secondary + " py-1 px-2.5 text-xs"}>Historial</button>
      {!tx.voidedAt && <span className={`text-xs ${tx.review === "OBSERVADO" ? "text-danger" : tx.review === "REVISADO" ? "text-success-700" : "text-muted"}`}>{tx.review === "OBSERVADO" ? `Observado: ${tx.reviewNote}` : tx.review === "REVISADO" ? "Revisado" : "Pendiente"}</span>}
      {!tx.voidedAt && me && canReview(me.role) && (
        <>
          {tx.review !== "REVISADO" && <button onClick={() => void setReview(tx, "REVISADO")} className={ui.btn.secondary + " py-1 px-2.5 text-xs"}>Revisado</button>}
          <button onClick={() => void setReview(tx, "OBSERVADO")} className={ui.btn.secondary + " py-1 px-2.5 text-xs"}>Observar</button>
        </>
      )}
      {!tx.deductible && <span className="text-xs text-muted">No deducible</span>}
      {!tx.voidedAt && (
        <>
          <label className={ui.btn.secondary + " cursor-pointer py-1 px-2.5 text-xs"}>
            {tx.hasAttachment ? "Cambiar" : "Adjuntar"}
            <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => { void upload(tx.id, e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <button onClick={() => openEdit(tx)} className={ui.btn.secondary + " py-1 px-2.5 text-xs"}>Editar</button>
          {me && canVoid(me.role) && <button onClick={() => void voidTx(tx)} className={ui.btn.danger + " py-1 px-2.5 text-xs"}>Anular</button>}
        </>
      )}
      {tx.voidedAt && <span className="text-xs text-danger">Anulada: {tx.voidReason}</span>}
      {tx.voidedAt && me && canVoid(me.role) && <button onClick={() => void restore(tx.id)} className={ui.btn.secondary + " py-1 px-2.5 text-xs"}>Restaurar</button>}
    </div>
  );

  const openEdit = (tx: Transaction) => { setEditing(tx); setEdit({ description: tx.description, amount: String(tx.amount), type: tx.type, category: tx.category ?? "", date: tx.date.slice(0, 10), busitoId: String(tx.busito?.id ?? ""), vendor: tx.vendor ?? "", invoiceNumber: tx.invoiceNumber ?? "", deductible: tx.deductible }); };

  const openLogs = async (id: number) => {
    const res = await fetch(`/api/transactions/${id}/history`);
    if (res.ok) setLogs((await res.json()) as Log[]); else toast.error("No se pudo leer el historial");
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/transactions/${editing.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...editForm, amount: Number(editForm.amount), category: editForm.category || null, busitoId: editForm.busitoId === String(editing.busito?.id ?? "") ? undefined : editForm.busitoId ? Number(editForm.busitoId) : null }) });
      if (!res.ok) { const d = await res.json() as { error?: string }; toast.error(d.error ?? "Error"); return; }
      toast.success("Actualizada"); setEditing(null); await load();
    } finally { setSaving(false); }
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const TypeToggle = ({ value, onChange }: { value: TxType; onChange: (v: TxType) => void }) => (
    <div className="flex overflow-hidden rounded-lg border border-border">
      {(["INGRESO", "GASTO"] as TxType[]).map((t) => (
        <button key={t} type="button" onClick={() => onChange(t)}
          className={`flex-1 py-2 text-xs font-semibold transition ${value === t ? (t === "INGRESO" ? "bg-success text-white" : "bg-danger text-white") : "text-muted hover:bg-surface-2"}`}>
          {t === "INGRESO" ? "Ingreso" : "Gasto"}
        </button>
      ))}
    </div>
  );

  return (
    <DashboardShell title="Transacciones" currentPath="/transacciones">
      <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* Form */}
        <div className={ui.card}>
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">Registrar movimiento</h2>
          </div>
          <form onSubmit={create} className="space-y-3 p-5">
            <div>
              <label className={ui.label}>Tipo</label>
              <TypeToggle value={form.type} onChange={(v) => setForm((f) => ({ ...f, type: v, category: "" }))} />
            </div>
            <div>
              <label className={ui.label}>Descripción *</label>
              <input placeholder="Ej: Combustible" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} required className={ui.input} />
            </div>
            <div>
              <label className={ui.label}>Monto *</label>
              <input type="number" placeholder="0.00" min={0.01} step="0.01" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} required className={ui.input} />
            </div>
            <div>
              <label className={ui.label}>Categoría</label>
              <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} className={ui.select}>
                <option value="">Sin categoría</option>
                {CATS[form.type].map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className={ui.label}>Busito</label>
              <select value={form.busitoId} onChange={(e) => setForm((f) => ({ ...f, busitoId: e.target.value }))} required={!(me && seesOrg(me.role))} className={ui.select}>
                <option value="">{me && seesOrg(me.role) ? "Empresa (sin busito)" : "Selecciona un busito"}</option>
                {busitos.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className={ui.label}>Fecha</label>
              <input type="date" value={form.date} max={today()} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className={ui.input} />
            </div>
            <div><label className={ui.label}>Proveedor</label><input value={form.vendor} maxLength={100} onChange={(e) => setForm((f) => ({ ...f, vendor: e.target.value }))} className={ui.input} /></div>
            <div><label className={ui.label}>N.º de factura</label><input value={form.invoiceNumber} maxLength={100} onChange={(e) => setForm((f) => ({ ...f, invoiceNumber: e.target.value }))} className={ui.input} /></div>
            <button type="submit" disabled={creating} className={`${ui.btn.primary} w-full`}>
              {creating ? "Guardando..." : "Registrar"}
            </button>
          </form>
        </div>

        {/* List */}
        <div className={ui.card}>
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">Historial</h2>
            <p className="text-xs text-muted">{total} resultado{total !== 1 ? "s" : ""}</p>
          </div>

          {/* Filters */}
          <div className="grid gap-2 border-b border-border p-4 sm:grid-cols-3">
            <input placeholder="Buscar..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className={ui.input} />
            <select value={typeFilter} onChange={(e) => { setType(e.target.value); setPage(1); }} className={ui.select}>
              <option value="all">Todos los tipos</option>
              <option value="INGRESO">Ingresos</option>
              <option value="GASTO">Gastos</option>
            </select>
            <select value={busFilter} onChange={(e) => { setBus(e.target.value); setPage(1); }} className={ui.select}>
              <option value="all">Todos los busitos</option>
              {busitos.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={ui.select}>
              <option value="">Cualquier estado</option>
              <option value="PENDIENTE">Pendientes de revisar</option>
              <option value="OBSERVADO">Observados</option>
              <option value="REVISADO">Revisados</option>
              <option value="SIN_FACTURA">Gastos sin factura</option>
            </select>
            <select value={busFilter === "none" ? "none" : ""} onChange={(e) => { setBus(e.target.value || "all"); setPage(1); }} className={ui.select}>
              <option value="">Con o sin busito</option>
              <option value="none">Solo de la empresa (sin busito)</option>
            </select>
            <label className="text-xs text-muted">Desde<input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={ui.input} /></label>
            <label className="text-xs text-muted">Hasta<input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={ui.input} /></label>
          </div>

          {/* Mobile */}
          <div className="divide-y divide-border md:hidden">
            {txs.map((tx) => (
              <div key={tx.id} className="p-4">
                <div className="flex items-start justify-between gap-3 mb-1">
                  <p className="text-sm font-medium text-ink leading-snug">{tx.description}</p>
                  <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${tx.type === "INGRESO" ? "bg-success-100 text-success-700" : "bg-danger-100 text-danger-700"}`}>
                    {tx.type === "INGRESO" ? "Ingreso" : "Gasto"}
                  </span>
                </div>
                <p className="text-xs text-muted mb-2">{formatDay(tx.date)} · {tx.busito?.name ?? "—"}{tx.category ? ` · ${tx.category}` : ""} · por {tx.createdBy}</p>
                <div className="flex items-center justify-between">
                  <p className={`text-base font-bold tabular-nums ${tx.voidedAt ? "line-through opacity-50" : ""} ${tx.type === "INGRESO" ? "text-success-700" : "text-danger"}`}>
                    {tx.type === "INGRESO" ? "+" : "−"}{fmt(tx.amount)}
                  </p>
                </div>
                <div className="mt-2">
                  {actions(tx)}
                </div>
              </div>
            ))}
            {txs.length === 0 && <div className="py-12 text-center text-sm text-muted">Sin resultados.</div>}
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="min-w-full text-sm">
              <thead className="border-b border-border">
                <tr>
                  {["Fecha", "Descripción", "Categoría", "Tipo", "Monto", "Busito", "Registrado por", ""].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {txs.map((tx) => (
                  <tr key={tx.id} className="hover:bg-surface-2 transition-colors">
                    <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">{formatDay(tx.date)}</td>
                    <td className="px-4 py-3 max-w-[180px] truncate font-medium text-ink">{tx.description}</td>
                    <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">{tx.category ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded px-2 py-0.5 text-xs font-medium ${tx.type === "INGRESO" ? "bg-success-100 text-success-700" : "bg-danger-100 text-danger-700"}`}>
                        {tx.type === "INGRESO" ? "Ingreso" : "Gasto"}
                      </span>
                    </td>
                    <td className={`px-4 py-3 font-semibold tabular-nums whitespace-nowrap ${tx.voidedAt ? "line-through opacity-50" : ""} ${tx.type === "INGRESO" ? "text-success-700" : "text-danger"}`}>
                      {tx.type === "INGRESO" ? "+" : "−"}{fmt(tx.amount)}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">{tx.busito?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">{tx.createdBy}</td>
                    <td className="px-4 py-3">
                      {actions(tx)}
                    </td>
                  </tr>
                ))}
                {txs.length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-12 text-center text-sm text-muted">Sin resultados.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <div className="flex items-center justify-between gap-3 border-t border-border p-4">
              <button onClick={() => setPage((n) => n - 1)} disabled={page <= 1} className={ui.btn.secondary}>Anterior</button>
              <span className="text-xs text-muted">Página {page} de {pages}</span>
              <button onClick={() => setPage((n) => n + 1)} disabled={page >= pages} className={ui.btn.secondary}>Siguiente</button>
            </div>
          )}
        </div>
      </div>

      {/* History modal */}
      {logs && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4" onClick={() => setLogs(null)}>
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-surface p-5" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-semibold text-ink">Historial de cambios</h3>
            <ul className="mt-3 divide-y divide-border text-sm">
              {logs.map((l) => (
                <li key={l.id} className="py-2">
                  <p className="text-ink">{l.userName} · {l.action}</p>
                  <p className="text-xs text-muted">{l.detail}</p>
                  <p className="text-xs text-faint">{new Date(l.createdAt).toLocaleString("es-PA")}</p>
                </li>
              ))}
              {logs.length === 0 && <li className="py-3 text-muted">Sin cambios desde que se registró.</li>}
            </ul>
            <button onClick={() => setLogs(null)} className={`${ui.btn.secondary} mt-3 w-full`}>Cerrar</button>
          </div>
        </div>
      )}

      {/* Edit modal */}
      {editing && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-xl border border-border bg-surface shadow-xl shadow-ink/10">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h3 className="text-sm font-semibold text-ink">Editar transacción</h3>
              <button onClick={() => setEditing(null)} className={ui.btn.ghost + " h-8 w-8 p-0"}>
                <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 4L4 12M4 4l8 8" /></svg>
              </button>
            </div>
            <form onSubmit={save} className="space-y-3 p-5">
              <div>
                <label className={ui.label}>Tipo</label>
                <div className="flex overflow-hidden rounded-lg border border-border">
                  {(["INGRESO", "GASTO"] as TxType[]).map((t) => (
                    <button key={t} type="button" onClick={() => setEdit((f) => ({ ...f, type: t, category: "" }))}
                      className={`flex-1 py-2 text-xs font-semibold transition ${editForm.type === t ? (t === "INGRESO" ? "bg-success text-white" : "bg-danger text-white") : "text-muted hover:bg-surface-2"}`}>
                      {t === "INGRESO" ? "Ingreso" : "Gasto"}
                    </button>
                  ))}
                </div>
              </div>
              <div><label className={ui.label}>Descripción</label><input value={editForm.description} onChange={(e) => setEdit((f) => ({ ...f, description: e.target.value }))} required className={ui.input} /></div>
              <div><label className={ui.label}>Monto</label><input type="number" min={0.01} step="0.01" value={editForm.amount} onChange={(e) => setEdit((f) => ({ ...f, amount: e.target.value }))} required className={ui.input} /></div>
              <div>
                <label className={ui.label}>Categoría</label>
                <select value={editForm.category} onChange={(e) => setEdit((f) => ({ ...f, category: e.target.value }))} className={ui.select}>
                  <option value="">Sin categoría</option>
                  {CATS[editForm.type].map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
              {me && seesOrg(me.role) && (
                <div>
                  <label className={ui.label}>Busito</label>
                  <select value={editForm.busitoId} onChange={(e) => setEdit((f) => ({ ...f, busitoId: e.target.value }))} className={ui.select}>
                    <option value="">Empresa (sin busito)</option>
                    {editing.busito && !busitos.some((b) => b.id === editing.busito?.id) && <option value={editing.busito.id}>{editing.busito.name} (de baja)</option>}
                    {busitos.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
              )}
              <div><label className={ui.label}>Fecha</label><input type="date" value={editForm.date} max={today()} onChange={(e) => setEdit((f) => ({ ...f, date: e.target.value }))} className={ui.input} /></div>
              <div><label className={ui.label}>Proveedor</label><input value={editForm.vendor} maxLength={100} onChange={(e) => setEdit((f) => ({ ...f, vendor: e.target.value }))} className={ui.input} /></div>
              <div><label className={ui.label}>N.º de factura</label><input value={editForm.invoiceNumber} maxLength={100} onChange={(e) => setEdit((f) => ({ ...f, invoiceNumber: e.target.value }))} className={ui.input} /></div>
              {me && canReview(me.role) && (
                <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={editForm.deductible} onChange={(e) => setEdit((f) => ({ ...f, deductible: e.target.checked }))} /> Gasto o ingreso válido para impuestos</label>
              )}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setEditing(null)} className={`${ui.btn.secondary} flex-1`}>Cancelar</button>
                <button type="submit" disabled={saving} className={`${ui.btn.primary} flex-1`}>{saving ? "Guardando..." : "Guardar"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
