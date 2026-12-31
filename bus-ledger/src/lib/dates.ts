// Las fechas de los movimientos son "solo día" guardadas a medianoche UTC
export const formatDay = (iso: string) => new Date(iso).toLocaleDateString("es-PA", { timeZone: "UTC" });

// Hoy según el reloj del usuario (toISOString daría mañana a partir de las 7 p.m. en Panamá)
export const today = () => new Date().toLocaleDateString("en-CA");
