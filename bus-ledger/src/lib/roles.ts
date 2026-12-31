export type Role = "ADMIN" | "USER" | "CONTABLE";

export const ROLE_LABEL: Record<Role, string> = { ADMIN: "Admin", CONTABLE: "Contable", USER: "Usuario" };

export const isRole = (v: unknown): v is Role => v === "ADMIN" || v === "USER" || v === "CONTABLE";

// El contable ve y registra el dinero de toda la organización, pero no anula ni administra
export const seesOrg = (role: Role) => role === "ADMIN" || role === "CONTABLE";
export const canImport = seesOrg;
// Nadie borra: solo el admin puede anular un movimiento, y queda en el historial
export const canVoid = (role: Role) => role === "ADMIN";
export const canEditBusitos = (role: Role) => role !== "CONTABLE";
