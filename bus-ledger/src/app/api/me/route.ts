import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AUTH_COOKIE, getUserIdFromToken } from "@/lib/server/getAuth";

export async function GET(req: NextRequest) {
  try {
    const userId = await getUserIdFromToken(req);
    if (!userId) {
      // Borra la cookie de una sesión vencida o dada de baja para poder volver a /login
      const res = NextResponse.json({ error: "No autenticado" }, { status: 401 });
      res.cookies.delete(AUTH_COOKIE);
      return res;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        organizationId: true,
        locale: true,
        currency: true,
        organization: { select: { name: true, closedThrough: true } },
      },
    });

    if (!user) return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });

    return NextResponse.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
      organizationName: user.organization.name,
      closedThrough: user.organization.closedThrough,
      locale: user.locale,
      currency: user.currency,
    });
  } catch (error) {
    console.error("Error getting profile:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
