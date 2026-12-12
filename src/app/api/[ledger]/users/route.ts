import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function POST(request: Request, context: { params: Promise<{ ledger: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "إدارة المستخدمين لمدير النظام فقط." }, { status: 403 });
  const { ledger: route } = await context.params; const ledgerCode = route === "sar" ? "SAR" : route === "yer" ? "YER" : "";
  if (!ledgerCode) return NextResponse.json({ error: "دفتر غير معروف." }, { status: 404 });
  const body = await request.json() as { username?: string; name?: string; password?: string; role?: string };
  if (!body.username?.trim() || !body.name?.trim() || !body.password || body.password.length < 10 || !["ADMIN", "DATA_ENTRY", "READ_ONLY"].includes(String(body.role))) return NextResponse.json({ error: "أدخل الاسم واسم المستخدم وكلمة مرور من 10 محارف والدور." }, { status: 400 });
  try {
    const created = await prisma.$transaction(async (tx) => {
      const next = await tx.user.create({ data: { username: body.username!.trim(), name: body.name!.trim(), role: body.role!, passwordHash: await bcrypt.hash(body.password!, 12) } });
      await tx.auditLog.create({ data: { ledgerCode, userId: user.id, action: "CREATE", entity: "User", entityId: next.id, afterData: JSON.stringify({ username: next.username, role: next.role }) } });
      return next;
    });
    return NextResponse.json({ id: created.id, username: created.username }, { status: 201 });
  } catch { return NextResponse.json({ error: "اسم المستخدم مستخدم مسبقاً." }, { status: 409 }); }
}
