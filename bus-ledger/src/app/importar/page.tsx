"use client";

import { useState } from "react";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import { CATS } from "@/lib/categories";
import { formatDay } from "@/lib/dates";
import { ui } from "@/lib/ui";
import * as toast from "@/lib/toast";

type Row = { line: number; date: string; type: "INGRESO" | "GASTO"; category: string | null; description: string; busito: string; amount: number; duplicate: boolean };

// Excel en Windows suele guardar el CSV en ANSI y no en UTF-8
async function readText(file: File) {
  const buffer = await file.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
  catch { return new TextDecoder("windows-1252").decode(buffer); }
}

export default function ImportarPage() {
  const [csv, setCsv]           = useState("");
  const [dayFirst, setDayFirst] = useState(false);
  const [rows, setRows]         = useState<Row[]>([]);
  const [errors, setErrors]     = useState<string[]>([]);
  const [busy, setBusy]         = useState(false);

  const send = async (text: string, first: boolean, confirmed: boolean) => {
    setBusy(true);
    try {
      const res = await fetch("/api/transactions/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv: text, dayFirst: first, confirm: confirmed }) });
      const d = await res.json() as { rows?: Row[]; errors?: string[]; error?: string; imported?: number };
      if (d.imported) { toast.success(`${d.imported} movimientos importados`); setCsv(""); setRows([]); setErrors([]); return; }
      if (d.error) toast.error(d.error);
      if (d.rows) setRows(d.rows);
      setErrors(d.errors ?? []);
    } finally { setBusy(false); }
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    const text = await readText(file);
    setCsv(text); setRows([]);
    await send(text, dayFirst, false);
  };

  const confirmImport = () => {
    const repeated = rows.filter((r) => r.duplicate).length;
    if (repeated && !confirm(`${repeated} fila(s) parecen estar ya registradas. ¿Importar de todos modos?`)) return;
    void send(csv, dayFirst, true);
  };

  return (
    <DashboardShell title="Importar" currentPath="/importar">
      <div className={`${ui.card} space-y-3 p-5`}>
        <h2 className="text-sm font-semibold text-ink">1. Descarga la plantilla y llénala</h2>
        <p className="text-sm text-muted">
          Columnas: fecha (AAAA-MM-DD), tipo (INGRESO o GASTO), categoria (opcional), descripcion, busito (el nombre tal como está registrado, o vacío si es de la empresa) y monto. Guarda como CSV. Las filas cuya descripción empieza con EJEMPLO se ignoran.
        </p>
        <p className="text-xs text-muted">Categorías de ingreso: {CATS.INGRESO.map((c) => c.value).join(", ")}. De gasto: {CATS.GASTO.map((c) => c.value).join(", ")}.</p>
        <a href="/plantilla-importacion.csv" download className={`${ui.btn.secondary} inline-block`}>Descargar plantilla</a>
      </div>

      <div className={`${ui.card} space-y-3 p-5`}>
        <h2 className="text-sm font-semibold text-ink">2. Sube el archivo</h2>
        <label className="block text-xs text-muted">
          Si tus fechas usan barras, se leen como
          <select value={dayFirst ? "d" : "m"} onChange={(e) => { const first = e.target.value === "d"; setDayFirst(first); if (csv) void send(csv, first, false); }} className={ui.select}>
            <option value="m">mes/día/año</option>
            <option value="d">día/mes/año</option>
          </select>
        </label>
        <input type="file" accept=".csv,text/csv" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} className="text-sm" />
        {errors.length > 0 && (
          <ul className="rounded-lg border border-danger-100 bg-danger-50 p-3 text-xs text-danger">
            {errors.slice(0, 30).map((e) => <li key={e}>{e}</li>)}
            {errors.length > 30 && <li>… y {errors.length - 30} más</li>}
          </ul>
        )}
      </div>

      {rows.length > 0 && (
        <div className={ui.card}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">3. Revisa y confirma ({rows.length})</h2>
            <button onClick={confirmImport} disabled={busy || errors.length > 0} className={ui.btn.primary}>{busy ? "Procesando..." : "Importar"}</button>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.line}>
                    <td className="px-4 py-2 text-xs text-muted whitespace-nowrap">{formatDay(r.date)}</td>
                    <td className="px-4 py-2 text-xs">{r.type === "INGRESO" ? "Ingreso" : "Gasto"}{r.category ? ` · ${r.category}` : ""}</td>
                    <td className="px-4 py-2 text-ink">{r.description}{r.duplicate && <span className="ml-2 text-xs text-danger">posible duplicado</span>}</td>
                    <td className="px-4 py-2 text-xs text-muted">{r.busito}</td>
                    <td className="px-4 py-2 font-semibold tabular-nums">{r.amount.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
