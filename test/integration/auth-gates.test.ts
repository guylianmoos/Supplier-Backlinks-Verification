/**
 * Integration tests for the access-control gates (requireAuth / requireRole /
 * authenticate) against an isolated SQLite DB. These lock in the security
 * invariant that mutating/admin surfaces reject under-privileged or
 * unauthenticated callers — the gates the API routes rely on.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import type { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";
import {
  createToken,
  requireAuth,
  requireRole,
  authenticate,
  hashPassword,
  ForbiddenError,
} from "../../src/lib/auth";
import { prisma } from "../../src/lib/db";

/** Minimal cookies stand-in: only `get("auth_token")` is read by getSession. */
function cookiesWith(token: string | null): ReadonlyRequestCookies {
  return {
    get: (name: string) =>
      name === "auth_token" && token ? { name, value: token } : undefined,
  } as unknown as ReadonlyRequestCookies;
}

const users: Record<string, { id: string; token: string }> = {};

before(async () => {
  await prisma.user.deleteMany();
  const hash = await hashPassword("pw-correct");
  for (const role of ["viewer", "editor", "admin"] as const) {
    const u = await prisma.user.create({
      data: {
        email: `${role}@test.local`,
        name: role,
        passwordHash: hash,
        role,
      },
    });
    users[role] = { id: u.id, token: await createToken(u.id) };
  }
});

test("requireAuth rejects a missing cookie", async () => {
  await assert.rejects(() => requireAuth(cookiesWith(null)), /Not authenticated/);
});

test("requireAuth rejects a garbage token", async () => {
  await assert.rejects(
    () => requireAuth(cookiesWith("not.a.jwt")),
    /Not authenticated/
  );
});

test("requireAuth rejects a valid token for a deleted user", async () => {
  const ghost = await createToken("00000000-0000-0000-0000-000000000000");
  await assert.rejects(() => requireAuth(cookiesWith(ghost)), /Not authenticated/);
});

test("requireAuth resolves a valid token to the user", async () => {
  const u = await requireAuth(cookiesWith(users.viewer.token));
  assert.equal(u.id, users.viewer.id);
  assert.equal(u.role, "viewer");
});

test("requireRole('editor') lets editor and admin through, blocks viewer", async () => {
  await assert.doesNotReject(() =>
    requireRole(cookiesWith(users.editor.token), "editor")
  );
  await assert.doesNotReject(() =>
    requireRole(cookiesWith(users.admin.token), "editor")
  );
  await assert.rejects(
    () => requireRole(cookiesWith(users.viewer.token), "editor"),
    ForbiddenError
  );
});

test("requireRole('admin') blocks editor, lets admin through", async () => {
  await assert.rejects(
    () => requireRole(cookiesWith(users.editor.token), "admin"),
    ForbiddenError
  );
  await assert.doesNotReject(() =>
    requireRole(cookiesWith(users.admin.token), "admin")
  );
});

test("requireRole still rejects an unauthenticated caller before checking role", async () => {
  await assert.rejects(
    () => requireRole(cookiesWith(null), "viewer"),
    /Not authenticated/
  );
});

test("authenticate accepts correct credentials and rejects wrong ones", async () => {
  assert.equal((await authenticate("admin@test.local", "pw-correct"))?.role, "admin");
  assert.equal(await authenticate("admin@test.local", "pw-wrong"), null);
  assert.equal(await authenticate("nobody@test.local", "pw-correct"), null);
});
