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
