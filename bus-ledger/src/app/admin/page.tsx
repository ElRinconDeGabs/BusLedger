"use client";

import { useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import Dialog, { api, FormDialog } from "@/components/dialog";
import Icon from "@/components/icon";
import PasswordField from "@/components/password-field";
import { ErrorState, Loading, NoAccess, Note } from "@/components/state";
import { useResource } from "@/lib/use-resource";
import { formatDay, today } from "@/lib/dates";
import { canBill, canEditBusitos, canImport, canReview, canVoid, ROLE_LABEL, seesOrg, type Role } from "@/lib/roles";
import { ui } from "@/lib/ui";
import * as toast from "@/lib/toast";

type Unit = { id: number; name: string };
type OrgUser = { id: number; name: string; email: string; role: Role; createdAt: string; busitos: Unit[]; _count: { busitos: number; transactions: number } };
type Me = { id: number; role: Role; organizationName: string; closedThrough: string | null };

const ROLES = Object.keys(ROLE_LABEL) as Role[];
const initials = (name: string) => name.split(" ").map((c) => c[0]).slice(0, 2).join("").toUpperCase();
const units = (u: OrgUser) => seesOrg(u.role) ? "Todas" : u.busitos.map((b) => b.name).join(", ") || "Sin asignar";
const roleOptions = ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>);
const field = "block text-sm font-bold";

// La matriz sale de las mismas reglas que aplica el servidor
const PERMISSIONS: [string, (r: Role) => boolean][] = [
  ["Ver el dinero de toda la empresa", seesOrg],
  ["Registrar gastos e ingresos", () => true],
  ["Cobros y abonos", canBill],
  ["Importar desde CSV", canImport],
  ["Marcar revisado y observar", canReview],
  ["Anular y restaurar", canVoid],
  ["Crear y editar busitos", canEditBusitos],
  ["Usuarios, escuelas y cierres", (r) => r === "ADMIN"],
];

