import { test } from "node:test";
import assert from "node:assert/strict";
import {
  constantTimeEqual,
  extractBearer,
  isCronAuthorized,
} from "../../src/lib/verification/cron";

test("constantTimeEqual: equal and unequal strings", () => {
  assert.equal(constantTimeEqual("abc", "abc"), true);
  assert.equal(constantTimeEqual("abc", "abd"), false);
  assert.equal(constantTimeEqual("abc", "abcd"), false); // length mismatch
  assert.equal(constantTimeEqual("", ""), true);
});

test("extractBearer: parses the token, tolerant of case/whitespace", () => {
  assert.equal(extractBearer("Bearer s3cret"), "s3cret");
  assert.equal(extractBearer("bearer   s3cret  "), "s3cret");
  assert.equal(extractBearer("  Bearer tok "), "tok");
  assert.equal(extractBearer("Basic abc"), null);
  assert.equal(extractBearer(""), null);
  assert.equal(extractBearer(null), null);
  assert.equal(extractBearer(undefined), null);
});

test("isCronAuthorized: only a matching bearer token against a configured secret", () => {
  assert.equal(isCronAuthorized("Bearer s3cret", "s3cret"), true);
  assert.equal(isCronAuthorized("Bearer wrong", "s3cret"), false);
  assert.equal(isCronAuthorized("s3cret", "s3cret"), false); // missing scheme
  assert.equal(isCronAuthorized("Bearer s3cret", ""), false); // no secret → fail closed
  assert.equal(isCronAuthorized("Bearer s3cret", undefined), false);
  assert.equal(isCronAuthorized(null, "s3cret"), false);
  assert.equal(isCronAuthorized(null, undefined), false);
});
