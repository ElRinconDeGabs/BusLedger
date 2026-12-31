"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import { FormDialog } from "@/components/dialog";
import Icon, { type IconName } from "@/components/icon";
import { TX_CHANGED } from "@/components/quick-entry";
import { ErrorState, Loading, NoAccess, Note } from "@/components/state";
import { formatMoney } from "@/lib/display-settings";
import { useDisplaySettings } from "@/lib/use-display-settings";
import { useResource } from "@/lib/use-resource";
import { formatDay } from "@/lib/dates";
import { canImport, type Role } from "@/lib/roles";
import { CATS } from "@/lib/categories";
import { ui } from "@/lib/ui";

type Row = { line: number; date: string; type: "INGRESO" | "GASTO"; description: string; busito: string; amount: number; duplicate: boolean };
type Invalid = { line: number; date: string; description: string; amount: string; problems: { field: string; cause: string }[] };
type Preview = { rows?: Row[]; invalid?: Invalid[]; errors?: string[]; error?: string; imported?: number };

// Excel en Windows suele guardar el CSV en ANSI y no en UTF-8
async function readText(file: File) {
  const buffer = await file.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
  catch { return new TextDecoder("windows-1252").decode(buffer); }
}

const HELP: [IconName, string, string][] = [
  ["calendar", "Fecha", "Usa AAAA-MM-DD, como en la plantilla."],
  ["money", "Monto", "Mayor a cero, con hasta dos decimales."],
  ["bus", "Busito", "El nombre tal como está registrado. Vacío si el movimiento es de la empresa."],
  ["lock", "Periodo", "Usa fechas de periodos abiertos."],
];

