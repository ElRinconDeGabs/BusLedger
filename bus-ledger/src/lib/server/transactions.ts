import { prisma } from "@/lib/prisma";
import type { TokenPayload } from "@/lib/server/getAuth";
import { seesOrg } from "@/lib/roles";

// Devuelve la transacción solo si quien pregunta puede verla
export async function findTx(id: number, ctx: TokenPayload) {
  return prisma.transaction.findFirst({
    where: seesOrg(ctx.role) ? { id, organizationId: ctx.organizationId } : { id, userId: ctx.userId },
    select: { id: true, type: true, category: true, date: true, voidedAt: true, amount: true, description: true, busitoId: true, vendor: true, invoiceNumber: true, deductible: true, chargeId: true, review: true },
  });
}

const FIELDS = { amount: "monto", date: "fecha", type: "tipo", category: "categoría", description: "descripción", busitoId: "busito (id)", vendor: "proveedor", invoiceNumber: "factura", deductible: "deducible", review: "revisión", reviewNote: "observación" } as const;

const show = (v: unknown) =>
  v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "boolean" ? (v ? "sí" : "no") : v === null || v === "" ? "—" : String(v);

// Texto de lo que cambió, con el valor anterior y el nuevo
export function describeChanges(before: Record<string, unknown>, after: Record<string, unknown>) {
  return Object.entries(FIELDS)
    .filter(([key]) => key in after && show(before[key]) !== show(after[key]))
    .map(([key, label]) => `${label}: ${show(before[key])} → ${show(after[key])}`)
    .join("; ");
}

export async function userName(id: number) {
  return (await prisma.user.findUnique({ where: { id }, select: { name: true } }))?.name ?? `#${id}`;
}

export const cleanText = (v: unknown) => String(v ?? "").trim().slice(0, 100) || null;
