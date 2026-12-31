import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserContext } from "@/lib/server/getAuth";
import { seesOrg } from "@/lib/roles";

export async function GET(req: NextRequest) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  try {
    const where =
      seesOrg(ctx.role)
        ? { busito: { organizationId: ctx.organizationId } }
        : { userId: ctx.userId };

    const txs = await prisma.transaction.findMany({
      where: { ...where, voidedAt: null },
      select: { amount: true, type: true, date: true },
      orderBy: { date: "asc" },
    });

    const monthlyMap = new Map<string, { month: string; ingresos: number; egresos: number; balance: number }>();
    let totalIngresos = 0;
    let totalEgresos = 0;

    for (const tx of txs) {
      const key = `${tx.date.getUTCFullYear()}-${String(tx.date.getUTCMonth() + 1).padStart(2, "0")}`;
      if (!monthlyMap.has(key)) monthlyMap.set(key, { month: key, ingresos: 0, egresos: 0, balance: 0 });

      const row = monthlyMap.get(key)!;
      // Se suma en centavos para no acumular error de punto flotante
      const cents = Math.round(Number(tx.amount) * 100);
      if (tx.type === "INGRESO") {
        row.ingresos += cents;
        totalIngresos += cents;
      } else {
        row.egresos += cents;
        totalEgresos += cents;
      }
      row.balance = row.ingresos - row.egresos;
    }

    return NextResponse.json({
      totals: { ingresos: totalIngresos / 100, egresos: totalEgresos / 100, balance: (totalIngresos - totalEgresos) / 100 },
      monthly: Array.from(monthlyMap.values(), (m) => ({ month: m.month, ingresos: m.ingresos / 100, egresos: m.egresos / 100, balance: m.balance / 100 })),
    });
  } catch (error) {
    console.error("Error dashboard summary:", error);
    return NextResponse.json({ error: "Error al obtener resumen" }, { status: 500 });
  }
}
