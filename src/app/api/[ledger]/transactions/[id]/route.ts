import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function PATCH(request: Request, context: { params: Promise<{ ledger: string; id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (!(["ADMIN", "DATA_ENTRY"] as string[]).includes(user.role)) return NextResponse.json({ error: "لا تملك صلاحية تعديل الحركة." }, { status: 403 });
  const { ledger: route, id } = await context.params; const ledgerCode = route === "sar" ? "SAR" : route === "yer" ? "YER" : "";
  if (!ledgerCode) return NextResponse.json({ error: "دفتر غير معروف." }, { status: 404 });
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const allowed = ["description", "reference", "paymentMethod", "installmentMonth"] as const;
  const data = Object.fromEntries(allowed.filter((key) => typeof body[key] === "string").map((key) => [key, String(body[key]).trim() || null]));
  if (!Object.keys(data).length) return NextResponse.json({ error: "لا توجد حقول وصفية قابلة للتعديل." }, { status: 400 });
  const existing = await prisma.transaction.findFirst({ where: { id, ledgerCode } });
  if (!existing) return NextResponse.json({ error: "الحركة غير موجودة في هذا الدفتر." }, { status: 404 });
  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.transaction.update({ where: { id }, data });
    await tx.auditLog.create({ data: { ledgerCode, userId: user.id, action: "UPDATE", entity: "Transaction", entityId: id, beforeData: JSON.stringify({ description: existing.description, reference: existing.reference, paymentMethod: existing.paymentMethod, installmentMonth: existing.installmentMonth }), afterData: JSON.stringify(data) } });
    return next;
  });
  return NextResponse.json({ id: updated.id });
}
