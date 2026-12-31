import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { getUserContext } from "@/lib/server/getAuth";
import { normalizeType, parseAmount, parseId } from "@/lib/server/validation";
import { isValidCategory, type TxType } from "@/lib/categories";
import { findTx, describeChanges, userName, cleanText } from "@/lib/server/transactions";
import { closedError } from "@/lib/server/period";
import { canReview, seesOrg } from "@/lib/roles";
import { balanceError } from "@/lib/server/billing";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  try {
    const { id } = await params;
    const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

    const txId = parseId(id);
    const tx = txId ? await findTx(txId, ctx) : null;
    if (!tx) return NextResponse.json({ error: "Transacción no encontrada" }, { status: 404 });

    if (tx.voidedAt) return NextResponse.json({ error: "Un movimiento anulado no se puede editar" }, { status: 400 });

    // Ni el movimiento actual ni su nueva fecha pueden caer en un periodo cerrado
    const closed = await closedError(ctx.organizationId, tx.date, body.date ? new Date(String(body.date)) : tx.date);
    if (closed) return closed;

    const updateData: Record<string, unknown> = {};

    if (body.description !== undefined) {
      const desc = String(body.description).trim();
      if (desc.length < 2) return NextResponse.json({ error: "La descripción debe tener al menos 2 caracteres" }, { status: 400 });
      updateData.description = desc;
    }

    if (body.amount !== undefined) {
      const amt = parseAmount(body.amount);
      if (amt === null) return NextResponse.json({ error: "El monto debe ser mayor a cero" }, { status: 400 });
      updateData.amount = amt;
    }

    if (body.type !== undefined) {
      const type = normalizeType(String(body.type));
      if (!type) return NextResponse.json({ error: "Tipo debe ser 'INGRESO' o 'GASTO'" }, { status: 400 });
      updateData.type = type;
    }

    if (body.category !== undefined) {
      const category = body.category ? String(body.category) : null;
      const type = (updateData.type ?? tx.type) as TxType;
      // Se admite conservar una categoría antigua que ya no esté en la lista
      if (category && category !== tx.category && !isValidCategory(type, category)) {
        return NextResponse.json({ error: "Categoría inválida" }, { status: 400 });
      }
      updateData.category = category;
    }

    if (body.date !== undefined) {
      const date = new Date(String(body.date));
      if (isNaN(date.getTime())) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
      updateData.date = date;
    }

    // Admin y contable pueden pasar el movimiento a otro busito de la organización
    if (body.busitoId !== undefined && seesOrg(ctx.role)) {
      const busitoId = body.busitoId ? parseId(body.busitoId) : null;
      const busito = busitoId
        ? await prisma.busito.findFirst({ where: { id: busitoId, organizationId: ctx.organizationId, deletedAt: null }, select: { id: true } })
        : null;
      if (body.busitoId && !busito) return NextResponse.json({ error: "Busito no válido" }, { status: 400 });
      updateData.busitoId = busito?.id ?? null;
    }

    if (body.vendor !== undefined) updateData.vendor = cleanText(body.vendor);
    if (body.invoiceNumber !== undefined) updateData.invoiceNumber = cleanText(body.invoiceNumber);
    // Lo fiscal lo decide quien lleva las cuentas
    if (typeof body.deductible === "boolean" && canReview(ctx.role)) updateData.deductible = body.deductible;

    // Un pago no puede dejar de ser ingreso ni pasarse de lo que se debe
    if (tx.chargeId) {
      if (updateData.type && updateData.type !== "INGRESO") {
        return NextResponse.json({ error: "Un pago de cobro solo puede ser ingreso" }, { status: 400 });
      }
      if (updateData.amount !== undefined) {
        const over = await balanceError(tx.chargeId, Number(updateData.amount), tx.id);
        if (over) return over;
      }
    }

    if (body.review !== undefined && canReview(ctx.role)) {
      if (!["PENDIENTE", "REVISADO", "OBSERVADO"].includes(String(body.review))) {
        return NextResponse.json({ error: "Estado de revisión inválido" }, { status: 400 });
      }
      updateData.review = String(body.review);
      updateData.reviewNote = cleanText(body.reviewNote);
    }

    // El cambio y su registro se guardan juntos
    const detail = describeChanges({ ...tx, amount: Number(tx.amount) }, updateData);
    const author = await userName(ctx.userId);
    // Si lo corrige alguien que no revisa, vuelve a quedar pendiente
    if (detail && !canReview(ctx.role)) Object.assign(updateData, { review: "PENDIENTE", reviewNote: null });
    const [updated] = await prisma.$transaction([
      prisma.transaction.update({
        where: { id: tx.id },
        data: updateData,
        include: { busito: { select: { id: true, name: true } } },
      }),
      ...(detail ? [prisma.transactionLog.create({ data: { transactionId: tx.id, userName: author, action: "Editó", detail } })] : []),
    ]);

    return NextResponse.json({ ...updated, amount: Number(updated.amount) });
  } catch (error) {
    console.error("Error updating transaction:", error);
    return NextResponse.json({ error: "Error al actualizar transacción" }, { status: 500 });
  }
}
