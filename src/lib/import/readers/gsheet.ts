/**
 * Google Sheets "link import": turn a shared spreadsheet URL into the sheet's
 * CSV export URL, which the normal CSV path can then read. The parsing here is
 * pure (unit tested); the actual fetch happens in the upload route and is
 * restricted to the docs.google.com host this parser guarantees.
 */

export interface GoogleSheetRef {
  id: string;
  /** specific tab, when the link points at one; null = the default/first tab */
  gid: string | null;
}

/**
 * Extract the spreadsheet id (and tab gid, if present) from a Google Sheets
 * URL. Returns null for anything that isn't a docs.google.com spreadsheet link
 * — which also guarantees the host for the later server-side fetch (no SSRF to
 * arbitrary origins).
 */
export function parseGoogleSheetUrl(url: string): GoogleSheetRef | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.hostname !== "docs.google.com") return null;

  const m = u.pathname.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
  if (!m) return null;

  // gid can live in the hash (#gid=0), the query (?gid=0), or /edit#gid=0.
  const gidMatch = (u.hash + "&" + u.search).match(/[#&?]gid=(\d+)/);
  return { id: m[1], gid: gidMatch ? gidMatch[1] : null };
}

/** Build the CSV export URL for a parsed sheet reference. */
export function googleSheetCsvUrl(ref: GoogleSheetRef): string {
  const base = `https://docs.google.com/spreadsheets/d/${ref.id}/export?format=csv`;
  return ref.gid ? `${base}&gid=${ref.gid}` : base;
}
