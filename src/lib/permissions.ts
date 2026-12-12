import type { Role } from "@/lib/auth";

export const roles: Record<Role, string> = {
  ADMIN: "مدير النظام",
  DATA_ENTRY: "موظف إدخال",
  READ_ONLY: "قراءة فقط",
};

export function canWrite(role: string) { return role === "ADMIN" || role === "DATA_ENTRY"; }
export function canAdmin(role: string) { return role === "ADMIN"; }
