import { prisma } from "@/lib/prisma";
import Decimal from "decimal.js";
import { calculateLedger, Movement, fromMinorUnits } from "@/lib/accounting/engine";
import type { LedgerCode } from "@/lib/ledger";

const movementFor: Record<string, string[]> = {
  purchases: [Movement.purchase], commissions: [Movement.commission], expenses: [Movement.expense],
  capital: [Movement.capitalIn, Movement.capitalOut], distributions: [Movement.distribution],
  advances: [Movement.advance, Movement.advanceRepayment], receipts: [Movement.collection],
};

export async function loadModuleData(ledgerCode: LedgerCode, moduleKey: string) {
  const [entries, contracts, customers, activeMovementTypes] = await Promise.all([
    prisma.transaction.findMany({ where: { ledgerCode }, include: { contract: true, customer: true }, orderBy: { sequenceNumber: "asc" } }),
    prisma.contract.findMany({ where: { ledgerCode }, include: { customer: true, schedules: { orderBy: { dueDate: "asc" } } }, orderBy: { contractNumber: "asc" } }),
    prisma.customer.findMany({ where: { ledgerCode }, orderBy: { name: "asc" } }),
    prisma.movementType.findMany({ where: { ledgerCode, active: true }, select: { label: true, cashDirection: true, profitCategory: true } }),
  ]);
  const totals = calculateLedger(entries, contracts.map((row) => ({ id: row.id, originalAmountMinor: row.originalAmountMinor })), activeMovementTypes);
  const fmt = (minor: bigint) => fromMinorUnits(minor, ledgerCode);
  const contractRows = contracts.map((contract) => {
    const value = totals.byContract[contract.id];
    const related = entries.filter((entry) => entry.contractId === contract.id && entry.status !== "VOIDED" && entry.status !== "REVERSED");
    const purchase = related.filter((entry) => entry.type === Movement.purchase).reduce((n, row) => n + row.amountMinor, 0n);
    const commission = related.filter((entry) => entry.type === Movement.commission).reduce((n, row) => n + row.amountMinor, 0n);
    const adjustedAmount = value?.valueMinor ?? contract.originalAmountMinor;
    return {
      id: contract.id, contractNumber: contract.contractNumber, customer: contract.customer.name,
      registeredName: contract.registeredName, saleAmount: contract.originalAmountMinor.toString(), adjustedSaleAmount: adjustedAmount.toString(),
      purchaseAmount: purchase.toString(), commissionAmount: commission.toString(),
      grossInterest: (adjustedAmount - purchase).toString(),
      netInterest: (adjustedAmount - purchase - commission).toString(),
      paid: (value?.collectedMinor ?? 0n).toString(), remaining: (value?.remainingMinor ?? contract.originalAmountMinor).toString(),
      excess: (value?.excessMinor ?? 0n).toString(), status: contract.status,
      scheduleCount: contract.schedules.length,
    };
  });
  let runningBalance = 0n;
  const cashInSet = new Set<string>([Movement.collection, Movement.capitalIn, Movement.advanceRepayment, Movement.unknownIn, Movement.nonOperatingIn, Movement.correctionIn, Movement.customerRecovery, Movement.otherIncome, Movement.pending]);
  const cashOutSet = new Set<string>([Movement.purchase, Movement.commission, Movement.expense, Movement.capitalOut, Movement.distribution, Movement.advance, Movement.nonOperatingOut, Movement.correctionOut, Movement.customerRefund]);
  const rowsAll = entries.map((row) => {
    const custom = activeMovementTypes.find((type) => type.label === row.type);
    const active = row.status !== "VOIDED" && row.status !== "REVERSED";
    const cashIn = active && (cashInSet.has(row.type) || custom?.cashDirection === "IN") ? row.amountMinor : 0n;
    const cashOut = active && (cashOutSet.has(row.type) || custom?.cashDirection === "OUT") ? row.amountMinor : 0n;
    runningBalance += cashIn - cashOut;
    return {
    id: row.id, sequenceNumber: row.sequenceNumber, sourceRowNumber: row.sourceRowNumber,
    date: row.date?.toISOString() ?? null, type: row.type, contractNumber: row.contract?.contractNumber ?? null,
    partyName: row.partyName ?? row.customer?.name ?? row.contract?.registeredName ?? null,
    installmentMonth: row.installmentMonth, amountMinor: row.amountMinor.toString(),
    reference: row.reference, description: row.description, paymentMethod: row.paymentMethod,
    status: row.status, auditReason: row.auditReason, sourceExcelRow: row.sourceExcelRow,
    approvalTarget: row.approvalTarget, approvedFromTransactionId: row.approvedFromTransactionId,
    cashInMinor: cashIn.toString(), cashOutMinor: cashOut.toString(), runningBalanceMinor: runningBalance.toString(),
  }; });

  let rows: Record<string, unknown>[] = [];
  if (["transactions", "cashbox", "customer-statement"].includes(moduleKey)) rows = rowsAll;
  else if (moduleKey === "contracts" || moduleKey === "customer-list") rows = contractRows;
  else if (moduleKey === "customers") rows = customers.map((customer) => {
    const own = contractRows.filter((row) => contracts.find((c) => c.id === row.id)?.customerId === customer.id);
    return { id: customer.id, name: customer.name, contractCount: own.length,
      totalDebt: own.reduce((s, row) => s + BigInt(String(row.remaining)), 0n).toString(),
      totalPaid: own.reduce((s, row) => s + BigInt(String(row.paid)), 0n).toString() };
  });
  else if (movementFor[moduleKey]) rows = rowsAll.filter((row) => movementFor[moduleKey].includes(String(row.type)));
  else if (moduleKey === "collections") {
    const monthLabels = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
    const monthlyRows = entries.filter((entry) => entry.type === Movement.collection && entry.status !== "VOIDED" && entry.status !== "REVERSED");
    rows = contracts.map((contract) => {
      const own = monthlyRows.filter((entry) => entry.contractId === contract.id);
      const byMonth = new Map<string, bigint>();
      for (const entry of own) { const key = entry.installmentMonth ?? "غير محدد"; byMonth.set(key, (byMonth.get(key) ?? 0n) + entry.amountMinor); }
      const total = own.reduce((sum, entry) => sum + entry.amountMinor, 0n);
      const result: Record<string, unknown> = { contractNumber: contract.contractNumber, customer: contract.registeredName };
      monthLabels.forEach((month, index) => { result[`m${index}`] = (byMonth.get(month) ?? 0n).toString(); });
      result.downPayment = (byMonth.get("مقدم") ?? 0n).toString(); result.unspecified = (byMonth.get("غير محدد") ?? 0n).toString();
      result.totalPaid = total.toString(); result.remaining = (totals.byContract[contract.id]?.remainingMinor ?? contract.originalAmountMinor).toString();
      return result;
    });
  } else if (moduleKey === "users") {
    const [users, auditRows] = await Promise.all([
      prisma.user.findMany({ select: { id: true, username: true, name: true, role: true, active: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
      prisma.auditLog.findMany({ where: { OR: [{ ledgerCode }, { ledgerCode: null }] }, orderBy: { createdAt: "desc" }, take: 200 }),
    ]);
    rows = [...users.map((user) => ({ ...user, createdAt: user.createdAt.toISOString(), recordType: "مستخدم" })),
      ...auditRows.map((audit) => ({ id: audit.id, recordType: "سجل تدقيق", action: audit.action, entity: audit.entity,
        entityId: audit.entityId, beforeData: audit.beforeData, afterData: audit.afterData,
        reason: audit.reason, createdAt: audit.createdAt.toISOString() }))];
  } else if (moduleKey === "settings") {
    const [settings, movementTypes] = await Promise.all([
      prisma.systemSetting.findMany({ where: { ledgerCode }, orderBy: { key: "asc" } }),
      prisma.movementType.findMany({ where: { ledgerCode }, orderBy: { label: "asc" } }),
    ]);
    rows = [...settings.map((item) => ({ id: item.id, recordType: "إعداد", name: item.key, value: item.value })),
      ...movementTypes.map((item) => ({ id: item.id, recordType: "نوع حركة", name: item.label, value: `${item.cashDirection} / ${item.profitCategory}`, active: item.active }))];
  } else if (moduleKey === "reports") {
    rows = [
      { report: "كشف حساب العميل", module: "customer-statement" }, { report: "سند قبض", module: "receipts" },
      { report: "تقرير العقود", module: "contracts" }, { report: "التحصيل الشهري", module: "collections" },
      { report: "تقرير المصروفات", module: "expenses" }, { report: "تقرير الأرباح", module: "final-report" },
      { report: "تقرير رأس المال", module: "capital" }, { report: "التقرير المالي النهائي", module: "final-report" },
    ];
  }

  const totalsPayload = Object.fromEntries(Object.entries(totals).filter(([key]) => key !== "byContract").map(([key, value]) =>
    [key, typeof value === "bigint" ? fmt(value) : value])) as Record<string, string | number>;
  const collectionEntries = entries.filter((entry) => entry.type === Movement.collection && entry.status !== "VOIDED" && entry.status !== "REVERSED");
  const monthly = [...new Set(collectionEntries.filter((entry) => entry.installmentMonth).map((entry) => entry.installmentMonth!))]
    .map((month) => ({ month, amount: fmt(collectionEntries.filter((entry) => entry.installmentMonth === month)
      .reduce((sum, entry) => sum + entry.amountMinor, 0n)) }));
  const profitByDateMinor = entries.filter((entry) => entry.date && entry.status !== "VOIDED" && entry.status !== "REVERSED").reduce<Record<string, Decimal>>((map, entry) => {
    const month = entry.date!.toISOString().slice(0, 7);
    const profitType = [Movement.sale, Movement.otherIncome].includes(entry.type as never);
    const costType = [Movement.discount, Movement.purchase, Movement.commission, Movement.expense].includes(entry.type as never);
    const custom = activeMovementTypes.find((type) => type.label === entry.type);
    const effect = profitType || custom?.profitCategory === "PROFIT" ? 1 : costType || custom?.profitCategory === "EXPENSE" ? -1 : 0;
    map[month] = (map[month] ?? new Decimal(0)).plus(new Decimal(entry.amountMinor.toString()).mul(effect));
    return map;
  }, {});
  const profitByDate = Object.entries(profitByDateMinor).map(([month, amount]) => ({ month, amount: Number(fmt(BigInt(amount.toFixed(0)))) }));
  const totalsWithAlerts = {
    ...totalsPayload,
    negativeContractsCount: contractRows.filter((row) => BigInt(String(row.netInterest)) < 0n).length,
    excessContractsCount: contractRows.filter((row) => BigInt(String(row.excess)) > 0n).length,
    contractsWithBalanceCount: contractRows.filter((row) => BigInt(String(row.remaining)) > 0n).length,
    underReviewAdvanceCount: entries.filter((row) => row.type === Movement.advance && row.status === "UNDER_REVIEW").length,
    pendingTransactionCount: entries.filter((row) => row.status === "PENDING").length,
  };
  return {
    rows: moduleKey === "dashboard" ? contractRows : rows, contractRows, totals: totalsWithAlerts, monthly,
    profitByDate,
    customers: customers.map((customer) => ({ id: customer.id, name: customer.name })),
    contractOptions: contracts.map((contract) => ({ id: contract.id, contractNumber: contract.contractNumber, customerId: contract.customerId })),
    currency: ledgerCode, movementTypes: activeMovementTypes.map((type) => type.label),
  };
}
