import Icon, { type IconName } from "@/components/icon";
import { CATS, type TxType } from "@/lib/categories";

export type Tx = {
  id: number; amount: number; description: string; type: TxType; category?: string | null; date: string;
  busito?: { id: number; name: string } | null; createdBy: string; hasAttachment: boolean;
  voidedAt: string | null; voidReason: string | null; review: string; reviewNote: string | null;
  vendor: string | null; invoiceNumber: string | null; deductible: boolean;
};

const CATEGORY_ICON: Record<string, IconName> = {
  combustible: "fuel", mantenimiento: "wrench", repuesto: "wrench", salario: "user", mensualidad: "school",
  charter: "building", viaje_especial: "route",
};

export const categoryLabel = (tx: { type: TxType; category?: string | null }) =>
  CATS[tx.type].find((c) => c.value === tx.category)?.label ?? "Sin categoría";

export function CategoryMark({ tx }: { tx: Tx }) {
  return (
    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${tx.type === "INGRESO" ? "bg-success-50 text-success" : "bg-surface-2 text-muted"}`}>
      <Icon name={CATEGORY_ICON[tx.category ?? ""] ?? "tag"} />
    </span>
  );
}

export function Amount({ tx, money, className = "" }: { tx: Tx; money: (n: number) => string; className?: string }) {
  const color = tx.voidedAt ? "text-faint line-through" : tx.type === "INGRESO" ? "text-success" : "text-ink";
  return <span className={`whitespace-nowrap font-bold tabular-nums ${color} ${className}`}>{tx.type === "INGRESO" ? "+" : "−"}{money(tx.amount)}</span>;
}

export function Status({ tx }: { tx: Tx }) {
  const [label, icon, style]: [string, IconName, string] = tx.voidedAt ? ["Anulado", "alert", "bg-danger-50 text-danger"]
    : tx.review === "OBSERVADO" ? ["Observado", "alert", "bg-danger-50 text-danger"]
    : tx.review === "REVISADO" ? ["Revisado", "check", "bg-success-50 text-success"]
    : ["Pendiente", "clock", "bg-pending-50 text-pending"];
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold ${style}`}>
      <Icon name={icon} className="h-3.5 w-3.5" />{label}
    </span>
  );
}
