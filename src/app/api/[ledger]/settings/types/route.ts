import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function POST(request: Request, context: { params: Promise<{ ledger: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "إعدادات النظام لمدير النظام فقط." }, { status: 403 });
  const { ledger: route } = await context.params; const ledgerCode = route === "sar" ? "SAR" : route === "yer" ? "YER" : "";
  const body = await request.json() as { label?: string; cashDirection?: string; profitCategory?: string };
  if (!ledgerCode || !body.label?.trim() || !["IN", "OUT", "NONE"].includes(String(body.cashDirection)) || !body.profitCategory?.trim()) return NextResponse.json({ error: "أدخل الاسم واتجاه الصندوق وأثر الربح." }, { status: 400 });
  try {
    const created = await prisma.$transaction(async (tx) => {
      const next = await tx.movementType.create({ data: { ledgerCode, label: body.label!.trim(), cashDirection: body.cashDirection!, profitCategory: body.profitCategory!.trim() } });
      await tx.auditLog.create({ data: { ledgerCode, userId: user.id, action: "CREATE", entity: "MovementType", entityId: next.id, afterData: JSON.stringify(body) } });
      return next;
    });
    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch { return NextResponse.json({ error: "نوع الحركة موجود مسبقاً." }, { status: 409 }); }
}
