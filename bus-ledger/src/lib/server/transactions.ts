import { prisma } from "@/lib/prisma";
import type { TokenPayload } from "@/lib/server/getAuth";
import { seesOrg } from "@/lib/roles";

// Devuelve la transacción solo si quien pregunta puede verla
export async function findTx(id: number, ctx: TokenPayload) {
  return prisma.transaction.findFirst({
    where: seesOrg(ctx.role) ? { id, busito: { organizationId: ctx.organizationId } } : { id, userId: ctx.userId },
    select: { id: true, type: true, category: true, date: true, voidedAt: true },
  });
}
