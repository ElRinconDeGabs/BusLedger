export type Role = "ADMIN" | "USER" | "CONTABLE" | "OFICINA";

export const ROLE_LABEL: Record<Role, string> = { ADMIN: "Admin", CONTABLE: "Contable", OFICINA: "Oficina", USER: "Usuario" };

export const isRole = (v: unknown): v is Role => typeof v === "string" && Object.hasOwn(ROLE_LABEL, v);

// Admin, contable y oficina trabajan con el dinero de toda la organización
export const seesOrg = (role: Role) => role !== "USER";
export const canImport = seesOrg;
export const canBill = seesOrg;
// Nadie borra: anular, revisar y lo fiscal quedan para admin y contable
export const canReview = (role: Role) => role === "ADMIN" || role === "CONTABLE";
export const canVoid = canReview;
export const canEditBusitos = (role: Role) => role === "ADMIN" || role === "USER";
