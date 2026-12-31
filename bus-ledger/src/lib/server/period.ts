import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function getClosedThrough(organizationId: number): Promise<Date | null> {
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { closedThrough: true } });
  return org?.closedThrough ?? null;
}

// Se compara por día: el cierre incluye todo el día elegido
export const isClosed = (date: Date, closedThrough: Date | null) =>
  !!closedThrough && !isNaN(date.getTime()) && date.toISOString().slice(0, 10) <= closedThrough.toISOString().slice(0, 10);

export async function closedError(organizationId: number, ...dates: Date[]) {
  const closedThrough = await getClosedThrough(organizationId);
  if (!dates.some((d) => isClosed(d, closedThrough))) return null;
  return NextResponse.json(
    { error: `El periodo hasta ${closedThrough!.toISOString().slice(0, 10)} está cerrado` },
    { status: 400 }
  );
}
