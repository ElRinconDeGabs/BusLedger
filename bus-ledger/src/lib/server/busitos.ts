import { prisma } from "@/lib/prisma";
import type { TokenPayload } from "@/lib/server/getAuth";
import { parseId } from "@/lib/server/validation";

// Un admin puede asignar el busito a cualquier usuario activo de su organización
export async function resolveOwner(raw: unknown, ctx: TokenPayload): Promise<number | null> {
  if (ctx.role !== "ADMIN" || raw === undefined || raw === null || raw === "") return ctx.userId;
  const id = parseId(raw);
  if (!id) return null;
  const user = await prisma.user.findFirst({
    where: { id, organizationId: ctx.organizationId, deletedAt: null },
    select: { id: true },
  });
  return user?.id ?? null;
}

export function parseBusitoNumbers(rawCapacity: unknown, rawYear: unknown) {
  const capacity = rawCapacity ? Number(rawCapacity) : null;
  const year = rawYear ? Number(rawYear) : null;
  if (capacity !== null && !(Number.isInteger(capacity) && capacity > 0 && capacity <= 200)) return null;
  if (year !== null && !(Number.isInteger(year) && year >= 1980 && year <= 2100)) return null;
  return { capacity, year };
}
