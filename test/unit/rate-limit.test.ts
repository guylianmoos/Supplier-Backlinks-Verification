import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  isRateLimited,
  recordFailure,
  resetLimit,
  _clearAll,
} from "../../src/lib/rate-limit";

const OPTS = { limit: 3, windowMs: 1000 };

beforeEach(() => _clearAll());

test("allows attempts below the limit", () => {
  const k = "a";
  assert.equal(isRateLimited(k, OPTS), false);
  recordFailure(k, OPTS);
  recordFailure(k, OPTS);
  assert.equal(isRateLimited(k, OPTS), false);
});

test("blocks once the limit is reached", () => {
  const k = "b";
  recordFailure(k, OPTS);
  recordFailure(k, OPTS);
  recordFailure(k, OPTS);
  assert.equal(isRateLimited(k, OPTS), true);
});

test("resetLimit clears the counter (successful login)", () => {
  const k = "c";
  recordFailure(k, OPTS);
  recordFailure(k, OPTS);
  recordFailure(k, OPTS);
  assert.equal(isRateLimited(k, OPTS), true);
  resetLimit(k);
  assert.equal(isRateLimited(k, OPTS), false);
});

test("window expiry lets attempts through again", async () => {
  const k = "d";
  const shortOpts = { limit: 2, windowMs: 40 };
  recordFailure(k, shortOpts);
  recordFailure(k, shortOpts);
  assert.equal(isRateLimited(k, shortOpts), true);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(isRateLimited(k, shortOpts), false);
});

test("different keys are independent", () => {
  recordFailure("x", OPTS);
  recordFailure("x", OPTS);
  recordFailure("x", OPTS);
  assert.equal(isRateLimited("x", OPTS), true);
  assert.equal(isRateLimited("y", OPTS), false);
});
