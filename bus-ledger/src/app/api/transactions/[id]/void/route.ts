import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/server/getAuth";
import { parseId } from "@/lib/server/validation";
import { findTx } from "@/lib/server/transactions";
import { closedError } from "@/lib/server/period";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, ctx } = await requireAdmin(req);
  if (error) return error;

  try {
    const id = parseId((await params).id);
    const { reason } = ((await req.json().catch(() => null)) ?? {}) as { reason?: unknown };
    const text = String(reason ?? "").trim();
    if (text.length < 3 || text.length > 200) {
      return NextResponse.json({ error: "Escribe el motivo de la anulación (3 a 200 caracteres)" }, { status: 400 });
    }

    const tx = id ? await findTx(id, ctx) : null;
    if (!tx) return NextResponse.json({ error: "Transacción no encontrada" }, { status: 404 });
    if (tx.voidedAt) return NextResponse.json({ error: "Ya está anulada" }, { status: 400 });

    const closed = await closedError(ctx.organizationId, tx.date);
    if (closed) return closed;

    await prisma.transaction.update({
      where: { id: tx.id },
      data: { voidedAt: new Date(), voidReason: text, voidedById: ctx.userId },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error voiding transaction:", error);
    return NextResponse.json({ error: "Error al anular" }, { status: 500 });
  }
}
