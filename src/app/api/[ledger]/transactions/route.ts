import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { resolveLedger } from "@/lib/ledger";
import { toMinorUnits, Movement } from "@/lib/accounting/engine";

export async function POST(request: Request, context: { params: Promise<{ ledger: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (!(["ADMIN", "DATA_ENTRY"] as string[]).includes(user.role)) return NextResponse.json({ error: "لا تملك صلاحية إدخال الحركات." }, { status: 403 });
  try {
    const { ledger: route } = await context.params; const ledger = await resolveLedger(route);
    const body = await request.json() as Record<string, unknown>;
    const type = String(body.type ?? ""); const amountText = String(body.amount ?? "");
    const entryDate = typeof body.date === "string" ? new Date(`${body.date}T12:00:00`) : new Date(Number.NaN);
    if (!type || !amountText || !Number.isFinite(entryDate.getTime())) return NextResponse.json({ error: "نوع الحركة والتاريخ والمبلغ مطلوبة." }, { status: 400 });
    const amountMinor = toMinorUnits(amountText, ledger.code as "SAR" | "YER");
    if (amountMinor <= 0n) return NextResponse.json({ error: "أدخل مبلغاً موجباً أكبر من صفر." }, { status: 400 });
    const registeredType = await prisma.movementType.findFirst({ where: { ledgerCode: ledger.code, label: type, active: true } });
    if (!registeredType) return NextResponse.json({ error: "نوع الحركة غير معرّف في هذا الدفتر." }, { status: 400 });
    const contractNumber = String(body.contractNumber ?? "").trim();
    const needsContract = [Movement.collection, Movement.purchase, Movement.commission, Movement.discount].includes(type as never);
    if (needsContract && !contractNumber) return NextResponse.json({ error: "اختر العقد المرتبط بالحركة." }, { status: 400 });
    const contract = contractNumber ? await prisma.contract.findFirst({ where: { ledgerCode: ledger.code, contractNumber } }) : null;
    if (contractNumber && !contract) return NextResponse.json({ error: "العقد غير موجود في هذا النظام المالي." }, { status: 400 });
    const result = await prisma.$transaction(async (tx) => {
      const last = await tx.transaction.findFirst({ where: { ledgerCode: ledger.code }, orderBy: { sequenceNumber: "desc" }, select: { sequenceNumber: true } });
      const created = await tx.transaction.create({ data: {
        ledgerCode: ledger.code, sequenceNumber: (last?.sequenceNumber ?? 0) + 1, date: entryDate, type, amountMinor,
        contractId: contract?.id, customerId: contract?.customerId, partyName: String(body.partyName ?? contract?.registeredName ?? "").trim() || null,
        installmentMonth: String(body.installmentMonth ?? "").trim() || null, reference: String(body.reference ?? "").trim() || null,
        description: String(body.description ?? "").trim() || null, paymentMethod: String(body.paymentMethod ?? "").trim() || null,
        createdById: user.id, status: "ACTIVE",
      } });
      await tx.auditLog.create({ data: { ledgerCode: ledger.code, userId: user.id, action: "CREATE", entity: "Transaction", entityId: created.id, afterData: JSON.stringify({ sequenceNumber: created.sequenceNumber, type, amountMinor: amountMinor.toString(), contractNumber }) } });
      return created;
    });
    return NextResponse.json({ id: result.id, sequenceNumber: result.sequenceNumber }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error && error.message === "UNAUTHENTICATED" ? "يلزم تسجيل الدخول." : error instanceof Error ? error.message : "تعذر حفظ الحركة.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
