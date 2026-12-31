import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";

export const cents = (v: unknown) => Math.round(Number(v) * 100);

// Saldo de un cobro en centavos; exceptTx excluye el pago que se está cambiando
export async function chargeBalance(db: Prisma.TransactionClient, chargeId: number, exceptTx?: number) {
  const charge = await db.charge.findUniqueOrThrow({
    where: { id: chargeId },
    select: { amount: true, voidedAt: true, payments: { where: { voidedAt: null }, select: { id: true, amount: true } } },
  });
  if (charge.voidedAt) return 0;
  return cents(charge.amount) - charge.payments.filter((p) => p.id !== exceptTx).reduce((s, p) => s + cents(p.amount), 0);
}

export async function balanceError(chargeId: number, amount: number, exceptTx?: number) {
  const balance = await chargeBalance(prisma, chargeId, exceptTx);
  if (cents(amount) <= balance) return null;
  return NextResponse.json({ error: `El pago supera el saldo del cobro (${(balance / 100).toFixed(2)})` }, { status: 400 });
}
