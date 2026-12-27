import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mapColumns,
  detectContextFromHeaders,
} from "../../src/lib/import/column-mapper";

test("mapColumns maps common supplier headers to fields", () => {
  const m = mapColumns(["Live Link", "Keyword", "Website"]);
  assert.equal(m.sourceUrl, 0);
  assert.equal(m.anchor, 1);
  assert.equal(m.targetUrl, 2);
});

test("detectContextFromHeaders flags DOMAIN + ANCHOR as an order context", () => {
  const ctx = detectContextFromHeaders(["DOMAIN", "ANCHOR", "# of links"]);
  assert.equal(ctx.hasDomainAndAnchor, true);
  assert.equal(ctx.hasTrafficSource, false);
});

test("detectContextFromHeaders flags a traffic-source sheet", () => {
  const ctx = detectContextFromHeaders(["Website", "Traffic Source"]);
  assert.equal(ctx.hasTrafficSource, true);
  assert.equal(ctx.hasDomainAndAnchor, false);
});

test("in a traffic context, DOMAIN is not mapped as targetUrl", () => {
  const m = mapColumns(["Domain", "Traffic Source", "Amount"], {
    hasTrafficSource: true,
  });
  assert.equal(m.targetUrl, undefined);
});
