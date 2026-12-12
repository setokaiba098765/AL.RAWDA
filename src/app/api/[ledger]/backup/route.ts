import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function POST(request: Request, context: { params: Promise<{ ledger: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "النسخ الاحتياطي لمدير النظام فقط." }, { status: 403 });
  const { ledger: route } = await context.params; const ledgerCode = route === "sar" ? "SAR" : route === "yer" ? "YER" : "";
  if (!ledgerCode) return NextResponse.json({ error: "دفتر غير معروف." }, { status: 404 });
  try {
    const backupDir = path.join(process.cwd(), "backups"); await mkdir(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const sqlFile = path.join(backupDir, `finance-${stamp}.db`);
    const dbUrl = process.env.DATABASE_URL ?? "file:./finance.db";
    const dbFile = path.resolve(process.cwd(), "prisma", dbUrl.replace(/^file:/, "").replace(/^\.\//, ""));
    await prisma.$executeRawUnsafe(`VACUUM INTO '${sqlFile.replace(/'/g, "''")}'`);
    const [ledger, customers, contracts, transactions, auditLog, schedules, movementTypes, settings] = await Promise.all([
      prisma.ledger.findUnique({ where: { code: ledgerCode } }),
      prisma.customer.findMany({ where: { ledgerCode } }), prisma.contract.findMany({ where: { ledgerCode } }),
      prisma.transaction.findMany({ where: { ledgerCode }, orderBy: { sequenceNumber: "asc" } }),
      prisma.auditLog.findMany({ where: { ledgerCode }, orderBy: { createdAt: "asc" } }),
      prisma.installmentSchedule.findMany({ where: { ledgerCode } }),
      prisma.movementType.findMany({ where: { ledgerCode } }), prisma.systemSetting.findMany({ where: { ledgerCode } }),
    ]);
    const jsonFile = path.join(backupDir, `finance-${ledgerCode}-${stamp}.json`);
    await writeFile(jsonFile, JSON.stringify({ ledger, customers, contracts, transactions, schedules, movementTypes, settings, auditLog }, (_key, value) => typeof value === "bigint" ? value.toString() : value, 2), "utf8");
    await prisma.auditLog.create({ data: { ledgerCode, userId: user.id, action: "BACKUP", entity: "Ledger", afterData: JSON.stringify({ sqlFile: path.basename(sqlFile), jsonFile: path.basename(jsonFile), dbFile }) } });
    return NextResponse.json({ filename: `${path.basename(sqlFile)} و ${path.basename(jsonFile)}` });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر إنشاء النسخة الاحتياطية." }, { status: 500 }); }
}
