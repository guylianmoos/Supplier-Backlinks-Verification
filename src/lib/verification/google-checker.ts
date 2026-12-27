import type { CheckResult } from "./types";

const SERPAPI_TIMEOUT_MS = 20000;

export async function checkGoogleIndex(
  sourceUrl: string
): Promise<CheckResult> {
  const apiKey = process.env.SERPAPI_API_KEY;

  if (!apiKey) {
    return {
      status: "unknown",
      evidence: { reason: "SERPAPI_API_KEY not configured" },
    };
  }

  try {
    // Use site: operator to check if the specific URL is indexed
    const domain = extractDomain(sourceUrl);
    const query = `site:${domain} "${extractPath(sourceUrl)}"`;

    const params = new URLSearchParams({
      engine: "google",
      q: query,
      api_key: apiKey,
      num: "5",
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SERPAPI_TIMEOUT_MS);

    const response = await fetch(
      `https://serpapi.com/search.json?${params}`,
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
    const results = data.organic_results || [];

    // Check if our source URL appears in results. Compare exact URLs
    // (ignoring query/fragment and trailing slash) — a substring match would
    // falsely treat e.g. ".../post-about-cats" as the indexed ".../post".
    const stripUrl = (u: string) =>
      u.toLowerCase().replace(/[?#].*$/, "").replace(/\/$/, "");
    const normalizedSource = stripUrl(sourceUrl);
    const found = results.some(
      (r: { link?: string }) => stripUrl(r.link || "") === normalizedSource
    );

    return {
      status: found ? "passed" : "failed",
      evidence: {
        query,
        totalResults: data.search_information?.total_results || 0,
        resultsReturned: results.length,
        found,
        topResults: results.slice(0, 3).map((r: { link?: string; title?: string }) => ({
          link: r.link,
          title: r.title,
        })),
        checkedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";

    if (message.includes("abort") || message.includes("timeout")) {
      return {
        status: "error",
        evidence: { reason: "SerpApi request timeout" },
      };
    }

    return {
      status: "error",
      evidence: { reason: message },
    };
  }
}

// Alternative: direct Google cache/indexability check without SerpApi
export async function checkGoogleIndexDirect(
  sourceUrl: string
): Promise<CheckResult> {
  try {
    // HEAD request to check for X-Robots-Tag and meta robots
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(sourceUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; BacklinkMonitor/1.0)",
        Accept: "text/html",
      },
      redirect: "follow",
    });

    clearTimeout(timeout);

    if (!response.ok) {
      return {
        status: "error",
        evidence: { httpStatus: response.status, reason: "Page not reachable" },
      };
    }

    const html = await response.text();

    // Check for noindex directives
    const xRobotsTag = response.headers.get("x-robots-tag") || "";
    const hasNoindexHeader = xRobotsTag.toLowerCase().includes("noindex");

    const metaRobotsMatch = html.match(
      /<meta\s+name\s*=\s*["']robots["'][^>]*content\s*=\s*["']([^"']+)["']/i
    );
    const metaRobots = metaRobotsMatch?.[1] || "";
    const hasNoindexMeta = metaRobots.toLowerCase().includes("noindex");

    // Check for canonical tag
    const canonicalMatch = html.match(
      /<link\s+rel\s*=\s*["']canonical["'][^>]*href\s*=\s*["']([^"']+)["']/i
    );
    const canonical = canonicalMatch?.[1] || null;

    const isIndexable = !hasNoindexHeader && !hasNoindexMeta;

    // A direct crawl can only prove a determinate NEGATIVE: an explicit
    // noindex means the page won't be indexed -> "failed". "Indexable" does
    // NOT prove the page is actually in Google's index (that needs SerpApi),
    // so per the project rule it stays inconclusive -> "unknown", never a
    // false "passed"/"indexed".
    return {
      status: isIndexable ? "unknown" : "failed",
      evidence: {
        method: "direct-crawl",
        isIndexable,
        indexingConfirmed: false,
        note: isIndexable
          ? "Page allows indexing, but actual Google indexing is unconfirmed without SerpApi"
          : "Page blocks indexing (noindex)",
        hasNoindexHeader,
        hasNoindexMeta,
        xRobotsTag: xRobotsTag || null,
        metaRobots: metaRobots || null,
        canonical,
        checkedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      status: "error",
      evidence: { reason: err instanceof Error ? err.message : "Unknown error" },
    };
  }
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function extractPath(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname.replace(/\/$/, "").split("/").pop() || "";
  } catch {
    return url;
  }
}
