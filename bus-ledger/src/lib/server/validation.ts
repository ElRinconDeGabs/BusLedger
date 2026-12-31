export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_AMOUNT = 9_999_999_999.99;

export function validatePassword(pw: string): string | null {
  if (pw.length < 8) return "La contraseña debe tener al menos 8 caracteres";
  if (pw.length > 100) return "La contraseña no puede superar los 100 caracteres";
  if (!/[A-Za-z]/.test(pw)) return "La contraseña debe contener al menos una letra";
  if (!/[0-9]/.test(pw)) return "La contraseña debe contener al menos un número";
  return null;
}

export function parseId(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n <= 2_147_483_647 ? n : null;
}

// Devuelve el monto redondeado a centavos, o null si no es válido
export function parseAmount(raw: unknown): number | null {
  const n = Math.round(Number(raw) * 100) / 100;
  return Number.isFinite(n) && n > 0 && n <= MAX_AMOUNT ? n : null;
}

export function normalizeType(raw: string): "INGRESO" | "GASTO" | null {
  const t = String(raw).toUpperCase().trim();
  if (t === "INGRESO" || t === "INCOME") return "INGRESO";
  if (t === "GASTO" || t === "EXPENSE") return "GASTO";
  return null;
}
