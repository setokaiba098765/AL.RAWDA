import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function POST(request: Request, context: { params: Promise<{ ledger: string; id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "إلغاء الحركات متاح لمدير النظام فقط." }, { status: 403 });
  const { ledger: route, id } = await context.params; const ledgerCode = route === "sar" ? "SAR" : route === "yer" ? "YER" : "";
  const { reason } = await request.json().catch(() => ({})) as { reason?: string };
  if (!ledgerCode || !reason?.trim()) return NextResponse.json({ error: "دفتر الحركة وسبب الإلغاء مطلوبان." }, { status: 400 });
  const existing = await prisma.transaction.findFirst({ where: { id, ledgerCode } });
  if (!existing) return NextResponse.json({ error: "الحركة غير موجودة في هذا الدفتر." }, { status: 404 });
  if (["VOIDED", "REVERSED"].includes(existing.status)) return NextResponse.json({ error: "الحركة ملغاة أو معكوسة مسبقاً." }, { status: 409 });
  await prisma.$transaction(async (tx) => {
    await tx.transaction.update({ where: { id }, data: { status: "VOIDED", auditReason: reason.trim() } });
    await tx.auditLog.create({ data: { ledgerCode, userId: user.id, action: "VOID", entity: "Transaction", entityId: id, beforeData: JSON.stringify({ status: existing.status, amountMinor: existing.amountMinor.toString() }), afterData: JSON.stringify({ status: "VOIDED" }), reason: reason.trim() } });
  });
  return NextResponse.json({ ok: true });
}
