export type TxType = "INGRESO" | "GASTO";

export const CATS: Record<TxType, { value: string; label: string }[]> = {
  INGRESO: [{ value: "mensualidad", label: "Mensualidad" }, { value: "viaje_especial", label: "Viaje especial" }, { value: "charter", label: "Charter" }, { value: "subsidio", label: "Subsidio" }, { value: "otro", label: "Otro" }],
  GASTO:   [{ value: "combustible", label: "Combustible" }, { value: "mantenimiento", label: "Mantenimiento" }, { value: "repuesto", label: "Repuesto" }, { value: "seguro", label: "Seguro" }, { value: "salario", label: "Salario" }, { value: "cuota", label: "Cuota" }, { value: "multa", label: "Multa" }, { value: "peaje", label: "Peaje" }, { value: "lavado", label: "Lavado" }, { value: "otro", label: "Otro" }],
};

export const isValidCategory = (type: TxType, value: string) => CATS[type].some((c) => c.value === value);
