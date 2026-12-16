import { ColumnMapping } from "./types";

interface AliasGroup {
  field: string;
  aliases: string[];
}

const COLUMN_ALIASES: AliasGroup[] = [
  {
    field: "sourceUrl",
    aliases: [
      "live link",
      "source url",
      "placement url",
      "live link url",
      "backlink url",
      "link url",
      "placed link",
      "live url",
    ],
  },
  {
    field: "targetUrl",
    aliases: [
      "website",
      "client website url",
      "target url",
      "client url",
      "destination url",
      "target website",
      "client website",
      "domain",
    ],
  },
  {
    field: "anchor",
    aliases: [
      "keyword",
      "anchor",
      "anchor text",
      "anchor text / keyword",
      "anchor text/keyword",
      "keywords",
      "text",
    ],
  },
  {
    field: "quantity",
    aliases: [
      "# of times to use anchor",
      "# of links",
      "quantity",
      "number of links",
      "qty",
      "count",
      "amount",
    ],
  },
  {
    field: "status",
    aliases: ["done", "delivered", "completed", "active", "status"],
  },
  {
    field: "linkType",
    aliases: [
      "type of backlink",
      "link type",
      "type",
      "backlink type",
      "source",
    ],
  },
  {
    field: "serialNumber",
    aliases: ["sr#", "sr", "no", "no.", "#", "s.no", "s.no.", "row"],
  },
  {
    field: "orderDate",
    aliases: ["date", "order date", "ordered", "order"],
  },
  {
    field: "cost",
    aliases: [
      "cost",
      "total cost",
      "price",
      "amount",
      "total",
      "payment",
      "total price",
    ],
  },
  {
    field: "paymentStatus",
    aliases: [
      "payment status",
      "paid",
      "payment",
      "invoice status",
      "paid status",
    ],
  },
];

function normalize(text: string): string {
  return text.toLowerCase().trim().replace(/\s+/g, " ");
}

function matchScore(header: string, alias: string): number {
  const h = normalize(header);
  const a = normalize(alias);
  if (h === a) return 1;
  if (h.includes(a) || a.includes(h)) return 0.8;
  const hWords = new Set(h.split(/[\s_\-\/]+/));
  const aWords = a.split(/[\s_\-\/]+/);
  const overlap = aWords.filter((w) => hWords.has(w)).length;
  if (overlap > 0) return (overlap / Math.max(aWords.length, hWords.size)) * 0.6;
  return 0;
}

export function mapColumns(
  headers: string[],
  context?: { hasDomainAndAnchor?: boolean; hasTrafficSource?: boolean }
): ColumnMapping {
  const mapping: ColumnMapping = { confidence: {} };
  const assigned = new Set<number>();
  const fieldAssigned = new Set<string>();

  const candidates: { field: string; colIndex: number; score: number }[] = [];

  for (let col = 0; col < headers.length; col++) {
    const header = String(headers[col] || "").trim();
    if (!header) continue;

    for (const group of COLUMN_ALIASES) {
      let bestScore = 0;
      for (const alias of group.aliases) {
        const score = matchScore(header, alias);
        if (score > bestScore) bestScore = score;
      }
      if (bestScore > 0.3) {
        candidates.push({ field: group.field, colIndex: col, score: bestScore });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  for (const { field, colIndex, score } of candidates) {
    if (assigned.has(colIndex) || fieldAssigned.has(field)) continue;

    if (field === "targetUrl" && context?.hasTrafficSource) {
      const header = normalize(String(headers[colIndex] || ""));
      if (header === "domain") continue;
    }

    (mapping as unknown as Record<string, unknown>)[field] = colIndex;
    mapping.confidence[field] = score;
    assigned.add(colIndex);
    fieldAssigned.add(field);
  }

  // Context-aware: if we have DOMAIN + ANCHOR but no sourceUrl, DOMAIN is targetUrl
  if (
    context?.hasDomainAndAnchor &&
    mapping.targetUrl !== undefined &&
    mapping.sourceUrl === undefined
  ) {
    // Keep targetUrl as-is — this is an order file, DOMAIN = target
  }

  return mapping;
}

export function detectContextFromHeaders(
  headers: string[]
): { hasDomainAndAnchor: boolean; hasTrafficSource: boolean } {
  const normalized = headers.map((h) => normalize(String(h || "")));
  const hasDomain = normalized.some((h) => h === "domain");
  const hasAnchor = normalized.some(
    (h) => h.includes("anchor") || h.includes("keyword")
  );
  const hasTrafficSource = normalized.some(
    (h) => h.includes("traffic source") || h.includes("traffic")
  );
  const hasQuantity = normalized.some(
    (h) => h.includes("# of") || h.includes("quantity") || h.includes("amount")
  );

  return {
    hasDomainAndAnchor: hasDomain && (hasAnchor || hasQuantity),
    hasTrafficSource,
  };
}
