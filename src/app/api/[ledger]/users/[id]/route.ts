import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function PATCH(request: Request, context: { params: Promise<{ ledger: string; id: string }> }) {
  const actor = await getSession();
  if (!actor) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (actor.role !== "ADMIN") return NextResponse.json({ error: "إدارة المستخدمين لمدير النظام فقط." }, { status: 403 });
  const { ledger: route, id } = await context.params; const ledgerCode = route === "sar" ? "SAR" : route === "yer" ? "YER" : "";
  if (!ledgerCode) return NextResponse.json({ error: "دفتر غير معروف." }, { status: 404 });
  const body = await request.json() as { role?: string; active?: boolean; name?: string };
  if ((body.role !== undefined && !["ADMIN", "DATA_ENTRY", "READ_ONLY"].includes(body.role)) || (body.active !== undefined && typeof body.active !== "boolean") || (body.name !== undefined && !body.name.trim())) return NextResponse.json({ error: "بيانات المستخدم غير صالحة." }, { status: 400 });
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "المستخدم غير موجود." }, { status: 404 });
  if (existing.id === actor.id && body.active === false) return NextResponse.json({ error: "لا يمكن إيقاف المستخدم المسجل حالياً." }, { status: 409 });
  if (existing.id === actor.id && body.role !== undefined && body.role !== "ADMIN") return NextResponse.json({ error: "لا يمكن خفض صلاحية حساب المدير المسجل حالياً." }, { status: 409 });
  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.user.update({ where: { id }, data: { role: body.role, active: body.active, name: body.name?.trim() } });
    await tx.auditLog.create({ data: { ledgerCode, userId: actor.id, action: "UPDATE", entity: "User", entityId: id, beforeData: JSON.stringify({ name: existing.name, role: existing.role, active: existing.active }), afterData: JSON.stringify(body) } });
    return next;
  });
  return NextResponse.json({ id: updated.id, role: updated.role, active: updated.active });
}
