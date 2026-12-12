"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FilePlus2, Printer, Search, ShieldAlert, X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Row = Record<string, unknown>;
type Props = {
  moduleKey: string; title: string; ledgerRoute: string; role: string; rows: Row[];
  totals: Record<string, string | number>; monthly: { month: string; amount: string }[];
  profitByDate: { month: string; amount: number }[]; customers: { id: string; name: string }[];
  contractOptions: { id: string; contractNumber: string; customerId: string }[]; currency: string; movementTypes: string[];
};

const fields: Record<string, string> = {
  sequenceNumber: "رقم الحركة", sourceRowNumber: "رقم المصدر", date: "التاريخ", type: "نوع الحركة", contractNumber: "رقم العقد",
  partyName: "العميل / الطرف", installmentMonth: "شهر القسط", amountMinor: "المبلغ", reference: "المرجع / الإيصال",
  description: "البيان والملاحظات", paymentMethod: "طريقة الدفع", status: "الحالة", auditReason: "سبب المراجعة / الإلغاء",
  sourceExcelRow: "سطر Excel", cashInMinor: "وارد", cashOutMinor: "صادر", customer: "العميل", registeredName: "الاسم بالعقد",
  saleAmount: "قيمة البيع الأصلية", adjustedSaleAmount: "قيمة العقد المعدلة", purchaseAmount: "تكلفة الشراء", commissionAmount: "العمولة", grossInterest: "الفائدة الإجمالية",
  netInterest: "صافي الفائدة", paid: "إجمالي المدفوع", remaining: "المتبقي", excess: "التحصيل الزائد", name: "الاسم",
  contractCount: "عدد العقود", totalDebt: "إجمالي المديونية", totalPaid: "إجمالي السداد", month: "الشهر", action: "الإجراء",
  scheduleCount: "أقساط مجدولة",
  entity: "السجل", entityId: "معرّف السجل", reason: "السبب", createdAt: "وقت التسجيل", username: "اسم المستخدم",
  role: "الدور", active: "الحالة", recordType: "نوع السجل", report: "التقرير", module: "الوحدة", value: "القيمة",
  beforeData: "قبل التغيير", afterData: "بعد التغيير", runningBalanceMinor: "الرصيد التراكمي",
};
const statusNames: Record<string, string> = { ACTIVE: "نشط", VOIDED: "ملغى تدقيقيًا", REVERSED: "معكوس", PENDING: "معلق", UNDER_REVIEW: "قيد المراجعة", DUE: "مستحق" };
const metricLabels: Record<string, string> = {
  cashBalanceMinor: "رصيد الصندوق", contractValueMinor: "قيمة العقود", grossInterestMinor: "الفائدة قبل العمولات",
  netProfitMinor: "صافي ربح المشروع", collectionsMinor: "تحصيلات العملاء", customerReceivablesMinor: "المتبقي على العملاء",
  excessCollectionsMinor: "التحصيلات الزائدة", commissionsMinor: "العمولات", expensesMinor: "المصروفات العامة",
  capitalNetMinor: "صافي رأس المال", employeeAdvancesMinor: "سلف الموظفين", pendingMinor: "المبالغ المعلقة",
  distributionsMinor: "توزيعات الأرباح", retainedProfitMinor: "الأرباح غير المسحوبة", transactionCount: "عدد الحركات",
};
const majorMetrics = Object.keys(metricLabels);
const monthHeaders = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const monthField = (key: string) => /^m\d+$/.test(key) ? monthHeaders[Number(key.slice(1))] ?? key : key === "downPayment" ? "مقدم" : key === "unspecified" ? "غير محدد" : fields[key] ?? key;
const displayAmount = (value: unknown, currency: string) => {
  const text = String(value ?? "0");
  const [integer, fraction] = text.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped}${fraction ? `.${fraction}` : ""} ${currency}`;
};
const formatMinor = (value: unknown, currency: string) => {
  const n = BigInt(String(value ?? 0)); const scale = 2;
  const sign = n < 0n ? "−" : ""; const abs = n < 0n ? -n : n; const unit = 10n ** BigInt(scale);
  const major = (abs / unit).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const minor = scale ? `.${(abs % unit).toString().padStart(scale, "0")}` : "";
  return `${sign}${major}${minor} ${currency}`;
};
const isMoneyKey = (key: string) => /Minor$/.test(key) || /^m\d+$/.test(key) || ["saleAmount", "adjustedSaleAmount", "purchaseAmount", "commissionAmount", "grossInterest", "netInterest", "paid", "remaining", "excess", "totalDebt", "totalPaid"].includes(key);

export function ModuleClient(props: Props) {
  const { moduleKey, title, ledgerRoute, role, rows, totals, monthly, profitByDate, customers, contractOptions, currency, movementTypes } = props;
  const router = useRouter();
  const [query, setQuery] = useState(""); const [sortKey, setSortKey] = useState(""); const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc"); const [dialog, setDialog] = useState(false); const [approvalOpen, setApprovalOpen] = useState(false); const [scheduleOpen, setScheduleOpen] = useState(false); const [saving, setSaving] = useState(false); const [message, setMessage] = useState("");
  const [transaction, setTransaction] = useState({ type: "تحصيل قسط", date: "", contractNumber: "", partyName: "", installmentMonth: "", amount: "", reference: "", description: "", paymentMethod: "نقداً" });
  const [contract, setContract] = useState({ customerName: "", amount: "", date: "" });
  const [approval, setApproval] = useState({ sourceId: "", amount: "", target: "otherIncome", date: "", contractNumber: "", reason: "" });
  const [schedule, setSchedule] = useState({ contractId: "", contractNumber: "", amount: "", count: "", firstDueDate: "" });
  const [adminDialog, setAdminDialog] = useState(false);
  const [adminRecord, setAdminRecord] = useState({ username: "", name: "", password: "", role: "DATA_ENTRY", label: "", cashDirection: "NONE", profitCategory: "NON_OPERATING" });
  const restoreInput = useRef<HTMLInputElement>(null);
  const canEnter = role === "ADMIN" || role === "DATA_ENTRY"; const admin = role === "ADMIN";
  const filtered = useMemo(() => rows.filter((row) => Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(query.toLowerCase())))
    .sort((a, b) => {
      if (!sortKey) return 0;
      const left = String(a[sortKey] ?? ""); const right = String(b[sortKey] ?? "");
      const numeric = /^-?\d+$/.test(left) && /^-?\d+$/.test(right);
      const order = numeric ? (BigInt(left) < BigInt(right) ? -1 : BigInt(left) > BigInt(right) ? 1 : 0) : left.localeCompare(right, "ar");
      return sortDirection === "asc" ? order : -order;
    }), [rows, query, sortKey, sortDirection]);
  const columns = useMemo(() => {
    const omitted = new Set(["id", "customerId"]);
    const preferred = moduleKey === "collections"
      ? ["contractNumber", "customer", ...Array.from({ length: 12 }, (_, i) => `m${i}`), "downPayment", "unspecified", "totalPaid", "remaining"]
      : moduleKey === "transactions" || moduleKey === "cashbox" || moduleKey === "receipts"
      ? ["sequenceNumber", "date", "type", "contractNumber", "partyName", "installmentMonth", "amountMinor", "cashInMinor", "cashOutMinor", "runningBalanceMinor", "reference", "paymentMethod", "status"]
      : moduleKey === "contracts" || moduleKey === "customer-list"
        ? ["contractNumber", "customer", "registeredName", "saleAmount", "adjustedSaleAmount", "purchaseAmount", "grossInterest", "commissionAmount", "netInterest", "paid", "remaining", "excess", "scheduleCount", "status"]
        : Object.keys(filtered[0] ?? {}).filter((key) => !omitted.has(key));
    return preferred.filter((key) => !omitted.has(key) && filtered.some((row) => key in row));
  }, [filtered, moduleKey]);

  const exportExcel = () => { window.location.href = `/api/${ledgerRoute}/export?module=${encodeURIComponent(moduleKey)}`; };
  const print = () => window.print();
  async function submitRecord(event: React.FormEvent) {
    event.preventDefault(); setMessage(""); setSaving(true);
    try {
      const url = moduleKey === "contracts" ? `/api/${ledgerRoute}/contracts` : `/api/${ledgerRoute}/transactions`;
      const body = moduleKey === "contracts" ? contract : transaction;
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حفظ السجل.");
      setDialog(false); setMessage("تم حفظ السجل وتوثيقه."); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر حفظ السجل."); }
    finally { setSaving(false); }
  }
  async function cancelTransaction(id: string) {
    const reason = window.prompt("اكتب سبب الإلغاء التدقيقي:"); if (!reason?.trim()) return;
    const response = await fetch(`/api/${ledgerRoute}/transactions/${id}/void`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
    if (!response.ok) { const body = await response.json(); setMessage(body.error ?? "تعذر إلغاء القيد."); }
    else { setMessage("تم إلغاء القيد تدقيقيًا دون حذفه."); router.refresh(); }
  }
  async function backup() {
    const response = await fetch(`/api/${ledgerRoute}/backup`, { method: "POST" });
    const body = await response.json(); setMessage(response.ok ? `تم إنشاء النسخة: ${body.filename}` : body.error);
  }
  async function approvePending(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setMessage("");
    try {
      const response = await fetch(`/api/${ledgerRoute}/pending/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(approval) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "تعذر اعتماد المبلغ.");
      setApprovalOpen(false); setMessage("تم اعتماد الجزء المحدد وتسجيل أثره التدقيقي."); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر اعتماد المبلغ."); }
    finally { setSaving(false); }
  }
  async function submitAdminRecord(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setMessage("");
    try {
      const path = moduleKey === "users" ? `/api/${ledgerRoute}/users` : `/api/${ledgerRoute}/settings/types`;
      const body = moduleKey === "users" ? adminRecord : { label: adminRecord.label, cashDirection: adminRecord.cashDirection, profitCategory: adminRecord.profitCategory };
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error ?? "تعذر الحفظ.");
      setAdminDialog(false); setMessage("تم حفظ التغيير وتسجيله في سجل التدقيق."); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر الحفظ."); }
    finally { setSaving(false); }
  }
  async function updateUser(row: Row) {
    const nextRole = window.prompt("أدخل الدور: ADMIN أو DATA_ENTRY أو READ_ONLY", String(row.role ?? "READ_ONLY"));
    if (!nextRole || !["ADMIN", "DATA_ENTRY", "READ_ONLY"].includes(nextRole)) return;
    const response = await fetch(`/api/${ledgerRoute}/users/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: nextRole }) });
    const body = await response.json(); if (!response.ok) { setMessage(body.error ?? "تعذر تعديل المستخدم."); return; }
    setMessage("تم تحديث الدور وتوثيقه."); router.refresh();
  }
  async function restoreBackup(file: File | null) {
    if (!file) return;
    try {
      const snapshot = JSON.parse(await file.text());
      const confirmation = window.prompt(`سيتم استبدال بيانات ${currency} فقط. اكتب RESTORE-${currency} للمتابعة.`);
      if (confirmation !== `RESTORE-${currency}`) return;
      const response = await fetch(`/api/${ledgerRoute}/backup/restore`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmation, backup: snapshot }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error ?? "تعذرت الاستعادة.");
      setMessage(`تمت الاستعادة: ${result.counts.transactions} حركة، ${result.counts.contracts} عقد.`); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذرت قراءة النسخة."); }
    finally { if (restoreInput.current) restoreInput.current.value = ""; }
  }
  async function submitSchedule(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setMessage("");
    try {
      const response = await fetch(`/api/${ledgerRoute}/contracts/${schedule.contractId}/schedules`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(schedule) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error ?? "تعذر تسجيل جدول الأقساط.");
      setScheduleOpen(false); setMessage(`تم تسجيل ${body.count} قسط مستقبلي للعقد ${schedule.contractNumber}.`); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تسجيل جدول الأقساط."); }
    finally { setSaving(false); }
  }

  const totalsText = (key: string) => {
    const val = totals[key]; return isMoneyKey(key) ? displayAmount(val, currency) : String(val ?? 0);
  };
  const isFinanceSummary = ["dashboard", "final-report", "reconciliation"].includes(moduleKey);
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><div className="mb-1 text-xs text-slate-500">الدفتر المالي / {currency}</div><h1 className="text-2xl font-bold">{title}</h1><p className="mt-1 text-sm text-slate-500">بيانات {currency} من دفتر مستقل محفوظ في قاعدة البيانات.</p></div>
      <div className="no-print flex flex-wrap gap-2"><button onClick={exportExcel} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50"><Download size={16}/>تصدير Excel</button><a href={`/api/${ledgerRoute}/pdf?module=${moduleKey}`} target="_blank" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50">PDF</a><button onClick={print} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50"><Printer size={16}/>طباعة</button>{admin && moduleKey === "settings" && <><button onClick={backup} className="rounded-lg bg-slate-800 px-3 py-2 text-sm text-white">نسخة احتياطية</button><button onClick={() => setAdminDialog(true)} className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">نوع حركة جديد</button><button onClick={() => restoreInput.current?.click()} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">استعادة JSON</button><input ref={restoreInput} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void restoreBackup(e.target.files?.[0] ?? null)}/></>}{admin && moduleKey === "users" && <button onClick={() => setAdminDialog(true)} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white"><FilePlus2 size={16}/>مستخدم جديد</button>}{canEnter && ["transactions", "contracts"].includes(moduleKey) && <button onClick={() => setDialog(true)} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white"><FilePlus2 size={16}/>{moduleKey === "contracts" ? "عقد جديد" : "حركة جديدة"}</button>}</div>
    </div>
    {message && <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">{message}</div>}
    {moduleKey === "dashboard" && <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">{majorMetrics.map((key) => <div key={key} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card"><div className="text-xs text-slate-500">{metricLabels[key]}</div><div className="mt-2 text-xl font-bold tabular-nums">{totalsText(key)}</div></div>)}</div>
      <div className="grid gap-4 xl:grid-cols-2"><ChartCard title="التحصيل حسب شهر القسط" data={monthly.map((row) => ({ month: row.month, value: Number(row.amount) }))}/><ChartCard title="الأرباح حسب شهر الحركة المؤرخة" data={profitByDate.map((row) => ({ month: row.month, value: row.amount }))} empty="لا توجد حركات مؤرخة. الأرباح التاريخية غير موزعة على أشهر ميلادية."/></div>
      <div className="grid gap-4 lg:grid-cols-2"><div className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h2 className="font-bold text-amber-900">تنبيهات المراجعة</h2><p className="mt-2 text-sm text-amber-800">{totals.undatedCount} حركة تاريخية بلا تاريخ. لم تُنشأ تواريخ تقديرية.</p><p className="mt-2 text-sm text-amber-800">{totals.negativeContractsCount} عقد بفائدة سالبة · {totals.excessContractsCount} عقد بتحصيل زائد · {totals.underReviewAdvanceCount} سلفة قيد المراجعة · {totals.pendingTransactionCount} مبلغ معلق.</p><p className="mt-2 text-sm text-amber-800">{totals.contractsWithBalanceCount} عقدًا عليها رصيد متبقٍ. لا تظهر أقساط متأخرة دون جدول استحقاق مسجل.</p></div><div className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">حالة السجل</h2><p className="mt-2 text-sm text-slate-600">عدد العقود: {totals.contractCount} · عدد الحركات: {totals.transactionCount}</p><p className="mt-2 text-sm text-slate-600">أرصدة العقد والصندوق مستقلة ضمن {currency}.</p></div></div>
    </>}
    {moduleKey === "reconciliation" && <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card"><h2 className="mb-4 text-lg font-bold">معادلة المطابقة المالية</h2><Equation label="الأصول الحسابية = الصندوق + مستحقات العملاء + سلف الموظفين" value={totalsText("assetsMinor")}/><Equation label="مصادر التمويل = رأس المال + الربح − التوزيعات + المعلقات + التسويات + التحصيل الزائد" value={totalsText("sourcesMinor")}/><Equation label="فرق المطابقة" value={totalsText("reconciliationDifferenceMinor")} alert={String(totals.reconciliationDifferenceMinor) !== "0"}/><div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">{String(totals.reconciliationDifferenceMinor) === "0" ? "المطابقة مكتملة وفق البيانات المسجلة." : "المطابقة غير مكتملة. راجع البنود المسجلة ولا تُجرِ تسوية آلية للفرق."}</div></div>}
    {moduleKey === "final-report" && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{["cashBalanceMinor", "customerReceivablesMinor", "employeeAdvancesMinor", "pendingMinor", "nonOperatingNetMinor", "assetsMinor", "capitalNetMinor", "netProfitMinor", "distributionsMinor", "excessCollectionsMinor", "sourcesMinor", "reconciliationDifferenceMinor"].map((key) => <div key={key} className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">{metricLabels[key] ?? key}</div><div className="mt-2 font-bold tabular-nums">{totalsText(key)}</div></div>)}</div>}
    {moduleKey === "collections" && <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">يعرض التحصيل حسب شهر القسط من الحركات الموجودة. خانات الأشهر بلا تحصيل تظهر فارغة في كشف العقد، ولا يعتمد النظام مواعيد استحقاق غير مسجلة.</div>}
    {moduleKey === "receipts" && <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">سند القبض يُنشأ من حركة تحصيل قائمة. رقم الحركة هو رقم السند، ويشمل المبلغ كتابةً بالعربية.</div>}
    {moduleKey === "users" && <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600"><ShieldAlert className="mb-2 text-blue-700" size={18}/>إدارة المستخدمين وسجل التدقيق لهذا الدفتر. صلاحية ADMIN مطلوبة لإضافة المستخدمين أو استعادة نسخة.</div>}
    {isFinanceSummary && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{["cashInMinor", "cashOutMinor", "cashBalanceMinor", "contractValueMinor", "purchaseCostMinor", "grossInterestMinor", "commissionsMinor", "expensesMinor", "netProfitMinor", "collectionsMinor", "customerReceivablesMinor", "excessCollectionsMinor", "capitalNetMinor", "employeeAdvancesMinor", "pendingMinor", "retainedProfitMinor"].map((key) => <div key={key} className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">{metricLabels[key] ?? key}</div><div className="mt-2 font-bold tabular-nums">{totalsText(key)}</div></div>)}</div>}

    <section className="print-content overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4"><div><h2 className="font-bold">{moduleKey === "dashboard" ? "مراجعة الحسابات والعقود" : "السجلات"}</h2><p className="mt-1 text-xs text-slate-500">{filtered.length} سجل ضمن دفتر {currency}</p></div><div className="relative w-full max-w-xs"><Search className="absolute right-3 top-2.5 text-slate-400" size={17}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="بحث في السجلات" className="w-full rounded-lg border border-slate-200 py-2 pr-9 pl-3 text-sm outline-none focus:border-blue-400"/></div></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[760px] border-collapse text-right text-sm"><thead className="bg-slate-50 text-xs text-slate-600"><tr>{columns.map((key) => <th key={key} className="whitespace-nowrap px-3 py-3 font-semibold"><button onClick={() => { setSortDirection(sortKey === key && sortDirection === "asc" ? "desc" : "asc"); setSortKey(key); }}>{fields[key] ?? monthField(key)}{sortKey === key ? (sortDirection === "asc" ? " ↑" : " ↓") : ""}</button></th>)}{admin && moduleKey === "transactions" && <th className="no-print px-3 py-3">إجراء</th>}{canEnter && moduleKey === "contracts" && <th className="no-print px-3 py-3">جدول الأقساط</th>}{admin && moduleKey === "users" && <th className="no-print px-3 py-3">إجراء</th>}{moduleKey === "receipts" && <th className="no-print px-3 py-3">السند</th>}</tr></thead><tbody>{filtered.map((row, index) => <tr key={String(row.id ?? index)} className={`border-t border-slate-100 hover:bg-slate-50/70 ${Number(row.netInterest ?? 0) < 0 ? "bg-red-50/70" : ""}`}>{columns.map((key) => <td key={key} className="max-w-72 whitespace-nowrap px-3 py-3 text-slate-700">{formatCell(key, row[key], currency)}</td>)}{admin && moduleKey === "transactions" && <td className="no-print whitespace-nowrap px-3 py-2">{row.type === "توريد مجهول المصدر" || row.type === "مبالغ معلقة" || row.type === "وارد غير تشغيلي" ? <button onClick={() => { setApproval({ sourceId: String(row.id), amount: "", target: "otherIncome", date: new Date().toISOString().slice(0, 10), contractNumber: "", reason: "" }); setApprovalOpen(true); }} className="rounded-lg px-2 py-1 text-xs text-blue-700 hover:bg-blue-50">اعتماد مبلغ</button> : null}{row.status === "ACTIVE" || row.status === "UNDER_REVIEW" || row.status === "PENDING" ? <button onClick={() => cancelTransaction(String(row.id))} className="rounded-lg px-2 py-1 text-xs text-red-700 hover:bg-red-50">إلغاء تدقيقي</button> : null}</td>}{canEnter && moduleKey === "contracts" && <td className="no-print px-3 py-2"><button onClick={() => { setSchedule({ contractId: String(row.id), contractNumber: String(row.contractNumber), amount: "", count: "", firstDueDate: "" }); setScheduleOpen(true); }} className="rounded-lg px-2 py-1 text-xs text-blue-700 hover:bg-blue-50">إضافة جدول</button></td>}{admin && moduleKey === "users" && <td className="no-print whitespace-nowrap px-3 py-2">{row.recordType === "مستخدم" && <button onClick={() => updateUser(row)} className="rounded-lg px-2 py-1 text-xs text-blue-700 hover:bg-blue-50">تعديل الدور</button>}</td>}{moduleKey === "receipts" && <td className="no-print px-3 py-2"><a className="text-xs text-blue-700 underline" target="_blank" href={`/api/${ledgerRoute}/pdf?module=receipts&sequence=${row.sequenceNumber}`}>فتح السند</a></td>}</tr>)}{!filtered.length && <tr><td colSpan={columns.length + 2} className="px-4 py-12 text-center text-slate-500">لا توجد سجلات مطابقة.</td></tr>}</tbody></table></div>
      <div className="no-print flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500"><span>إجمالي النتائج: {filtered.length}</span><span>{currency} · المبالغ بالوحدة المحلية</span></div>
    </section>

    {dialog && <div className="no-print fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4"><form onSubmit={submitRecord} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"><div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-bold">{moduleKey === "contracts" ? "إنشاء عقد" : "تسجيل حركة مالية"}</h2><button type="button" onClick={() => setDialog(false)}><X/></button></div>
      {moduleKey === "contracts" ? <div className="grid gap-4 sm:grid-cols-2"><Field label="اسم العميل" value={contract.customerName} onChange={(v) => setContract({ ...contract, customerName: v })} required/><Field label={`قيمة البيع (${currency})`} value={contract.amount} onChange={(v) => setContract({ ...contract, amount: v })} required type="number" min="0.01" step="0.01"/><Field label="تاريخ العقد" type="date" value={contract.date} onChange={(v) => setContract({ ...contract, date: v })} required/></div> : <div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-1 text-sm">نوع الحركة<select value={transaction.type} onChange={(e) => setTransaction({ ...transaction, type: e.target.value })} className="rounded-lg border border-slate-300 p-2">{movementTypes.filter((type) => !["تسجيل عقد بيع", "اعتماد مبلغ معلق"].includes(type)).map((type) => <option key={type}>{type}</option>)}</select></label><Field label="التاريخ (إلزامي)" type="date" value={transaction.date} onChange={(v) => setTransaction({ ...transaction, date: v })} required/><label className="grid gap-1 text-sm">العقد<select value={transaction.contractNumber} onChange={(e) => { const next = contractOptions.find((c) => c.contractNumber === e.target.value); setTransaction({ ...transaction, contractNumber: e.target.value, partyName: customers.find((c) => c.id === next?.customerId)?.name ?? transaction.partyName }); }} className="rounded-lg border border-slate-300 p-2"><option value="">غير مرتبط</option>{contractOptions.map((c) => <option key={c.id}>{c.contractNumber}</option>)}</select></label><Field label="الطرف" value={transaction.partyName} onChange={(v) => setTransaction({ ...transaction, partyName: v })}/><Field label="شهر القسط" value={transaction.installmentMonth} onChange={(v) => setTransaction({ ...transaction, installmentMonth: v })}/><Field label={`المبلغ الموجب (${currency})`} type="number" min="0.01" step="0.01" value={transaction.amount} onChange={(v) => setTransaction({ ...transaction, amount: v })} required/><Field label="رقم المرجع / الإيصال" value={transaction.reference} onChange={(v) => setTransaction({ ...transaction, reference: v })}/><Field label="طريقة الدفع" value={transaction.paymentMethod} onChange={(v) => setTransaction({ ...transaction, paymentMethod: v })}/><Field label="البيان" value={transaction.description} onChange={(v) => setTransaction({ ...transaction, description: v })}/></div>}
      {message && <p className="mt-4 text-sm text-red-700">{message}</p>}<div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setDialog(false)} className="rounded-lg border px-4 py-2 text-sm">إلغاء</button><button disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "جارٍ الحفظ…" : "حفظ"}</button></div></form></div>}
    {approvalOpen && <div className="no-print fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4"><form onSubmit={approvePending} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl"><div className="mb-4 flex items-center justify-between"><h2 className="font-bold">اعتماد مبلغ معلق</h2><button type="button" onClick={() => setApprovalOpen(false)}><X/></button></div><div className="grid gap-3"><Field label={`المبلغ (${currency})`} type="number" value={approval.amount} onChange={(v) => setApproval({ ...approval, amount: v })} required min="0.01" step={currency === "SAR" ? "0.01" : "1"}/><Field label="تاريخ الاعتماد" type="date" value={approval.date} onChange={(v) => setApproval({ ...approval, date: v })} required/><label className="grid gap-1 text-sm">وجه الاعتماد<select value={approval.target} onChange={(e) => setApproval({ ...approval, target: e.target.value })} className="rounded-lg border p-2"><option value="otherIncome">إيراد معتمد</option><option value="capitalIn">رأس مال</option><option value="collection">تحصيل عقد</option></select></label>{approval.target === "collection" && <label className="grid gap-1 text-sm">العقد<select required value={approval.contractNumber} onChange={(e) => setApproval({ ...approval, contractNumber: e.target.value })} className="rounded-lg border p-2"><option value="">اختر عقداً</option>{contractOptions.map((option) => <option key={option.id} value={option.contractNumber}>{option.contractNumber}</option>)}</select></label>}<Field label="سبب الاعتماد" value={approval.reason} onChange={(v) => setApproval({ ...approval, reason: v })} required/></div><div className="mt-5 flex justify-end"><button disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white">تسجيل الاعتماد</button></div></form></div>}
    {adminDialog && <div className="no-print fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4"><form onSubmit={submitAdminRecord} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl"><div className="mb-4 flex items-center justify-between"><h2 className="font-bold">{moduleKey === "users" ? "إضافة مستخدم" : "إضافة نوع حركة"}</h2><button type="button" onClick={() => setAdminDialog(false)}><X/></button></div>{moduleKey === "users" ? <div className="grid gap-3"><Field label="الاسم" value={adminRecord.name} onChange={(v) => setAdminRecord({ ...adminRecord, name: v })} required/><Field label="اسم المستخدم" value={adminRecord.username} onChange={(v) => setAdminRecord({ ...adminRecord, username: v })} required/><Field label="كلمة المرور (10 محارف على الأقل)" type="password" value={adminRecord.password} onChange={(v) => setAdminRecord({ ...adminRecord, password: v })} required/><label className="grid gap-1 text-sm">الدور<select value={adminRecord.role} onChange={(e) => setAdminRecord({ ...adminRecord, role: e.target.value })} className="rounded-lg border p-2"><option value="DATA_ENTRY">موظف إدخال</option><option value="READ_ONLY">قراءة فقط</option><option value="ADMIN">مدير النظام</option></select></label></div> : <div className="grid gap-3"><Field label="اسم نوع الحركة" value={adminRecord.label} onChange={(v) => setAdminRecord({ ...adminRecord, label: v })} required/><label className="grid gap-1 text-sm">أثر الصندوق<select value={adminRecord.cashDirection} onChange={(e) => setAdminRecord({ ...adminRecord, cashDirection: e.target.value })} className="rounded-lg border p-2"><option value="NONE">لا أثر نقدي</option><option value="IN">وارد</option><option value="OUT">صادر</option></select></label><label className="grid gap-1 text-sm">التصنيف المحاسبي<select value={adminRecord.profitCategory} onChange={(e) => setAdminRecord({ ...adminRecord, profitCategory: e.target.value })} className="rounded-lg border p-2"><option value="NON_OPERATING">غير تشغيلي</option><option value="PROFIT">إيراد / ربح</option><option value="EXPENSE">مصروف</option><option value="CAPITAL">رأس مال</option><option value="PENDING">معلق</option></select></label></div>}<div className="mt-5 flex justify-end"><button disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white">حفظ</button></div></form></div>}
    {scheduleOpen && <div className="no-print fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4"><form onSubmit={submitSchedule} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl"><div className="mb-4 flex items-center justify-between"><h2 className="font-bold">جدول أقساط {schedule.contractNumber}</h2><button type="button" onClick={() => setScheduleOpen(false)}><X/></button></div><div className="grid gap-3"><Field label={`مبلغ القسط (${currency})`} type="number" min="0.01" step="0.01" value={schedule.amount} onChange={(v) => setSchedule({ ...schedule, amount: v })} required/><Field label="عدد الأقساط" type="number" min="1" max="120" step="1" value={schedule.count} onChange={(v) => setSchedule({ ...schedule, count: v })} required/><Field label="تاريخ أول استحقاق" type="date" value={schedule.firstDueDate} onChange={(v) => setSchedule({ ...schedule, firstDueDate: v })} required/></div><div className="mt-5 flex justify-end"><button disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white">حفظ الجدول</button></div></form></div>}
  </div>;
}

function Field({ label, value, onChange, required = false, type = "text", min, max, step }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; type?: string; min?: string; max?: string; step?: string }) {
  return <label className="grid gap-1 text-sm">{label}<input required={required} type={type} min={min} max={max} step={step} value={value} onChange={(event) => onChange(event.target.value)} className="rounded-lg border border-slate-300 p-2 outline-none focus:border-blue-500"/></label>;
}

function formatCell(key: string, value: unknown, currency: string) {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "status") return statusNames[String(value)] ?? value;
  if (["date", "createdAt"].includes(key) && typeof value === "string") return value.slice(0, 10);
  if (key === "active") return value ? "نشط" : "موقوف";
  if (isMoneyKey(key) && /^-?\d+$/.test(String(value))) return formatMinor(value, currency);
  if (["beforeData", "afterData"].includes(key)) return typeof value === "string" ? value : JSON.stringify(value);
  return String(value);
}

function ChartCard({ title, data, empty }: { title: string; data: { month: string; value: number }[]; empty?: string }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card"><h2 className="mb-4 font-bold">{title}</h2>{data.length ? <div className="h-64" dir="ltr"><ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="month" tick={{ fontSize: 11 }}/><YAxis tick={{ fontSize: 11 }}/><Tooltip/><Bar dataKey="value" fill="#2563eb" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div> : <div className="grid h-64 place-items-center rounded-xl bg-slate-50 px-5 text-center text-sm text-slate-500">{empty ?? "لا توجد بيانات لعرضها."}</div>}</div>;
}

function Equation({ label, value, alert = false }: { label: string; value: string; alert?: boolean }) {
  return <div className={`mb-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${alert ? "border-red-200 bg-red-50 text-red-800" : "border-slate-100 bg-white"}`}><span>{label}</span><strong className="tabular-nums">{value}</strong></div>;
}
