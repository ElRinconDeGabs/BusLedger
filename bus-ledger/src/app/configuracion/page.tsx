"use client";

import { useState } from "react";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import Icon from "@/components/icon";
import PasswordField from "@/components/password-field";
import { ErrorState, Loading } from "@/components/state";
import { formatMoney, saveDisplaySettings } from "@/lib/display-settings";
import { useResource } from "@/lib/use-resource";
import { formatDay, today } from "@/lib/dates";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { ui } from "@/lib/ui";

type Me = { name: string; role: Role; organizationName: string; locale: string; currency: string };
type Notice = { ok: boolean; text: string } | null;

const LOCALES = [["es-PA", "Español (Panamá)"], ["es-DO", "Español (Rep. Dominicana)"], ["es-MX", "Español (México)"], ["es-CO", "Español (Colombia)"], ["es-AR", "Español (Argentina)"], ["es-ES", "Español (España)"], ["en-US", "English (United States)"]];
const CURRENCIES = [["USD", "USD · Dólar estadounidense"], ["PAB", "PAB · Balboa panameño"], ["DOP", "DOP · Peso dominicano"], ["MXN", "MXN · Peso mexicano"], ["COP", "COP · Peso colombiano"], ["ARS", "ARS · Peso argentino"], ["EUR", "EUR · Euro"]];

// Envía y traduce la respuesta a un aviso para mostrar junto al formulario
async function send(url: string, method: string, body: unknown, success: string): Promise<Notice> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return res.ok ? { ok: true, text: success } : { ok: false, text: data.error ?? "No se pudo guardar" };
  } catch {
    return { ok: false, text: "No hubo conexión. Inténtalo otra vez." };
  }
}

const Status = ({ notice }: { notice: Notice }) => (
  <p aria-live="polite" className={notice ? `flex items-start gap-2 rounded-lg p-3 text-sm ${notice.ok ? "bg-success-50 text-success" : "bg-danger-50 text-danger"}` : "sr-only"}>
    {notice && <><Icon name={notice.ok ? "check" : "alert"} />{notice.text}</>}
  </p>
);

export default function ConfiguracionPage() {
  const me = useResource<Me>("/api/me");
  return (
    <DashboardShell title="Configuración" currentPath="/configuracion" kicker="Mi cuenta">
      {me.failed ? <ErrorState onRetry={me.reload} /> : !me.data ? <Loading /> : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="min-w-0 space-y-4">
            <section className={`${ui.card} flex items-center gap-3 p-4 lg:p-5`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand">{me.data.name.split(" ").map((c) => c[0]).slice(0, 2).join("").toUpperCase()}</span>
              <div className="min-w-0">
                <p className="truncate font-bold">{me.data.name}</p>
                <p className="truncate text-sm text-muted">{ROLE_LABEL[me.data.role]} · {me.data.organizationName}</p>
              </div>
            </section>
            <Preferences locale={me.data.locale} currency={me.data.currency} />
          </div>
          <Security />
        </div>
      )}
    </DashboardShell>
  );
}

function Preferences(initial: { locale: string; currency: string }) {
  const [form, setForm] = useState({ locale: initial.locale, currency: initial.currency });
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);
  const change = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); setNotice(null); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true); setNotice(null);
    const result = await send("/api/user/settings", "PATCH", form, "Preferencias guardadas");
    if (result?.ok) saveDisplaySettings(form);
    setNotice(result);
    setSaving(false);
  };

  return (
    <form onSubmit={save} className={`${ui.card} space-y-4 p-4 lg:p-5`}>
      <div>
        <h2 className="text-base font-bold">Preferencias regionales</h2>
        <p className="text-sm text-muted">Estos cambios solo afectan tu cuenta.</p>
      </div>
      <label className="block text-sm font-bold">Idioma y región
        <select value={form.locale} onChange={(e) => change({ locale: e.target.value })} className={ui.select}>
          {LOCALES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      <label className="block text-sm font-bold">Moneda
        <select value={form.currency} onChange={(e) => change({ currency: e.target.value })} className={ui.select}>
          {CURRENCIES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      <div className="rounded-lg bg-brand-50 p-3 text-sm">
        <p className="font-bold">Vista previa</p>
        <dl className="mt-1 space-y-1">
          <div className="flex justify-between gap-3"><dt>Fecha</dt><dd className="font-bold">{formatDay(today())}</dd></div>
          <div className="flex justify-between gap-3"><dt>Monto</dt><dd className="font-bold tabular-nums">{formatMoney(1500, form)} {form.currency}</dd></div>
        </dl>
      </div>
      <p className="text-xs text-muted">La moneda cambia el símbolo, no convierte los importes registrados. Las fechas se muestran siempre como en el ejemplo.</p>
      <Status notice={notice} />
      <button type="submit" disabled={saving} className={`${ui.btn.primary} w-full sm:w-auto`}>{saving ? "Guardando…" : "Guardar preferencias"}</button>
    </form>
  );
}

const EMPTY = { current: "", next: "", confirm: "" };

function Security() {
  const [form, setForm] = useState(EMPTY);
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const set = (key: keyof typeof EMPTY) => (value: string) => { setForm((f) => ({ ...f, [key]: value })); setNotice(null); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (form.next !== form.confirm) { setNotice({ ok: false, text: "Las contraseñas nuevas no coinciden" }); return; }
    setSaving(true); setNotice(null);
    const result = await send("/api/auth/change-password", "POST", { currentPassword: form.current, newPassword: form.next }, "Contraseña actualizada");
    if (result?.ok) setForm(EMPTY);
    setNotice(result);
    setSaving(false);
  };

  return (
    <section className={`${ui.card} space-y-3 p-4 lg:p-5`}>
      <div>
        <h2 className="text-base font-bold">Seguridad</h2>
        <p className="text-sm text-muted">Actualiza tu contraseña de acceso.</p>
      </div>
      {!open && <button type="button" onClick={() => setOpen(true)} className={`${ui.btn.secondary} w-full lg:hidden`}><Icon name="lock" />Cambiar contraseña</button>}
      <form onSubmit={save} className={`${open ? "" : "hidden lg:block"} space-y-3`}>
        <PasswordField label="Contraseña actual" value={form.current} onChange={set("current")} autoComplete="current-password" />
        <PasswordField label="Nueva contraseña" value={form.next} onChange={set("next")} autoComplete="new-password" />
        <PasswordField label="Confirmar nueva contraseña" value={form.confirm} onChange={set("confirm")} autoComplete="new-password" />
        <p className="text-xs text-muted">Mínimo 8 caracteres, con letras y números.</p>
        <Status notice={notice} />
        <button type="submit" disabled={saving} className={`${ui.btn.primary} w-full`}>{saving ? "Cambiando…" : "Cambiar contraseña"}</button>
      </form>
    </section>
  );
}
