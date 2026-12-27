import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createToken,
  verifyToken,
  hashPassword,
  verifyPassword,
} from "../../src/lib/auth";

test("createToken / verifyToken round-trips the user id", async () => {
  const token = await createToken("user-123");
  const payload = await verifyToken(token);
  assert.equal(payload?.userId, "user-123");
});

test("verifyToken rejects a garbage token", async () => {
  assert.equal(await verifyToken("not.a.jwt"), null);
});

test("verifyToken rejects a tampered token", async () => {
  const token = await createToken("user-123");
  const tampered = token.slice(0, -2) + (token.endsWith("a") ? "bb" : "aa");
  assert.equal(await verifyToken(tampered), null);
});

test("password hashing verifies the right password and rejects the wrong one", async () => {
  const hash = await hashPassword("s3cret-pw");
  assert.equal(await verifyPassword("s3cret-pw", hash), true);
  assert.equal(await verifyPassword("wrong-pw", hash), false);
});
