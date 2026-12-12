import Decimal from "decimal.js";

export type CurrencyCode = "SAR" | "YER";
export type EntryStatus = "ACTIVE" | "VOIDED" | "REVERSED" | "PENDING" | "UNDER_REVIEW";

export const Movement = {
  sale: "تسجيل عقد بيع",
  discount: "إلغاء/تخفيض عقد",
  purchase: "شراء عقد",
  collection: "تحصيل قسط",
  commission: "عمولة مبيعات",
  expense: "مصروف عام",
  capitalIn: "رأس مال - إضافة",
  capitalOut: "رأس مال - سحب",
  distribution: "توزيع أرباح للمالك",
  advance: "سلفة موظف",
  advanceRepayment: "تحصيل سلفة موظف",
  unknownIn: "توريد مجهول المصدر",
  nonOperatingIn: "وارد غير تشغيلي",
  nonOperatingOut: "صادر غير تشغيلي",
  correctionIn: "وارد تصحيح قيد",
  correctionOut: "صادر تصحيح قيد",
  customerRecovery: "استرداد من عميل",
  customerRefund: "رد مبلغ لعميل",
  otherIncome: "إيراد آخر معتمد",
  pending: "مبالغ معلقة",
  approvePending: "اعتماد مبلغ معلق",
  adjustment: "تسوية أو تصحيح",
} as const;

const cashInTypes = new Set<string>([
  Movement.collection, Movement.capitalIn, Movement.advanceRepayment, Movement.unknownIn,
  Movement.nonOperatingIn, Movement.correctionIn, Movement.customerRecovery, Movement.otherIncome,
  Movement.pending,
]);
const cashOutTypes = new Set<string>([
  Movement.purchase, Movement.commission, Movement.expense, Movement.capitalOut,
  Movement.distribution, Movement.advance, Movement.nonOperatingOut, Movement.correctionOut,
  Movement.customerRefund,
]);

export interface AccountingEntry {
  type: string;
  amountMinor: bigint | number | string;
  status?: EntryStatus | string;
  contractId?: string | null;
  approvalTarget?: string | null;
}

export interface AccountingContract {
  id: string;
  originalAmountMinor: bigint | number | string;
}
export interface AccountingMovementType { label: string; cashDirection: "IN" | "OUT" | "NONE" | string; profitCategory: string }

export interface LedgerTotals {
  cashInMinor: bigint;
  cashOutMinor: bigint;
  cashBalanceMinor: bigint;
  contractValueMinor: bigint;
  purchaseCostMinor: bigint;
  grossInterestMinor: bigint;
  commissionsMinor: bigint;
  expensesMinor: bigint;
  otherIncomeMinor: bigint;
  netProfitMinor: bigint;
  collectionsMinor: bigint;
  customerReceivablesMinor: bigint;
  excessCollectionsMinor: bigint;
  capitalNetMinor: bigint;
  employeeAdvancesMinor: bigint;
  pendingMinor: bigint;
  distributionsMinor: bigint;
  retainedProfitMinor: bigint;
  nonOperatingNetMinor: bigint;
  assetsMinor: bigint;
  sourcesMinor: bigint;
  reconciliationDifferenceMinor: bigint;
  contractCount: number;
  transactionCount: number;
  undatedCount: number;
  byContract: Record<string, { collectedMinor: bigint; valueMinor: bigint; remainingMinor: bigint; excessMinor: bigint }>;
}

const dec = (value: bigint | number | string) => new Decimal(value.toString());
const big = (value: Decimal) => BigInt(value.toFixed(0));
const zero = () => new Decimal(0);
const included = (status?: string) => status !== "VOIDED" && status !== "REVERSED";

