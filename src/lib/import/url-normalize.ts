export function normalizeUrl(raw: string): string {
  let url = raw.trim();
  if (!url) return "";

  if (!url.match(/^https?:\/\//i)) {
    if (url.includes(".") && !url.includes(" ")) {
      url = "https://" + url;
    } else {
      return url.toLowerCase().trim();
    }
  }

  try {
    const parsed = new URL(url);
    let host = parsed.hostname.toLowerCase();
    if (host.startsWith("www.")) host = host.slice(4);
    const path = parsed.pathname.replace(/\/+$/, "") || "";
    return `${parsed.protocol}//${host}${path}${parsed.search}`.toLowerCase();
  } catch {
    return url.toLowerCase().trim();
  }
}

export function extractDomain(url: string): string {
  try {
    const normalized = url.trim();
    if (!normalized.match(/^https?:\/\//i)) {
      const parts = normalized.split("/")[0].split("?")[0];
      return parts.replace(/^www\./i, "").toLowerCase();
    }
    const parsed = new URL(normalized);
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

export function isUrl(value: string): boolean {
  if (!value || typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    /^[a-z0-9][-a-z0-9]*\.[a-z]{2,}/i.test(trimmed)
  );
}
