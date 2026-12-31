import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserContext, type TokenPayload } from "@/lib/server/getAuth";
import { canBill, canReview } from "@/lib/roles";
import { parseAmount, parseId } from "@/lib/server/validation";
import { chargeBalance, cents } from "@/lib/server/billing";
import { closedError } from "@/lib/server/period";
import { chargeDay } from "@/lib/dates";
import { cleanText, userName } from "@/lib/server/transactions";

const KINDS = ["ESCUELA", "EMPRESA", "VIAJE"];
const CATEGORY: Record<string, string> = { ESCUELA: "mensualidad", EMPRESA: "charter", VIAJE: "viaje_especial" };
const SERIALIZABLE = { isolationLevel: "Serializable" } as const;

class Rejected extends Error {}
const reject = (message: string): never => { throw new Rejected(message); };

export async function GET(req: NextRequest) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!canBill(ctx.role)) return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });

  const services = await prisma.service.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: [{ active: "desc" }, { name: "asc" }],
    include: {
      busito: { select: { name: true, deletedAt: true } },
      passengers: { orderBy: [{ active: "desc" }, { name: "asc" }] },
      charges: {
        orderBy: [{ period: "desc" }, { id: "asc" }],
        include: { passenger: { select: { name: true } }, payments: { where: { voidedAt: null }, select: { amount: true, date: true } } },
      },
    },
  });

  return NextResponse.json(services.map((s) => {
    const charges = s.charges.map(({ payments, passenger, ...c }) => {
      const paid = payments.reduce((sum, p) => sum + cents(p.amount), 0);
      return { ...c, amount: Number(c.amount), passengerName: passenger?.name ?? null, paid: paid / 100, balance: c.voidedAt ? 0 : (cents(c.amount) - paid) / 100 };
    });
    const busitoName = s.busito && !s.busito.deletedAt ? s.busito.name : null;
    const last = s.charges.flatMap((c) => c.payments.map((p) => ({ date: p.date, amount: Number(p.amount), period: c.period }))).sort((a, b) => b.date.getTime() - a.date.getTime())[0] ?? null;
    return { ...s, lastPayment: last, busito: undefined, busitoName, busitoId: busitoName ? s.busitoId : null, amount: Number(s.amount), charges, balance: charges.reduce((sum, c) => sum + cents(c.balance), 0) / 100 };
  }));
}

// Un solo punto de entrada; "action" dice qué hacer
export async function POST(req: NextRequest) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!canBill(ctx.role)) return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });

  try {
    const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return await handle(body, ctx);
  } catch (error) {
    if (error instanceof Rejected) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Error in billing:", error);
    return NextResponse.json({ error: "Error al guardar. Intenta de nuevo." }, { status: 500 });
  }
}

