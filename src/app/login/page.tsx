"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, WalletCards } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "تعذر تسجيل الدخول.");
      router.replace("/sar/dashboard"); router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "تعذر تسجيل الدخول."); }
    finally { setBusy(false); }
  }
  return <main className="min-h-screen flex items-center justify-center px-4 bg-gradient-to-br from-slate-100 to-blue-50">
    <form onSubmit={submit} className="w-full max-w-md rounded-3xl bg-white p-8 shadow-card border border-slate-200">
      <div className="mb-8 flex items-center gap-3"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-600 text-white"><WalletCards size={24}/></div><div><h1 className="text-xl font-bold">النظام المالي المتكامل</h1><p className="mt-1 text-sm text-slate-500">تسجيل دخول آمن إلى النظام</p></div></div>
      <label className="mb-2 block text-sm font-semibold">اسم المستخدم</label><input required autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} className="mb-5 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-500"/>
      <label className="mb-2 block text-sm font-semibold">كلمة المرور</label><div className="mb-5 flex items-center rounded-xl border border-slate-300 px-3 focus-within:border-blue-500"><LockKeyhole size={18} className="text-slate-400"/><input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="w-full border-0 px-3 py-3 outline-none"/></div>
      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{busy ? "جارٍ الدخول…" : "تسجيل الدخول"}</button>
    </form>
  </main>;
}
