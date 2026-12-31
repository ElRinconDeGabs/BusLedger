import { redirect } from "next/navigation";

export default async function BusitoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/busitos?id=${encodeURIComponent(id)}`);
}
