import type { SectionInfo, SectionType, ColumnMapping } from "./types";
import { detectContextFromHeaders, mapColumns } from "./column-mapper";
import { isUrl } from "./url-normalize";

export function parseSections(
  sheetName: string,
  data: unknown[][]
): SectionInfo[] {
  const sections: SectionInfo[] = [];
  let currentOrderDate: string | undefined;
  let currentOrderLabel: string | undefined;
  let i = 0;

  while (i < data.length) {
    const row = data[i];
    const cellA = String(row?.[0] || "").trim();

    // Order date header: "ORDER JUNE 3rd", "FIRST ORDER ORDER SEPT 23th"
    const orderMatch = cellA.match(
      /^(?:FIRST\s+|SECOND\s+)?ORDER\s+(?:ORDER\s+)?(.+)/i
    );
    if (orderMatch) {
      currentOrderDate = parseOrderDate(orderMatch[1]);
      currentOrderLabel = cellA;
      i++;
      continue;
    }

    // Section type header: "Direct traffic SEO Cartel", "SEO Escobar hacked blogs links"
    const sectionType = detectSectionType(cellA);
    if (sectionType) {
      // Find the data header row (usually 1-2 rows below)
      const headerRow = findNextHeaderRow(data, i + 1, Math.min(i + 4, data.length));
      if (headerRow !== -1) {
        const headers = data[headerRow].map((c) => String(c || ""));
        const context = detectContextFromHeaders(headers);
        const columns = mapColumns(headers, context);

        // For order sections (not traffic), DOMAIN = targetUrl
        if (sectionType !== "traffic-order" && columns.targetUrl === undefined) {
          const domainIdx = headers.findIndex(
            (h) => h.trim().toUpperCase() === "DOMAIN"
          );
          if (domainIdx !== -1) {
            columns.targetUrl = domainIdx;
            columns.confidence["targetUrl"] = 0.9;
          }
        }

        const dataStart = headerRow + 1;
        const dataEnd = findSectionEnd(data, dataStart);

        sections.push({
          type: sectionType,
          orderDate: currentOrderDate,
          orderLabel: currentOrderLabel,
          sectionLabel: cellA,
          headerRow,
          dataStartRow: dataStart,
          dataEndRow: dataEnd,
          columns,
        });

        i = dataEnd + 1;
        continue;
      }
    }

    i++;
  }

  return sections;
}

function detectSectionType(label: string): SectionType | null {
  const upper = label.toUpperCase();

  if (upper.includes("DIRECT TRAFFIC") || upper.includes("TRAFFIC SEO")) {
    return "traffic-order";
  }
  if (
    upper.includes("HACKED") ||
    upper.includes("BLOGPOST") ||
    (upper.includes("BLOG") && upper.includes("LINK"))
  ) {
    return "backlink-order";
  }
  if (upper.includes("CROSSLINK") || upper.includes("CROSS LINK")) {
    return "crosslink-order";
  }
  if (upper.includes("HOMEPAGE")) {
    return "homepage-link-order";
  }

  return null;
}

function findNextHeaderRow(
  data: unknown[][],
  start: number,
  end: number
): number {
  for (let i = start; i < end; i++) {
    const row = data[i];
    if (!row) continue;
    const nonEmpty = row.filter((c) => c && String(c).trim() !== "");
    if (nonEmpty.length < 2) continue;

    const firstCell = String(row[0] || "")
      .trim()
      .toUpperCase();
    if (firstCell === "DOMAIN" || firstCell === "WEBSITE") {
      return i;
    }
    // Also check for anchor/keyword pattern headers
    const hasAnchor = row.some((c) =>
      String(c || "")
        .trim()
        .toUpperCase()
        .match(/^(ANCHOR|KEYWORD)/)
    );
    if (hasAnchor) return i;
  }
  return -1;
}

function findSectionEnd(data: unknown[][], dataStart: number): number {
  let lastDataRow = dataStart;

  for (let i = dataStart; i < data.length; i++) {
    const row = data[i];
    const cellA = String(row?.[0] || "").trim();

    // Next order header or section header = end of this section
    if (
      cellA.match(/^(?:FIRST\s+|SECOND\s+)?ORDER\s+/i) ||
      detectSectionType(cellA)
    ) {
      return lastDataRow;
    }

    // Data row: has URL or is non-empty with meaningful content
    const nonEmpty = (row || []).filter((c) => c && String(c).trim() !== "");
    if (nonEmpty.length > 0) {
      // Skip pure-number rows that look like subtotals (empty col A, number in col C or later)
      if (!cellA && nonEmpty.length <= 2) {
        const hasOnlyNumbers = nonEmpty.every(
          (c) => !isNaN(Number(c)) || String(c) === "true" || String(c) === "false"
        );
        if (hasOnlyNumbers) {
          // This is a subtotal row, mark but don't extend data range past it
          lastDataRow = i;
          continue;
        }
      }
      lastDataRow = i;
    }
  }

  return lastDataRow;
}

function parseOrderDate(dateStr: string): string | undefined {
  // Parse dates like "JUNE 3rd", "SEPT 23th", "Oct 20 2026", "Nov 3rd"
  const cleaned = dateStr.trim().replace(/(\d+)(st|nd|rd|th)/gi, "$1");
  const monthMap: Record<string, string> = {
    jan: "01", feb: "02", mar: "03", apr: "04",
    may: "05", jun: "06", jul: "07", aug: "08",
    sep: "09", oct: "10", nov: "11", dec: "12",
  };

  const match = cleaned.match(/(\w+)\s+(\d+)(?:\s+(\d{4}))?/i);
  if (!match) return undefined;

  const monthAbbr = match[1].substring(0, 3).toLowerCase();
  const month = monthMap[monthAbbr];
  if (!month) return undefined;

  const day = match[2].padStart(2, "0");
  const year = match[3] || "2026"; // default to current year context

  return `${year}-${month}-${day}`;
}
