import { notFound } from "next/navigation";
import { loadModuleData } from "@/lib/data";
import { modules } from "@/lib/modules";
import { requireLedgerPage } from "@/lib/ledger";
import { ModuleClient } from "@/components/module-client";

export default async function ModulePage({ params }: { params: Promise<{ ledger: string; module: string }> }) {
  const { ledger: route, module: moduleKey } = await params;
  const moduleInfo = modules.find((item) => item.key === moduleKey);
  if (!moduleInfo) notFound();
  const { user, ledger } = await requireLedgerPage(route);
  const data = await loadModuleData(ledger.code as "SAR" | "YER", moduleKey);
  return <ModuleClient moduleKey={moduleKey} title={moduleInfo.title} ledgerRoute={route} role={user.role}
    rows={data.rows} totals={data.totals} monthly={data.monthly}
    profitByDate={data.profitByDate} customers={data.customers} contractOptions={data.contractOptions} currency={data.currency} movementTypes={data.movementTypes}/>
}
