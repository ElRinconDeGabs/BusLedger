// Las fechas de los movimientos son "solo día" guardadas a medianoche UTC
export const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export const formatDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

// "2026-12" → "dic 2026"; otros valores (UNICO) se muestran como vienen
export const formatMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return m ? `${MONTHS[m - 1]} ${y}` : "Único";
};

// Para el cierre: un cargo mensual cuenta como del día 1 de su mes; uno único, del día en que se creó
export const chargeDay = (period: string, createdAt: string | Date) =>
  period === "UNICO" ? new Date(createdAt).toLocaleDateString("en-CA", { timeZone: "America/Panama" }) : `${period}-01`;

// Hoy en Panamá (toISOString daría mañana a partir de las 7 p.m. en Panamá)
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Panama" });
