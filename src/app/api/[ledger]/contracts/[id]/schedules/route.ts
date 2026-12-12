import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { toMinorUnits } from "@/lib/accounting/engine";

export async function POST(request: Request, context: { params: Promise<{ ledger: string; id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (!(["ADMIN", "DATA_ENTRY"] as string[]).includes(user.role)) return NextResponse.json({ error: "لا تملك صلاحية إدخال جدول أقساط." }, { status: 403 });
  const { ledger: route, id: contractId } = await context.params; const ledgerCode = route === "sar" ? "SAR" : route === "yer" ? "YER" : "";
  const body = await request.json() as { amount?: string; count?: number; firstDueDate?: string };
  const count = Number(body.count); const dueDate = body.firstDueDate ? new Date(`${body.firstDueDate}T12:00:00`) : new Date(Number.NaN);
  if (!ledgerCode || !body.amount || !Number.isInteger(count) || count < 1 || count > 120 || !Number.isFinite(dueDate.getTime())) return NextResponse.json({ error: "أدخل مبلغ القسط وعدده وتاريخ أول استحقاق صالحاً." }, { status: 400 });
  const contract = await prisma.contract.findFirst({ where: { id: contractId, ledgerCode } });
  if (!contract) return NextResponse.json({ error: "العقد غير موجود في هذا الدفتر." }, { status: 404 });
  const amountMinor = toMinorUnits(body.amount, ledgerCode as "SAR" | "YER");
  if (amountMinor <= 0n) return NextResponse.json({ error: "مبلغ القسط يجب أن يكون موجباً." }, { status: 400 });
  const result = await prisma.$transaction(async (tx) => {
    const latest = await tx.installmentSchedule.findFirst({ where: { contractId, ledgerCode }, orderBy: { installmentNumber: "desc" }, select: { installmentNumber: true } });
    const start = latest?.installmentNumber ?? 0;
    const rows = Array.from({ length: count }, (_, index) => {
      const date = new Date(dueDate); date.setMonth(date.getMonth() + index);
      return { ledgerCode, contractId, installmentNumber: start + index + 1, dueDate: date, amountMinor, status: "DUE" };
    });
    await tx.installmentSchedule.createMany({ data: rows });
    await tx.auditLog.create({ data: { ledgerCode, userId: user.id, action: "CREATE", entity: "InstallmentSchedule", entityId: contractId, afterData: JSON.stringify({ amountMinor: amountMinor.toString(), count, firstDueDate: dueDate.toISOString() }) } });
    return rows.length;
  });
  return NextResponse.json({ count: result }, { status: 201 });
}
