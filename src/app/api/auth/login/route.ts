import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { createSession, SESSION_COOKIE } from "@/lib/auth";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { username?: string; password?: string } | null;
  const username = body?.username?.trim();
  if (!username || !body?.password || body.password.length > 1024) return NextResponse.json({ error: "أدخل اسم المستخدم وكلمة المرور." }, { status: 400 });
  try {
    const user = await prisma.user.findUnique({ where: { username } });
    if (!user || !user.active || !(await bcrypt.compare(body.password, user.passwordHash))) {
      return NextResponse.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, { status: 401 });
    }
    const token = await createSession(user);
    (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 8 });
    await audit({ userId: user.id, action: "LOGIN", entity: "User", entityId: user.id, afterData: { username: user.username } });
    return NextResponse.json({ id: user.id, name: user.name, role: user.role });
  } catch {
    return NextResponse.json({ error: "تعذر تسجيل الدخول حالياً. تحقق من إعداد قاعدة البيانات ومفتاح الجلسة." }, { status: 503 });
  }
}
