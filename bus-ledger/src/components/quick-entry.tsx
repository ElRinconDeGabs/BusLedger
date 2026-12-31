"use client";

import { useEffect, useState } from "react";
import Dialog from "@/components/dialog";
import Icon from "@/components/icon";
import { CATS, type TxType } from "@/lib/categories";
import { seesOrg, type Role } from "@/lib/roles";
import { today } from "@/lib/dates";
import { uploadInvoice } from "@/lib/upload";
import { ui } from "@/lib/ui";

// Las pantallas escuchan este evento para refrescarse al registrar
export const TX_CHANGED = "busledger:tx-changed";

type Busito = { id: number; name: string };

const empty = () => ({ amount: "", category: "", description: "", date: today(), vendor: "", invoiceNumber: "" });

export default function QuickEntry({ role, onClose }: { role: Role; onClose: () => void }) {
  const company = seesOrg(role);
  const [type, setType]       = useState<TxType>("GASTO");
  const [form, setForm]       = useState(empty);
  const [busitoId, setBusito] = useState("");
  const [busitos, setBusitos] = useState<Busito[]>([]);
  const [file, setFile]       = useState<File | null>(null);
  const [details, setDetails] = useState(false);
  const [error, setError]     = useState("");
  const [saving, setSaving]   = useState(false);
  // id del movimiento ya guardado: evita duplicarlo si solo falló la factura
  const [savedId, setSaved]   = useState<number | null>(null);
  const [done, setDone]       = useState(false);
  const noun = type === "GASTO" ? "gasto" : "ingreso";

  useEffect(() => {
    void fetch("/api/busitos").then(async (r) => {
      if (!r.ok) return;
      const list = (await r.json()) as Busito[];
      setBusitos(list);
      if (list.length === 1 && !company) setBusito(String(list[0].id));
    });
  }, [company]);

  const set = (key: keyof ReturnType<typeof empty>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const attach = async (id: number) => {
    const message = file ? await uploadInvoice(id, file) : null;
    if (message) { setError(`El ${noun} se guardó, pero la factura no: ${message}`); return; }
    setDone(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError("");
    setSaving(true);
    try {
      if (savedId) { await attach(savedId); return; }
      if (!(Number(form.amount) > 0)) { setError("Escribe un monto mayor a cero."); return; }
      if (!form.category) { setError("Elige una categoría."); return; }
      if (!company && !busitoId) { setError("Elige el busito."); return; }
      const label = CATS[type].find((c) => c.value === form.category)!.label;
      const res = await fetch("/api/transactions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, type, amount: Number(form.amount), busitoId: busitoId ? Number(busitoId) : null, description: form.description.trim() || label }),
      });
      const d = (await res.json()) as { id: number; error?: string };
      if (!res.ok) { setError(d.error ?? "No se pudo guardar"); return; }
      setSaved(d.id);
      window.dispatchEvent(new Event(TX_CHANGED));
      await attach(d.id);
      window.dispatchEvent(new Event(TX_CHANGED));
    } catch {
      setError("No hubo conexión. Tus datos siguen aquí; inténtalo otra vez.");
    } finally {
      setSaving(false);
    }
  };

  const again = () => { setForm(empty()); setFile(null); setSaved(null); setDone(false); setError(""); };

  const picker = (label: string, capture: boolean, className: string) => (
    <label className={`${className} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-mark`}>
      <Icon name={capture ? "camera" : "clip"} />{label}
      <input type="file" className="sr-only" accept={capture ? "image/*" : "image/jpeg,image/png,image/webp,application/pdf"} capture={capture ? "environment" : undefined} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
    </label>
  );

  return (
    <Dialog side title="Registrar movimiento" onClose={onClose} footer={done ? <>
      <button type="button" onClick={again} className={ui.btn.secondary}>Registrar otro</button>
      <button type="button" onClick={onClose} className={`${ui.btn.primary} flex-1`}>Listo</button>
    </> : <>
      <button type="button" onClick={onClose} className={ui.btn.secondary}>{savedId ? "Adjuntar después" : "Cancelar"}</button>
      <button type="submit" form="quick-entry" disabled={saving} className={`${ui.btn.primary} flex-1`}>{saving ? "Guardando…" : savedId ? "Reintentar factura" : `Guardar ${noun}`}</button>
    </>}>
      {done ? (
        <div className="py-10 text-center" role="status">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-success-50 text-success"><Icon name="check" className="h-8 w-8" /></span>
          <p className="mt-3 text-lg font-bold">{type === "GASTO" ? "Gasto" : "Ingreso"} guardado</p>
          <p className="text-sm text-muted">{file ? "Con su factura." : "Puedes adjuntar la factura después desde Movimientos."}</p>
        </div>
      ) : (
        <form id="quick-entry" onSubmit={save} className="space-y-4" noValidate>
          <fieldset disabled={savedId !== null} className="space-y-4 disabled:opacity-60">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1">
              {(["GASTO", "INGRESO"] as TxType[]).map((t) => (
                <button key={t} type="button" aria-pressed={type === t} onClick={() => { setType(t); setForm((f) => ({ ...f, category: "" })); }}
                  className={`min-h-11 rounded-md text-sm font-bold ${type === t ? "border border-border bg-surface text-ink" : "text-muted"}`}>
                  {t === "INGRESO" ? "↙ Ingreso" : "↗ Gasto"}
                </button>
              ))}
            </div>
            <label className="block text-sm font-bold">Monto
              <span className="mt-1 flex items-center gap-3 rounded-lg border border-border-2 px-3 focus-within:border-brand focus-within:ring-2 focus-within:ring-mark">
                <span className="text-sm font-normal text-muted">USD</span>
                <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="0.00" autoComplete="off" value={form.amount} onChange={set("amount")} className="w-full min-w-0 bg-transparent py-2 !text-3xl font-bold tabular-nums outline-none focus-visible:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
              </span>
            </label>
            <label className="block text-sm font-bold">Categoría
              <select name="category" value={form.category} onChange={set("category")} className={`${ui.select} mt-1 font-normal`}>
                <option value="">Elige una categoría</option>
                {CATS[type].map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-bold">Busito {company && <span className="font-normal text-muted">· Opcional</span>}
              <select name="busito" value={busitoId} onChange={(e) => setBusito(e.target.value)} className={`${ui.select} mt-1 font-normal`}>
                <option value="">{company ? "Empresa · Sin busito" : "Elige uno"}</option>
                {busitos.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          </fieldset>

          <div>
            <p className="mb-1 text-sm font-bold">Factura <span className="font-normal text-muted">· Opcional</span></p>
            <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setFile(e.dataTransfer.files[0] ?? null); }} className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border-2 bg-surface-2 p-4 text-center">
              {file ? (
                <>
                  <p className="max-w-full truncate text-sm font-bold">{file.name}</p>
                  <button type="button" onClick={() => setFile(null)} className="min-h-11 text-sm font-bold text-brand">Quitar</button>
                </>
              ) : (
                <>
                  <p className="hidden text-sm font-bold sm:block">Arrastra tu factura aquí</p>
                  {picker("Tomar foto", true, "inline-flex min-h-11 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-bold text-white sm:hidden")}
                  {picker("Elegir imagen o PDF", false, "inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand")}
                </>
              )}
            </div>
          </div>

          <div className="border-y border-border">
            <button type="button" aria-expanded={details} onClick={() => setDetails((v) => !v)} className="flex min-h-12 w-full items-center justify-between text-sm font-bold">
              Más detalles <Icon name="down" className={`h-4 w-4 ${details ? "rotate-180" : ""}`} />
            </button>
            {details && (
              <fieldset disabled={savedId !== null} className="space-y-3 pb-3">
                <label className="block text-sm">Descripción<input name="description" autoComplete="off" value={form.description} onChange={set("description")} className={ui.input} /></label>
                <label className="block text-sm">Fecha<input name="date" type="date" max={today()} value={form.date} onChange={set("date")} className={ui.input} /></label>
                <label className="block text-sm">Proveedor<input name="vendor" maxLength={100} value={form.vendor} onChange={set("vendor")} className={ui.input} /></label>
                <label className="block text-sm">N.º de factura<input name="invoiceNumber" maxLength={100} autoComplete="off" value={form.invoiceNumber} onChange={set("invoiceNumber")} className={ui.input} /></label>
              </fieldset>
            )}
          </div>
          <p aria-live="polite" className={error ? "rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger" : "sr-only"}>{error}</p>
        </form>
      )}
    </Dialog>
  );
}
