/**
 * Route-level integration test for POST /api/auth/login — drives the real
 * handler with constructed NextRequests against the isolated test DB. Locks in
 * the brute-force throttle (per IP+email and per-IP caps), the credential
 * check, and the happy-path auth cookie — the security behaviour that can't be
 * seen from the limiter unit tests alone.
 */
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST } from "../../src/app/api/auth/login/route";
import { _clearAll } from "../../src/lib/rate-limit";
import { hashPassword } from "../../src/lib/auth";
import { prisma } from "../../src/lib/db";

const EMAIL = "login-test@test.local";
const PASSWORD = "correct-horse";

function loginReq(
  body: unknown,
  ip = "203.0.113.1"
): NextRequest {
  return new NextRequest("http://localhost/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
}

before(async () => {
  await prisma.user.deleteMany();
  await prisma.user.create({
    data: {
      email: EMAIL,
      name: "Login Test",
      passwordHash: await hashPassword(PASSWORD),
      role: "admin",
    },
  });
});

beforeEach(() => {
  // The limiter is in-process; isolate each test.
  _clearAll();
});

test("missing fields → 400", async () => {
  const res = await POST(loginReq({ email: EMAIL }));
  assert.equal(res.status, 400);
});

test("wrong password → 401", async () => {
  const res = await POST(loginReq({ email: EMAIL, password: "nope" }));
  assert.equal(res.status, 401);
});

test("correct credentials → 200 and sets an httpOnly auth cookie", async () => {
  const res = await POST(loginReq({ email: EMAIL, password: PASSWORD }));
  assert.equal(res.status, 200);
  const cookie = res.cookies.get("auth_token");
  assert.ok(cookie?.value, "auth_token cookie should be set");
  assert.equal(cookie?.httpOnly, true);
});

test("8 failures for one IP+email, then the 9th is throttled (429 + Retry-After)", async () => {
  for (let i = 0; i < 8; i++) {
    const res = await POST(loginReq({ email: EMAIL, password: "wrong" }));
    assert.equal(res.status, 401, `attempt ${i + 1} should be 401`);
  }
  const blocked = await POST(loginReq({ email: EMAIL, password: "wrong" }));
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
});

test("even the correct password is throttled once the IP+email cap is hit", async () => {
  for (let i = 0; i < 8; i++) {
    await POST(loginReq({ email: EMAIL, password: "wrong" }));
  }
  const res = await POST(loginReq({ email: EMAIL, password: PASSWORD }));
  assert.equal(res.status, 429);
});

test("a successful login resets the failure counter", async () => {
  for (let i = 0; i < 7; i++) {
    await POST(loginReq({ email: EMAIL, password: "wrong" }));
  }
  const ok = await POST(loginReq({ email: EMAIL, password: PASSWORD }));
  assert.equal(ok.status, 200);
  // Counter cleared: a fresh wrong attempt is 401, not an immediate 429.
  const after = await POST(loginReq({ email: EMAIL, password: "wrong" }));
  assert.equal(after.status, 401);
});

test("per-IP cap throttles credential stuffing across many emails", async () => {
  // 30 failures from one IP spread across distinct emails trips the IP cap
  // even though no single IP+email key reaches 8.
  for (let i = 0; i < 30; i++) {
    const res = await POST(
      loginReq({ email: `stuffing-${i}@test.local`, password: "wrong" })
    );
    assert.equal(res.status, 401, `stuffing attempt ${i + 1} should be 401`);
  }
  const blocked = await POST(
    loginReq({ email: "stuffing-new@test.local", password: "wrong" })
  );
  assert.equal(blocked.status, 429);
});

test("the per-IP cap is scoped to the IP (a different IP is unaffected)", async () => {
  for (let i = 0; i < 30; i++) {
    await POST(loginReq({ email: `a-${i}@test.local`, password: "wrong" }, "198.51.100.7"));
  }
  const other = await POST(
    loginReq({ email: EMAIL, password: "wrong" }, "198.51.100.8")
  );
  assert.equal(other.status, 401);
});
