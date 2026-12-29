/**
 * Unit tests for getAuthSecret — the fail-closed JWT secret resolver. Locks in
 * the security invariant that production never silently uses the dev default.
 */
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { getAuthSecret } from "../../src/lib/secret";

const origSecret = process.env.AUTH_SECRET;
const origEnv = process.env.NODE_ENV;

afterEach(() => {
  if (origSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = origSecret;
  // NODE_ENV is read-only-typed; assign through a cast for the test.
  (process.env as Record<string, string | undefined>).NODE_ENV = origEnv;
});

test("uses the configured AUTH_SECRET when set", () => {
  process.env.AUTH_SECRET = "a-very-long-random-secret";
  const bytes = getAuthSecret();
  assert.deepEqual(bytes, new TextEncoder().encode("a-very-long-random-secret"));
});

test("throws in production when AUTH_SECRET is unset (fail closed)", () => {
  delete process.env.AUTH_SECRET;
  (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  assert.throws(() => getAuthSecret(), /AUTH_SECRET is not set/);
});

test("falls back to a dev default outside production", () => {
  delete process.env.AUTH_SECRET;
  (process.env as Record<string, string | undefined>).NODE_ENV = "development";
  const bytes = getAuthSecret();
  assert.deepEqual(bytes, new TextEncoder().encode("dev-secret"));
});
