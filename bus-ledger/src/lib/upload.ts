const MAX = 3 * 1024 * 1024;

// Las fotos de celular suelen pasar de 3 MB: se reducen antes de subirlas
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= MAX) return file;
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.82));
  return blob ? new File([blob], "factura.jpg", { type: "image/jpeg" }) : file;
}

// Devuelve el mensaje de error, o null si la factura quedó guardada
export async function uploadInvoice(id: number, file: File): Promise<string | null> {
  try {
    const body = new FormData();
    body.set("file", await shrink(file));
    const res = await fetch(`/api/transactions/${id}/attachment`, { method: "POST", body });
    if (res.ok) return null;
    const d = (await res.json().catch(() => ({}))) as { error?: string };
    return d.error ?? "No se pudo subir la factura";
  } catch {
    return "No se pudo subir la factura";
  }
}
