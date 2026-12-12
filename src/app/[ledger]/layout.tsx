import Link from "next/link";
import { Bell, ChevronDown, CircleDollarSign, WalletCards } from "lucide-react";
import { requireLedgerPage } from "@/lib/ledger";
import { modules } from "@/lib/modules";
import { roles } from "@/lib/permissions";
import { SignOutButton, ThemeButton } from "@/components/topbar-actions";

export const dynamic = "force-dynamic";

export default async function LedgerLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ledger: string }> }) {
  const { ledger: route } = await params;
  const { user, ledger } = await requireLedgerPage(route);
  const selected = route.toLowerCase() === "sar" ? "sar" : "yer";
  return <div className="min-h-screen md:flex">
    <aside className="no-print w-full shrink-0 border-l border-slate-200 bg-white md:sticky md:top-0 md:h-screen md:w-64 md:overflow-y-auto dark:border-slate-800 dark:bg-slate-950">
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-5 dark:border-slate-800"><span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-600 text-white"><WalletCards size={20}/></span><div><strong className="block text-sm">النظام المالي</strong><span className="text-xs text-slate-500">إدارة مالية متكاملة</span></div></div>
      <nav className="grid grid-cols-2 gap-1 p-3 md:block md:space-y-1">{modules.map(({ key, title, icon: Icon }) => <Link key={key} href={`/${selected}/${key}`} className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs text-slate-600 transition hover:bg-slate-100 hover:text-blue-700 md:text-sm dark:text-slate-300 dark:hover:bg-slate-800"><Icon size={17}/><span>{title}</span></Link>)}</nav>
      <div className="hidden px-4 pb-4 pt-2 md:block"><div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-900">العملة مستقلة لكل نظام. لا تجمع الأرصدة بين النظامين.</div></div>
    </aside>
    <div className="min-w-0 flex-1">
      <header className="no-print sticky top-0 z-20 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-8 dark:border-slate-800 dark:bg-slate-950/95">
        <div><div className="flex items-center gap-2 text-sm font-bold"><CircleDollarSign size={18} className="text-blue-600"/>{ledger.name}<span className="rounded-md bg-blue-50 px-2 py-1 text-xs text-blue-700">{ledger.code}</span></div><span className="text-xs text-slate-500">دفتر مستقل · العملة {ledger.code}</span></div>
        <div className="flex items-center gap-2"><details className="relative"><summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"><span>تبديل النظام</span><ChevronDown size={15}/></summary><div className="absolute left-0 top-11 z-30 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-card dark:bg-slate-900"><Link className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-100" href="/sar/dashboard">النظام السعودي SAR</Link><Link className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-100" href="/yer/dashboard">النظام اليمني YER</Link></div></details>
          <Link title="سجلات المراجعة" href={`/${selected}/users`} className="rounded-lg p-2 text-amber-600 hover:bg-amber-50"><Bell size={18}/></Link><ThemeButton/><div className="hidden text-left sm:block"><strong className="block text-xs">{user.name}</strong><span className="text-[11px] text-slate-500">{roles[user.role as keyof typeof roles] ?? user.role}</span></div><SignOutButton/></div>
      </header>
      <main className="mx-auto max-w-[1600px] p-4 md:p-8">{children}</main>
    </div>
  </div>;
}
