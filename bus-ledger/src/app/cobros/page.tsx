"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import { formatMoney } from "@/lib/display-settings";
import { useDisplaySettings } from "@/lib/use-display-settings";
import { useMe } from "@/lib/use-me";
import { canReview } from "@/lib/roles";
import { today } from "@/lib/dates";
import { ui } from "@/lib/ui";
import * as toast from "@/lib/toast";

type Passenger = { id: number; name: string; grade: string | null; contact: string | null; active: boolean };
type Charge = { id: number; period: string; passengerName: string | null; detail: string; amount: number; paid: number; balance: number; voidedAt: string | null; voidReason: string | null };
type Service = { id: number; name: string; kind: string; payer: string; calc: string; frequency: string; amount: number; active: boolean; balance: number; passengers: Passenger[]; charges: Charge[] };
type Line = { passengerId: number | null; name: string; amount: number; detail: string };

const KIND: Record<string, string> = { ESCUELA: "Escuela", EMPRESA: "Empresa", VIAJE: "Viaje especial" };
const emptyService = { id: undefined as number | undefined, name: "", kind: "ESCUELA", payer: "CLIENTE", calc: "FIJO", frequency: "MENSUAL", amount: "", active: true };

export default function CobrosPage() {
  const settings = useDisplaySettings();
  const me = useMe();
  const [services, setServices] = useState<Service[]>([]);
  const [openId, setOpenId]     = useState<number | null>(null);
  const [form, setForm]         = useState<typeof emptyService | null>(null);
  const [passenger, setPass]    = useState({ name: "", grade: "", contact: "" });
  const [period, setPeriod]     = useState(today().slice(0, 7));
  const [preview, setPreview]   = useState<{ serviceId: number; lines: Line[]; amounts: Record<string, string> } | null>(null);
  const [showInactive, setShow] = useState(false);

  const fmt = (n: number) => formatMoney(n, settings);

  const load = async () => {
    const res = await fetch("/api/services/billing");
    if (res.ok) setServices((await res.json()) as Service[]);
  };
  useEffect(() => { void load(); }, []);

  const send = async (body: Record<string, unknown>, message?: string) => {
    const res = await fetch("/api/services/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({})) as { error?: string; lines?: Line[] };
    if (!res.ok) { toast.error(d.error ?? "Error"); return null; }
    if (message) { toast.success(message); await load(); }
    return d;
  };

  const saveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form && await send({ action: "saveService", ...form }, "Servicio guardado")) setForm(null);
  };

  const makePreview = async (s: Service) => {
    const d = await send({ action: "preview", serviceId: s.id, period });
    if (!d?.lines) return;
    if (!d.lines.length) { toast.error("Ese periodo ya está cobrado"); return; }
    setPreview({ serviceId: s.id, lines: d.lines, amounts: Object.fromEntries(d.lines.map((l) => [String(l.passengerId ?? 0), String(l.amount)])) });
  };

  const generate = async () => {
    if (preview && await send({ action: "generate", serviceId: preview.serviceId, period, amounts: preview.amounts }, "Cobro generado")) setPreview(null);
  };

  const pay = (c: Charge) => {
    const amount = prompt(`Monto recibido (saldo ${c.balance.toFixed(2)}):`, String(c.balance));
    if (!amount) return;
    const date = prompt("Fecha del pago (AAAA-MM-DD):", today());
    if (date) void send({ action: "pay", chargeId: c.id, amount, date }, "Pago registrado");
  };

  const voidCharge = (c: Charge) => {
    const reason = prompt("Motivo para anular este cobro:");
    if (reason) void send({ action: "voidCharge", chargeId: c.id, reason }, "Cobro anulado");
  };

  const select = (key: keyof typeof emptyService, label: string, options: [string, string][]) => (
    <div>
      <label className={ui.label}>{label}</label>
      <select value={String(form![key])} onChange={(e) => setForm((f) => ({ ...f!, [key]: e.target.value }))} className={ui.select}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );

  const owed = services.reduce((s, x) => s + Math.round(x.balance * 100), 0) / 100;

  return (
    <DashboardShell title="Cobros" currentPath="/cobros">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Por cobrar: <span className="font-bold text-ink">{fmt(owed)}</span></p>
        {me?.role === "ADMIN" && <button onClick={() => setForm(form ? null : emptyService)} className={ui.btn.primary}>{form ? "Cancelar" : "Nueva escuela o empresa"}</button>}
      </div>

      {form && (
        <form onSubmit={saveService} className={`${ui.card} grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3`}>
          <div><label className={ui.label}>Nombre *</label><input value={form.name} onChange={(e) => setForm((f) => ({ ...f!, name: e.target.value }))} required className={ui.input} /></div>
          {select("kind", "Tipo", Object.entries(KIND))}
          {select("payer", "Quién paga", [["CLIENTE", "El cliente, en un solo pago"], ["PASAJERO", "Cada pasajero"]])}
          {form.payer === "CLIENTE" && select("calc", "Cómo se calcula", [["FIJO", "Monto fijo"], ["POR_PASAJERO", "Tarifa por pasajero transportado"]])}
          {select("frequency", "Frecuencia", [["MENSUAL", "Mensual"], ["UNICA", "Una sola vez"]])}
          <div><label className={ui.label}>{form.payer === "PASAJERO" || form.calc === "POR_PASAJERO" ? "Tarifa por pasajero *" : "Monto *"}</label><input type="number" min={0.01} step="0.01" value={form.amount} onChange={(e) => setForm((f) => ({ ...f!, amount: e.target.value }))} required className={ui.input} /></div>
          <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f!, active: e.target.checked }))} /> Sigue activo con nosotros</label>
          <p className="text-xs text-muted sm:col-span-2">Cambiar el monto solo afecta los cobros que generes después.</p>
          <button type="submit" className={ui.btn.primary}>Guardar</button>
        </form>
      )}

      <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={showInactive} onChange={(e) => setShow(e.target.checked)} /> Mostrar inactivos sin deuda</label>

      {services.filter((s) => s.active || s.balance > 0 || showInactive).map((s) => (
        <div key={s.id} className={ui.card}>
          <button onClick={() => { setOpenId(openId === s.id ? null : s.id); setPreview(null); }} className="flex w-full flex-wrap items-center justify-between gap-2 px-5 py-4 text-left">
            <span>
              <span className="text-sm font-semibold text-ink">{s.name}</span>
              <span className="ml-2 text-xs text-muted">{KIND[s.kind]} · {s.payer === "PASAJERO" ? "paga cada pasajero" : "paga el cliente"} · {fmt(s.amount)}{s.calc === "POR_PASAJERO" ? " por pasajero" : ""}</span>
              {!s.active && <span className="ml-2 text-xs font-semibold text-danger">Inactivo</span>}
            </span>
            <span className={`text-sm font-bold tabular-nums ${s.balance > 0 ? "text-danger" : "text-success-700"}`}>{s.balance > 0 ? `Debe ${fmt(s.balance)}` : "Al día"}</span>
          </button>

          {openId === s.id && (
            <div className="space-y-5 border-t border-border p-5">
              {me?.role === "ADMIN" && (
                <button onClick={() => setForm({ id: s.id, name: s.name, kind: s.kind, payer: s.payer, calc: s.calc, frequency: s.frequency, amount: String(s.amount), active: s.active })} className={ui.btn.secondary}>Configurar</button>
              )}

              <section>
                <h3 className="text-sm font-semibold text-ink">Pasajeros ({s.passengers.filter((p) => p.active).length} activos)</h3>
                <ul className="mt-2 divide-y divide-border text-sm">
                  {s.passengers.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                      <span className={p.active ? "text-ink" : "text-faint line-through"}>{p.name}<span className="ml-2 text-xs text-muted">{[p.grade, p.contact].filter(Boolean).join(" · ")}</span></span>
                      {(p.active || s.active) && <button onClick={() => void send({ action: "setPassenger", serviceId: s.id, passengerId: p.id, active: !p.active }, "Actualizado")} className={ui.btn.secondary + " py-1 px-2.5 text-xs"}>{p.active ? "Dar de baja" : "Reactivar"}</button>}
                    </li>
                  ))}
                </ul>
                {s.active && (
                  <form onSubmit={async (e) => { e.preventDefault(); if (await send({ action: "addPassenger", serviceId: s.id, ...passenger }, "Pasajero agregado")) setPass({ name: "", grade: "", contact: "" }); }} className="mt-2 grid gap-2 sm:grid-cols-4">
                    <input placeholder="Nombre" value={passenger.name} onChange={(e) => setPass((p) => ({ ...p, name: e.target.value }))} required className={ui.input} />
                    <input placeholder="Grado o área" value={passenger.grade} onChange={(e) => setPass((p) => ({ ...p, grade: e.target.value }))} className={ui.input} />
                    <input placeholder="Contacto del acudiente" value={passenger.contact} onChange={(e) => setPass((p) => ({ ...p, contact: e.target.value }))} className={ui.input} />
                    <button type="submit" className={ui.btn.secondary}>Agregar</button>
                  </form>
                )}
              </section>

              <section>
                <h3 className="text-sm font-semibold text-ink">Cobros y pagos</h3>
                {s.active && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {s.frequency === "MENSUAL" && <input type="month" value={period} onChange={(e) => { setPeriod(e.target.value); setPreview(null); }} className={`${ui.input} max-w-[180px]`} />}
                    <button onClick={() => void makePreview(s)} className={ui.btn.primary}>Revisar cobro</button>
                  </div>
                )}
                {preview?.serviceId === s.id && (
                  <div className="mt-3 rounded-lg border border-border p-3">
                    <p className="text-xs text-muted">Ajusta los montos antes de generar. Pon 0 para no cobrar esa línea.</p>
                    {preview.lines.map((l) => (
                      <div key={l.passengerId ?? 0} className="mt-2 flex items-center justify-between gap-3 text-sm">
                        <span className="text-ink">{l.name}<span className="ml-2 text-xs text-muted">{l.detail}</span></span>
                        <input type="number" min={0} step="0.01" value={preview.amounts[String(l.passengerId ?? 0)]} onChange={(e) => setPreview((p) => ({ ...p!, amounts: { ...p!.amounts, [String(l.passengerId ?? 0)]: e.target.value } }))} className={`${ui.input} max-w-[130px]`} />
                      </div>
                    ))}
                    <button onClick={() => void generate()} className={`${ui.btn.primary} mt-3`}>Generar</button>
                  </div>
                )}
                <ul className="mt-3 divide-y divide-border text-sm">
                  {s.charges.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className={c.voidedAt ? "text-faint line-through" : "text-ink"}>
                        {c.period} · {c.passengerName ?? s.name}
                        <span className="ml-2 text-xs text-muted">{c.detail} · {fmt(c.amount)} · pagado {fmt(c.paid)}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        {c.voidedAt ? <span className="text-xs text-danger">Anulado: {c.voidReason}</span>
                          : c.balance > 0 ? <>
                              <span className="text-xs font-semibold text-danger">Debe {fmt(c.balance)}</span>
                              <button onClick={() => pay(c)} className={ui.btn.primary + " py-1 px-2.5 text-xs"}>Registrar pago</button>
                            </>
                          : <span className="text-xs font-semibold text-success-700">Pagado</span>}
                        {!c.voidedAt && c.paid === 0 && me && canReview(me.role) && <button onClick={() => voidCharge(c)} className={ui.btn.secondary + " py-1 px-2.5 text-xs"}>Anular</button>}
                      </span>
                    </li>
                  ))}
                  {s.charges.length === 0 && <li className="py-4 text-muted">Todavía no hay cobros.</li>}
                </ul>
              </section>
            </div>
          )}
        </div>
      ))}
      {services.length === 0 && <div className="rounded-lg border border-dashed border-border py-12 text-center text-sm text-muted">Aún no hay escuelas ni empresas registradas.</div>}
    </DashboardShell>
  );
}
