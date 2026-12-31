import type { ReactNode } from "react";
import Icon, { type IconName } from "@/components/icon";
import { ui } from "@/lib/ui";

const box = "rounded-[10px] border border-border bg-surface px-5 py-10 text-center text-sm";

export function Loading({ label = "Cargando…" }: { label?: string }) {
  return <div role="status" className={`${box} text-muted`}>{label}</div>;
}

export function ErrorState({ message = "No se pudo cargar la información.", onRetry }: { message?: string; onRetry: () => void }) {
  return (
    <div role="alert" className={box}>
      <p className="flex items-center justify-center gap-2 text-danger"><Icon name="alert" />{message}</p>
      <button type="button" onClick={onRetry} className={`${ui.btn.secondary} mt-3`}>Reintentar</button>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={box}>
      <p className="font-bold">{title}</p>
      {children && <div className="mt-2 space-y-3 text-muted">{children}</div>}
    </div>
  );
}

export function NoAccess() {
  return <Empty title="No tienes permiso para ver esta sección"><p>Si la necesitas, pídela a un administrador.</p></Empty>;
}

export function Note({ icon = "info", children }: { icon?: IconName; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-surface-2 p-3 text-sm text-muted">
      <Icon name={icon} className="mt-0.5 h-[18px] w-[18px]" /><span>{children}</span>
    </p>
  );
}
