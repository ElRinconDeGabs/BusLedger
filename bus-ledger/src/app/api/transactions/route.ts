import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { getUserContext } from "@/lib/server/getAuth";
import { normalizeType, parseAmount, parseId } from "@/lib/server/validation";
import { isValidCategory } from "@/lib/categories";
import { canReview, seesOrg } from "@/lib/roles";
import { cleanText } from "@/lib/server/transactions";
import { closedError } from "@/lib/server/period";

const MAX_LIMIT = 500;

export async function GET(req: NextRequest) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  try {
    const url = new URL(req.url);
    const limitParam = url.searchParams.get("limit");
    const pageParam = url.searchParams.get("page");
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    const typeParam = url.searchParams.get("type");
    const busitoParam = url.searchParams.get("busitoId");
    const search = url.searchParams.get("search")?.trim();

    const rawLimit = limitParam ? Number(limitParam) : null;
    const limit =
      rawLimit && Number.isInteger(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, MAX_LIMIT)
        : undefined;
    const page = parseId(pageParam) ?? 1;

    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (fromParam) {
      const d = new Date(fromParam);
      if (!isNaN(d.getTime())) dateFilter.gte = d;
    }
    if (toParam) {
      const d = new Date(toParam);
      if (!isNaN(d.getTime())) {
        d.setUTCHours(23, 59, 59, 999);
        dateFilter.lte = d;
      }
    }

    const orgFilter =
      seesOrg(ctx.role)
        ? { organizationId: ctx.organizationId }
        : { userId: ctx.userId };

    const typeFilter = typeParam ? normalizeType(typeParam) : null;
    const busitoId = busitoParam ? parseId(busitoParam) : null;
    const reviewParam = url.searchParams.get("review");
    // "none" filtra los movimientos sin categoría
    const category = url.searchParams.get("category");

    const where = {
      ...orgFilter,
      ...(Object.keys(dateFilter).length > 0 ? { date: dateFilter } : {}),
      ...(typeFilter ? { type: typeFilter } : {}),
      ...(busitoId ? { busitoId } : {}),
      ...(busitoParam === "none" ? { busitoId: null } : {}),
      ...(category ? { category: category === "none" ? null : category } : {}),
      ...(reviewParam && ["PENDIENTE", "REVISADO", "OBSERVADO"].includes(reviewParam) ? { review: reviewParam, voidedAt: null } : {}),
      // Gastos vigentes que todavía no tienen factura
      ...(url.searchParams.get("sinFactura") ? { type: "GASTO" as const, voidedAt: null, attachments: { none: {} } } : {}),
      ...(url.searchParams.get("voided") ? { voidedAt: { not: null } } : {}),
      ...(search ? { OR: [{ description: { contains: search, mode: "insensitive" as const } }, { vendor: { contains: search, mode: "insensitive" as const } }] } : {}),
    };

    const [transactions, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: [{ date: "desc" }, { id: "desc" }],
        ...(limit ? { take: limit, skip: (page - 1) * limit } : {}),
        include: {
          busito: { select: { id: true, name: true } },
          user: { select: { name: true } },
          attachments: { select: { id: true }, take: 1 },
        },
      }),
      prisma.transaction.count({ where }),
    ]);

    return NextResponse.json(
      transactions.map(({ attachments, user, ...t }) => ({ ...t, amount: Number(t.amount), createdBy: user.name, hasAttachment: attachments.length > 0 })),
      { headers: { "X-Total-Count": String(total) } }
    );
  } catch (error) {
    console.error("Error fetching transactions:", error);
    return NextResponse.json({ error: "Error al obtener transacciones" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  try {
    const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const { amount, description, type: rawType, busitoId: rawBusitoId, category, date: rawDate } = body;

    if (!amount || !description || !rawType) {
      return NextResponse.json({ error: "Datos incompletos: amount, description y type son requeridos" }, { status: 400 });
    }

    const parsedAmount = parseAmount(amount);
    if (parsedAmount === null) {
      return NextResponse.json({ error: "El monto debe ser un número mayor a cero" }, { status: 400 });
    }

    if (String(description).trim().length < 2) {
      return NextResponse.json({ error: "La descripción debe tener al menos 2 caracteres" }, { status: 400 });
    }

    const type = normalizeType(String(rawType));
    if (!type) {
      return NextResponse.json({ error: "Tipo debe ser 'INGRESO' o 'GASTO'" }, { status: 400 });
    }

    if (category && !isValidCategory(type, String(category))) {
      return NextResponse.json({ error: "Categoría inválida" }, { status: 400 });
    }

    const date = rawDate ? new Date(String(rawDate)) : new Date();
    if (isNaN(date.getTime())) {
      return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
    }

    // Solo quien ve toda la organización puede registrar sin busito
    const busitoId = rawBusitoId ? parseId(rawBusitoId) : null;
    const busito = busitoId
      ? await prisma.busito.findFirst({
          where: {
            id: busitoId,
            deletedAt: null,
            ...(seesOrg(ctx.role) ? { organizationId: ctx.organizationId } : { userId: ctx.userId }),
          },
          select: { id: true },
        })
      : null;
    if (rawBusitoId ? !busito : !seesOrg(ctx.role)) {
      return NextResponse.json({ error: "Busito no válido o sin acceso" }, { status: 400 });
    }

    const closed = await closedError(ctx.organizationId, date);
    if (closed) return closed;

    const transaction = await prisma.transaction.create({
      data: {
        amount: parsedAmount,
        description: String(description).trim(),
        type,
        category: category ? String(category) : null,
        date,
        userId: ctx.userId,
        busitoId: busito?.id ?? null,
        organizationId: ctx.organizationId,
        vendor: cleanText(body.vendor),
        invoiceNumber: cleanText(body.invoiceNumber),
        deductible: canReview(ctx.role) ? body.deductible !== false : true,
      },
      include: { busito: { select: { id: true, name: true } } },
    });

    return NextResponse.json({ ...transaction, amount: Number(transaction.amount) }, { status: 201 });
  } catch (error) {
    console.error("Error creating transaction:", error);
    return NextResponse.json({ error: "Error al crear transacción" }, { status: 500 });
  }
}
