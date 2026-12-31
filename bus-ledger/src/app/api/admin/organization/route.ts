import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/server/getAuth";

export async function PATCH(req: NextRequest) {
  const { error, ctx } = await requireAdmin(req);
  if (error) return error;

  try {
    const { name } = ((await req.json().catch(() => null)) ?? {}) as { name?: unknown };

    if (!String(name ?? "").trim()) {
      return NextResponse.json({ error: "El nombre es requerido" }, { status: 400 });
    }

    const org = await prisma.organization.update({
      where: { id: ctx.organizationId },
      data: { name: String(name).trim() },
      select: { id: true, name: true },
    });

    return NextResponse.json(org);
  } catch (error) {
    console.error("Error updating org:", error);
    return NextResponse.json({ error: "Error al actualizar organización" }, { status: 500 });
  }
}
