import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { resolveLedger } from "@/lib/ledger";
import { toMinorUnits, Movement } from "@/lib/accounting/engine";

const normalizeName = (name: string) => name.replace(/\s+2$/u, "").replace(/\s+/gu, " ").trim();

export async function POST(request: Request, context: { params: Promise<{ ledger: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (!(["ADMIN", "DATA_ENTRY"] as string[]).includes(user.role)) return NextResponse.json({ error: "لا تملك صلاحية إنشاء العقود." }, { status: 403 });
  try {
    const { ledger: route } = await context.params; const ledger = await resolveLedger(route);
    const body = await request.json() as { customerName?: string; amount?: string; date?: string; contractNumber?: string };
    const customerName = body.customerName?.replace(/\s+/gu, " ").trim();
    const contractDate = body.date ? new Date(`${body.date}T12:00:00`) : new Date(Number.NaN);
    if (!customerName || !body.amount || !Number.isFinite(contractDate.getTime())) return NextResponse.json({ error: "اسم العميل وقيمة العقد وتاريخه مطلوبة." }, { status: 400 });
    const amountMinor = toMinorUnits(body.amount, ledger.code as "SAR" | "YER");
    if (amountMinor <= 0n) return NextResponse.json({ error: "قيمة العقد يجب أن تكون أكبر من صفر." }, { status: 400 });
    const normalizedName = normalizeName(customerName);
    const result = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.upsert({ where: { ledgerCode_normalizedName: { ledgerCode: ledger.code, normalizedName } }, update: {}, create: { ledgerCode: ledger.code, name: normalizedName, normalizedName } });
      const existing = await tx.contract.findMany({ where: { ledgerCode: ledger.code }, select: { contractNumber: true } });
      const prefix = ledger.code === "SAR" ? "SA-" : "YE-";
      const suffixes = existing.map((row) => Number(row.contractNumber.replace(prefix, ""))).filter(Number.isFinite);
      const generated = `${prefix}${String(Math.max(0, ...suffixes) + 1).padStart(3, "0")}`;
      const contractNumber = body.contractNumber?.trim() || generated;
      if (await tx.contract.findFirst({ where: { ledgerCode: ledger.code, contractNumber } })) throw new Error("رقم العقد مستخدم مسبقاً في هذا النظام.");
      const contract = await tx.contract.create({ data: { ledgerCode: ledger.code, contractNumber, customerId: customer.id, registeredName: customerName, contractDate, originalAmountMinor: amountMinor } });
      const last = await tx.transaction.findFirst({ where: { ledgerCode: ledger.code }, orderBy: { sequenceNumber: "desc" }, select: { sequenceNumber: true } });
      const saleEntry = await tx.transaction.create({ data: {
        ledgerCode: ledger.code, sequenceNumber: (last?.sequenceNumber ?? 0) + 1, date: contractDate,
        type: Movement.sale, amountMinor, contractId: contract.id, customerId: customer.id,
        partyName: customerName, description: `تسجيل عقد بيع ${contractNumber}`, status: "ACTIVE", createdById: user.id,
      } });
      await tx.auditLog.create({ data: { ledgerCode: ledger.code, userId: user.id, action: "CREATE", entity: "Contract", entityId: contract.id, afterData: JSON.stringify({ contractNumber, customerName, amountMinor: amountMinor.toString(), date: contractDate.toISOString() }) } });
      await tx.auditLog.create({ data: { ledgerCode: ledger.code, userId: user.id, action: "CREATE", entity: "Transaction", entityId: saleEntry.id, afterData: JSON.stringify({ sequenceNumber: saleEntry.sequenceNumber, type: Movement.sale, amountMinor: amountMinor.toString() }) } });
      return contract;
    });
    return NextResponse.json({ id: result.id, contractNumber: result.contractNumber }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر إنشاء العقد." }, { status: 400 });
  }
}
