"use client";

import { ReactNode, useLayoutEffect, useRef, useState } from "react";
import { ui } from "@/lib/ui";

type Props = { title: string; subtitle?: ReactNode; side?: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode };

// <dialog> nativo: atrapa el foco, cierra con Escape y devuelve el foco al origen
export default function Dialog({ title, subtitle, side, onClose, children, footer }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // Layout effect: close() debe correr con el diálogo aún en la página para devolver el foco
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget && !side) onClose(); }}
      className={`bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/35 max-sm:m-0 max-sm:h-[100dvh] max-sm:max-h-none max-sm:w-full max-sm:max-w-none ${
        side ? "my-0 ml-auto mr-0 h-[100dvh] max-h-none w-[500px] max-w-full" : "m-auto max-h-[90dvh] w-[440px] max-w-[calc(100%-2rem)] rounded-[10px]"
      }`}
    >
      <div className="flex h-full max-h-[inherit] flex-col max-sm:h-[100dvh]">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold">{title}</h2>
            {subtitle && <p className="mt-0.5 break-words text-sm text-muted">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && <div className="flex gap-2 border-t border-border px-5 py-3 pb-[max(env(safe-area-inset-bottom),12px)]">{footer}</div>}
      </div>
    </dialog>
  );
}

type FormProps = Omit<Props, "footer"> & {
  submitLabel: string;
  danger?: boolean;
  // Devuelve el mensaje de error, o null si todo salió bien
  onSubmit: () => Promise<string | null>;
};

export function FormDialog({ submitLabel, danger, onSubmit, onClose, children, ...props }: FormProps) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useRef(`f${Math.random().toString(36).slice(2)}`).current;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const message = await onSubmit();
      if (message) setError(message);
      else onClose();
    } catch {
      setError("No hubo conexión. Revisa tu internet e inténtalo otra vez.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog {...props} onClose={onClose} footer={<>
      <button type="button" onClick={onClose} className={ui.btn.secondary}>Cancelar</button>
      <button type="submit" form={id} disabled={busy} className={`${danger ? "inline-flex min-h-11 items-center justify-center rounded-lg bg-danger px-4 py-2 text-sm font-bold text-white hover:bg-danger-700 disabled:opacity-60" : ui.btn.primary} flex-1`}>
        {busy ? "Guardando…" : submitLabel}
      </button>
    </>}>
      <form id={id} onSubmit={submit} className="space-y-4">
        {children}
        <p aria-live="polite" className={error.trim() ? "rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger" : "sr-only"}>{error}</p>
      </form>
    </Dialog>
  );
}

// Llama a la API y traduce la respuesta a lo que FormDialog espera
export async function api(url: string, method: string, body?: unknown): Promise<string | null> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (res.ok) return null;
  const d = (await res.json().catch(() => ({}))) as { error?: string };
  return d.error ?? "No se pudo guardar";
}