export default function AdminPage() {
  const me = useResource<Me>("/api/me");
  const isAdmin = me.data?.role === "ADMIN";
  const users = useResource<OrgUser[]>(isAdmin ? "/api/admin/users" : null);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [permissions, setPermissions] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);

  const list = users.data ?? [];
  const needle = query.trim().toLowerCase();
  const visible = list.filter((u) => `${u.name} ${u.email} ${ROLE_LABEL[u.role]}`.toLowerCase().includes(needle));
  const selected = list.find((u) => u.id === openId);

  return (
    <DashboardShell title="Administración" currentPath="/admin" actions={isAdmin && (
      <button type="button" onClick={() => setCreating(true)} className={ui.btn.primary}><Icon name="plus" />Agregar usuario</button>
    )}>
      {me.failed ? <ErrorState onRetry={me.reload} /> : !me.data ? <Loading /> : !isAdmin ? <NoAccess /> : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            <section className={`${ui.card} p-4 lg:p-5`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">Usuarios y permisos</h2>
                <span className="text-xs text-muted">{list.length} {list.length === 1 ? "usuario" : "usuarios"}</span>
              </div>
              <label className="relative mt-3 block">
                <span className="sr-only">Buscar usuario</span>
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"><Icon name="search" /></span>
                <input type="search" name="buscar-usuario" autoComplete="off" placeholder="Buscar usuario…" value={query} onChange={(e) => setQuery(e.target.value)} className={`${ui.input} pl-10`} />
              </label>
              {users.failed ? <div className="mt-3"><ErrorState onRetry={users.reload} /></div> : users.loading ? <div className="mt-3"><Loading /></div> : (
                <ul className="mt-2 divide-y divide-border">
                  {visible.map((u) => {
                    const mine = u.id === me.data!.id;
                    const body = (
                      <>
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand">{initials(u.name)}</span>
                        <span className="min-w-0 flex-1 sm:grid sm:grid-cols-3 sm:items-center sm:gap-3">
                          <span className="block truncate text-sm font-bold">{u.name}{mine && " (tú)"}</span>
                          <span className="block truncate text-xs text-muted sm:text-sm">{ROLE_LABEL[u.role]}</span>
                          <span className="block truncate text-xs text-muted sm:text-sm">{units(u)}</span>
                        </span>
                      </>
                    );
                    return (
                      <li key={u.id}>
                        {mine
                          ? <div className="flex min-h-14 items-center gap-3 py-2">{body}<span className="w-4" /></div>
                          : <button type="button" onClick={() => setOpenId(u.id)} aria-label={`Gestionar ${u.name}`} className="flex min-h-14 w-full items-center gap-3 rounded-lg py-2 text-left hover:bg-surface-2">{body}<Icon name="right" className="h-4 w-4 text-muted" /></button>}
                      </li>
                    );
                  })}
                  {visible.length === 0 && <li className="py-6 text-center text-sm text-muted">Ningún usuario coincide con la búsqueda.</li>}
                </ul>
              )}
              <button type="button" onClick={() => setPermissions(true)} className="mt-1 min-h-11 text-sm font-bold text-brand">Consultar permisos por rol</button>
            </section>

            <section className={`${ui.card} flex flex-wrap items-center justify-between gap-3 p-4 lg:p-5`}>
              <div>
                <h2 className="text-base font-bold">Escuelas y empresas</h2>
                <p className="text-sm text-muted">Clientes, sus servicios y la forma de cobro.</p>
              </div>
              <Link href="/cobros" className="flex min-h-11 items-center gap-1 text-sm font-bold text-brand">Gestionar<Icon name="right" className="h-4 w-4" /></Link>
            </section>
          </div>

          <div className="min-w-0 space-y-4">
            <section className={`${ui.card} flex items-center gap-3 p-4 lg:p-5`}>
              <Icon name="building" className="h-6 w-6 text-muted" />
              <div className="min-w-0 flex-1">
                <h2 className="text-xs text-muted">Empresa</h2>
                <p className="truncate font-bold">{me.data.organizationName}</p>
              </div>
              <button type="button" onClick={() => setRenaming(me.data!.organizationName)} className="flex min-h-11 items-center gap-1 text-sm font-bold text-brand">Editar<Icon name="pencil" className="h-4 w-4" /></button>
            </section>
            <Closing current={me.data.closedThrough?.slice(0, 10) ?? ""} onSaved={me.reload} />
          </div>
        </div>
      )}

      {creating && <NewUser onClose={() => setCreating(false)} onSaved={users.reload} />}
      {selected && <ManageUser key={selected.id} user={selected} onClose={() => setOpenId(null)} onSaved={users.reload} />}
      {permissions && (
        <Dialog side title="Permisos por rol" onClose={() => setPermissions(false)}>
          <div className="space-y-4">
            {ROLES.map((r) => (
              <section key={r}>
                <h3 className="text-sm font-bold">{ROLE_LABEL[r]}</h3>
                <ul className="mt-1 text-sm">
                  {PERMISSIONS.map(([name, can]) => (
                    <li key={name} className={`flex items-center gap-2 py-0.5 ${can(r) ? "" : "text-muted"}`}>
                      <Icon name={can(r) ? "check" : "lock"} className={`h-4 w-4 ${can(r) ? "text-success" : ""}`} />{name}<span className="sr-only">{can(r) ? ": permitido" : ": no permitido"}</span>
                    </li>
                  ))}
                </ul>
                {!seesOrg(r) && <p className="mt-1 text-xs text-muted">Solo trabaja con sus busitos y ve los movimientos que registró.</p>}
              </section>
            ))}
          </div>
        </Dialog>
      )}
      {renaming !== null && (
        <FormDialog title="Nombre de la empresa" submitLabel="Guardar nombre" onClose={() => setRenaming(null)}
          onSubmit={async () => {
            const error = await api("/api/admin/organization", "PATCH", { name: renaming.trim() });
            // La cabecera lee el nombre al cargar la página
            if (!error) { toast.success("Nombre actualizado"); window.location.reload(); }
            return error;
          }}>
          <label className={field}>Nombre<input required maxLength={100} value={renaming} onChange={(e) => setRenaming(e.target.value)} className={ui.input} /></label>
        </FormDialog>
      )}
    </DashboardShell>
  );
}

