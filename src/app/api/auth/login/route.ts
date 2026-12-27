import { NextRequest, NextResponse } from "next/server";
import { authenticate, createToken } from "@/lib/auth";
import {
  isRateLimited,
  recordFailure,
  resetLimit,
  retryAfterMs,
} from "@/lib/rate-limit";

// Throttle brute-force logins: 8 failures per IP+email, plus a per-IP cap of
// 30 failures (across all accounts) per 15 min to blunt credential stuffing.
const LOGIN_LIMIT = { limit: 8, windowMs: 15 * 60 * 1000 };
const IP_LIMIT = { limit: 30, windowMs: 15 * 60 * 1000 };

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();
    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    const key = `login:${ip}:${String(email).toLowerCase()}`;
    const ipKey = `login-ip:${ip}`;

    if (isRateLimited(key, LOGIN_LIMIT) || isRateLimited(ipKey, IP_LIMIT)) {
      const retrySec = Math.ceil(
        Math.max(retryAfterMs(key), retryAfterMs(ipKey)) / 1000
      );
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(retrySec) } }
      );
    }

    const user = await authenticate(email, password);
    if (!user) {
      recordFailure(key, LOGIN_LIMIT);
      recordFailure(ipKey, IP_LIMIT);
      return NextResponse.json(
        { error: "Invalid credentials" },
        { status: 401 }
      );
    }

    resetLimit(key);
    resetLimit(ipKey);
    const token = await createToken(user.id);
    const response = NextResponse.json({ user });
    response.cookies.set("auth_token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