export default function ImportarPage() {
  const settings = useDisplaySettings();
  const money = (n: number) => formatMoney(n, settings);
  const me = useResource<{ role: Role }>("/api/me");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [dayFirst, setDayFirst] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [imported, setImported] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Solo cuenta la respuesta de la última revisión pedida
  const latest = useRef(0);

  const post = async (text: string, first: boolean, confirm: boolean) => {
    const res = await fetch("/api/transactions/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv: text, dayFirst: first, confirm }) });
    return { ok: res.ok, data: (await res.json()) as Preview };
  };

  const review = async (text: string, first: boolean) => {
    const ticket = ++latest.current;
    setBusy(true); setFailure(""); setPreview(null);
    try {
      const { ok, data } = await post(text, first, false);
      if (ticket !== latest.current) return;
      if (ok) setPreview(data); else setFailure(data.error ?? "No se pudo revisar el archivo");
    } catch {
      if (ticket === latest.current) setFailure("No hubo conexión y no se pudo revisar el archivo. No se guardó nada.");
    } finally {
      if (ticket === latest.current) setBusy(false);
    }
  };

  const choose = async (chosen: File | undefined) => {
    if (!chosen) return;
    const text = await readText(chosen);
    setFile({ name: chosen.name, text }); setImported(null);
    await review(text, dayFirst);
  };

  const reset = () => { latest.current++; setFile(null); setPreview(null); setFailure(""); setImported(null); setBusy(false); };

  const confirmImport = async () => {
    try {
      const { data } = await post(file!.text, dayFirst, true);
      if (!data.imported) {
        if (data.invalid) setPreview((p) => p && { ...p, invalid: data.invalid, errors: data.errors });
        return data.error ?? "No se pudo importar";
      }
      setImported(data.imported); setPreview(null);
      window.dispatchEvent(new Event(TX_CHANGED));
    } catch {
      // Sin respuesta no se sabe si el servidor llegó a guardar
      setPreview(null);
      setFailure("Se cortó la conexión al importar y no sabemos si se guardó. Revisa Movimientos antes de volver a intentarlo.");
    }
    return null;
  };

  const invalid = preview?.invalid ?? [];
  const bad = new Set(invalid.map((r) => r.line));
  const valid = (preview?.rows ?? []).filter((r) => !bad.has(r.line));
  const merged = [...valid.map((r) => ({ line: r.line, ok: r })), ...invalid.map((r) => ({ line: r.line, no: r }))].sort((a, b) => a.line - b.line) as { line: number; ok?: Row; no?: Invalid }[];
  // Errores del archivo completo (columnas, tamaño), no de una fila
  const fileErrors = (preview?.errors ?? []).filter((e) => !e.startsWith("Fila "));
  const blocked = invalid.length > 0 || fileErrors.length > 0 || valid.length === 0;
  const repeated = valid.filter((r) => r.duplicate).length;
  const sum = (type: Row["type"]) => valid.filter((r) => r.type === type).reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100;
  const step = imported !== null ? 3 : file ? 2 : 1;

  const badge = (r: { ok?: Row; no?: Invalid }) => r.no
    ? <span className="inline-flex items-start gap-1 rounded-md bg-danger-50 px-2 py-1 text-xs font-bold text-danger"><Icon name="alert" className="h-3.5 w-3.5" />Con error</span>
    : r.ok!.duplicate
      ? <span className="inline-flex items-center gap-1 rounded-md bg-warning-50 px-2 py-1 text-xs font-bold text-warning"><Icon name="alert" className="h-3.5 w-3.5" />Posible repetida</span>
      : <span className="inline-flex items-center gap-1 rounded-md bg-success-50 px-2 py-1 text-xs font-bold text-success"><Icon name="check" className="h-3.5 w-3.5" />Válida</span>;
  const causes = (r: Invalid) => r.problems.map((p) => <span key={p.cause} className="block text-xs text-danger"><b className="capitalize">{p.field}:</b> {p.cause}</span>);
  const day = (r: { ok?: Row; no?: Invalid }) => r.ok ? formatDay(r.ok.date) : r.no!.date || "Sin fecha";
  const text = (r: { ok?: Row; no?: Invalid }) => (r.ok ?? r.no!).description || "Sin descripción";
  const amount = (r: { ok?: Row; no?: Invalid }) => r.ok ? `${r.ok.type === "INGRESO" ? "+" : "−"}${money(r.ok.amount)}` : r.no!.amount || "—";

  const picker = (label: string, style: string) => (
    <label className={`${style} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-mark`}>
      <Icon name="upload" />{label}
      <input type="file" className="sr-only" accept=".csv,text/csv" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );

  return (
    <DashboardShell title="Importar" currentPath="/importar" actions={me.data && canImport(me.data.role) && (
      <a href="/plantilla-importacion.csv" download className={ui.btn.secondary}><Icon name="download" />Descargar plantilla</a>
    )}>
      {me.failed ? <ErrorState onRetry={me.reload} /> : !me.data ? <Loading /> : !canImport(me.data.role) ? <NoAccess /> : (
        <>
          <ol className="flex items-center gap-2 text-sm" aria-label="Pasos">
            {["Archivo", "Revisión", "Importación"].map((name, i) => (
              <li key={name} aria-current={step === i + 1 ? "step" : undefined} className={`flex items-center gap-2 ${i < 2 ? "flex-1" : ""}`}>
                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${step === i + 1 ? "bg-brand text-white" : step > i + 1 ? "bg-success-50 text-success" : "bg-surface text-muted"}`}>{step > i + 1 ? "✓" : i + 1}</span>
                <span className={step === i + 1 ? "font-bold" : "text-muted"}>{name}</span>
                {i < 2 && <span className="h-px flex-1 bg-border" aria-hidden="true" />}
              </li>
            ))}
          </ol>

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section className={`${ui.card} min-w-0 space-y-3 p-4 lg:p-5`}>
              {imported !== null ? (
                <div className="py-6 text-center" role="status">
                  <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-success-50 text-success"><Icon name="check" className="h-7 w-7" /></span>
                  <p className="mt-3 text-lg font-bold">Se {imported === 1 ? "guardó 1 movimiento" : `guardaron ${imported} movimientos`}</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Link href="/transacciones" className={ui.btn.primary}>Ver movimientos</Link>
                    <button type="button" onClick={reset} className={ui.btn.secondary}>Importar otro archivo</button>
                  </div>
                </div>
              ) : !file ? (
                <div className="py-6 text-center">
                  <p className="font-bold">Sube el CSV con tus movimientos</p>
                  <p className="mt-1 text-sm text-muted">Primero lo revisamos. No se guarda nada hasta que confirmes.</p>
                  <div className="mt-4">{picker("Elegir archivo", ui.btn.primary)}</div>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-2 text-brand"><Icon name="doc" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{file.name}</p>
                      <p className="text-xs text-muted" aria-live="polite">{preview ? `${merged.length} filas · ${valid.length} válidas · ${invalid.length} con error` : busy ? "Revisando…" : "Sin revisar"}</p>
                    </div>
                    {picker("Cambiar", "inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-bold text-brand")}
                  </div>

                  {busy && <Loading label="Revisando el archivo…" />}
                  {failure && <ErrorState message={failure} onRetry={() => void review(file.text, dayFirst)} />}
                  {fileErrors.length > 0 && <ul role="alert" className="rounded-lg bg-danger-50 p-3 text-sm text-danger">{fileErrors.map((e) => <li key={e}>{e}</li>)}</ul>}
                  {invalid.length > 0 && (
                    <p role="alert" className="flex gap-2 rounded-lg bg-danger-50 p-3 text-sm text-danger">
                      <Icon name="alert" />Corrige {invalid.length === 1 ? `la fila ${invalid[0].line}` : `las ${invalid.length} filas con error`} en el CSV y vuelve a cargarlo. Todavía no se guardó ningún movimiento: se guardan todas las filas o ninguna.
                    </p>
                  )}

                  {merged.length > 0 && (
                    <>
                      <table className="hidden w-full text-sm md:table">
                        <thead className="border-b border-border text-left text-xs text-muted">
                          <tr>{["Fila", "Fecha", "Descripción", "Monto", "Validación"].map((h) => <th key={h} scope="col" className="px-2 py-2 font-normal">{h}</th>)}</tr>
                        </thead>
                        <tbody className="divide-y divide-border align-top">
                          {merged.map((r) => (
                            <tr key={r.line}>
                              <td className="px-2 py-3 tabular-nums">{r.line}</td>
                              <td className="whitespace-nowrap px-2 py-3">{day(r)}</td>
                              <td className="max-w-[240px] break-words px-2 py-3">{text(r)}{r.ok?.busito && <span className="block text-xs text-muted">{r.ok.busito}</span>}{r.no && causes(r.no)}</td>
                              <td className="whitespace-nowrap px-2 py-3 font-bold tabular-nums">{amount(r)}</td>
                              <td className="px-2 py-3">{badge(r)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <ul className="divide-y divide-border md:hidden">
                        {merged.map((r) => (
                          <li key={r.line} className="py-3">
                            <div className="flex justify-between gap-3 text-sm font-bold"><span className="min-w-0 break-words">{text(r)}</span><span className="shrink-0 tabular-nums">{amount(r)}</span></div>
                            <div className="mt-1 flex items-center justify-between gap-3"><span className="text-xs text-muted">Fila {r.line} · {day(r)}{r.ok?.busito && ` · ${r.ok.busito}`}</span>{badge(r)}</div>
                            {r.no && causes(r.no)}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}

                  <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-3">
                    <button type="button" onClick={reset} className={ui.btn.secondary}>Cancelar</button>
                    {preview && (blocked
                      ? picker("Volver a cargar", ui.btn.primary)
                      : <button type="button" onClick={() => setConfirming(true)} className={ui.btn.primary}>Importar {valid.length} {valid.length === 1 ? "movimiento" : "movimientos"}</button>)}
                  </div>
                </>
              )}
            </section>

            <aside className={`${ui.card} p-4 lg:p-5`}>
              <h2 className="text-base font-bold">Antes de importar</h2>
              <ul className="divide-y divide-border">
                {HELP.map(([icon, title, help]) => (
                  <li key={title} className="flex gap-3 py-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted"><Icon name={icon} /></span>
                    <span className="text-sm"><b className="block">{title}</b><span className="text-muted">{help}</span></span>
                  </li>
                ))}
              </ul>
              <label className="mt-2 block text-sm font-bold">Fechas escritas con barras
                <select value={dayFirst ? "d" : "m"} onChange={(e) => { const first = e.target.value === "d"; setDayFirst(first); if (file && imported === null) void review(file.text, first); }} className={ui.select}>
                  <option value="m">mes/día/año</option>
                  <option value="d">día/mes/año</option>
                </select>
              </label>
              <details className="mt-2 text-sm">
                <summary className="flex min-h-11 cursor-pointer items-center font-bold text-brand">Columnas y categorías válidas</summary>
                <p className="text-muted">Columnas: fecha, tipo (INGRESO o GASTO), categoria (opcional), descripcion, busito y monto. Opcionales: proveedor, factura y deducible (SI o NO). Las filas cuya descripción empieza con EJEMPLO se ignoran.</p>
                <p className="mt-2 break-words text-muted">Ingresos: {CATS.INGRESO.map((c) => c.value).join(", ")}.</p>
                <p className="break-words text-muted">Gastos: {CATS.GASTO.map((c) => c.value).join(", ")}.</p>
              </details>
              <div className="mt-2"><Note>Revisa las filas antes de confirmar. Importar el mismo archivo dos veces lo guarda dos veces; solo avisamos de posibles repetidas.</Note></div>
            </aside>
          </div>
        </>
      )}
      {confirming && preview && (
        <FormDialog title="Confirmar importación" subtitle={file?.name} submitLabel={repeated ? "Importar de todos modos" : "Guardar movimientos"} onClose={() => setConfirming(false)} onSubmit={confirmImport}>
          <p className="text-sm">Se guardarán <b>{valid.length}</b> {valid.length === 1 ? "movimiento nuevo" : "movimientos nuevos"}. Se guardan todos o ninguno.</p>
          <dl className="space-y-1 rounded-lg bg-surface-2 p-3 text-sm">
            <div className="flex justify-between gap-3"><dt>Ingresos</dt><dd className="font-bold tabular-nums">{money(sum("INGRESO"))}</dd></div>
            <div className="flex justify-between gap-3"><dt>Gastos</dt><dd className="font-bold tabular-nums">{money(sum("GASTO"))}</dd></div>
          </dl>
          {repeated > 0 && <p className="rounded-lg bg-warning-50 p-3 text-sm text-warning">{repeated} {repeated === 1 ? "fila parece" : "filas parecen"} estar ya registrada{repeated === 1 ? "" : "s"}. Si continúas, quedará{repeated === 1 ? "" : "n"} duplicada{repeated === 1 ? "" : "s"}.</p>}
        </FormDialog>
      )}
    </DashboardShell>
  );
}
