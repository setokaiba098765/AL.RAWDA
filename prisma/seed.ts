import { readFile } from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import { toMinorUnits } from "../src/lib/accounting/engine";

type SourceTransaction = {
  sequenceNumber: number; sourceRowNumber: number; date: string | null; type: string;
  contractNumber: string | null; partyName: string | null; installmentMonth: string | null;
  amount: string; sourceAmount: string; status: string; auditReason: string | null;
  reference: string | null; description: string | null; sourceExcelRow: number;
};
type SourceContract = { contractNumber: string; customerName: string; saleAmount: string; purchaseAmount: string; commissionAmount: string };
type SourceLedger = { code: "SAR" | "YER"; name: string; transactions: SourceTransaction[]; contracts: SourceContract[] };

const source = JSON.parse(await readFile(path.join(process.cwd(), "prisma/source-data.json"), "utf8")) as { ledgers: SourceLedger[] };
const scaleCurrency = (code: "SAR" | "YER") => code;
const normalizeName = (name: string) => name.replace(/\s+2$/u, "").replace(/\s+/gu, " ").trim();
const types = [
  ["تسجيل عقد بيع", "NONE", "CONTRACT"], ["إلغاء/تخفيض عقد", "NONE", "CONTRACT"],
  ["شراء عقد", "OUT", "CONTRACT_COST"], ["تحصيل قسط", "IN", "COLLECTION"],
  ["عمولة مبيعات", "OUT", "EXPENSE"], ["مصروف عام", "OUT", "EXPENSE"],
  ["رأس مال - إضافة", "IN", "CAPITAL"], ["رأس مال - سحب", "OUT", "CAPITAL"],
  ["توزيع أرباح للمالك", "OUT", "DISTRIBUTION"], ["سلفة موظف", "OUT", "ASSET"],
  ["تحصيل سلفة موظف", "IN", "ASSET"], ["توريد مجهول المصدر", "IN", "PENDING"],
  ["وارد غير تشغيلي", "IN", "PENDING"], ["صادر غير تشغيلي", "OUT", "NON_OPERATING"],
  ["وارد تصحيح قيد", "IN", "NON_OPERATING"], ["صادر تصحيح قيد", "OUT", "NON_OPERATING"],
  ["استرداد من عميل", "IN", "NON_OPERATING"], ["رد مبلغ لعميل", "OUT", "NON_OPERATING"],
  ["إيراد آخر معتمد", "IN", "PROFIT"], ["مبالغ معلقة", "IN", "PENDING"],
  ["اعتماد مبلغ معلق", "NONE", "RECLASSIFICATION"], ["تسوية أو تصحيح", "NONE", "ADJUSTMENT"],
] as const;

const password = process.env.ADMIN_INITIAL_PASSWORD ?? "Admin@2026!";
const passwordHash = await bcrypt.hash(password, 12);
await prisma.$transaction(async (tx) => {
  await tx.auditLog.deleteMany({});
  await tx.transaction.deleteMany({});
  await tx.installmentSchedule.deleteMany({});
  await tx.contract.deleteMany({});
  await tx.customer.deleteMany({});
  await tx.movementType.deleteMany({});
  await tx.systemSetting.deleteMany({});
  await tx.ledger.deleteMany({});

  for (const ledger of source.ledgers) {
    await tx.ledger.create({ data: { code: ledger.code, name: ledger.name } });
    const customerByKey = new Map<string, string>();
    for (const sourceContract of ledger.contracts) {
      const registeredName = sourceContract.customerName.trim();
      const normalizedName = normalizeName(registeredName);
      let customerId = customerByKey.get(normalizedName);
      if (!customerId) {
        const customer = await tx.customer.create({ data: { ledgerCode: ledger.code, name: normalizedName, normalizedName } });
        customerId = customer.id;
        customerByKey.set(normalizedName, customer.id);
      }
      await tx.contract.create({ data: {
        ledgerCode: ledger.code, contractNumber: sourceContract.contractNumber, customerId,
        registeredName, originalAmountMinor: toMinorUnits(sourceContract.saleAmount, scaleCurrency(ledger.code)),
        sourceRowNumber: ledger.transactions.find((row) => row.type === "تسجيل عقد بيع" && row.contractNumber === sourceContract.contractNumber)?.sourceRowNumber,
      } });
    }

    const contracts = await tx.contract.findMany({ where: { ledgerCode: ledger.code }, select: { id: true, contractNumber: true, customerId: true } });
    const contractByNumber = new Map(contracts.map((row) => [row.contractNumber, row]));
    const transactions = ledger.transactions.map((row) => {
      const contract = row.contractNumber ? contractByNumber.get(row.contractNumber) : undefined;
      return {
        ledgerCode: ledger.code, sequenceNumber: row.sequenceNumber, sourceRowNumber: row.sourceRowNumber,
        date: row.date ? new Date(row.date) : null, type: row.type,
        amountMinor: toMinorUnits(row.amount, scaleCurrency(ledger.code)), status: row.status,
        contractId: contract?.id, customerId: contract?.customerId, partyName: row.partyName,
        installmentMonth: row.installmentMonth, reference: row.reference, description: row.description,
        sourceAmountMinor: toMinorUnits(row.sourceAmount, scaleCurrency(ledger.code)),
        sourceExcelRow: row.sourceExcelRow, auditReason: row.auditReason,
      };
    });
    await tx.transaction.createMany({ data: transactions });
    await tx.movementType.createMany({ data: types.map(([label, cashDirection, profitCategory]) => ({
      ledgerCode: ledger.code, label, cashDirection, profitCategory,
    })) });
    await tx.auditLog.create({ data: {
      ledgerCode: ledger.code, action: "IMPORT", entity: "Ledger", afterData: JSON.stringify({
        transactionCount: transactions.length, contractCount: contracts.length, sourceFile: ledger.code,
      }), reason: "استيراد أولي من ورقة الحركات بعد إنشاء العقود والعملاء أولاً.",
    } });
  }
  await tx.user.upsert({
    where: { username: "admin" },
    update: { name: "مدير النظام", role: "ADMIN", passwordHash, active: true },
    create: { username: "admin", name: "مدير النظام", role: "ADMIN", passwordHash },
  });
});
console.log(`Imported ${source.ledgers.map((ledger) => `${ledger.code}: ${ledger.contracts.length} contracts / ${ledger.transactions.length} transactions`).join("; ")}`);
await prisma.$disconnect();
