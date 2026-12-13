import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

type BackupShape = {
  ledger?: { code?: string; name?: string };
  customers?: Record<string, unknown>[]; contracts?: Record<string, unknown>[];
  transactions?: Record<string, unknown>[]; schedules?: Record<string, unknown>[];
  movementTypes?: Record<string, unknown>[]; settings?: Record<string, unknown>[]; auditLog?: Record<string, unknown>[];
};

export async function POST(request: Request, context: { params: Promise<{ ledger: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "استعادة النسخة محمية لمدير النظام فقط." }, { status: 403 });
  const { ledger: route } = await context.params; const ledgerCode = route === "sar" ? "SAR" : route === "yer" ? "YER" : "";
  const body = await request.json().catch(() => null) as { confirmation?: string; backup?: BackupShape } | null;
  const backup = body?.backup;
  if (!ledgerCode || body?.confirmation !== `RESTORE-${ledgerCode}`) return NextResponse.json({ error: `اكتب RESTORE-${ledgerCode} لتأكيد الاستعادة.` }, { status: 400 });
  if (backup?.ledger?.code !== ledgerCode || !Array.isArray(backup.customers) || !Array.isArray(backup.contracts) || !Array.isArray(backup.transactions)) return NextResponse.json({ error: "ملف النسخة لا يخص هذا الدفتر أو بنيته غير مكتملة." }, { status: 400 });
  const collections = [backup.customers, backup.contracts, backup.transactions, backup.schedules ?? [], backup.movementTypes ?? [], backup.settings ?? []];
  if (collections.some((items) => items.some((row) => row.ledgerCode !== ledgerCode))) return NextResponse.json({ error: "تحتوي النسخة على سجلات من دفتر آخر." }, { status: 400 });
  if (backup.auditLog?.some((row) => row.ledgerCode !== ledgerCode)) return NextResponse.json({ error: "سجل التدقيق في النسخة لا يطابق الدفتر." }, { status: 400 });
  const snapshot = { ...backup, customers: backup.customers!, contracts: backup.contracts!, transactions: backup.transactions! };
  try {
    const counts = await prisma.$transaction(async (tx) => {
      const before = { customers: await tx.customer.count({ where: { ledgerCode } }), contracts: await tx.contract.count({ where: { ledgerCode } }), transactions: await tx.transaction.count({ where: { ledgerCode } }) };
      await tx.auditLog.deleteMany({ where: { ledgerCode } });
      await tx.transaction.deleteMany({ where: { ledgerCode } }); await tx.installmentSchedule.deleteMany({ where: { ledgerCode } });
      await tx.contract.deleteMany({ where: { ledgerCode } }); await tx.customer.deleteMany({ where: { ledgerCode } });
      await tx.movementType.deleteMany({ where: { ledgerCode } }); await tx.systemSetting.deleteMany({ where: { ledgerCode } });
      if (snapshot.customers.length) await tx.customer.createMany({ data: snapshot.customers.map((row) => ({ ...row, createdAt: row.createdAt ? new Date(String(row.createdAt)) : new Date() })) as never });
      if (snapshot.contracts.length) await tx.contract.createMany({ data: snapshot.contracts.map((row) => ({ ...row, contractDate: row.contractDate ? new Date(String(row.contractDate)) : null, createdAt: row.createdAt ? new Date(String(row.createdAt)) : new Date() })) as never });
      if (snapshot.transactions.length) await tx.transaction.createMany({ data: snapshot.transactions.map((row) => ({
        ...row, date: row.date ? new Date(String(row.date)) : null,
        amountMinor: BigInt(String(row.amountMinor)), sourceAmountMinor: row.sourceAmountMinor == null ? null : BigInt(String(row.sourceAmountMinor)),
        createdAt: row.createdAt ? new Date(String(row.createdAt)) : new Date(), updatedAt: row.updatedAt ? new Date(String(row.updatedAt)) : new Date(),
      })) as never });
      if (snapshot.schedules?.length) await tx.installmentSchedule.createMany({ data: snapshot.schedules.map((row) => ({ ...row, dueDate: new Date(String(row.dueDate)), amountMinor: BigInt(String(row.amountMinor)), createdAt: row.createdAt ? new Date(String(row.createdAt)) : new Date() })) as never });
      if (snapshot.movementTypes?.length) await tx.movementType.createMany({ data: snapshot.movementTypes.map((row) => ({ ...row, createdAt: row.createdAt ? new Date(String(row.createdAt)) : new Date() })) as never });
      if (snapshot.settings?.length) await tx.systemSetting.createMany({ data: snapshot.settings.map((row) => ({ ...row, updatedAt: row.updatedAt ? new Date(String(row.updatedAt)) : new Date() })) as never });
      if (snapshot.auditLog?.length) await tx.auditLog.createMany({ data: snapshot.auditLog.map((row) => ({ ...row, createdAt: row.createdAt ? new Date(String(row.createdAt)) : new Date() })) as never });
      await tx.auditLog.create({ data: { ledgerCode, userId: user.id, action: "RESTORE", entity: "Ledger", beforeData: JSON.stringify(before), afterData: JSON.stringify({ customers: snapshot.customers.length, contracts: snapshot.contracts.length, transactions: snapshot.transactions.length }), reason: "استعادة نسخة JSON مع تأكيد المدير." } });
      return { customers: snapshot.customers.length, contracts: snapshot.contracts.length, transactions: snapshot.transactions.length };
    });
    return NextResponse.json({ ok: true, counts });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذرت استعادة النسخة." }, { status: 400 }); }
}
