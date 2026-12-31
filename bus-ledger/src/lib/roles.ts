export type Role = "ADMIN" | "USER" | "CONTABLE";

export const ROLE_LABEL: Record<Role, string> = { ADMIN: "Admin", CONTABLE: "Contable", USER: "Usuario" };

export const isRole = (v: unknown): v is Role => v === "ADMIN" || v === "USER" || v === "CONTABLE";

// El contable lleva las cuentas de toda la organización, pero no administra
export const seesOrg = (role: Role) => role === "ADMIN" || role === "CONTABLE";
export const canImport = seesOrg;
// Nadie borra: admin y contable anulan (y restauran), y queda en el historial
export const canVoid = seesOrg;
export const canEditBusitos = (role: Role) => role !== "CONTABLE";
