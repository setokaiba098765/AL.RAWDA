import { prisma } from "../src/lib/prisma";
import { calculateLedger, fromMinorUnits } from "../src/lib/accounting/engine";

const expected = {
  SAR: { transactions: 120, contracts: 12, cashIn: "35234.50", cashOut: "28688.88", cash: "6545.62", value: "26184.00", purchases: "21954.00", gross: "4230.00", commissions: "1080.00", expenses: "231.13", profit: "2918.87", collections: "18516.00", receivables: "7668.00", excess: "0.00", capital: "11686.00", advances: "391.25", pending: "0.00", distributions: "0.00", retained: "2918.87", diff: "0.00" },
  YER: { transactions: 170, contracts: 18, cashIn: "8910600.00", cashOut: "7332150.00", cash: "1578450.00", value: "8942700.00", purchases: "6918650.00", gross: "2024050.00", commissions: "412400.00", expenses: "1100.00", profit: "1610550.00", collections: "4655500.00", receivables: "4305700.00", excess: "18500.00", capital: "4097300.00", advances: "0.00", pending: "157800.00", distributions: "0.00", retained: "1610550.00", diff: "0.00" },
} as const;

function assertEqual(label: string, actual: string | number, wanted: string | number) {
  if (String(actual) !== String(wanted)) throw new Error(`${label}: expected ${wanted}, got ${actual}`);
}

for (const code of ["SAR", "YER"] as const) {
  const transactions = await prisma.transaction.findMany({ where: { ledgerCode: code }, orderBy: { sequenceNumber: "asc" } });
  const contracts = await prisma.contract.findMany({ where: { ledgerCode: code }, orderBy: { contractNumber: "asc" } });
  const actual = calculateLedger(transactions, contracts.map((contract) => ({ id: contract.id, originalAmountMinor: contract.originalAmountMinor })));
  const exp = expected[code];
  assertEqual(`${code} count`, transactions.length, exp.transactions); assertEqual(`${code} contract count`, contracts.length, exp.contracts);
  const fields = [
    ["cashInMinor", "cashIn"], ["cashOutMinor", "cashOut"], ["cashBalanceMinor", "cash"],
    ["contractValueMinor", "value"], ["purchaseCostMinor", "purchases"], ["grossInterestMinor", "gross"],
    ["commissionsMinor", "commissions"], ["expensesMinor", "expenses"], ["netProfitMinor", "profit"],
    ["collectionsMinor", "collections"], ["customerReceivablesMinor", "receivables"], ["excessCollectionsMinor", "excess"],
    ["capitalNetMinor", "capital"], ["employeeAdvancesMinor", "advances"], ["pendingMinor", "pending"],
    ["distributionsMinor", "distributions"], ["retainedProfitMinor", "retained"], ["reconciliationDifferenceMinor", "diff"],
  ] as const;
  for (const [actualKey, expectedKey] of fields) assertEqual(`${code} ${actualKey}`, fromMinorUnits(actual[actualKey], code), exp[expectedKey]);
  assertEqual(`${code} undated`, actual.undatedCount, code === "SAR" ? 120 : 170);
  for (let i = 1; i < transactions.length; i++) assertEqual(`${code} ordered sequence ${i + 1}`, transactions[i].sequenceNumber, i + 1);
  if (code === "SAR") {
    const voided = transactions.find((row) => row.sequenceNumber === 33);
    assertEqual("SAR row 33 review state", voided?.status ?? "missing", "VOIDED");
    assertEqual("SAR row 33 original amount", fromMinorUnits(voided?.amountMinor ?? 0n, code), "125.00");
    assertEqual("SAR row 14 corrected employee", transactions.find((row) => row.sequenceNumber === 14)?.partyName ?? "", "محمد صلاح");
    assertEqual("SAR row 14 review state", transactions.find((row) => row.sequenceNumber === 14)?.status ?? "", "UNDER_REVIEW");
    assertEqual("SAR row 35 expense preserved", fromMinorUnits(transactions.find((row) => row.sequenceNumber === 35)?.amountMinor ?? 0n, code), "125.00");
    assertEqual("SAR row 33 original source row", voided?.sourceRowNumber ?? 0, 34);
    const contractByNo = new Map(contracts.map((row) => [row.contractNumber, row]));
    for (const [number, wanted] of [["SA-009", "-80.00"], ["SA-011", "-670.00"]] as const) {
      const contract = contractByNo.get(number)!;
      const cost = transactions.filter((row) => row.contractId === contract.id && row.type === "شراء عقد").reduce((sum, row) => sum + row.amountMinor, 0n);
      assertEqual(`${number} negative gross interest`, fromMinorUnits(contract.originalAmountMinor - cost, code), wanted);
    }
  } else {
    assertEqual("YER row 120 status", transactions.find((row) => row.sequenceNumber === 120)?.status ?? "", "PENDING");
    const ayad = contracts.filter((row) => ["YE-010", "YE-013"].includes(row.contractNumber));
    assertEqual("YER contracts preserve independent Ayad records", ayad.length, 2);
    assertEqual("YER Ayad contracts share customer profile", ayad[0].customerId, ayad[1].customerId);
    assertEqual("YER Ayad display names remain separate", ayad.map((row) => row.registeredName).join("/"), "أياد/أياد 2");
    const ye004 = contracts.find((row) => row.contractNumber === "YE-004")!;
    assertEqual("YE-004 overcollection", fromMinorUnits(actual.byContract[ye004.id].excessMinor, code), "18500.00");
    const ye005 = contracts.find((row) => row.contractNumber === "YE-005")!;
    const cost = transactions.filter((row) => row.contractId === ye005.id && row.type === "شراء عقد").reduce((sum, row) => sum + row.amountMinor, 0n);
    assertEqual("YE-005 negative gross interest", fromMinorUnits(ye005.originalAmountMinor - cost, code), "-21000.00");
  }
  console.log(`${code} verified: ${transactions.length} transactions, ${contracts.length} contracts, reconciliation ${fromMinorUnits(actual.reconciliationDifferenceMinor, code)}.`);
}

const admin = await prisma.user.findUnique({ where: { username: "admin" } });
if (!admin || admin.role !== "ADMIN") throw new Error("Default administrator is missing.");
console.log("Default administrator exists.");
await prisma.$disconnect();
