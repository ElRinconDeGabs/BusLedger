"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import { api, FormDialog } from "@/components/dialog";
import Icon, { type IconName } from "@/components/icon";
import { TX_CHANGED } from "@/components/quick-entry";
import { formatMoney } from "@/lib/display-settings";
import { useDisplaySettings } from "@/lib/use-display-settings";
import { useMe } from "@/lib/use-me";
import { canReview } from "@/lib/roles";
import { chargeDay, formatDay, formatMonth, today } from "@/lib/dates";
import { ui } from "@/lib/ui";
import * as toast from "@/lib/toast";

type Passenger = { id: number; name: string; grade: string | null; contact: string | null; active: boolean };
type Charge = { id: number; period: string; passengerName: string | null; detail: string; amount: number; paid: number; balance: number; voidedAt: string | null; voidReason: string | null; createdAt: string };
type Service = { id: number; name: string; kind: string; payer: string; calc: string; frequency: string; amount: number; active: boolean; balance: number; busitoId: number | null; busitoName: string | null; lastPayment: { date: string; amount: number; period: string } | null; passengers: Passenger[]; charges: Charge[] };
type Line = { passengerId: number | null; name: string; amount: number; detail: string };
type Modal = "service" | "pay" | "charge" | "void";

const KIND: Record<string, string> = { ESCUELA: "Escuela", EMPRESA: "Empresa", VIAJE: "Viaje especial" };
const KIND_ICON: Record<string, IconName> = { ESCUELA: "school", EMPRESA: "building", VIAJE: "route" };
const emptyService = { id: undefined as number | undefined, name: "", kind: "ESCUELA", payer: "CLIENTE", calc: "FIJO", frequency: "MENSUAL", amount: "", busitoId: "", active: true };

const sum = (list: number[]) => list.reduce((s, n) => s + Math.round(n * 100), 0) / 100;

