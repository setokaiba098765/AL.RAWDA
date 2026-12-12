import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { resolveLedger } from "@/lib/ledger";
import { loadModuleData } from "@/lib/data";
import { modules } from "@/lib/modules";

const labels: Record<string, string> = {
  sequenceNumber: "رقم الحركة", sourceRowNumber: "رقم المصدر", date: "التاريخ", type: "نوع الحركة", contractNumber: "رقم العقد",
  partyName: "العميل/الطرف", installmentMonth: "شهر القسط", amountMinor: "المبلغ بوحدة العملة الصغرى",
  cashInMinor: "الوارد بوحدة العملة الصغرى", cashOutMinor: "الصادر بوحدة العملة الصغرى", runningBalanceMinor: "الرصيد التراكمي بوحدة العملة الصغرى",
  reference: "المرجع", description: "البيان", paymentMethod: "طريقة الدفع", status: "الحالة",
  customer: "العميل", registeredName: "الاسم المسجل على العقد", saleAmount: "قيمة البيع الأصلية بوحدة العملة الصغرى", adjustedSaleAmount: "قيمة العقد المعدلة بوحدة العملة الصغرى",
  purchaseAmount: "تكلفة الشراء بوحدة العملة الصغرى", commissionAmount: "العمولة بوحدة العملة الصغرى",
  grossInterest: "الفائدة الإجمالية بوحدة العملة الصغرى", netInterest: "صافي الفائدة بوحدة العملة الصغرى",
  paid: "المدفوع بوحدة العملة الصغرى", remaining: "المتبقي بوحدة العملة الصغرى", excess: "التحصيل الزائد بوحدة العملة الصغرى",
};

export async function GET(request: Request, context: { params: Promise<{ ledger: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { ledger: route } = await context.params; const ledger = await resolveLedger(route);
  const moduleKey = new URL(request.url).searchParams.get("module") ?? "transactions";
  if (!modules.some((item) => item.key === moduleKey)) return NextResponse.json({ error: "التقرير غير معروف." }, { status: 404 });
  const data = await loadModuleData(ledger.code as "SAR" | "YER", moduleKey);
  const rows = data.rows as Record<string, unknown>[];
  const workbook = new ExcelJS.Workbook(); workbook.creator = "النظام المالي المتكامل"; workbook.created = new Date();
  const sheet = workbook.addWorksheet(moduleKey === "transactions" ? "الحركات" : moduleKey.slice(0, 25), { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  const keys = Object.keys(rows[0] ?? {}).filter((key) => key !== "id" && key !== "customerId");
  sheet.addRow(keys.map((key) => labels[key] ?? key));
  for (const row of rows) sheet.addRow(keys.map((key) => {
    const value = row[key];
    if (value === null || value === undefined) return "";
    if (typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value)) return value.slice(0, 10);
    return value;
  }));
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  sheet.getRow(1).alignment = { vertical: "middle", horizontal: "right" };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, rows.length + 1), column: Math.max(1, keys.length) } };
  sheet.columns.forEach((column, index) => { column.width = Math.min(42, Math.max(14, ...sheet.getColumn(index + 1).values.slice(1).map((value) => String(value ?? "").length + 2))); });
  sheet.views = [{ rightToLeft: true, state: "frozen", ySplit: 1 }];
  sheet.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `report-${ledger.code}-${moduleKey}.xlsx`;
  return new NextResponse(new Uint8Array(buffer), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${filename}"`,
  } });
}