async function handle(body: Record<string, unknown>, ctx: TokenPayload) {
  const done = (data: unknown = { ok: true }) => NextResponse.json(data);
  const action = String(body.action);

  // Configurar escuelas y empresas es cosa del admin
  if (action === "saveService") {
    if (ctx.role !== "ADMIN") return NextResponse.json({ error: "Solo un admin configura servicios" }, { status: 403 });
    const name = cleanText(body.name) ?? reject("El nombre es requerido");
    const kind = KINDS.includes(String(body.kind)) ? String(body.kind) : reject("Tipo inválido");
    const payer = body.payer === "PASAJERO" ? "PASAJERO" : "CLIENTE";
    // Si paga cada pasajero, el monto es siempre por persona
    const calc = payer === "PASAJERO" || body.calc === "POR_PASAJERO" ? "POR_PASAJERO" : "FIJO";
    const busitoId = body.busitoId ? parseId(body.busitoId) ?? reject("Busito inválido") : null;
    if (busitoId && !(await prisma.busito.findFirst({ where: { id: busitoId, organizationId: ctx.organizationId, deletedAt: null } }))) reject("Busito no encontrado");
    const data = {
      name, kind, payer, calc, busitoId,
      frequency: body.frequency === "UNICA" ? "UNICA" : "MENSUAL",
      amount: parseAmount(body.amount) ?? reject("El monto debe ser mayor a cero"),
      active: body.active !== false,
    };
    if (body.id === undefined) return done(await prisma.service.create({ data: { ...data, organizationId: ctx.organizationId } }));
    const id = parseId(body.id);
    const { count } = await prisma.service.updateMany({ where: { id: id ?? 0, organizationId: ctx.organizationId }, data });
    if (!count) reject("Servicio no encontrado");
    return done();
  }

  if (action === "pay" || action === "voidCharge") {
    const chargeId = parseId(body.chargeId) ?? reject("Cobro inválido");
    const charge = (await prisma.charge.findFirst({
      where: { id: chargeId, service: { organizationId: ctx.organizationId } },
      include: { service: true, passenger: true },
    })) ?? reject("Cobro no encontrado");

    if (action === "voidCharge") {
      if (!canReview(ctx.role)) return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
      const reason = cleanText(body.reason) ?? reject("Escribe el motivo");
      const closed = await closedError(ctx.organizationId, new Date(chargeDay(charge.period, charge.createdAt)));
      if (closed) return closed;
      await prisma.$transaction(async (db) => {
        if (await db.transaction.count({ where: { chargeId, voidedAt: null } })) reject("Anula primero sus pagos");
        await db.charge.update({ where: { id: chargeId }, data: { voidedAt: new Date(), voidReason: reason } });
      }, SERIALIZABLE);
      return done();
    }

    // Los pagos se admiten aunque el servicio esté inactivo, hasta cubrir la deuda
    const amount = parseAmount(body.amount) ?? reject("El monto debe ser mayor a cero");
    const date = body.date ? new Date(String(body.date)) : new Date();
    if (isNaN(date.getTime())) reject("Fecha inválida");
    const closed = await closedError(ctx.organizationId, date);
    if (closed) return closed;
    const author = await userName(ctx.userId);

    await prisma.$transaction(async (db) => {
      const balance = await chargeBalance(db, chargeId);
      if (cents(amount) > balance) reject(`El pago supera el saldo del cobro (${(balance / 100).toFixed(2)})`);
      const who = charge.passenger ? `${charge.passenger.name} · ${charge.service.name}` : charge.service.name;
      const tx = await db.transaction.create({
        data: {
          amount, date, type: "INGRESO", category: CATEGORY[charge.service.kind],
          description: `Pago ${charge.period} · ${who}`.slice(0, 200),
          userId: ctx.userId, organizationId: ctx.organizationId, chargeId,
        },
      });
      await db.transactionLog.create({ data: { transactionId: tx.id, userName: author, action: "Registró pago", detail: who } });
    }, SERIALIZABLE);
    return done();
  }

  const serviceId = parseId(body.serviceId) ?? reject("Servicio inválido");
  const service = (await prisma.service.findFirst({
    where: { id: serviceId, organizationId: ctx.organizationId },
    include: { passengers: { where: { active: true }, orderBy: { name: "asc" } } },
  })) ?? reject("Servicio no encontrado");

  if (action === "setPassenger") {
    const id = parseId(body.passengerId) ?? reject("Pasajero inválido");
    const active = body.active === true;
    if (active && !service.active) reject("El servicio está inactivo");
    await prisma.passenger.updateMany({ where: { id, serviceId }, data: { active } });
    return done();
  }

  if (!service.active) reject("El servicio está inactivo: no admite pasajeros ni cobros nuevos");

  if (action === "addPassenger") {
    const name = cleanText(body.name) ?? reject("El nombre es requerido");
    await prisma.passenger.create({ data: { serviceId, name, grade: cleanText(body.grade), contact: cleanText(body.contact) } });
    return done();
  }

  if (action !== "preview" && action !== "generate") reject("Acción inválida");

  const period = service.frequency === "UNICA" ? "UNICO"
    : /^\d{4}-(0[1-9]|1[0-2])$/.test(String(body.period)) ? String(body.period) : reject("Elige el mes");

  const closed = await closedError(ctx.organizationId, new Date(chargeDay(period, new Date())));
  if (closed) return closed;

  const count = service.passengers.length;
  if (service.calc === "POR_PASAJERO" && !count) reject("No hay pasajeros activos");
  const rate = cents(service.amount);
  const proposed = service.payer === "PASAJERO"
    ? service.passengers.map((p) => ({ passengerId: p.id as number | null, name: p.name, amount: rate / 100, detail: "Cuota por pasajero" }))
    : [{
        passengerId: null as number | null,
        name: service.name,
        amount: (service.calc === "POR_PASAJERO" ? rate * count : rate) / 100,
        detail: service.calc === "POR_PASAJERO" ? `${count} pasajeros × ${(rate / 100).toFixed(2)}` : "Monto fijo",
      }];

  const saved = await prisma.$transaction(async (db) => {
    const existing = await db.charge.findMany({ where: { serviceId, period, voidedAt: null }, select: { passengerId: true } });
    const taken = new Set(existing.map((c) => c.passengerId));
    const pending = proposed.filter((c) => !taken.has(c.passengerId));
    if (action === "preview") return pending;
    if (!pending.length) reject("Ese periodo ya está cobrado");

    // Antes de generar se puede ajustar o excluir (monto 0) cada línea
    const overrides = (body.amounts ?? {}) as Record<string, unknown>;
    const rows = pending.flatMap((c) => {
      const raw = overrides[String(c.passengerId ?? 0)];
      if (raw !== undefined && Number(raw) === 0) return [];
      const amount = raw === undefined ? c.amount : parseAmount(raw) ?? reject(`Monto inválido para ${c.name}`);
      const detail = amount === c.amount ? c.detail : `${c.detail} (ajustado)`;
      return [{ serviceId, passengerId: c.passengerId, period, amount, detail }];
    });
    await db.charge.createMany({ data: rows });
    return rows;
  }, SERIALIZABLE);

  return done(action === "preview" ? { period, lines: saved } : { created: saved.length });
}
