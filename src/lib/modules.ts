import {
  LayoutDashboard, ArrowLeftRight, FileText, Users, CalendarDays, ContactRound, ShoppingCart,
  BadgePercent, ReceiptText, Landmark, WalletCards, HandCoins, Banknote, Scale, ChartNoAxesCombined,
  BookUser, FileCheck2, Files, ShieldCheck, Settings,
} from "lucide-react";

export const modules = [
  { key: "dashboard", title: "لوحة التحكم", icon: LayoutDashboard },
  { key: "transactions", title: "الحركات المالية", icon: ArrowLeftRight },
  { key: "contracts", title: "إدارة العقود", icon: FileText },
  { key: "customers", title: "إدارة العملاء", icon: Users },
  { key: "collections", title: "التحصيل والأقساط", icon: CalendarDays },
  { key: "customer-list", title: "كشف العملاء", icon: ContactRound },
  { key: "purchases", title: "المشتريات", icon: ShoppingCart },
  { key: "commissions", title: "العمولات", icon: BadgePercent },
  { key: "expenses", title: "المصروفات", icon: ReceiptText },
  { key: "capital", title: "رأس المال", icon: Landmark },
  { key: "distributions", title: "توزيع الأرباح", icon: WalletCards },
  { key: "advances", title: "السلف والموظفون", icon: HandCoins },
  { key: "cashbox", title: "الصندوق", icon: Banknote },
  { key: "final-report", title: "التقرير المالي النهائي", icon: Scale },
  { key: "reconciliation", title: "المطابقة المالية", icon: ChartNoAxesCombined },
  { key: "customer-statement", title: "كشف حساب العميل", icon: BookUser },
  { key: "receipts", title: "سندات القبض", icon: FileCheck2 },
  { key: "reports", title: "التقارير", icon: Files },
  { key: "users", title: "المستخدمون وسجل التدقيق", icon: ShieldCheck },
  { key: "settings", title: "الإعدادات والنسخ الاحتياطي", icon: Settings },
] as const;

export type ModuleKey = typeof modules[number]["key"];
