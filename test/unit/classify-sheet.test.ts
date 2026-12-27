import { test } from "node:test";
import assert from "node:assert/strict";
import { classifySheet } from "../../src/lib/import/detect-file-type";

test("classifies a flat placement list", () => {
  const data = [
    ["Live Link", "Keyword", "Website"],
    ["https://a.edu.pl/x", "anchor one", "target.com"],
    ["https://b.edu.pl/y", "anchor two", "target.com"],
  ];
  const res = classifySheet("Sheet1", data);
  assert.equal(res.type, "flat-list");
  assert.equal(res.columns?.sourceUrl, 0);
});

test("classifies an order-summary sheet (date + cost, not url-heavy)", () => {
  const data = [
    ["Order Date", "Total Cost", "Payment Status", "Order Name"],
    ["2026-01-01", "100", "paid", "Order A"],
    ["2026-02-01", "200", "pending", "Order B"],
  ];
  const res = classifySheet("Summary", data);
  assert.equal(res.type, "order-summary");
});

test("classifies a multi-section order sheet via order markers", () => {
  const data = [
    ["FIRST ORDER JAN 1"],
    ["DOMAIN", "ANCHOR", "# of links"],
    ["a.com", "x", "3"],
    ["SECOND ORDER FEB 2"],
    ["DOMAIN", "ANCHOR", "# of links"],
    ["b.com", "y", "2"],
  ];
  const res = classifySheet("Orders", data);
  assert.equal(res.type, "multi-section");
});

test("classifies a traffic-only order (traffic source, no anchor/qty)", () => {
  const data = [
    ["Website", "Traffic Source"],
    ["https://a.com", "google"],
    ["https://b.com", "facebook"],
  ];
  const res = classifySheet("Traffic", data);
  assert.equal(res.type, "traffic-order");
});

test("returns unknown for a sheet with too little data", () => {
  const res = classifySheet("Empty", [["only one row"]]);
  assert.equal(res.type, "unknown");
});

test("a url-heavy sheet with date/cost columns stays a placement list", () => {
  const data = [
    ["Live Link", "Order Date", "Cost"],
    ["https://a.com/p", "2026-01-01", "10"],
    ["https://b.com/p", "2026-01-02", "10"],
  ];
  const res = classifySheet("Mixed", data);
  assert.equal(res.type, "flat-list");
});
