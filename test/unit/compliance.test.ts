import { test } from "node:test";
import assert from "node:assert/strict";
import { assessCompliance } from "../../src/lib/compliance";

test("flags a casino placement on an .edu domain", () => {
  const r = assessCompliance(
    "https://bettingdon.edu.pl/slot-online-casino-game/"
  );
  assert.equal(r.status, "flagged");
  assert.ok(r.reasons.length > 0);
});

test("flags any .edu placement as a possible compromised site", () => {
  const r = assessCompliance("https://library.edu.pl/some-article/");
  assert.equal(r.status, "flagged");
});

test("flags a suspicious TLD", () => {
  const r = assessCompliance("https://cheap-links.xyz/page");
  assert.equal(r.status, "flagged");
  assert.ok(r.reasons.some((x) => x.includes(".xyz")));
});

test("leaves a clean commercial placement pending", () => {
  const r = assessCompliance("https://example.com/blog/review");
  assert.equal(r.status, "pending");
  assert.equal(r.reasons.length, 0);
});

test("does not crash on a non-url string", () => {
  const r = assessCompliance("not a url");
  assert.ok(r.status === "pending" || r.status === "flagged");
});
