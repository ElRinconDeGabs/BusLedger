"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/dashboard/dashboard-shell";
import BusitoCard from "@/components/dashboard/busito-card";
import { ui } from "@/lib/ui";
import { useOwners } from "@/lib/use-owners";
import { useMe } from "@/lib/use-me";
import { canEditBusitos } from "@/lib/roles";
import * as toast from "@/lib/toast";

type BusitoStatus = "ACTIVO" | "INACTIVO" | "EN_MANTENIMIENTO";
type Busito = { id: number; name: string; description?: string; plateNumber?: string; capacity?: number; model?: string; year?: number; status: BusitoStatus; createdAt: string };

const empty = { name: "", description: "", plateNumber: "", capacity: "", model: "", year: "", status: "ACTIVO" as BusitoStatus, userId: "" };

export default function BusitosPage() {
  const [busitos, setBusitos]   = useState<Busito[]>([]);
  const [loading, setLoading]   = useState(true);
  const [creating, setCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm]         = useState(empty);
  const owners = useOwners();
  const me = useMe();
  const canEdit = !!me && canEditBusitos(me.role);

  useEffect(() => { void fetch_(); }, []);

  const fetch_ = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/busitos");
      if (res.ok) setBusitos((await res.json()) as Busito[]);
    } finally { setLoading(false); }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/busitos", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, name: form.name.trim(), capacity: form.capacity ? Number(form.capacity) : null, year: form.year ? Number(form.year) : null }),
      });
      if (res.ok) { toast.success("Busito registrado"); setForm(empty); setShowForm(false); await fetch_(); }
      else { const d = await res.json() as { error?: string }; toast.error(d.error ?? "Error"); }
    } finally { setCreating(false); }
  };

  const remove = async (id: number) => {
    if (!confirm("¿Dar de baja este busito? Sus transacciones se conservan en el historial.")) return;
    const res = await fetch(`/api/busitos/${id}`, { method: "DELETE" });
    if (res.ok) { toast.success("Dado de baja"); await fetch_(); }
    else toast.error("Error al dar de baja");
  };

  return (
    <DashboardShell title="Busitos" currentPath="/busitos">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{busitos.length} unidad{busitos.length !== 1 ? "es" : ""} registrada{busitos.length !== 1 ? "s" : ""}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void fetch_()} className={ui.btn.secondary}>Actualizar</button>
          {canEdit && (
            <button onClick={() => setShowForm((o) => !o)} className={ui.btn.primary}>
              {showForm ? "Cancelar" : "Nuevo busito"}
            </button>
          )}
        </div>
      </div>

      {/* Create form */}
      {showForm && (
        <div className={ui.card}>
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">Registrar nuevo busito</h2>
          </div>
          <form onSubmit={create} className="p-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-1">
                <label className={ui.label}>Nombre *</label>
                <input placeholder="Ej: Ruta Centro" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required className={ui.input} />
              </div>
              <div>
                <label className={ui.label}>Placa</label>
                <input placeholder="A-123456" value={form.plateNumber} onChange={(e) => setForm((f) => ({ ...f, plateNumber: e.target.value }))} className={ui.input} />
              </div>
              <div>
                <label className={ui.label}>Estado</label>
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as BusitoStatus }))} className={ui.select}>
                  <option value="ACTIVO">Activo</option>
                  <option value="INACTIVO">Inactivo</option>
                  <option value="EN_MANTENIMIENTO">En mantenimiento</option>
                </select>
              </div>
              {owners.length > 0 && (
                <div>
                  <label className={ui.label}>Responsable</label>
                  <select value={form.userId} onChange={(e) => setForm((f) => ({ ...f, userId: e.target.value }))} className={ui.select}>
                    <option value="">Yo</option>
                    {owners.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className={ui.label}>Modelo</label>
                <input placeholder="Hyundai County" value={form.model} onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))} className={ui.input} />
              </div>
              <div>
                <label className={ui.label}>Año</label>
                <input type="number" min={1980} max={2100} placeholder="2018" value={form.year} onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))} className={ui.input} />
              </div>
              <div>
                <label className={ui.label}>Capacidad (pax)</label>
                <input type="number" min={1} placeholder="30" value={form.capacity} onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))} className={ui.input} />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className={ui.label}>Descripción</label>
                <textarea placeholder="Opcional" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={2} className={ui.textarea} />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowForm(false)} className={ui.btn.secondary}>Cancelar</button>
              <button type="submit" disabled={creating} className={ui.btn.primary}>
                {creating ? "Guardando..." : "Guardar"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="py-16 text-center text-sm text-muted">Cargando busitos...</div>
      ) : busitos.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border py-16 text-center">
          <p className="text-sm text-muted mb-3">Aún no hay busitos registrados.</p>
          {canEdit && <button onClick={() => setShowForm(true)} className={ui.btn.primary}>Registrar primer busito</button>}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {busitos.map((b) => (
            <BusitoCard key={b.id} {...b} onDelete={canEdit ? remove : undefined} />
          ))}
        </div>
      )}
    </DashboardShell>
  );
}
