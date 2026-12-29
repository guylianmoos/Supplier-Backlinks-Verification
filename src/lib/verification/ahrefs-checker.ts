import type { CheckResult } from "./types";

/**
 * Ahrefs backlink verification via the Ahrefs API **v3** Site Explorer
 * (`/v3/site-explorer/all-backlinks`, Bearer auth). The old v2 endpoint
 * (`apiv2.ahrefs.com`) is deprecated.
 *
 * What this answers for a bought placement:
 *   - Is the backlink actually live? (present in Ahrefs' live index)
 *   - Does the anchor text match what we ordered/recorded?
 *   - Supporting evidence: dofollow, first/last seen, source DR, HTTP code.
 *
 * The live HTTP call needs AHREFS_API_KEY in the app environment. The pure
 * decision logic below (matching + anchor comparison) is exported and unit
 * tested independently of the network.
 */

const AHREFS_API = "https://api.ahrefs.com/v3/site-explorer/all-backlinks";
const AHREFS_TIMEOUT_MS = 20000;

export interface AhrefsBacklinkRow {
  url_from?: string | null;
  url_to?: string | null;
  anchor?: string | null;
  is_dofollow?: boolean | null;
  first_seen?: string | null;
  last_seen?: string | null;
  http_code?: number | null;
  domain_rating_source?: number | null;
  link_type?: string | null;
}

export interface AnchorComparison {
  expected: string | null;
  found: string | null;
  /** normalized equality */
  exactMatch: boolean;
  /** the expected anchor appears within the found anchor (anchors can carry
   *  surrounding text); null expected → not applicable */
  contains: boolean;
}

/** Registrable-ish host: lowercase, strip protocol/path and a leading www. */
export function extractDomain(url: string): string {
  try {
    let u = url.trim();
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    return new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return url.trim().toLowerCase().split("/")[0].replace(/^www\./, "");
  }
}

/** Normalize a URL for equality matching: drop protocol, www, query, fragment
 *  and a trailing slash, lowercased. */
export function normalizeUrlForMatch(url: string | null | undefined): string {
  if (!url) return "";
  let u = url.trim().toLowerCase();
  u = u.replace(/^https?:\/\//, "");
  u = u.replace(/^www\./, "");
  u = u.replace(/[?#].*$/, "");
  u = u.replace(/\/+$/, "");
  return u;
}

/** Normalize anchor text: lowercase, trim, collapse internal whitespace. */
export function normalizeAnchor(a: string | null | undefined): string {
  return (a ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function compareAnchor(
  expected: string | null | undefined,
  found: string | null | undefined
): AnchorComparison {
  const e = normalizeAnchor(expected);
  const f = normalizeAnchor(found);
  return {
    expected: expected ?? null,
    found: found ?? null,
    exactMatch: e.length > 0 && e === f,
    contains: e.length > 0 && f.includes(e),
  };
}

/** Find the Ahrefs row whose source page matches our source URL. */
export function matchBacklink(
  rows: AhrefsBacklinkRow[],
  sourceUrl: string
): AhrefsBacklinkRow | null {
  const target = normalizeUrlForMatch(sourceUrl);
  if (!target) return null;
  // Exact normalized match first, then a path-prefix fallback (Ahrefs may
  // store a canonical/variant of the same page).
  return (
    rows.find((r) => normalizeUrlForMatch(r.url_from) === target) ??
    rows.find((r) => {
      const n = normalizeUrlForMatch(r.url_from);
      return n !== "" && (n.startsWith(target) || target.startsWith(n));
    }) ??
    null
  );
}

/**
 * Pure decision: given the Ahrefs rows returned for the target, decide the
 * status for this placement. A matched row ⇒ the link is live per Ahrefs
 * ("passed"); the anchor comparison is attached as evidence (anchor mismatch
 * is a delivery-quality signal, not a dead link, so it does not fail here).
 */
export function buildAhrefsResult(
  rows: AhrefsBacklinkRow[],
  sourceUrl: string,
  expectedAnchor: string | null
): CheckResult {
  const match = matchBacklink(rows, sourceUrl);

  if (!match) {
    return {
      status: "failed",
      evidence: {
        found: false,
        sourceUrl,
        rowsReturned: rows.length,
        reason: "No matching live backlink found in Ahrefs for this source URL",
        checkedAt: new Date().toISOString(),
      },
    };
  }

  const anchor = compareAnchor(expectedAnchor, match.anchor ?? null);

  return {
    status: "passed",
    evidence: {
      found: true,
      sourceUrl,
      matchedUrlFrom: match.url_from ?? null,
      urlTo: match.url_to ?? null,
      ahrefsAnchor: match.anchor ?? null,
      expectedAnchor,
      anchorExactMatch: anchor.exactMatch,
      anchorContainsExpected: anchor.contains,
      anchorMatch: anchor.exactMatch || anchor.contains,
      isDofollow: match.is_dofollow ?? null,
      firstSeen: match.first_seen ?? null,
      lastSeen: match.last_seen ?? null,
      domainRatingSource: match.domain_rating_source ?? null,
      sourceHttpCode: match.http_code ?? null,
      linkType: match.link_type ?? null,
      checkedAt: new Date().toISOString(),
    },
  };
}

export async function checkAhrefs(
  sourceUrl: string,
  targetUrl: string | null,
  expectedAnchor: string | null = null
): Promise<CheckResult> {
  const apiKey = process.env.AHREFS_API_KEY;
  if (!apiKey) {
    return {
      status: "unknown",
      evidence: { reason: "AHREFS_API_KEY not configured" },
    };
  }

  const targetDomain = targetUrl ? extractDomain(targetUrl) : null;
  if (!targetDomain) {
    return {
      status: "unknown",
      evidence: { reason: "No target URL to check against" },
    };
  }

  const sourceDomain = extractDomain(sourceUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AHREFS_TIMEOUT_MS);

  try {
    const url = new URL(AHREFS_API);
    url.searchParams.set("target", targetDomain);
    url.searchParams.set("mode", "subdomains");
    url.searchParams.set("limit", "100");
    url.searchParams.set("order_by", "last_seen:desc");
    url.searchParams.set(
      "select",
      "url_from,url_to,anchor,is_dofollow,first_seen,last_seen,http_code,domain_rating_source,link_type"
    );
    // Narrow to backlinks whose source page is on our source domain — keeps the
    // units cost tiny (a handful of rows) vs. pulling the whole profile. The
    // exact source page is then matched client-side (tolerant of url variants).
    url.searchParams.set(
      "where",
      JSON.stringify({ and: [{ field: "url_from", is: ["substring", sourceDomain] }] })
    );

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
    });
    clearTimeout(timeout);

    if (!response.ok) {
      const text = await response.text();
      return {
        status: "error",
        evidence: {
          httpStatus: response.status,
          reason: text.slice(0, 500) || `Ahrefs API HTTP ${response.status}`,
        },
      };
    }

    const data = await response.json();
    const rows: AhrefsBacklinkRow[] =
      data.backlinks || data.refpages || data.pages || [];

    return buildAhrefsResult(rows, sourceUrl, expectedAnchor);
  } catch (err) {
    clearTimeout(timeout);
    const message = err instanceof Error ? err.message : "Unknown error";
    if (message.includes("abort") || message.includes("timeout")) {
      return {
        status: "error",
        evidence: { reason: "Ahrefs API request timeout" },
      };
    }
    return { status: "error", evidence: { reason: message } };
  }
}
