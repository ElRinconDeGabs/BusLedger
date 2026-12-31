import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { requireAdmin } from "@/lib/server/getAuth";
import { EMAIL_RE, validatePassword } from "@/lib/server/validation";
import { isRole } from "@/lib/roles";

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  busitos: { where: { deletedAt: null }, select: { id: true, name: true } },
  _count: { select: { busitos: { where: { deletedAt: null } }, transactions: true } },
} as const;

export async function GET(req: NextRequest) {
  const { error, ctx } = await requireAdmin(req);
  if (error) return error;

  try {
    const users = await prisma.user.findMany({
      where: { organizationId: ctx.organizationId, deletedAt: null },
      select: USER_SELECT,
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json(users);
  } catch (error) {
    console.error("Error listing users:", error);
    return NextResponse.json({ error: "Error al obtener usuarios" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { error, ctx } = await requireAdmin(req);
  if (error) return error;

  try {
    const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const { email, password, role } = body;
    const name = String(body.name ?? "").trim();

    if (!name || !email || !password) {
      return NextResponse.json({ error: "Nombre, correo y contraseña son requeridos" }, { status: 400 });
    }
    if (name.length < 2 || name.length > 100) {
      return NextResponse.json({ error: "El nombre debe tener entre 2 y 100 caracteres" }, { status: 400 });
    }

    const emailStr = String(email).toLowerCase().trim();
    if (!EMAIL_RE.test(emailStr)) {
      return NextResponse.json({ error: "Correo electrónico inválido" }, { status: 400 });
    }

    const pwError = validatePassword(String(password));
    if (pwError) return NextResponse.json({ error: pwError }, { status: 400 });

    const existing = await prisma.user.findUnique({ where: { email: emailStr } });
    const reactivate = existing?.deletedAt && existing.organizationId === ctx.organizationId;
    if (existing && !reactivate) {
      return NextResponse.json({ error: "Ya existe un usuario con ese correo" }, { status: 400 });
    }

    const data = {
      name,
      password: await bcrypt.hash(String(password), 10),
      role: isRole(role) ? role : ("USER" as const),
    };

    // Un usuario dado de baja en esta organización se reactiva con su historial
    const user = existing
      ? await prisma.user.update({ where: { id: existing.id }, data: { ...data, deletedAt: null }, select: USER_SELECT })
      : await prisma.user.create({ data: { ...data, email: emailStr, organizationId: ctx.organizationId }, select: USER_SELECT });

    return NextResponse.json(user, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      return NextResponse.json({ error: "Ya existe un usuario con ese correo" }, { status: 400 });
    }
    console.error("Error creating user:", error);
    return NextResponse.json({ error: "Error al crear usuario" }, { status: 500 });
  }
}
