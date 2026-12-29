/**
 * Unit tests for the Ahrefs backlink checker's pure logic (URL/anchor
 * normalization, backlink matching, result decision) plus the no-config
 * guards. The live HTTP call to the Ahrefs v3 API needs a key and isn't
 * exercised here; these lock in the matching/decision behaviour against the
 * real v3 response shape.
 */
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeUrlForMatch,
  normalizeAnchor,
  compareAnchor,
  matchBacklink,
  buildAhrefsResult,
  checkAhrefs,
  type AhrefsBacklinkRow,
} from "../../src/lib/verification/ahrefs-checker";

// Real-shaped rows (from Ahrefs v3 all-backlinks for 25yearslatersite.com).
const rows: AhrefsBacklinkRow[] = [
  {
    url_from: "https://lbedj.com/getx-kazino-polnyy-obzor/",
    url_to: "https://25yearslatersite.com/ca/guides/best-online-casinos/",
    anchor: "top online casino Canada",
    is_dofollow: true,
    first_seen: "2026-11-26T23:47:50Z",
    last_seen: "2026-12-29T21:35:51Z",
    http_code: 200,
    domain_rating_source: 0.5,
    link_type: "text",
  },
  {
    url_from: "https://filmobsessive.com/film/new-releases/doctor-strange/",
    url_to: "https://25yearslatersite.com/",
    anchor: "Eternals",
    is_dofollow: true,
    first_seen: "2022-12-02T16:13:46Z",
    last_seen: "2026-12-29T20:54:39Z",
    http_code: 200,
    domain_rating_source: 51,
    link_type: "text",
  },
];

afterEach(() => {
  delete process.env.AHREFS_API_KEY;
});

test("normalizeUrlForMatch strips protocol, www, query, fragment, trailing slash", () => {
  assert.equal(
    normalizeUrlForMatch("https://www.Example.com/Path/?a=1#x"),
    "example.com/path"
  );
  assert.equal(normalizeUrlForMatch("http://example.com/"), "example.com");
  assert.equal(normalizeUrlForMatch(null), "");
});

test("normalizeAnchor lowercases, trims and collapses whitespace", () => {
  assert.equal(normalizeAnchor("  Top   Online  Casino "), "top online casino");
  assert.equal(normalizeAnchor(null), "");
});

test("compareAnchor flags exact and contains", () => {
  assert.deepEqual(compareAnchor("Eternals", "eternals"), {
    expected: "Eternals",
    found: "eternals",
    exactMatch: true,
    contains: true,
  });
  const c = compareAnchor("casino", "best online casino canada");
  assert.equal(c.exactMatch, false);
  assert.equal(c.contains, true);
  const m = compareAnchor("widgets", "eternals");
  assert.equal(m.exactMatch, false);
  assert.equal(m.contains, false);
  // No expected anchor → neither matches (nothing to compare).
  assert.equal(compareAnchor(null, "anything").exactMatch, false);
  assert.equal(compareAnchor(null, "anything").contains, false);
});

test("matchBacklink matches regardless of protocol/www/trailing slash", () => {
  const hit = matchBacklink(rows, "http://www.filmobsessive.com/film/new-releases/doctor-strange");
  assert.ok(hit);
  assert.equal(hit!.anchor, "Eternals");
  assert.equal(matchBacklink(rows, "https://not-present.com/page"), null);
});

test("buildAhrefsResult: found + exact anchor → passed with anchorMatch", () => {
  const res = buildAhrefsResult(rows, "https://filmobsessive.com/film/new-releases/doctor-strange/", "Eternals");
  assert.equal(res.status, "passed");
  assert.equal(res.evidence.found, true);
  assert.equal(res.evidence.anchorExactMatch, true);
  assert.equal(res.evidence.anchorMatch, true);
  assert.equal(res.evidence.isDofollow, true);
  assert.equal(res.evidence.lastSeen, "2026-12-29T20:54:39Z");
});

test("buildAhrefsResult: found but anchor differs → still passed, anchorMatch false", () => {
  const res = buildAhrefsResult(rows, "https://filmobsessive.com/film/new-releases/doctor-strange/", "cheap seo links");
  assert.equal(res.status, "passed");
  assert.equal(res.evidence.found, true);
  assert.equal(res.evidence.anchorMatch, false);
  assert.equal(res.evidence.ahrefsAnchor, "Eternals");
  assert.equal(res.evidence.expectedAnchor, "cheap seo links");
});

test("buildAhrefsResult: no matching backlink → failed", () => {
  const res = buildAhrefsResult(rows, "https://missing.com/page", "anything");
  assert.equal(res.status, "failed");
  assert.equal(res.evidence.found, false);
  assert.equal(res.evidence.rowsReturned, 2);
});

test("checkAhrefs returns unknown when no API key is configured", async () => {
  delete process.env.AHREFS_API_KEY;
  const res = await checkAhrefs("https://a.com/p", "https://25yearslatersite.com/", "x");
  assert.equal(res.status, "unknown");
  assert.match(String(res.evidence.reason), /AHREFS_API_KEY/);
});

test("checkAhrefs returns unknown when there is no target URL", async () => {
  process.env.AHREFS_API_KEY = "test-key";
  const res = await checkAhrefs("https://a.com/p", null, "x");
  assert.equal(res.status, "unknown");
  assert.match(String(res.evidence.reason), /target/i);
});
