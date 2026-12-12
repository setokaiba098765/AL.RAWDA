import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export type LedgerCode = "SAR" | "YER";
export const routeToLedger: Record<string, LedgerCode> = { sar: "SAR", yer: "YER" };

export async function resolveLedger(route: string) {
  const code = routeToLedger[route.toLowerCase()];
  if (!code) redirect("/login");
  const ledger = await prisma.ledger.findUnique({ where: { code } });
  if (!ledger) redirect("/login");
  return ledger;
}

export async function requireLedgerPage(route: string) {
  const user = await getSession();
  if (!user) redirect("/login");
  const ledger = await resolveLedger(route);
  return { user, ledger };
}

export function currencyScale() { return 2; }