function Closing({ current, onSaved }: { current: string; onSaved: () => void }) {
  const [date, setDate] = useState(current);
  const [review, setReview] = useState<"close" | "reopen" | null>(null);
  const [count, setCount] = useState<number | null>(null);

  const openReview = async () => {
    setCount(null);
    setReview("close");
    const res = await fetch(`/api/transactions?limit=1&to=${date}`).catch(() => null);
    if (res?.ok) setCount(Number(res.headers.get("X-Total-Count") ?? 0));
  };
  const save = async (value: string | null) => {
    const error = await api("/api/admin/organization", "PATCH", { closedThrough: value });
    if (!error) { toast.success(value ? "Periodo cerrado" : "Periodo reabierto"); if (!value) setDate(""); onSaved(); }
    return error;
  };

  return (
    <section className={`${ui.card} space-y-3 p-4 lg:p-5`}>
      <h2 className="text-base font-bold">Cierre de periodos</h2>
      <Note icon="lock">{current ? `Los movimientos con fecha del ${formatDay(current)} o anterior son de solo lectura.` : "No hay periodos cerrados."}</Note>
      <form onSubmit={(e) => { e.preventDefault(); void openReview(); }} className="space-y-3">
        <label className={field}>Cerrar hasta<input type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} className={ui.input} /></label>
        <button type="submit" disabled={!date || date === current} className={`${ui.btn.primary} w-full`}>Revisar cierre</button>
      </form>
      {current && <button type="button" onClick={() => setReview("reopen")} className={`${ui.btn.secondary} w-full`}>Reabrir periodos</button>}

      {review === "close" && (
        <FormDialog title="Revisar cierre" submitLabel={`Cerrar hasta el ${formatDay(date)}`} onClose={() => setReview(null)} onSubmit={() => save(date)}>
          <dl className="space-y-1 rounded-lg bg-surface-2 p-3 text-sm">
            <div className="flex justify-between gap-3"><dt>Cierre vigente</dt><dd className="font-bold">{current ? formatDay(current) : "Ninguno"}</dd></div>
            <div className="flex justify-between gap-3"><dt>Nueva fecha límite (incluida)</dt><dd className="font-bold">{formatDay(date)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Movimientos hasta esa fecha</dt><dd className="font-bold tabular-nums">{count ?? "…"}</dd></div>
          </dl>
          <p className="text-sm">Nadie podrá registrar, importar, editar, adjuntar facturas, revisar, anular, restaurar ni cobrar con fecha del {formatDay(date)} o anterior. Desde el día siguiente se sigue trabajando igual.</p>
          {current && date < current && <p className="rounded-lg bg-warning-50 p-3 text-sm text-warning">La nueva fecha es anterior a la vigente: se volverá a abrir lo que está después del {formatDay(date)}.</p>}
        </FormDialog>
      )}
      {review === "reopen" && (
        <FormDialog title="Reabrir periodos" submitLabel="Reabrir" danger onClose={() => setReview(null)} onSubmit={() => save(null)}>
          <p className="text-sm">Se quitará el cierre del {formatDay(current)}. Todos los movimientos volverán a poder cambiarse según el permiso de cada rol.</p>
        </FormDialog>
      )}
    </section>
  );
}

function NewUser({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "USER" as Role });
  return (
    <FormDialog side title="Agregar usuario" submitLabel="Crear usuario" onClose={onClose}
      onSubmit={async () => {
        const error = await api("/api/admin/users", "POST", form);
        if (!error) { toast.success("Usuario creado"); onSaved(); }
        return error;
      }}>
      <label className={field}>Nombre<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="off" className={ui.input} /></label>
      <label className={field}>Correo<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="off" className={ui.input} /></label>
      <PasswordField label="Contraseña temporal" value={form.password} onChange={(password) => setForm((f) => ({ ...f, password }))} autoComplete="new-password" />
      <p className="text-xs text-muted">Mínimo 8 caracteres, con letras y números.</p>
      <label className={field}>Rol<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} className={ui.select}>{roleOptions}</select></label>
    </FormDialog>
  );
}

type BusitoRow = Unit & { userId: number; status: string } & Record<string, unknown>;

