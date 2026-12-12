import { describe, expect, it } from "vitest";
import { amountInArabicWords, calculateLedger, Movement, toMinorUnits } from "@/lib/accounting/engine";

describe("محرك المحاسبة", () => {
  it("يحسب سيناريو العقد السعودي SA-013 بدقة", () => {
    const totals = calculateLedger([
      { type: Movement.purchase, amountMinor: 68000n }, { type: Movement.commission, amountMinor: 2000n },
      { type: Movement.collection, amountMinor: 30000n, contractId: "SA-013" },
      { type: Movement.distribution, amountMinor: 5000n },
    ], [{ id: "SA-013", originalAmountMinor: 100000n }]);
    expect(totals.grossInterestMinor).toBe(32000n);
    expect(totals.netProfitMinor).toBe(30000n);
    expect(totals.customerReceivablesMinor).toBe(70000n);
    expect(totals.excessCollectionsMinor).toBe(0n);
    expect(totals.distributionsMinor).toBe(5000n);
    expect(totals.retainedProfitMinor).toBe(25000n);
    expect(totals.cashBalanceMinor).toBe(-45000n);
    expect(totals.reconciliationDifferenceMinor).toBe(0n);
  });

  it("يستبعد تصحيحي القيد المتقابلين من الربح ويوازن أثر النقد", () => {
    const totals = calculateLedger([{ type: Movement.correctionIn, amountMinor: 3000n }, { type: Movement.correctionOut, amountMinor: 3000n }], []);
    expect(totals.cashBalanceMinor).toBe(0n); expect(totals.netProfitMinor).toBe(0n);
    expect(totals.reconciliationDifferenceMinor).toBe(0n);
  });

  it("لا يعطي القيد الملغى أثراً نقدياً أو ربحياً", () => {
    const totals = calculateLedger([{ type: Movement.unknownIn, amountMinor: 12500n, status: "VOIDED" }], []);
    expect(totals.cashInMinor).toBe(0n); expect(totals.pendingMinor).toBe(0n);
    expect(totals.reconciliationDifferenceMinor).toBe(0n);
  });

  it("يعامل السلفة كأصل ويخفضها بالتحصيل", () => {
    const totals = calculateLedger([{ type: Movement.advance, amountMinor: 10000n }, { type: Movement.advanceRepayment, amountMinor: 4000n }], []);
    expect(totals.employeeAdvancesMinor).toBe(6000n); expect(totals.expensesMinor).toBe(0n);
    expect(totals.netProfitMinor).toBe(0n); expect(totals.reconciliationDifferenceMinor).toBe(0n);
  });

  it("يعيد تصنيف المبلغ المعلق إلى إيراد بلا تكرار النقد", () => {
    const totals = calculateLedger([
      { type: Movement.unknownIn, amountMinor: 157800n },
      { type: Movement.approvePending, amountMinor: 50000n, approvalTarget: "otherIncome" },
    ], []);
    expect(totals.cashInMinor).toBe(157800n); expect(totals.pendingMinor).toBe(107800n);
    expect(totals.netProfitMinor).toBe(50000n); expect(totals.reconciliationDifferenceMinor).toBe(0n);
  });

  it("يظهر التحصيل الزائد مستقلاً عن مستحق العميل", () => {
    const totals = calculateLedger([{ type: Movement.collection, amountMinor: 120000n, contractId: "C1" }], [{ id: "C1", originalAmountMinor: 100000n }]);
    expect(totals.customerReceivablesMinor).toBe(0n); expect(totals.excessCollectionsMinor).toBe(20000n);
    expect(totals.reconciliationDifferenceMinor).toBe(0n);
  });

  it("يحسب تعديل العقد وتكلفته وربحه", () => {
    const totals = calculateLedger([
      { type: Movement.discount, amountMinor: 10000n, contractId: "C1" },
      { type: Movement.purchase, amountMinor: 50000n, contractId: "C1" },
      { type: Movement.collection, amountMinor: 70000n, contractId: "C1" },
    ], [{ id: "C1", originalAmountMinor: 100000n }]);
    expect(totals.contractValueMinor).toBe(90000n); expect(totals.grossInterestMinor).toBe(40000n);
    expect(totals.customerReceivablesMinor).toBe(20000n); expect(totals.reconciliationDifferenceMinor).toBe(0n);
  });

  it("يرفض الدقة الزائدة لليمني بعد تحويلها إلى وحدات صحيحة بالسياسة المحددة", () => {
    expect(toMinorUnits("12.5", "SAR")).toBe(1250n); expect(toMinorUnits("12", "YER")).toBe(1200n);
  });
});

describe("التفقيط العربي", () => {
  it("يذكر الريال السعودي والهللة", () => {
    const words = amountInArabicWords(12345n, "SAR");
    expect(words).toContain("ريال سعودي"); expect(words).toContain("هللة");
    expect(words).toContain("مائة وثلاثة وعشرون");
  });
  it("يذكر الريال اليمني دون وحدة كسرية", () => {
    expect(amountInArabicWords(100000n, "YER")).toContain("ريال يمني");
    expect(amountInArabicWords(100000n, "YER")).not.toContain("فلس");
    expect(amountInArabicWords(100050n, "YER")).toContain("فلس");
  });
});
