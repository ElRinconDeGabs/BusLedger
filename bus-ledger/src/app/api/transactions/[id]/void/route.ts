import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserContext } from "@/lib/server/getAuth";
import { parseId } from "@/lib/server/validation";
import { findTx, userName } from "@/lib/server/transactions";
import { closedError } from "@/lib/server/period";
import { canVoid } from "@/lib/roles";
import { balanceError } from "@/lib/server/billing";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!canVoid(ctx.role)) return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });

  try {
    const id = parseId((await params).id);
    const { reason, restore } = ((await req.json().catch(() => null)) ?? {}) as { reason?: unknown; restore?: unknown };
    const text = String(reason ?? "").trim();
    if (restore !== true && (text.length < 3 || text.length > 200)) {
      return NextResponse.json({ error: "Escribe el motivo de la anulación (3 a 200 caracteres)" }, { status: 400 });
    }

    const tx = id ? await findTx(id, ctx) : null;
    if (!tx) return NextResponse.json({ error: "Transacción no encontrada" }, { status: 404 });
    if (restore !== true && tx.voidedAt) return NextResponse.json({ error: "Ya está anulada" }, { status: 400 });
    if (restore === true && !tx.voidedAt) return NextResponse.json({ error: "No está anulada" }, { status: 400 });

    const closed = await closedError(ctx.organizationId, tx.date);
    if (closed) return closed;

    // Restaurar un pago no puede exceder lo que se debe
    if (restore === true && tx.chargeId) {
      const over = await balanceError(tx.chargeId, Number(tx.amount), tx.id);
      if (over) return over;
    }

    const log = { transactionId: tx.id, userName: await userName(ctx.userId), action: restore === true ? "Restauró" : "Anuló", detail: restore === true ? "" : text };
    await prisma.$transaction([prisma.transaction.update({
      where: { id: tx.id },
      data: restore === true
        ? { voidedAt: null, voidReason: null, voidedById: null }
        : { voidedAt: new Date(), voidReason: text, voidedById: ctx.userId },
    }), prisma.transactionLog.create({ data: log })]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error voiding transaction:", error);
    return NextResponse.json({ error: "Error al anular" }, { status: 500 });
  }
}