function ManageUser({ user, onClose, onSaved }: { user: OrgUser; onClose: () => void; onSaved: () => void }) {
  const [view, setView] = useState<"main" | "password" | "leave">("main");
  const [role, setRole] = useState(user.role);
  const [unit, setUnit] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const busitos = useResource<BusitoRow[]>("/api/busitos");

  const run = async (action: () => Promise<string | null>, message: string) => {
    setBusy(true);
    try {
      const error = await action();
      if (error) toast.error(error); else { toast.success(message); onSaved(); busitos.reload(); setUnit(""); }
    } catch {
      toast.error("No hubo conexión. Inténtalo otra vez.");
    } finally {
      setBusy(false);
    }
  };
  // La API de busitos guarda la ficha completa, así que se envía tal como está
  const assign = () => {
    const busito = busitos.data?.find((b) => String(b.id) === unit);
    if (busito) void run(() => api(`/api/busitos/${busito.id}`, "PUT", { ...busito, userId: user.id }), "Busito asignado");
  };
  const others = busitos.data?.filter((b) => b.userId !== user.id) ?? [];

  if (view === "password") return (
    <FormDialog title="Nueva contraseña" subtitle={user.name} submitLabel="Guardar contraseña" onClose={() => setView("main")}
      onSubmit={async () => {
        const error = await api(`/api/admin/users/${user.id}`, "PATCH", { password });
        if (!error) { toast.success("Contraseña restablecida"); setPassword(""); }
        return error;
      }}>
      <PasswordField label="Contraseña temporal" value={password} onChange={setPassword} autoComplete="new-password" />
      <p className="text-xs text-muted">Mínimo 8 caracteres, con letras y números.</p>
    </FormDialog>
  );
  if (view === "leave") return (
    <FormDialog title="Dar de baja" subtitle={user.name} submitLabel="Dar de baja" danger onClose={() => setView("main")}
      onSubmit={async () => {
        const error = await api(`/api/admin/users/${user.id}`, "DELETE");
        if (!error) { toast.success("Usuario dado de baja"); onSaved(); onClose(); }
        return error;
      }}>
      <p className="text-sm">Ya no podrá entrar. Sus movimientos e historial se conservan.</p>
    </FormDialog>
  );

  return (
    <Dialog side title={user.name} subtitle={`${user.email} · desde ${formatDay(user.createdAt)} · ${user._count.transactions} movimientos`} onClose={onClose}>
      <div className="space-y-5">
        <div className="space-y-2">
          <label className={field}>Rol<select value={role} onChange={(e) => setRole(e.target.value as Role)} className={ui.select}>{roleOptions}</select></label>
          <button type="button" disabled={busy || role === user.role} onClick={() => void run(() => api(`/api/admin/users/${user.id}`, "PATCH", { role }), "Rol actualizado")} className={ui.btn.primary}>Guardar rol</button>
        </div>
        <div className="space-y-2 border-t border-border pt-4">
          <h3 className="text-sm font-bold">Unidades</h3>
          {seesOrg(user.role) && <p className="text-sm text-muted">Con este rol ve todas las unidades.</p>}
          {user.busitos.length > 0 ? (
            <ul className="text-sm">
              {user.busitos.map((b) => <li key={b.id}><Link href={`/busitos?id=${b.id}`} className="flex min-h-11 items-center gap-2 font-bold text-brand"><Icon name="bus" />{b.name}</Link></li>)}
            </ul>
          ) : <p className="text-sm text-muted">No es responsable de ningún busito.</p>}
          {others.length > 0 && (
            <div className="flex items-end gap-2">
              <label className={`${field} min-w-0 flex-1`}>Hacer responsable de
                <select value={unit} onChange={(e) => setUnit(e.target.value)} className={ui.select}>
                  <option value="">Elige un busito</option>
                  {others.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
              <button type="button" disabled={busy || !unit} onClick={assign} className={ui.btn.secondary}>Asignar</button>
            </div>
          )}
          <p className="text-xs text-muted">Cada busito tiene un solo responsable. Para quitarlo, asígnalo a otra persona.</p>
        </div>
        <div className="grid gap-2 border-t border-border pt-4">
          <button type="button" onClick={() => setView("password")} className={ui.btn.secondary}>Cambiar su contraseña</button>
          <button type="button" onClick={() => setView("leave")} className={ui.btn.danger}>Dar de baja</button>
        </div>
      </div>
    </Dialog>
  );
}
