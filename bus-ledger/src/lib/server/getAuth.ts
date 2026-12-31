import { NextRequest, NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/lib/roles";

export const AUTH_COOKIE = "auth_token";

export type TokenPayload = {
  userId: number;
  organizationId: number;
  role: Role;
};

// El token solo identifica al usuario: rol, organización y baja se leen de la BD en cada request
export async function getUserContext(req: NextRequest): Promise<TokenPayload | null> {
  let userId: number;
  try {
    const token = req.cookies.get(AUTH_COOKIE)?.value;
    if (!token || !process.env.JWT_SECRET) return null;
    userId = (jwt.verify(token, process.env.JWT_SECRET) as TokenPayload).userId;
    if (!userId) return null;
  } catch {
    return null;
  }

  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    select: { role: true, organizationId: true },
  });
  return user ? { userId, organizationId: user.organizationId, role: user.role } : null;
}

// Backward-compat alias for routes that only need userId
export async function getUserIdFromToken(req: NextRequest): Promise<number | null> {
  return (await getUserContext(req))?.userId ?? null;
}

export async function requireAdmin(req: NextRequest) {
  const ctx = await getUserContext(req);
  if (!ctx) return { error: NextResponse.json({ error: "No autenticado" }, { status: 401 }), ctx: null };
  if (ctx.role !== "ADMIN") return { error: NextResponse.json({ error: "Acceso denegado" }, { status: 403 }), ctx: null };
  return { error: null, ctx };
}

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 60_000;

// Contador en la BD para que el límite valga entre reinicios e instancias
export async function checkRateLimit(req: NextRequest): Promise<NextResponse | null> {
  const ip =
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const key = `${req.nextUrl.pathname}:${ip}`;
  const now = new Date();
  const resetAt = new Date(now.getTime() + WINDOW_MS);

  const [entry] = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count"   = CASE WHEN "RateLimit"."resetAt" < ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < ${now} THEN ${resetAt} ELSE "RateLimit"."resetAt" END
    RETURNING "count"`;

  if (entry.count > MAX_ATTEMPTS) {
    return NextResponse.json({ error: "Demasiados intentos. Espera un momento." }, { status: 429 });
  }
  return null;
}
