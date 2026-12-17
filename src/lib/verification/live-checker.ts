import type { CheckResult } from "./types";

const FETCH_TIMEOUT_MS = 15000;

export async function checkLive(
  sourceUrl: string,
  targetUrl: string | null,
  anchor: string | null
): Promise<CheckResult> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    const response = await fetch(sourceUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; BacklinkMonitor/1.0; +https://example.com/bot)",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
    });

    clearTimeout(timeout);

    if (!response.ok) {
      // Only a definitively-gone page (404/410) counts as a failed backlink.
      // Anything else (403 bot-block, 429 rate-limit, 5xx, etc.) is a
      // temporary/inconclusive failure → "error", per spec, so it gets
      // rechecked rather than wrongly marked dead.
      const gone = response.status === 404 || response.status === 410;
      return {
        status: gone ? "failed" : "error",
        evidence: {
          httpStatus: response.status,
          statusText: response.statusText,
          url: response.url,
          reason: `HTTP ${response.status}`,
        },
      };
    }

    const html = await response.text();
    const finalUrl = response.url;

    // Check if target URL appears as a link in the page
    const linkCheck = targetUrl ? findTargetLink(html, targetUrl) : null;
    const anchorCheck = anchor ? findAnchorText(html, anchor, targetUrl) : null;

    const targetFound = linkCheck?.found ?? false;
    const anchorFound = anchorCheck?.found ?? false;

    const passed = targetUrl ? targetFound : true;

    return {
      status: passed ? "passed" : "failed",
      evidence: {
        httpStatus: response.status,
        finalUrl,
        pageSize: html.length,
        targetUrlChecked: targetUrl,
        targetFound,
        targetContext: linkCheck?.context,
        anchorChecked: anchor,
        anchorFound,
        anchorContext: anchorCheck?.context,
        checkedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown error";

    if (message.includes("abort") || message.includes("timeout")) {
      return {
        status: "error",
        evidence: { reason: "Timeout", timeout: FETCH_TIMEOUT_MS },
      };
    }

    return {
      status: "error",
      evidence: { reason: message },
    };
  }
}

function findTargetLink(
  html: string,
  targetUrl: string
): { found: boolean; context?: string } {
  // Normalize for comparison
  const targetLower = targetUrl.toLowerCase().replace(/\/$/, "");
  const targetDomain = extractDomain(targetLower);

  // Look for href attributes containing the target
  const hrefPattern = /href\s*=\s*["']([^"']+)["']/gi;
  let match;
  while ((match = hrefPattern.exec(html)) !== null) {
    const href = match[1].toLowerCase().replace(/\/$/, "");
    if (
      href === targetLower ||
      href.includes(targetLower) ||
      (targetDomain && href.includes(targetDomain))
    ) {
      // Extract surrounding context (up to 200 chars around the match)
      const start = Math.max(0, match.index - 50);
      const end = Math.min(html.length, match.index + match[0].length + 100);
      const context = html.slice(start, end).replace(/<[^>]+>/g, " ").trim();
      return { found: true, context: context.slice(0, 200) };
    }
  }

  return { found: false };
}

function findAnchorText(
  html: string,
  anchor: string,
  targetUrl: string | null
): { found: boolean; context?: string } {
  const anchorLower = anchor.toLowerCase().trim();

  // Look for anchor text near target links
  // Pattern: <a...href="target"...>anchor text</a>
  const linkPattern = /<a\s[^>]*href\s*=\s*["'][^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = linkPattern.exec(html)) !== null) {
    const linkTag = match[0].toLowerCase();
    const linkText = match[1]
      .replace(/<[^>]+>/g, "")
      .trim()
      .toLowerCase();

    const hasTarget =
      !targetUrl ||
      linkTag.includes(targetUrl.toLowerCase()) ||
      linkTag.includes(extractDomain(targetUrl.toLowerCase()));

    if (hasTarget && linkText.includes(anchorLower)) {
      return {
        found: true,
        context: match[0].replace(/<[^>]+>/g, " ").trim().slice(0, 200),
      };
    }
  }

  // Also check if anchor text exists anywhere on page
  if (html.toLowerCase().includes(anchorLower)) {
    return { found: true, context: "Anchor text found on page (not necessarily in link)" };
  }

  return { found: false };
}

function extractDomain(url: string): string {
  try {
    if (!url.startsWith("http")) url = "https://" + url;
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.split("/")[0].replace(/^www\./, "");
  }
}
