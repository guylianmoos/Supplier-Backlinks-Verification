import type { SheetClassification, SheetType } from "./types";
import { detectContextFromHeaders, mapColumns } from "./column-mapper";
import { isUrl } from "./url-normalize";

export function classifySheet(
  sheetName: string,
  data: unknown[][]
): SheetClassification {
  if (data.length < 2) {
    return { sheetName, type: "unknown" };
  }

  const headerCandidates = findHeaderRows(data);
  const orderDateMarkers = findOrderDateMarkers(data);
  const sectionHeaders = findSectionTypeHeaders(data);

  // Multi-section: has order date markers AND repeated section headers
  if (orderDateMarkers.length >= 2 || sectionHeaders.length >= 3) {
    return { sheetName, type: "multi-section" };
  }

  // Order summary: a header row with date/cost columns (cost is the key signal
  // that distinguishes an order-tracking sheet from a plain placement list)
  if (headerCandidates.length >= 1) {
    const headerRow = headerCandidates[0];
    const headers = data[headerRow].map((c) =>
      String(c || "")
        .toLowerCase()
        .trim()
    );
    const hasDate = headers.some(
      (h) => h.includes("date") || h.includes("order")
    );
    const hasCost = headers.some(
      (h) => h.includes("cost") || h.includes("price") || h.includes("payment")
    );
    // Guard: a URL-heavy sheet is a placement list, not an order summary,
    // even if it happens to have date/cost columns.
    const urlHeavy = isUrlHeavy(data, headerRow);
    if (hasDate && hasCost && !urlHeavy) {
      const context = detectContextFromHeaders(data[headerRow].map(String));
      return {
        sheetName,
        type: "order-summary",
        headerRow,
        columns: mapColumns(data[headerRow].map(String), context),
      };
    }
  }

  // Flat list: single header row followed by data rows with URLs
  if (headerCandidates.length >= 1) {
    const headerRow = headerCandidates[0];
    const headers = data[headerRow].map((c) => String(c || ""));
    const context = detectContextFromHeaders(headers);

    // Check if most data rows contain URLs
    let urlRows = 0;
    let totalDataRows = 0;
    for (let i = headerRow + 1; i < Math.min(data.length, headerRow + 20); i++) {
      const row = data[i];
      if (!row || row.every((c) => !c || String(c).trim() === "")) continue;
      totalDataRows++;
      if (row.some((c) => isUrl(String(c || "")))) urlRows++;
    }

    if (totalDataRows > 0 && urlRows / totalDataRows > 0.5) {
      // Check if it's traffic-only
      if (context.hasTrafficSource && !context.hasDomainAndAnchor) {
        return {
          sheetName,
          type: "traffic-order",
          headerRow,
          columns: mapColumns(headers, context),
        };
      }

      return {
        sheetName,
        type: "flat-list",
        headerRow,
        columns: mapColumns(headers, context),
      };
    }
  }

  return { sheetName, type: "unknown" };
}

function isUrlHeavy(data: unknown[][], headerRow: number): boolean {
  let urlRows = 0;
  let totalDataRows = 0;
  for (let i = headerRow + 1; i < Math.min(data.length, headerRow + 20); i++) {
    const row = data[i];
    if (!row || row.every((c) => !c || String(c).trim() === "")) continue;
    totalDataRows++;
    if (row.some((c) => isUrl(String(c || "")))) urlRows++;
  }
  return totalDataRows > 0 && urlRows / totalDataRows > 0.5;
}

function findHeaderRows(data: unknown[][]): number[] {
  const headerRows: number[] = [];
  for (let i = 0; i < Math.min(data.length, 10); i++) {
    const row = data[i];
    if (!row) continue;
    const nonEmpty = row.filter((c) => c && String(c).trim() !== "");
    if (nonEmpty.length < 2) continue;

    // Headers are typically strings, not numbers or URLs
    const stringCells = nonEmpty.filter((c) => {
      const s = String(c).trim();
      return isNaN(Number(s)) && !isUrl(s) && s.length > 0 && s.length < 60;
    });
    if (stringCells.length >= 2 && stringCells.length / nonEmpty.length > 0.5) {
      headerRows.push(i);
    }
  }
  return headerRows;
}

function findOrderDateMarkers(data: unknown[][]): number[] {
  const markers: number[] = [];
  for (let i = 0; i < data.length; i++) {
    const cell = String(data[i]?.[0] || "").trim();
    if (cell.match(/^(FIRST\s+|SECOND\s+)?ORDER\s+(ORDER\s+)?/i)) {
      markers.push(i);
    }
  }
  return markers;
}

function findSectionTypeHeaders(data: unknown[][]): number[] {
  const headers: number[] = [];
  for (let i = 0; i < data.length; i++) {
    const cell = String(data[i]?.[0] || "").trim();
    if (
      cell.match(
        /^(SEO\s+Escobar|Direct\s+traffic|Blog\s+links|Hacked|Cross\s*links)/i
      )
    ) {
      headers.push(i);
    }
  }
  return headers;
}
