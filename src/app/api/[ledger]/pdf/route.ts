import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { resolveLedger } from "@/lib/ledger";
import { prisma } from "@/lib/prisma";
import { loadModuleData } from "@/lib/data";
import { amountInArabicWords, fromMinorUnits } from "@/lib/accounting/engine";
import { modules } from "@/lib/modules";

const esc = (value: unknown) => String(value ?? "—").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char]!));

export async function GET(request: Request, context: { params: Promise<{ ledger: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { ledger: route } = await context.params; const ledger = await resolveLedger(route);
  const url = new URL(request.url); const moduleKey = url.searchParams.get("module") ?? "final-report";
  if (!modules.some((item) => item.key === moduleKey)) return NextResponse.json({ error: "التقرير غير معروف." }, { status: 404 });
  let html: string;
  if (moduleKey === "receipts" && url.searchParams.has("sequence")) {
    const sequence = Number(url.searchParams.get("sequence"));
    const entry = await prisma.transaction.findFirst({ where: { ledgerCode: ledger.code, sequenceNumber: sequence, type: "تحصيل قسط", status: { notIn: ["VOIDED", "REVERSED"] } }, include: { contract: { include: { customer: true } } } });
    if (!entry) return NextResponse.json({ error: "حركة التحصيل غير موجودة في هذا الدفتر." }, { status: 404 });
    const amount = fromMinorUnits(entry.amountMinor, ledger.code as "SAR" | "YER");
    const currencyName = ledger.code === "SAR" ? "ريال سعودي" : "ريال يمني";
    const words = amountInArabicWords(entry.amountMinor, ledger.code as "SAR" | "YER");
    html = `<section class="receipt"><h1>سند قبض</h1><p>الرقم: ${entry.sequenceNumber}</p><p>النظام: ${esc(ledger.name)} (${ledger.code})</p><p>استلمنا من: ${esc(entry.contract?.customer.name ?? entry.partyName)}</p><p>رقم العقد: ${esc(entry.contract?.contractNumber)}</p><p>التاريخ: ${esc(entry.date?.toISOString().slice(0, 10))}</p><p>المبلغ: ${esc(amount)} ${currencyName}</p><p>كتابةً: ${esc(words)}</p><p>طريقة الدفع: ${esc(entry.paymentMethod)}</p><p>المرجع: ${esc(entry.reference)}</p><p>ملاحظات: ${esc(entry.description)}</p><div class="signatures"><span>توقيع المستلم</span><span>توقيع المحاسب</span><span>اعتماد المدير</span></div></section>`;
  } else {
    const data = await loadModuleData(ledger.code as "SAR" | "YER", moduleKey);
    const rows = data.rows as Record<string, unknown>[];
    const title = modules.find((item) => item.key === moduleKey)?.title ?? "التقرير المالي";
    const keys = Object.keys(rows[0] ?? {}).filter((key) => !["id", "customerId"].includes(key));
    const headers = keys.map((key) => `<th>${esc(key)}</th>`).join("");
    const body = rows.map((row) => `<tr>${keys.map((key) => `<td>${esc(key.endsWith("Minor") ? fromMinorUnits(String(row[key] ?? 0), ledger.code as "SAR" | "YER") : row[key])}</td>`).join("")}</tr>`).join("");
    html = `<h1>${esc(title)} · ${ledger.code}</h1><p>عدد السجلات: ${rows.length}</p><table><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table>`;
  }
  const cairoFont = (await readFile(path.join(process.cwd(), "node_modules/@fontsource/cairo/files/cairo-arabic-400-normal.woff2"))).toString("base64");
  const document = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>@font-face{font-family:Cairo;src:url(data:font/woff2;base64,${cairoFont}) format('woff2');font-weight:400}@page{size:A4;margin:16mm}body{font-family:Cairo,Tahoma,Arial,sans-serif;color:#172033;font-size:12px}h1{text-align:center;color:#173f79;margin:0 0 24px}.receipt{max-width:720px;margin:30px auto;border:1px solid #aab8ca;padding:30px;border-radius:8px}.receipt p{border-bottom:1px dotted #cbd5e1;padding:9px 0;font-size:14px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #d5dbe5;padding:6px;text-align:right}th{background:#edf3fb}.signatures{display:flex;justify-content:space-between;margin-top:60px;padding-top:12px}</style></head><body>${html}</body></html>`;
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ locale: "ar-SA" }); await page.setContent(document, { waitUntil: "networkidle" });
      const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
      return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${moduleKey}-${ledger.code}.pdf"` } });
    } finally { await browser.close(); }
  } catch (error) {
    return NextResponse.json({ error: `تعذر إنشاء PDF. ثبّت متصفح Chromium باستخدام npx playwright install chromium. ${error instanceof Error ? error.message : ""}` }, { status: 503 });
  }
}
