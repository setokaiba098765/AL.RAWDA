"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Moon, Sun } from "lucide-react";

export function ThemeButton() {
  const [dark, setDark] = useState(false);
  useEffect(() => { const stored = localStorage.getItem("finance-theme") === "dark"; document.documentElement.classList.toggle("dark", stored); setDark(stored); }, []);
  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next); localStorage.setItem("finance-theme", next ? "dark" : "light"); setDark(next);
  }
  return <button type="button" onClick={toggle} title="تبديل المظهر" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">{dark ? <Sun size={18}/> : <Moon size={18}/>}</button>;
}

export function SignOutButton() {
  const router = useRouter();
  async function signOut() { await fetch("/api/auth/logout", { method: "POST" }); router.replace("/login"); router.refresh(); }
  return <button type="button" onClick={signOut} title="تسجيل الخروج" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><LogOut size={17}/></button>;
}