export default function CobrosPage() {
  const settings = useDisplaySettings();
  const me = useMe();
  const [services, setServices] = useState<Service[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [search, setSearch]     = useState("");
  const [onlyOwed, setOwedTab]  = useState(false);
  const [showInactive, setShow] = useState(false);
  const [tab, setTab]           = useState<"cuenta" | "pasajeros" | "detalles">("cuenta");
  const [modal, setModal]       = useState<Modal | null>(null);
  const [form, setForm]         = useState(emptyService);
  const [busitos, setBusitos]   = useState<{ id: number; name: string }[]>([]);
  const [passenger, setPass]    = useState({ name: "", grade: "", contact: "" });
  const [payment, setPayment]   = useState({ chargeId: 0, amount: "", date: today() });
  const [period, setPeriod]     = useState(today().slice(0, 7));
  const [lines, setLines]       = useState<Line[] | null>(null);
  const [amounts, setAmounts]   = useState<Record<string, string>>({});
  const [voiding, setVoiding]   = useState<Charge | null>(null);
  const [reason, setReason]     = useState("");
  const [loading, setLoading]   = useState(true);

  const money = (n: number) => formatMoney(n, settings);

  const load = async () => {
    const res = await fetch("/api/services/billing");
    if (res.ok) setServices((await res.json()) as Service[]);
    setLoading(false);
  };
  useEffect(() => {
    void load();
    void fetch("/api/busitos").then(async (r) => { if (r.ok) setBusitos(await r.json()); });
    window.addEventListener(TX_CHANGED, load);
    return () => window.removeEventListener(TX_CHANGED, load);
  }, []);

  const send = async (body: Record<string, unknown>, message: string) => {
    const error = await api("/api/services/billing", "POST", body);
    if (!error) { toast.success(message); await load(); }
    return error;
  };

  const visible = services.filter((s) => (s.active || s.balance > 0 || showInactive)
    && (!onlyOwed || s.balance > 0) && s.name.toLowerCase().includes(search.trim().toLowerCase()));
  const chosen = services.find((s) => s.id === selected);
  // En computadora siempre hay un detalle a la vista; en el celular, solo al elegirlo
  const service = chosen ?? visible[0];
  const pending = service?.charges.filter((c) => c.balance > 0) ?? [];
  const charges = service?.charges.filter((c) => !c.voidedAt) ?? [];
  const paying = pending.find((c) => c.id === payment.chargeId);
  const owed = sum(services.map((s) => s.balance));
  const withBalance = services.filter((s) => s.balance > 0).length;

  const choose = (id: number) => { setSelected(id); setTab("cuenta"); window.scrollTo(0, 0); };
  const editService = (s?: Service) => {
    setForm(s ? { id: s.id, name: s.name, kind: s.kind, payer: s.payer, calc: s.calc, frequency: s.frequency, amount: String(s.amount), busitoId: String(s.busitoId ?? ""), active: s.active } : emptyService);
    setModal("service");
  };
  const startPay = (c?: Charge) => {
    const charge = c ?? pending[pending.length - 1];
    setPayment({ chargeId: charge.id, amount: String(charge.balance), date: today() });
    setModal("pay");
  };
  const startCharge = () => { setLines(null); setPeriod(today().slice(0, 7)); setModal("charge"); };
  const closed = (c: Charge) => !!me?.closedThrough && chargeDay(c.period, c.createdAt) <= me.closedThrough.slice(0, 10);
  const periodName = (c: Charge) => `${formatMonth(c.period)}${c.passengerName ? ` · ${c.passengerName}` : ""}`;

  const select = (key: "kind" | "payer" | "calc" | "frequency" | "busitoId", label: string, options: [string, string][]) => (
    <label className="block text-sm font-bold">{label}
      <select value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} className={ui.select}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );

  const newButton = me?.role === "ADMIN" && (
    <button type="button" onClick={() => editService()} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-ink px-4 text-sm font-bold text-white"><Icon name="plus" />Nuevo servicio</button>
  );

  return (
    <DashboardShell title="Cobros" currentPath="/cobros" actions={
      <div className="flex flex-wrap items-center gap-4">
        <p className="text-sm text-muted">Total por cobrar <span className="ml-1 text-lg font-bold tabular-nums text-ink">{money(owed)}</span></p>
        {newButton}
      </div>
    }>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className={`${ui.card} overflow-hidden ${chosen ? "hidden lg:block" : ""}`}>
          <div className="p-3">
            <label className="relative block">
              <span className="sr-only">Buscar servicio</span>
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"><Icon name="search" /></span>
              <input type="search" autoComplete="off" placeholder="Buscar escuela o empresa…" value={search} onChange={(e) => setSearch(e.target.value)} className={`${ui.input} pl-10`} />
            </label>
          </div>
          <div className="flex border-b border-border px-2">
            {([[false, "Todos", services.length], [true, "Con saldo", withBalance]] as const).map(([value, label, n]) => (
              <button key={label} type="button" aria-pressed={onlyOwed === value} onClick={() => setOwedTab(value)} className={`min-h-11 border-b-[3px] px-3 text-sm font-bold ${onlyOwed === value ? "border-mark text-brand" : "border-transparent text-muted"}`}>{label} · {n}</button>
            ))}
          </div>
          <ul className="divide-y divide-border">
            {visible.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => choose(s.id)} aria-current={service?.id === s.id} className={`flex w-full items-center gap-3 px-3 py-3 text-left ${service?.id === s.id ? "lg:bg-brand-50" : ""} hover:bg-surface-2`}>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border bg-surface text-muted"><Icon name={KIND_ICON[s.kind] ?? "tag"} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{s.name}</span>
                    <span className="block truncate text-xs text-muted">{KIND[s.kind]} · {s.busitoName ?? "Sin busito"}{!s.active && " · Inactivo"}</span>
                  </span>
                  <span className={`text-sm font-bold tabular-nums ${s.balance > 0 ? "" : "text-muted"}`}>{money(s.balance)}</span>
                </button>
              </li>
            ))}
          </ul>
          {!loading && visible.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">{services.length ? "Nada coincide." : "Aún no hay escuelas ni empresas."}</p>}
          <label className="flex min-h-12 items-center gap-2 border-t border-border px-4 text-sm text-muted"><input type="checkbox" checked={showInactive} onChange={(e) => setShow(e.target.checked)} /> Mostrar inactivos sin deuda</label>
        </div>

        {service && (
          <section className={`${ui.card} min-w-0 p-5 ${chosen ? "" : "hidden lg:block"}`}>
            <button type="button" onClick={() => setSelected(null)} className="-ml-2 mb-2 flex min-h-11 items-center gap-1 px-2 text-sm font-bold text-brand lg:hidden"><Icon name="back" />Todos los servicios</button>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="break-words text-xl font-bold">{service.name}</h2>
                <p className="text-sm text-muted">{KIND[service.kind]} · {service.payer === "PASAJERO" ? "Paga cada pasajero" : "Paga el cliente"} · {service.frequency === "UNICA" ? "Una sola vez" : "Mensual"}{!service.active && <b className="text-danger"> · Inactivo</b>}</p>
              </div>
              {pending.length > 0 && <button type="button" onClick={() => startPay()} className={`${ui.btn.primary} max-sm:w-full`}><Icon name="plus" />Registrar pago</button>}
            </div>

            <div className="mt-3 flex items-center gap-2 text-sm">
              <Icon name="bus" />
              <span className="font-bold">{service.busitoName ?? "Sin busito asignado"}</span>
              {service.busitoName && <span className="text-muted">Habitual</span>}
              {me?.role === "ADMIN" && <button type="button" onClick={() => editService(service)} className="ml-auto min-h-11 text-sm font-bold text-brand">Cambiar</button>}
            </div>

            <dl className="mt-2 grid grid-cols-3 divide-x divide-border rounded-lg border border-border bg-surface-2">
              {([["Cargos", sum(charges.map((c) => c.amount))], ["Pagado", sum(charges.map((c) => c.paid))], ["Saldo", service.balance]] as const).map(([label, value]) => (
                <div key={label} className="min-w-0 px-3 py-3">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="break-words text-base font-bold tabular-nums sm:text-xl">{money(value)}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-4 flex border-b border-border">
              {([["cuenta", "Estado de cuenta"], ["pasajeros", "Pasajeros"], ["detalles", "Detalles"]] as const).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={`min-h-11 border-b-[3px] px-3 text-sm font-bold ${tab === key ? "border-mark text-brand" : "border-transparent text-muted"}`}>{label}</button>
              ))}
            </div>

            {tab === "cuenta" && (
              <>
                {service.active && <button type="button" onClick={startCharge} className={`${ui.btn.secondary} mt-3`}>Generar cobro</button>}
                <table className="mt-3 w-full text-sm">
                  <thead className="bg-surface-2 text-xs text-muted">
                    <tr>
                      <th scope="col" className="px-2 py-2 text-left font-normal">Periodo</th>
                      <th scope="col" className="px-2 py-2 text-right font-normal">Cargo</th>
                      <th scope="col" className="hidden px-2 py-2 text-right font-normal sm:table-cell">Abonos</th>
                      <th scope="col" className="px-2 py-2 text-right font-normal">Saldo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {service.charges.map((c) => (
                      <tr key={c.id} className={c.voidedAt ? "text-faint" : ""}>
                        <td className="px-2 py-3">
                          <span className={`font-bold ${c.voidedAt ? "line-through" : ""}`}>{periodName(c)}</span>
                          <span className="block text-xs text-muted">{c.voidedAt ? `Anulado: ${c.voidReason}` : c.detail}</span>
                          <span className="flex flex-wrap items-center gap-x-3">
                            {c.balance > 0 && <button type="button" onClick={() => startPay(c)} className="min-h-11 text-xs font-bold text-brand">Registrar pago</button>}
                            {!c.voidedAt && c.paid === 0 && !closed(c) && me && canReview(me.role) && <button type="button" onClick={() => { setVoiding(c); setReason(""); setModal("void"); }} className="min-h-11 text-xs font-bold text-danger">Anular cobro</button>}
                            {!c.voidedAt && closed(c) && <span className="py-1 text-xs text-muted">Periodo cerrado</span>}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-right align-top tabular-nums">{money(c.amount)}</td>
                        <td className="hidden px-2 py-3 text-right align-top tabular-nums sm:table-cell">{money(c.paid)}</td>
                        <td className="px-2 py-3 text-right align-top font-bold tabular-nums">{money(c.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {service.charges.length === 0 && <p className="py-6 text-center text-sm text-muted">Todavía no hay cobros.</p>}
                <p className="mt-3 rounded-lg bg-surface-2 p-3 text-xs text-muted">Los pagos se registran en la cuenta de la empresa.</p>
                {service.lastPayment && (
                  <div className="mt-3 flex justify-between gap-3 text-sm">
                    <div><p className="font-bold">Último pago</p><p className="text-muted">{formatDay(service.lastPayment.date)} · Aplicado a {formatMonth(service.lastPayment.period)}</p></div>
                    <p className="font-bold tabular-nums text-success">{money(service.lastPayment.amount)}</p>
                  </div>
                )}
              </>
            )}

            {tab === "pasajeros" && (
              <>
                <ul className="divide-y divide-border">
                  {service.passengers.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0">
                        <span className={`block truncate text-sm font-bold ${p.active ? "" : "text-faint line-through"}`}>{p.name}</span>
                        <span className="block truncate text-xs text-muted">{[p.grade, p.contact].filter(Boolean).join(" · ")}</span>
                      </span>
                      {(p.active || service.active) && <button type="button" onClick={() => void send({ action: "setPassenger", serviceId: service.id, passengerId: p.id, active: !p.active }, "Pasajero actualizado").then((e) => e && toast.error(e))} className={ui.btn.secondary}>{p.active ? "Dar de baja" : "Reactivar"}</button>}
                    </li>
                  ))}
                </ul>
                {service.passengers.length === 0 && <p className="py-6 text-center text-sm text-muted">Sin pasajeros registrados.</p>}
                {service.active && (
                  <form className="mt-3 grid gap-2 sm:grid-cols-4" onSubmit={async (e) => {
                    e.preventDefault();
                    const error = await send({ action: "addPassenger", serviceId: service.id, ...passenger }, "Pasajero agregado");
                    if (error) toast.error(error); else setPass({ name: "", grade: "", contact: "" });
                  }}>
                    <input aria-label="Nombre del pasajero" placeholder="Nombre…" value={passenger.name} onChange={(e) => setPass((p) => ({ ...p, name: e.target.value }))} required className={ui.input} />
                    <input aria-label="Grado o área" placeholder="Grado o área…" value={passenger.grade} onChange={(e) => setPass((p) => ({ ...p, grade: e.target.value }))} className={ui.input} />
                    <input aria-label="Contacto del acudiente" placeholder="Contacto…" value={passenger.contact} onChange={(e) => setPass((p) => ({ ...p, contact: e.target.value }))} className={ui.input} />
                    <button type="submit" className={ui.btn.secondary}>Agregar</button>
                  </form>
                )}
              </>
            )}

            {tab === "detalles" && (
              <dl className="divide-y divide-border text-sm">
                {([["Tipo", KIND[service.kind]], ["Quién paga", service.payer === "PASAJERO" ? "Cada pasajero" : "El cliente"], ["Cálculo", service.calc === "FIJO" ? "Monto fijo" : "Tarifa por pasajero"], ["Tarifa", money(service.amount)], ["Frecuencia", service.frequency === "UNICA" ? "Una sola vez" : "Mensual"], ["Estado", service.active ? "Activo" : "Inactivo"]] as const).map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3 py-3"><dt className="text-muted">{label}</dt><dd className="text-right font-bold">{value}</dd></div>
                ))}
                {me?.role === "ADMIN" && <div className="pt-3"><button type="button" onClick={() => editService(service)} className={ui.btn.secondary}>Editar servicio</button></div>}
              </dl>
            )}
          </section>
        )}
      </div>

      {modal === "service" && (
        <FormDialog side title={form.id ? "Editar servicio" : "Nuevo servicio"} submitLabel="Guardar servicio" onClose={() => setModal(null)}
          onSubmit={() => send({ action: "saveService", ...form }, "Servicio guardado")}>
          <label className="block text-sm font-bold">Nombre<input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={ui.input} /></label>
          {select("kind", "Tipo", Object.entries(KIND))}
          {select("payer", "Quién paga", [["CLIENTE", "El cliente, en un solo pago"], ["PASAJERO", "Cada pasajero"]])}
          {form.payer === "CLIENTE" && select("calc", "Cómo se calcula", [["FIJO", "Monto fijo"], ["POR_PASAJERO", "Tarifa por pasajero transportado"]])}
          {select("frequency", "Frecuencia", [["MENSUAL", "Mensual"], ["UNICA", "Una sola vez"]])}
          <label className="block text-sm font-bold">{form.payer === "PASAJERO" || form.calc === "POR_PASAJERO" ? "Tarifa por pasajero" : "Monto"}<input required type="number" inputMode="decimal" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} className={ui.input} /></label>
          {select("busitoId", "Busito habitual", [["", "Sin asignar"], ...busitos.map((b): [string, string] => [String(b.id), b.name])])}
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} /> Sigue activo con nosotros</label>
          <p className="text-xs text-muted">Cambiar el monto solo afecta los cobros que generes después.</p>
        </FormDialog>
      )}

      {modal === "pay" && service && (
        <FormDialog title="Registrar pago" subtitle={service.name} submitLabel="Guardar pago" onClose={() => setModal(null)}
          onSubmit={() => send({ action: "pay", ...payment }, "Pago registrado")}>
          <label className="block text-sm font-bold">Cobro
            <select value={payment.chargeId} onChange={(e) => { const c = pending.find((x) => x.id === Number(e.target.value))!; setPayment((p) => ({ ...p, chargeId: c.id, amount: String(c.balance) })); }} className={ui.select}>
              {pending.map((c) => <option key={c.id} value={c.id}>{periodName(c)}</option>)}
            </select>
          </label>
          <p className="flex justify-between rounded-lg bg-surface-2 p-3 text-sm"><span>Saldo pendiente</span><b className="tabular-nums">{money(paying?.balance ?? 0)}</b></p>
          <label className="block text-sm font-bold">Monto recibido<input required type="number" inputMode="decimal" min="0.01" step="0.01" value={payment.amount} onChange={(e) => setPayment((p) => ({ ...p, amount: e.target.value }))} className={`${ui.input} !text-2xl font-bold tabular-nums`} /></label>
          <label className="block text-sm font-bold">Fecha del pago<input required type="date" max={today()} value={payment.date} onChange={(e) => setPayment((p) => ({ ...p, date: e.target.value }))} className={ui.input} /></label>
          <p className="flex justify-between text-sm"><span>Saldo después del pago</span><b className="tabular-nums">{money(Math.max(0, Math.round(((paying?.balance ?? 0) - Number(payment.amount || 0)) * 100) / 100))}</b></p>
          <p className="rounded-lg bg-surface-2 p-3 text-xs text-muted">Se registrará un ingreso de {money(Number(payment.amount || 0))} en la cuenta de la empresa.</p>
        </FormDialog>
      )}

      {modal === "charge" && service && (
        <FormDialog title="Generar cobro" subtitle={service.name} submitLabel={lines ? "Generar" : "Revisar montos"} onClose={() => setModal(null)}
          onSubmit={async () => {
            if (lines) return send({ action: "generate", serviceId: service.id, period, amounts }, "Cobro generado");
            const res = await fetch("/api/services/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "preview", serviceId: service.id, period }) });
            const d = (await res.json()) as { error?: string; lines?: Line[] };
            if (!res.ok || !d.lines) return d.error ?? "No se pudo revisar";
            if (!d.lines.length) return "Ese periodo ya está cobrado";
            setLines(d.lines);
            setAmounts(Object.fromEntries(d.lines.map((l) => [String(l.passengerId ?? 0), String(l.amount)])));
            // texto vacío y diálogo abierto: falta confirmar los montos
            return " ";
          }}>
          {service.frequency === "MENSUAL" && <label className="block text-sm font-bold">Mes<input required type="month" value={period} onChange={(e) => { setPeriod(e.target.value); setLines(null); }} className={ui.input} /></label>}
          {lines && (
            <>
              <p className="text-xs text-muted">Ajusta los montos antes de generar. Pon 0 para no cobrar esa línea.</p>
              {lines.map((l) => (
                <label key={l.passengerId ?? 0} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0"><b className="block truncate">{l.name}</b><span className="text-xs text-muted">{l.detail}</span></span>
                  <input type="number" inputMode="decimal" min="0" step="0.01" value={amounts[String(l.passengerId ?? 0)]} onChange={(e) => setAmounts((a) => ({ ...a, [String(l.passengerId ?? 0)]: e.target.value }))} className={`${ui.input} max-w-[130px] text-right`} />
                </label>
              ))}
            </>
          )}
        </FormDialog>
      )}

      {modal === "void" && voiding && service && (
        <FormDialog title="Anular cobro" subtitle={`${service.name} · ${periodName(voiding)} · ${money(voiding.amount)}`} submitLabel="Anular cobro" danger onClose={() => setModal(null)}
          onSubmit={async () => reason.trim() ? send({ action: "voidCharge", chargeId: voiding.id, reason: reason.trim() }, "Cobro anulado") : "Escribe el motivo."}>
          <label className="block text-sm font-bold">Motivo<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={`${ui.textarea} mt-1 font-normal`} /></label>
          <p className="text-sm text-muted">El cobro dejará de contar en lo que debe. Queda registrado como anulado.</p>
        </FormDialog>
      )}
    </DashboardShell>
  );
}
