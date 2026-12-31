import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { requireAdmin } from "@/lib/server/getAuth";
import { parseId, validatePassword } from "@/lib/server/validation";
import { isRole } from "@/lib/roles";

// Serializable: el conteo de admins y el cambio ocurren juntos o no ocurren
const SERIALIZABLE = { isolationLevel: "Serializable" } as const;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, ctx } = await requireAdmin(req);
  if (error) return error;

  try {
    const targetId = parseId((await params).id);
    const { role, password } = ((await req.json().catch(() => null)) ?? {}) as { role?: unknown; password?: unknown };

    if (password === undefined && !isRole(role)) {
      return NextResponse.json({ error: "Rol inválido" }, { status: 400 });
    }

    const target = targetId
      ? await prisma.user.findFirst({
          where: { id: targetId, organizationId: ctx.organizationId, deletedAt: null },
          select: { id: true },
        })
      : null;
    if (!target) return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });

    const select = { id: true, name: true, email: true, role: true } as const;

    // Restablecer contraseña de otro usuario (la propia se cambia en Configuración)
    if (password !== undefined) {
      if (target.id === ctx.userId) {
        return NextResponse.json({ error: "Cambia tu contraseña desde Configuración" }, { status: 400 });
      }
      const pwError = validatePassword(String(password));
      if (pwError) return NextResponse.json({ error: pwError }, { status: 400 });
      const updated = await prisma.user.update({
        where: { id: target.id },
        data: { password: await bcrypt.hash(String(password), 10) },
        select,
      });
      return NextResponse.json(updated);
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (role !== "ADMIN") {
        const otherAdmins = await tx.user.count({
          where: { organizationId: ctx.organizationId, role: "ADMIN", deletedAt: null, id: { not: target.id } },
        });
        if (otherAdmins === 0) return null;
      }
      return tx.user.update({ where: { id: target.id }, data: { role: isRole(role) ? role : undefined }, select });
    }, SERIALIZABLE);

    if (!updated) {
      return NextResponse.json({ error: "No puedes quitar el rol de admin al único admin" }, { status: 400 });
    }
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating user:", error);
    return NextResponse.json({ error: "Error al actualizar usuario" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, ctx } = await requireAdmin(req);
  if (error) return error;

  try {
    const targetId = parseId((await params).id);

    if (targetId === ctx.userId) {
      return NextResponse.json({ error: "No puedes eliminarte a ti mismo" }, { status: 400 });
    }

    const target = targetId
      ? await prisma.user.findFirst({
          where: { id: targetId, organizationId: ctx.organizationId, deletedAt: null },
          select: { id: true, _count: { select: { busitos: { where: { deletedAt: null } } } } },
        })
      : null;
    if (!target) return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });

    if (target._count.busitos > 0) {
      return NextResponse.json(
        { error: `Este usuario tiene ${target._count.busitos} busito(s) a su cargo. Reasígnalos primero.` },
        { status: 400 }
      );
    }

    // Baja lógica: sus transacciones se conservan. El último admin no puede llegar aquí
    // porque quien borra es admin y no puede borrarse a sí mismo
    await prisma.user.update({ where: { id: target.id }, data: { deletedAt: new Date() } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting user:", error);
    return NextResponse.json({ error: "Error al eliminar usuario" }, { status: 500 });
  }
}
