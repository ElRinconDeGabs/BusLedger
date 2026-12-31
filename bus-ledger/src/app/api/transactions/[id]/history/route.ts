import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserContext } from "@/lib/server/getAuth";
import { parseId } from "@/lib/server/validation";
import { findTx } from "@/lib/server/transactions";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const id = parseId((await params).id);
  const tx = id ? await findTx(id, ctx) : null;
  if (!tx) return NextResponse.json({ error: "Transacción no encontrada" }, { status: 404 });

  return NextResponse.json(await prisma.transactionLog.findMany({ where: { transactionId: tx.id }, orderBy: { id: "desc" } }));
}
