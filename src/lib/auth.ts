import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { User } from "@prisma/client";

export type Role = "ADMIN" | "DATA_ENTRY" | "READ_ONLY";
export type SessionUser = Pick<User, "id" | "username" | "name" | "role">;
export const SESSION_COOKIE = "financial_session";

function signingKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET يجب أن يحتوي على 32 حرفاً على الأقل.");
  return new TextEncoder().encode(secret);
}

export async function createSession(user: SessionUser) {
  return new SignJWT({ username: user.username, name: user.name, role: user.role })
    .setProtectedHeader({ alg: "HS256" }).setSubject(user.id).setIssuedAt().setExpirationTime("8h").sign(signingKey());
}

export async function getSession(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, signingKey());
    if (!payload.sub || typeof payload.username !== "string" || typeof payload.name !== "string" || typeof payload.role !== "string") return null;
    const { prisma } = await import("@/lib/prisma");
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, username: true, name: true, role: true, active: true } });
    if (!user?.active || user.username !== payload.username || user.name !== payload.name || user.role !== payload.role) return null;
    return { id: user.id, username: user.username, name: user.name, role: user.role };
  } catch { return null; }
}

export async function requireRole(allowed: Role[]): Promise<SessionUser> {
  const user = await getSession();
  if (!user) throw new Error("UNAUTHENTICATED");
  if (!allowed.includes(user.role as Role)) throw new Error("FORBIDDEN");
  return user;
}
