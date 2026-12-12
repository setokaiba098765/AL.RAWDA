import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Movement, toMinorUnits } from "@/lib/accounting/engine";

const pendingTypes = [Movement.unknownIn, Movement.nonOperatingIn, Movement.pending];

export async function POST(request: Request, context: { params: Promise<{ ledger: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "اعتماد المبالغ المعلقة متاح لمدير النظام فقط." }, { status: 403 });
  const { ledger: route } = await context.params; const ledgerCode = route === "sar" ? "SAR" : route === "yer" ? "YER" : "";
  const body = await request.json() as { sourceId?: string; amount?: string; target?: string; date?: string; contractNumber?: string; reason?: string };
  if (!ledgerCode || !body.sourceId || !body.amount || !body.date || !body.reason?.trim() || !["otherIncome", "capitalIn", "collection"].includes(String(body.target))) return NextResponse.json({ error: "مصدر المبلغ وقيمته وتاريخه ووجه الاعتماد وسببه مطلوبة." }, { status: 400 });
  const date = new Date(`${body.date}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return NextResponse.json({ error: "تاريخ الاعتماد غير صحيح." }, { status: 400 });
  const source = await prisma.transaction.findFirst({ where: { id: body.sourceId, ledgerCode, type: { in: pendingTypes }, status: { notIn: ["VOIDED", "REVERSED"] } } });
  if (!source) return NextResponse.json({ error: "المبلغ المصدر غير موجود أو غير معلق في هذا الدفتر." }, { status: 404 });
  const amountMinor = toMinorUnits(body.amount, ledgerCode as "SAR" | "YER");
  const alreadyApproved = await prisma.transaction.aggregate({ where: { ledgerCode, approvedFromTransactionId: source.id, status: { notIn: ["VOIDED", "REVERSED"] } }, _sum: { amountMinor: true } });
  const available = source.amountMinor - (alreadyApproved._sum.amountMinor ?? 0n);
  if (amountMinor <= 0n || amountMinor > available) return NextResponse.json({ error: "قيمة الاعتماد تتجاوز الرصيد المعلق المتاح." }, { status: 400 });
  let contract = null;
  if (body.target === "collection") {
    contract = body.contractNumber ? await prisma.contract.findFirst({ where: { ledgerCode, contractNumber: body.contractNumber } }) : null;
    if (!contract) return NextResponse.json({ error: "اعتماد التحصيل يتطلب عقداً من الدفتر نفسه." }, { status: 400 });
  }
  const result = await prisma.$transaction(async (tx) => {
    const last = await tx.transaction.findFirst({ where: { ledgerCode }, orderBy: { sequenceNumber: "desc" }, select: { sequenceNumber: true } });
    const created = await tx.transaction.create({ data: {
      ledgerCode, sequenceNumber: (last?.sequenceNumber ?? 0) + 1, date, type: Movement.approvePending,
      amountMinor, status: "ACTIVE", contractId: contract?.id, customerId: contract?.customerId,
      partyName: contract?.registeredName ?? null, approvalTarget: body.target,
      approvedFromTransactionId: source.id, description: body.reason!.trim(), createdById: user.id,
    } });
    await tx.auditLog.create({ data: { ledgerCode, userId: user.id, action: "APPROVE_PENDING", entity: "Transaction", entityId: created.id,
      beforeData: JSON.stringify({ sourceId: source.id, remainingMinor: available.toString() }),
      afterData: JSON.stringify({ amountMinor: amountMinor.toString(), target: body.target, contractNumber: contract?.contractNumber }), reason: body.reason!.trim() } });
    return created;
  });
  return NextResponse.json({ id: result.id, sequenceNumber: result.sequenceNumber }, { status: 201 });
}