export function calculateLedger(entries: AccountingEntry[], contracts: AccountingContract[], customTypes: AccountingMovementType[] = []): LedgerTotals {
  let cashIn = zero(); let cashOut = zero(); let purchases = zero(); let commissions = zero();
  let expenses = zero(); let collections = zero(); let capitalIn = zero(); let capitalOut = zero();
  let advances = zero(); let advanceRepayments = zero(); let pending = zero(); let distributions = zero();
  let otherIncome = zero(); let correctionsIn = zero(); let correctionsOut = zero();
  let nonOpIn = zero(); let nonOpOut = zero();
  const collected = new Map<string, Decimal>();
  const contractValues = new Map<string, Decimal>();
  const builtInTypes = new Set<string>(Object.values(Movement));
  const customTypeMap = new Map(customTypes.map((type) => [type.label, type]));

  for (const contract of contracts) contractValues.set(contract.id, dec(contract.originalAmountMinor));
  for (const entry of entries) {
    if (!included(entry.status)) continue;
    const amount = dec(entry.amountMinor);
    if (cashInTypes.has(entry.type)) cashIn = cashIn.plus(amount);
    if (cashOutTypes.has(entry.type)) cashOut = cashOut.plus(amount);
    if (!builtInTypes.has(entry.type)) {
      const custom = customTypeMap.get(entry.type);
      if (custom) {
        if (custom.cashDirection === "IN") cashIn = cashIn.plus(amount);
        if (custom.cashDirection === "OUT") cashOut = cashOut.plus(amount);
        if (custom.profitCategory === "PROFIT") otherIncome = otherIncome.plus(amount);
        if (custom.profitCategory === "EXPENSE") expenses = expenses.plus(amount);
        if (custom.profitCategory === "PENDING") pending = pending.plus(amount);
        if (custom.profitCategory === "NON_OPERATING") {
          if (custom.cashDirection === "IN") nonOpIn = nonOpIn.plus(amount);
          if (custom.cashDirection === "OUT") nonOpOut = nonOpOut.plus(amount);
        }
        if (custom.profitCategory === "COLLECTION") {
          collections = collections.plus(amount);
          if (entry.contractId) collected.set(entry.contractId, (collected.get(entry.contractId) ?? zero()).plus(amount));
        }
        if (custom.profitCategory === "CAPITAL") {
          if (custom.cashDirection === "OUT") capitalOut = capitalOut.plus(amount); else capitalIn = capitalIn.plus(amount);
        }
      }
      continue;
    }
    switch (entry.type) {
      case Movement.sale: break;
      case Movement.discount:
        if (entry.contractId) contractValues.set(entry.contractId, (contractValues.get(entry.contractId) ?? zero()).minus(amount));
        break;
      case Movement.purchase: purchases = purchases.plus(amount); break;
      case Movement.commission: commissions = commissions.plus(amount); break;
      case Movement.expense: expenses = expenses.plus(amount); break;
      case Movement.collection:
        collections = collections.plus(amount);
        if (entry.contractId) collected.set(entry.contractId, (collected.get(entry.contractId) ?? zero()).plus(amount));
        break;
      case Movement.capitalIn: capitalIn = capitalIn.plus(amount); break;
      case Movement.capitalOut: capitalOut = capitalOut.plus(amount); break;
      case Movement.advance: advances = advances.plus(amount); break;
      case Movement.advanceRepayment: advanceRepayments = advanceRepayments.plus(amount); break;
      case Movement.unknownIn:
      case Movement.nonOperatingIn:
      case Movement.pending: pending = pending.plus(amount); break;
      case Movement.approvePending:
        pending = pending.minus(amount);
        if (entry.approvalTarget === "otherIncome") otherIncome = otherIncome.plus(amount);
        else if (entry.approvalTarget === "capitalIn") capitalIn = capitalIn.plus(amount);
        else if (entry.approvalTarget === "collection") {
          collections = collections.plus(amount);
          if (entry.contractId) collected.set(entry.contractId, (collected.get(entry.contractId) ?? zero()).plus(amount));
        }
        break;
      case Movement.otherIncome: otherIncome = otherIncome.plus(amount); break;
      case Movement.distribution: distributions = distributions.plus(amount); break;
      case Movement.correctionIn: correctionsIn = correctionsIn.plus(amount); break;
      case Movement.correctionOut: correctionsOut = correctionsOut.plus(amount); break;
      case Movement.nonOperatingOut:
      case Movement.customerRefund: nonOpOut = nonOpOut.plus(amount); break;
      case Movement.customerRecovery: nonOpIn = nonOpIn.plus(amount); break;
    }
  }

  const contractValue = [...contractValues.values()].reduce((sum, amount) => sum.plus(amount), zero());
  const grossInterest = contractValue.minus(purchases);
  const netProfit = grossInterest.minus(commissions).minus(expenses).plus(otherIncome);
  const advancesNet = advances.minus(advanceRepayments);
  let receivables = zero(); let excess = zero();
  const byContract: LedgerTotals["byContract"] = {};
  for (const [id, value] of contractValues) {
    const paid = collected.get(id) ?? zero();
    const remaining = Decimal.max(0, value.minus(paid));
    const over = Decimal.max(0, paid.minus(value));
    receivables = receivables.plus(remaining); excess = excess.plus(over);
    byContract[id] = { collectedMinor: big(paid), valueMinor: big(value), remainingMinor: big(remaining), excessMinor: big(over) };
  }
  const cash = cashIn.minus(cashOut);
  const capital = capitalIn.minus(capitalOut);
  const retained = netProfit.minus(distributions);
  const nonOperatingNet = correctionsIn.minus(correctionsOut).plus(nonOpIn).minus(nonOpOut);
  const assets = cash.plus(receivables).plus(advancesNet);
  const sources = capital.plus(netProfit).minus(distributions).plus(pending).plus(nonOperatingNet).plus(excess);
  return {
    cashInMinor: big(cashIn), cashOutMinor: big(cashOut), cashBalanceMinor: big(cash),
    contractValueMinor: big(contractValue), purchaseCostMinor: big(purchases), grossInterestMinor: big(grossInterest),
    commissionsMinor: big(commissions), expensesMinor: big(expenses), otherIncomeMinor: big(otherIncome),
    netProfitMinor: big(netProfit), collectionsMinor: big(collections), customerReceivablesMinor: big(receivables),
    excessCollectionsMinor: big(excess), capitalNetMinor: big(capital), employeeAdvancesMinor: big(advancesNet),
    pendingMinor: big(pending), distributionsMinor: big(distributions), retainedProfitMinor: big(retained),
    nonOperatingNetMinor: big(nonOperatingNet), assetsMinor: big(assets), sourcesMinor: big(sources),
    reconciliationDifferenceMinor: big(assets.minus(sources)), contractCount: contracts.length,
    transactionCount: entries.length, undatedCount: entries.filter((entry) => !(entry as AccountingEntry & { date?: Date | null }).date).length,
    byContract,
  };
}

