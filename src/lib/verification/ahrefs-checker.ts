import type { CheckResult } from "./types";

const AHREFS_TIMEOUT_MS = 20000;

export async function checkAhrefs(
  sourceUrl: string,
  targetUrl: string | null
): Promise<CheckResult> {
  const apiKey = process.env.AHREFS_API_KEY;

  if (!apiKey) {
    return {
      status: "unknown",
      evidence: { reason: "AHREFS_API_KEY not configured" },
    };
  }

  try {
    // Use Ahrefs backlinks API to check if the specific backlink exists
    const targetDomain = targetUrl ? extractDomain(targetUrl) : null;

    if (!targetDomain) {
      return {
        status: "unknown",
        evidence: { reason: "No target URL to check against" },
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AHREFS_TIMEOUT_MS);

    // Check if sourceUrl appears as a backlink to the target
    const params = new URLSearchParams({
      output: "json",
      token: apiKey,
      target: targetDomain,
      mode: "subdomains",
      limit: "10",
      where: `url_from=${sourceUrl}`,
    });

    const response = await fetch(
      `https://apiv2.ahrefs.com?from=backlinks&${params}`,
      { signal: controller.signal }
    );

    clearTimeout(timeout);

    if (!response.ok) {
      const text = await response.text();
      return {
        status: "error",
        evidence: {
          httpStatus: response.status,
          reason: text.slice(0, 500),
        },
      };
    }

    const data = await response.json();
    const backlinks = data.refpages || data.backlinks || [];

    const found = backlinks.length > 0;

    return {
      status: found ? "passed" : "failed",
      evidence: {
        targetDomain,
        sourceUrl,
        backlinksFound: backlinks.length,
        found,
        topBacklinks: backlinks.slice(0, 3).map((b: Record<string, unknown>) => ({
          urlFrom: b.url_from,
          urlTo: b.url_to,
          anchor: b.anchor,
          firstSeen: b.first_seen,
          lastVisited: b.last_visited,
        })),
        checkedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";

    if (message.includes("abort") || message.includes("timeout")) {
      return {
        status: "error",
        evidence: { reason: "Ahrefs API request timeout" },
      };
    }

    return {
      status: "error",
      evidence: { reason: message },
    };
  }
}

function extractDomain(url: string): string {
  try {
    if (!url.startsWith("http")) url = "https://" + url;
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.split("/")[0].replace(/^www\./, "");
  }
}
