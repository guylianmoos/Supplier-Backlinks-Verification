/**
 * Unit tests for delivery reconciliation ("did we get what we bought?").
 * Matches delivered placements to ordered lines by target domain + anchor and
 * counts live/missing/wrong-anchor.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  domainOf,
  normAnchor,
  isLive,
  reconcileLine,
  reconcileOrder,
  type PlacementInput,
  type OrderLineInput,
  summarizeBySupplier,
} from "../../src/lib/reconcile";

test("summarizeBySupplier groups and sorts by biggest shortfall", () => {
  const rows = [
    { supplier: "A", ordered: 10, delivered: 8, live: 8, missing: 2, wrongAnchor: 1, fulfilled: false, lineCount: 1 },
    { supplier: "A", ordered: 5, delivered: 5, live: 5, missing: 0, wrongAnchor: 0, fulfilled: true, lineCount: 1 },
    { supplier: "B", ordered: 20, delivered: 0, live: 0, missing: 20, wrongAnchor: 0, fulfilled: false, lineCount: 2 },
    // traffic-only order: counts toward totals but not order/fulfilled counts
    { supplier: "B", ordered: 0, delivered: 0, live: 0, missing: 0, wrongAnchor: 0, fulfilled: true, lineCount: 0 },
    { supplier: null, ordered: 3, delivered: 3, live: 3, missing: 0, wrongAnchor: 0, fulfilled: true, lineCount: 1 },
  ];
  const out = summarizeBySupplier(rows);
  // B has the biggest shortfall → first
  assert.equal(out[0].supplier, "B");
  assert.equal(out[0].missing, 20);
  assert.equal(out[0].orders, 1); // the 0-line order is not counted
  assert.equal(out[0].fulfilledOrders, 0);
  const a = out.find((s) => s.supplier === "A")!;
  assert.deepEqual(
    [a.ordered, a.live, a.missing, a.orders, a.fulfilledOrders, a.wrongAnchor],
    [15, 13, 2, 2, 1, 1]
  );
  assert.ok(out.some((s) => s.supplier === "Unassigned"));
});

test("domainOf strips protocol/www/path", () => {
  assert.equal(domainOf("https://www.25yearslatersite.com/ca/guides/"), "25yearslatersite.com");
  assert.equal(domainOf("25yearslatersite.com"), "25yearslatersite.com");
  assert.equal(domainOf(null), "");
});

test("isLive is true when live OR Ahrefs-found", () => {
  assert.equal(isLive({ id: "1", targetUrl: null, anchor: null, liveStatus: "live", ahrefsStatus: "unknown" }), true);
  assert.equal(isLive({ id: "2", targetUrl: null, anchor: null, liveStatus: "unknown", ahrefsStatus: "found" }), true);
  assert.equal(isLive({ id: "3", targetUrl: null, anchor: null, liveStatus: "dead", ahrefsStatus: "not_found" }), false);
});

const line: OrderLineInput = {
  id: "line-1",
  targetUrl: "https://25yearslatersite.com/ca/guides/best-online-casinos/",
  anchor: "top online casino Canada",
  expectedQty: 3,
};

function p(id: string, target: string, anchor: string, live: string, ahrefs: string): PlacementInput {
  return { id, targetUrl: target, anchor, liveStatus: live, ahrefsStatus: ahrefs };
}

test("reconcileLine counts delivered/live/missing for matching target+anchor", () => {
  const placements = [
    // matches target+anchor, live
    p("a", "https://25yearslatersite.com/ca/", "top online casino Canada", "live", "found"),
    // matches target+anchor, not yet live
    p("b", "https://www.25yearslatersite.com/other", "Top Online Casino Canada", "unknown", "unknown"),
    // same target domain, WRONG anchor
    p("c", "https://25yearslatersite.com/x", "cheap casino bonus", "live", "found"),
    // different target domain — ignored
    p("d", "https://example.org/y", "top online casino Canada", "live", "found"),
  ];
  const r = reconcileLine(line, placements);
  assert.equal(r.ordered, 3);
  assert.equal(r.delivered, 2); // a + b (anchor match, case/space-insensitive)
  assert.equal(r.live, 1); // only a
  assert.equal(r.missing, 2); // ordered 3 - live 1
  assert.equal(r.wrongAnchor, 1); // c
  assert.deepEqual(r.placementIds.sort(), ["a", "b"]);
});

test("reconcileLine with no ordered anchor matches on target only", () => {
  const anchorless: OrderLineInput = { id: "l2", targetUrl: "https://25yearslatersite.com/", anchor: null, expectedQty: 1 };
  const placements = [
    p("a", "https://25yearslatersite.com/", "whatever", "live", "unknown"),
    p("b", "https://25yearslatersite.com/", "anything", "unknown", "unknown"),
  ];
  const r = reconcileLine(anchorless, placements);
  assert.equal(r.delivered, 2);
  assert.equal(r.live, 1);
  assert.equal(r.wrongAnchor, 0); // anchor not required → none "wrong"
  assert.equal(r.missing, 0); // ordered 1, live 1
});

test("reconcileOrder rolls up lines and reports fulfilled", () => {
  const lines: OrderLineInput[] = [
    { id: "l1", targetUrl: "https://25yearslatersite.com/a", anchor: "anchor one", expectedQty: 1 },
    { id: "l2", targetUrl: "https://25yearslatersite.com/b", anchor: "anchor two", expectedQty: 2 },
  ];
  const placements = [
    p("p1", "https://25yearslatersite.com/a", "anchor one", "live", "found"), // fulfils l1
    p("p2", "https://25yearslatersite.com/b", "anchor two", "live", "found"), // 1 of 2 for l2
  ];
  const r = reconcileOrder(lines, placements);
  assert.equal(r.ordered, 3);
  assert.equal(r.live, 2);
  assert.equal(r.missing, 1); // l2 short by 1
  assert.equal(r.fulfilled, false);
  assert.equal(r.lines.length, 2);
});

test("reconcileOrder fulfilled=true when every line's live covers ordered", () => {
  const lines: OrderLineInput[] = [
    { id: "l1", targetUrl: "https://25yearslatersite.com/a", anchor: "x", expectedQty: 1 },
  ];
  const placements = [p("p1", "https://25yearslatersite.com/a", "x", "live", "unknown")];
  assert.equal(reconcileOrder(lines, placements).fulfilled, true);
  assert.equal(normAnchor(" X "), "x");
});
