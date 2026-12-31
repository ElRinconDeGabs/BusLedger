import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserContext } from "@/lib/server/getAuth";
import { resolveOwner, parseBusitoNumbers } from "@/lib/server/busitos";
import { parseId } from "@/lib/server/validation";
import { canEditBusitos, seesOrg, type Role } from "@/lib/roles";

const VALID_STATUS = new Set(["ACTIVO", "INACTIVO", "EN_MANTENIMIENTO"]);

function buildWhere(raw: string, ctx: { role: string; userId: number; organizationId: number }) {
  const id = parseId(raw) ?? 0;
  return seesOrg(ctx.role as Role)
    ? { id, deletedAt: null, organizationId: ctx.organizationId }
    : { id, deletedAt: null, userId: ctx.userId };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  try {
    const { id } = await params;
    const busito = await prisma.busito.findFirst({
      where: buildWhere(id, ctx),
      include: {
        transactions: {
          where: { voidedAt: null },
          orderBy: { date: "desc" },
          take: 50,
        },
      },
    });

    if (!busito) return NextResponse.json({ error: "Busito no encontrado" }, { status: 404 });
    return NextResponse.json({ ...busito, transactions: busito.transactions.map((t) => ({ ...t, amount: Number(t.amount) })) });
  } catch (error) {
    console.error("Error getting busito:", error);
    return NextResponse.json({ error: "Error al obtener busito" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!canEditBusitos(ctx.role)) return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });

  try {
    const { id } = await params;
    const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

    const exists = await prisma.busito.findFirst({ where: buildWhere(id, ctx), select: { id: true } });
    if (!exists) return NextResponse.json({ error: "Busito no encontrado" }, { status: 404 });

    if (!body.name || String(body.name).trim().length < 1) {
      return NextResponse.json({ error: "El nombre es requerido" }, { status: 400 });
    }

    const rawStatus = body.status ? String(body.status).toUpperCase() : undefined;
    if (rawStatus && !VALID_STATUS.has(rawStatus)) {
      return NextResponse.json({ error: "Estado inválido" }, { status: 400 });
    }

    const numbers = parseBusitoNumbers(body.capacity, body.year);
    if (!numbers) return NextResponse.json({ error: "Año o capacidad inválidos" }, { status: 400 });

    // Solo un admin puede cambiar el responsable
    let userId: number | null = null;
    if (body.userId !== undefined && ctx.role === "ADMIN") {
      userId = await resolveOwner(body.userId, ctx);
      if (!userId) return NextResponse.json({ error: "Responsable no válido" }, { status: 400 });
    }

    const busito = await prisma.busito.update({
      where: { id: exists.id },
      data: {
        name: String(body.name).trim(),
        description: body.description ? String(body.description).trim() : null,
        plateNumber: body.plateNumber ? String(body.plateNumber).trim() : null,
        capacity: numbers.capacity,
        model: body.model ? String(body.model).trim() : null,
        year: numbers.year,
        ...(userId ? { userId } : {}),
        ...(rawStatus ? { status: rawStatus as "ACTIVO" | "INACTIVO" | "EN_MANTENIMIENTO" } : {}),
      },
    });

    return NextResponse.json(busito);
  } catch (error) {
    console.error("Error updating busito:", error);
    return NextResponse.json({ error: "Error al actualizar busito" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!canEditBusitos(ctx.role)) return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });

  try {
    const { id } = await params;
    const exists = await prisma.busito.findFirst({ where: buildWhere(id, ctx), select: { id: true } });
    if (!exists) return NextResponse.json({ error: "Busito no encontrado" }, { status: 404 });

    // Baja lógica: el historial de dinero se conserva
    await prisma.busito.update({ where: { id: exists.id }, data: { deletedAt: new Date() } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting busito:", error);
    return NextResponse.json({ error: "Error al eliminar busito" }, { status: 500 });
  }
}
