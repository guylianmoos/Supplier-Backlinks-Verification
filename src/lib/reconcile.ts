/**
 * Delivery reconciliation: "did we get what we bought?"
 *
 * Orders carry OrderLines (target + anchor + expectedQty = what we ordered).
 * Placements are the actually-delivered source pages (with their own target +
 * anchor + verification status). The import does NOT store an OrderLine↔
 * Placement assignment, so we reconcile by matching on normalized target
 * domain + normalized anchor.
 *
 * All functions here are pure (no DB/network) so they are unit tested directly.
 */

export interface OrderLineInput {
  id: string;
  targetUrl: string | null;
  anchor: string | null;
  expectedQty: number;
}

export interface PlacementInput {
  id: string;
  targetUrl: string | null;
  anchor: string | null;
  liveStatus: string;
  ahrefsStatus: string;
}

export interface LineReconciliation {
  orderLineId: string;
  target: string | null;
  anchor: string | null;
  ordered: number;
  /** placements matching target domain + anchor */
  delivered: number;
  /** of the delivered, how many are confirmed live (live or Ahrefs-found) */
  live: number;
  /** ordered minus live, floored at 0 — the shortfall still owed */
  missing: number;
  /** placements on the same target domain but with a DIFFERENT anchor than
   *  ordered — explains shortfalls ("delivered, but wrong anchor") */
  wrongAnchor: number;
  placementIds: string[];
}

export interface OrderReconciliation {
  ordered: number;
  delivered: number;
  live: number;
  missing: number;
  wrongAnchor: number;
  /** true when every line's live count covers its ordered quantity */
  fulfilled: boolean;
  lines: LineReconciliation[];
}

/** One supplier's delivery accountability rollup, derived from per-order
 *  reconciliation results. */
export interface SupplierDeliverySummary {
  supplier: string;
  /** orders that actually ordered links (lineCount > 0) */
  orders: number;
  ordered: number;
  delivered: number;
  live: number;
  missing: number;
  wrongAnchor: number;
  fulfilledOrders: number;
}

/** Shape of a per-order reconciliation result as the API returns it. */
export interface OrderResultRow {
  supplier: string | null;
  ordered: number;
  delivered: number;
  live: number;
  missing: number;
  wrongAnchor: number;
  fulfilled: boolean;
  lineCount: number;
}

/**
 * Group per-order reconciliation results by supplier — "who owes us what".
 * Traffic-only orders (no lines) don't count toward a supplier's order total or
 * fulfilled count. Sorted by biggest shortfall first.
 */
export function summarizeBySupplier(
  rows: OrderResultRow[]
): SupplierDeliverySummary[] {
  const bySupplier = new Map<string, SupplierDeliverySummary>();
  for (const r of rows) {
    const key = r.supplier ?? "Unassigned";
    let s = bySupplier.get(key);
    if (!s) {
      s = {
        supplier: key,
        orders: 0,
        ordered: 0,
        delivered: 0,
        live: 0,
        missing: 0,
        wrongAnchor: 0,
        fulfilledOrders: 0,
      };
      bySupplier.set(key, s);
    }
    s.ordered += r.ordered;
    s.delivered += r.delivered;
    s.live += r.live;
    s.missing += r.missing;
    s.wrongAnchor += r.wrongAnchor;
    if (r.lineCount > 0) {
      s.orders += 1;
      if (r.fulfilled) s.fulfilledOrders += 1;
    }
  }
  return Array.from(bySupplier.values()).sort(
    (a, b) => b.missing - a.missing || b.ordered - a.ordered
  );
}

/** Registrable-ish host from a URL: lowercase, no protocol/path, no www. */
export function domainOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    let u = url.trim();
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    return new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return url.trim().toLowerCase().split("/")[0].replace(/^www\./, "");
  }
}

export function normAnchor(a: string | null | undefined): string {
  return (a ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** A placement counts as live if the live OR the Ahrefs check confirms it. */
export function isLive(p: PlacementInput): boolean {
  return p.liveStatus === "live" || p.ahrefsStatus === "found";
}

export function reconcileLine(
  line: OrderLineInput,
  placements: PlacementInput[]
): LineReconciliation {
  const lineDomain = domainOf(line.targetUrl);
  const lineAnchor = normAnchor(line.anchor);

  // Placements on the same target domain are candidates for this line.
  const onTarget = lineDomain
    ? placements.filter((p) => domainOf(p.targetUrl) === lineDomain)
    : [];

  // Matched = same target domain AND (same anchor, or the line has no anchor).
  const matched = onTarget.filter(
    (p) => lineAnchor === "" || normAnchor(p.anchor) === lineAnchor
  );
  const wrongAnchor =
    lineAnchor === ""
      ? 0
      : onTarget.length - matched.length;

  const live = matched.filter(isLive).length;

  return {
    orderLineId: line.id,
    target: line.targetUrl,
    anchor: line.anchor,
    ordered: line.expectedQty,
    delivered: matched.length,
    live,
    missing: Math.max(0, line.expectedQty - live),
    wrongAnchor,
    placementIds: matched.map((p) => p.id),
  };
}

export function reconcileOrder(
  lines: OrderLineInput[],
  placements: PlacementInput[]
): OrderReconciliation {
  const lineResults = lines.map((l) => reconcileLine(l, placements));
  const sum = (sel: (r: LineReconciliation) => number) =>
    lineResults.reduce((acc, r) => acc + sel(r), 0);

  return {
    ordered: sum((r) => r.ordered),
    delivered: sum((r) => r.delivered),
    live: sum((r) => r.live),
    missing: sum((r) => r.missing),
    wrongAnchor: sum((r) => r.wrongAnchor),
    fulfilled: lineResults.every((r) => r.missing === 0),
    lines: lineResults,
  };
}
