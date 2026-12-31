import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserContext } from "@/lib/server/getAuth";
import { canImport } from "@/lib/roles";
import { readRows } from "@/lib/server/importCsv";
import { getClosedThrough, isClosed } from "@/lib/server/period";

// Sin confirm solo revisa el archivo; con confirm guarda todo o nada
export async function POST(req: NextRequest) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!canImport(ctx.role)) return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });

  try {
    const { csv, dayFirst, confirm } = ((await req.json().catch(() => null)) ?? {}) as { csv?: unknown; dayFirst?: unknown; confirm?: unknown };
    if (typeof csv !== "string" || !csv.trim() || csv.length > 1_000_000) {
      return NextResponse.json({ error: "Archivo vacío o demasiado grande" }, { status: 400 });
    }

    const busitos = await prisma.busito.findMany({
      where: { organizationId: ctx.organizationId, deletedAt: null },
      select: { id: true, name: true },
    });
    const { rows, invalid, errors } = readRows(csv, busitos, dayFirst === true);

    const closedThrough = await getClosedThrough(ctx.organizationId);
    for (const r of rows) {
      if (!isClosed(r.date, closedThrough)) continue;
      const cause = "el periodo de esa fecha está cerrado";
      errors.push(`Fila ${r.line}: ${cause}`);
      invalid.push({ line: r.line, date: r.date.toISOString().slice(0, 10), description: r.description, amount: String(r.amount), problems: [{ field: "fecha", cause }] });
    }

    // Avisa de filas que ya parecen estar registradas, para no importar dos veces
    const existing = rows.length
      ? await prisma.transaction.findMany({
          where: { organizationId: ctx.organizationId, date: { in: rows.map((r) => r.date) }, voidedAt: null },
          select: { busitoId: true, date: true, type: true, amount: true, description: true },
        })
      : [];
    const key = (t: { busitoId: number | null; date: Date; type: string; amount: unknown; description: string }) =>
      [t.busitoId, t.date.toISOString().slice(0, 10), t.type, Number(t.amount), t.description.toLowerCase()].join("|");
    const seen = new Set(existing.map(key));
    const preview = rows.map((r) => ({ ...r, date: r.date.toISOString(), duplicate: seen.has(key(r)) }));

    if (confirm !== true) return NextResponse.json({ rows: preview, errors, invalid });
    if (errors.length) return NextResponse.json({ error: "Corrige los errores antes de importar", errors, invalid }, { status: 400 });

    const { count } = await prisma.transaction.createMany({
      data: rows.map((r) => ({
        date: r.date, type: r.type, category: r.category, description: r.description,
        busitoId: r.busitoId, organizationId: ctx.organizationId, amount: r.amount, userId: ctx.userId,
        vendor: r.vendor, invoiceNumber: r.invoiceNumber, deductible: r.deductible,
      })),
    });
    return NextResponse.json({ imported: count }, { status: 201 });
  } catch (error) {
    console.error("Error importing transactions:", error);
    return NextResponse.json({ error: "Error al importar" }, { status: 500 });
  }
}
