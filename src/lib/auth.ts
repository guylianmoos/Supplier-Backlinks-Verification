import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { NextResponse } from "next/server";
import { prisma } from "./db";
import type { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";

const getSecret = () =>
  new TextEncoder().encode(process.env.AUTH_SECRET || "dev-secret");

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createToken(userId: string): Promise<string> {
  return new SignJWT({ userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecret());
}

export async function verifyToken(
  token: string
): Promise<{ userId: string } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return { userId: payload.userId as string };
  } catch {
    return null;
  }
}

export async function getSession(
  cookies: ReadonlyRequestCookies
): Promise<{ id: string; email: string; name: string; role: string } | null> {
  const token = cookies.get("auth_token")?.value;
  if (!token) return null;

  const payload = await verifyToken(token);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, email: true, name: true, role: true },
  });

  return user;
}

export async function requireAuth(
  cookies: ReadonlyRequestCookies
): Promise<{ id: string; email: string; name: string; role: string }> {
  const user = await getSession(cookies);
  if (!user) throw new Error("Not authenticated");
  return user;
}

export class ForbiddenError extends Error {
  constructor(message = "Insufficient permissions") {
    super(message);
    this.name = "ForbiddenError";
  }
}

const ROLE_RANK: Record<string, number> = {
  viewer: 1,
  editor: 2,
  admin: 3,
};

export async function requireRole(
  cookies: ReadonlyRequestCookies,
  minRole: "viewer" | "editor" | "admin"
): Promise<{ id: string; email: string; name: string; role: string }> {
  const user = await requireAuth(cookies);
  if ((ROLE_RANK[user.role] ?? 0) < ROLE_RANK[minRole]) {
    throw new ForbiddenError();
  }
  return user;
}

/** Maps an auth/role error to a NextResponse, or null if it's not an auth error. */
export function authErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof ForbiddenError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
  if (error instanceof Error && error.message === "Not authenticated") {
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
  return null;
}

export async function authenticate(
  email: string,
  password: string
): Promise<{ id: string; name: string; email: string; role: string } | null> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return null;
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
