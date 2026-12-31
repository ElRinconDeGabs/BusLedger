import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserContext } from "@/lib/server/getAuth";
import { parseId } from "@/lib/server/validation";
import { findTx } from "@/lib/server/transactions";
import { closedError } from "@/lib/server/period";

// Vercel rechaza cuerpos de más de 4.5 MB
const MAX_BYTES = 3 * 1024 * 1024;

// El tipo se decide por el contenido, no por lo que declare el navegador
function detectMime(b: Buffer): string | null {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (b.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  return null;
}

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const id = parseId((await params).id);
  const tx = id ? await findTx(id, ctx) : null;
  const file = tx ? await prisma.attachment.findFirst({ where: { transactionId: tx.id }, orderBy: { id: "desc" } }) : null;
  if (!file) return NextResponse.json({ error: "Sin factura" }, { status: 404 });

  return new NextResponse(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  const ctx = await getUserContext(req);
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  try {
    const id = parseId((await params).id);
    const tx = id ? await findTx(id, ctx) : null;
    if (!tx) return NextResponse.json({ error: "Transacción no encontrada" }, { status: 404 });

    const closed = await closedError(ctx.organizationId, tx.date);
    if (closed) return closed;

    const file = (await req.formData().catch(() => null))?.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "El archivo no puede pasar de 3 MB" }, { status: 400 });

    const data = Buffer.from(await file.arrayBuffer());
    const mime = detectMime(data);
    if (!mime) return NextResponse.json({ error: "Solo se aceptan fotos (JPG, PNG, WEBP) o PDF" }, { status: 400 });

    if (tx.voidedAt) return NextResponse.json({ error: "El movimiento está anulado" }, { status: 400 });

    // Las facturas anteriores se conservan; se muestra la más reciente
    await prisma.attachment.create({ data: { transactionId: tx.id, mime, data } });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("Error saving attachment:", error);
    return NextResponse.json({ error: "Error al guardar la factura" }, { status: 500 });
  }
}