export function toMinorUnits(amount: string | number, currency: CurrencyCode): bigint {
  const scale = currency === "SAR" || currency === "YER" ? 2 : 0;
  return BigInt(new Decimal(String(amount)).mul(new Decimal(10).pow(scale)).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0));
}

export function fromMinorUnits(amount: bigint | number | string, currency: CurrencyCode): string {
  const scale = currency === "SAR" || currency === "YER" ? 2 : 0;
  return dec(amount).div(new Decimal(10).pow(scale)).toFixed(scale);
}

const ones = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"];
const tens = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const hundreds = ["", "مائة", "مئتان", "ثلاثمائة", "أربعمائة", "خمسمائة", "ستمائة", "سبعمائة", "ثمانمائة", "تسعمائة"];
function underThousand(value: number): string {
  if (value === 0) return "";
  const h = Math.floor(value / 100); const rest = value % 100;
  const bits = [hundreds[h]];
  if (rest < 20) bits.push(ones[rest]);
  else bits.push(ones[rest % 10], tens[Math.floor(rest / 10)]);
  return bits.filter(Boolean).join(" و");
}

function integerArabic(value: bigint): string {
  if (value === 0n) return "صفر";
  const chunks: string[] = []; let n = value; let index = 0;
  while (n > 0n) {
    const chunk = Number(n % 1000n); n /= 1000n;
    if (chunk) {
      const word = underThousand(chunk);
      if (index === 1) chunks.unshift(chunk === 1 ? "ألف" : chunk === 2 ? "ألفان" : chunk < 11 ? `${word} آلاف` : `${word} ألف`);
      else if (index === 2) chunks.unshift(chunk === 1 ? "مليون" : chunk === 2 ? "مليونان" : `${word} مليون`);
      else if (index === 3) chunks.unshift(chunk === 1 ? "مليار" : `${word} مليار`);
      else chunks.unshift(word);
    }
    index++;
  }
  return chunks.join(" و");
}

export function amountInArabicWords(amountMinor: bigint | number | string, currency: CurrencyCode): string {
  const scale = currency === "SAR" || currency === "YER" ? 2 : 0;
  const total = dec(amountMinor);
  const divisor = new Decimal(10).pow(scale);
  const major = BigInt(total.div(divisor).floor().toFixed(0));
  const minor = scale ? BigInt(total.mod(divisor).abs().toFixed(0)) : 0n;
  const majorLabel = currency === "SAR" ? "ريال سعودي" : "ريال يمني";
  const minorLabel = currency === "SAR" ? "هللة" : "فلس";
  const parts = [`${integerArabic(major)} ${majorLabel}`];
  if (minor > 0n) parts.push(`${integerArabic(minor)} ${minorLabel}`);
  return parts.join(" و");
}
