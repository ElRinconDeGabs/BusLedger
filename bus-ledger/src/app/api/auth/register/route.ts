import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { checkRateLimit } from "@/lib/server/getAuth";
import { EMAIL_RE, validatePassword } from "@/lib/server/validation";

export async function POST(req: NextRequest) {
  // Registro público cerrado: las cuentas las crea un admin desde Administración
  if (process.env.ALLOW_REGISTRATION !== "true") {
    return NextResponse.json({ error: "El registro está cerrado. Pide tu cuenta al administrador." }, { status: 403 });
  }

  try {
    const limited = await checkRateLimit(req);
    if (limited) return limited;

    const body = await req.json() as Record<string, unknown>;
    const { name, email, password } = body;

    if (!name || !email || !password) {
      return NextResponse.json({ error: "Nombre, correo y contraseña son requeridos" }, { status: 400 });
    }

    const emailStr = String(email).toLowerCase().trim();
    if (!EMAIL_RE.test(emailStr)) {
      return NextResponse.json({ error: "Correo electrónico inválido" }, { status: 400 });
    }

    const pwError = validatePassword(String(password));
    if (pwError) return NextResponse.json({ error: pwError }, { status: 400 });

    const nameStr = String(name).trim();
    if (nameStr.length < 2) {
      return NextResponse.json({ error: "El nombre debe tener al menos 2 caracteres" }, { status: 400 });
    }

    const existingUser = await prisma.user.findUnique({ where: { email: emailStr } });
    if (existingUser) {
      return NextResponse.json({ error: "Ya existe una cuenta con ese correo" }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(String(password), 10);

    const user = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: { name: `${nameStr} - Organización` },
      });
      return tx.user.create({
        data: {
          name: nameStr,
          email: emailStr,
          password: hashedPassword,
          organizationId: org.id,
          role: "ADMIN",
        },
        select: { id: true, name: true, email: true, role: true, organizationId: true },
      });
    });

    return NextResponse.json({ message: "Registro exitoso", user });
  } catch (error) {
    console.error("REGISTER ERROR:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
