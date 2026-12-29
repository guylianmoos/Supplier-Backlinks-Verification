import type {
  SheetClassification,
  SectionInfo,
  ExtractedRow,
} from "./types";
import { parseSections } from "./section-parser";

export function extractRows(
  classification: SheetClassification,
  data: unknown[][]
): ExtractedRow[] {
  switch (classification.type) {
    case "flat-list":
      return extractFlatList(classification, data);
    case "multi-section":
      return extractMultiSection(classification.sheetName, data);
    case "order-summary":
      return extractOrderSummary(classification, data);
    case "traffic-order":
      return extractTrafficRows(classification, data);
    default:
      return [];
  }
}

function extractFlatList(
  classification: SheetClassification,
  data: unknown[][]
): ExtractedRow[] {
  const rows: ExtractedRow[] = [];
  const headerRow = classification.headerRow ?? 0;
  const columns = classification.columns!;
  const headers = data[headerRow]?.map((c) => String(c || "")) || [];

  for (let i = headerRow + 1; i < data.length; i++) {
    const row = data[i];
    if (!row || row.every((c) => !c || String(c).trim() === "")) continue;

    const original: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h && row[idx] !== undefined && row[idx] !== "") {
        original[h.trim()] = row[idx];
      }
    });

    const sourceUrl = getStringValue(row, columns.sourceUrl);
    const targetUrl = getStringValue(row, columns.targetUrl);

    // Skip if no meaningful data
    if (!sourceUrl && !targetUrl) continue;

    rows.push({
      sourceUrl: sourceUrl || undefined,
      targetUrl: targetUrl || undefined,
      anchor: getStringValue(row, columns.anchor) || undefined,
      quantity: getNumericValue(row, columns.quantity),
      linkType: getStringValue(row, columns.linkType) || undefined,
      status: getStringValue(row, columns.status) || undefined,
      sheetName: classification.sheetName,
      rowNumber: i + 1,
      originalValues: original,
      isTrafficOrder: false,
      isSubtotal: false,
      isSectionHeader: false,
    });
  }

  return rows;
}

function extractMultiSection(
  sheetName: string,
  data: unknown[][]
): ExtractedRow[] {
  const sections = parseSections(sheetName, data);
  const rows: ExtractedRow[] = [];

  for (const section of sections) {
    const sectionRows = extractSection(section, data, sheetName);
    rows.push(...sectionRows);
  }

  return rows;
}

function extractSection(
  section: SectionInfo,
  data: unknown[][],
  sheetName: string
): ExtractedRow[] {
  const rows: ExtractedRow[] = [];
  const columns = section.columns;
  const headers =
    data[section.headerRow]?.map((c) => String(c || "")) || [];

  for (let i = section.dataStartRow; i <= section.dataEndRow; i++) {
    const row = data[i];
    if (!row) continue;

    const cellA = String(row[0] || "").trim();
    const nonEmpty = row.filter((c) => c && String(c).trim() !== "");

    // Skip empty rows
    if (nonEmpty.length === 0) continue;

    // Skip repeated header rows
    if (cellA.toUpperCase() === "DOMAIN" || cellA.toUpperCase() === "WEBSITE") continue;

    // Skip section type headers that might be inside the data range
    if (
      cellA.match(
        /^(SEO\s+Escobar|Direct\s+traffic|Blog\s+links|Hacked|Cross\s*links)/i
      )
    ) continue;

    const original: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h && row[idx] !== undefined && row[idx] !== "") {
        original[h.trim()] = row[idx];
      }
    });

    // Detect subtotal rows: empty first cell, only numbers remain
    const isSubtotal =
      !cellA &&
      nonEmpty.length <= 2 &&
      nonEmpty.every(
        (c) =>
          !isNaN(Number(c)) ||
          String(c) === "true" ||
          String(c) === "false"
      );

    if (isSubtotal) {
      rows.push({
        sheetName,
        rowNumber: i + 1,
        originalValues: original,
        isTrafficOrder: section.type === "traffic-order",
        isSubtotal: true,
        isSectionHeader: false,
        sectionType: section.type,
        orderDate: section.orderDate,
        orderLabel: section.orderLabel,
      });
      continue;
    }

    const targetUrl = getStringValue(row, columns.targetUrl);
    const anchor = getStringValue(row, columns.anchor);
    const quantity = getNumericValue(row, columns.quantity);
    const status = getStringValue(row, columns.status);

    // For traffic sections: DOMAIN is the target site for traffic, not a backlink target
    if (section.type === "traffic-order") {
      rows.push({
        targetUrl: targetUrl || undefined,
        anchor: undefined,
        quantity: undefined,
        linkType: "traffic",
        status: status || undefined,
        orderDate: section.orderDate,
        orderLabel: section.orderLabel,
        sectionType: section.type,
        sheetName,
        rowNumber: i + 1,
        originalValues: original,
        isTrafficOrder: true,
        isSubtotal: false,
        isSectionHeader: false,
      });
      continue;
    }

    // Backlink/crosslink/homepage sections
    if (!targetUrl && !anchor) continue;

    rows.push({
      targetUrl: targetUrl || undefined,
      anchor: anchor || undefined,
      quantity: quantity || undefined,
      linkType: sectionTypeToLinkType(section.type),
      status: formatStatus(status),
      orderDate: section.orderDate,
      orderLabel: section.orderLabel,
      sectionType: section.type,
      sheetName,
      rowNumber: i + 1,
      originalValues: original,
      isTrafficOrder: false,
      isSubtotal: false,
      isSectionHeader: false,
    });
  }

  return rows;
}

function extractOrderSummary(
  classification: SheetClassification,
  data: unknown[][]
): ExtractedRow[] {
  const rows: ExtractedRow[] = [];
  const headerRow = classification.headerRow ?? 0;
  const columns = classification.columns!;
  const headers = data[headerRow]?.map((c) => String(c || "")) || [];

  for (let i = headerRow + 1; i < data.length; i++) {
    const row = data[i];
    if (!row || row.every((c) => !c || String(c).trim() === "")) continue;

    const original: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h && row[idx] !== undefined && row[idx] !== "") {
        original[h.trim()] = row[idx];
      }
    });

    const orderDate = parseOrderDateValue(row[columns.orderDate ?? -1]);
    const totalCost = getStringValue(row, columns.cost) || undefined;
    const paymentStatus = getStringValue(row, columns.paymentStatus) || undefined;
    const status = getStringValue(row, columns.status) || undefined;
    // "Order Name" column carries the human label used to distinguish orders
    const orderLabel =
      (original["Order Name"] ? String(original["Order Name"]).trim() : "") ||
      undefined;

    // Skip rows with no meaningful order data (trailing empties)
    if (!orderDate && !totalCost && !orderLabel) continue;

    rows.push({
      orderDate,
      orderLabel,
      totalCost,
      paymentStatus,
      status,
      sheetName: classification.sheetName,
      rowNumber: i + 1,
      originalValues: original,
      isTrafficOrder: false,
      isSubtotal: false,
      isSectionHeader: false,
      isOrderSummary: true,
      sectionType: "order-header",
    });
  }

  return rows;
}

function extractTrafficRows(
  classification: SheetClassification,
  data: unknown[][]
): ExtractedRow[] {
  const rows: ExtractedRow[] = [];
  const headerRow = classification.headerRow ?? 0;
  const headers = data[headerRow]?.map((c) => String(c || "")) || [];

  for (let i = headerRow + 1; i < data.length; i++) {
    const row = data[i];
    if (!row || row.every((c) => !c || String(c).trim() === "")) continue;

    const original: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h && row[idx] !== undefined && row[idx] !== "") {
        original[h.trim()] = row[idx];
      }
    });

    rows.push({
      sheetName: classification.sheetName,
      rowNumber: i + 1,
      originalValues: original,
      isTrafficOrder: true,
      isSubtotal: false,
      isSectionHeader: false,
    });
  }

  return rows;
}

function parseOrderDateValue(val: unknown): string | undefined {
  if (val === undefined || val === null || val === "") return undefined;

  const str = String(val).trim();
  const isBareNumber = typeof val === "number" || /^\d+(\.\d+)?$/.test(str);

  // A bare number is only meaningful as an Excel serial date (days since
  // 1899-12-30). Outside the plausible range it's not a date — never fall
  // through to Date parsing, which would read "10000" as the year 10000.
  if (isBareNumber) {
    const serial = Number(val);
    if (serial > 20000 && serial < 60000) {
      const ms = Math.round((serial - 25569) * 86400 * 1000);
      const date = new Date(ms);
      if (!isNaN(date.getTime())) return date.toISOString();
    }
    return undefined;
  }

  // A date-only ISO string ("YYYY-MM-DD") is already parsed as UTC midnight by
  // the Date constructor — return it as-is. Re-deriving via local getters would
  // shift it back a day in negative-offset timezones.
  const isoDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(str);
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    if (isoDateOnly) return parsed.toISOString();
    // Other formats (e.g. "1/15/2024") are parsed in local time; normalize to
    // that same calendar day at UTC midnight so the stored date doesn't drift.
    return new Date(
      Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
    ).toISOString();
  }

  return undefined;
}

function getStringValue(row: unknown[], colIndex?: number): string | null {
  if (colIndex === undefined || colIndex < 0) return null;
  const val = row[colIndex];
  if (val === undefined || val === null || val === "") return null;
  return String(val).trim();
}

function getNumericValue(row: unknown[], colIndex?: number): number | undefined {
  if (colIndex === undefined || colIndex < 0) return undefined;
  const val = row[colIndex];
  if (val === undefined || val === null || val === "") return undefined;
  const num = Number(val);
  return isNaN(num) ? undefined : num;
}

function sectionTypeToLinkType(type: string): string {
  switch (type) {
    case "backlink-order":
      return "blog-link";
    case "crosslink-order":
      return "crosslink";
    case "homepage-link-order":
      return "homepage-link";
    default:
      return type;
  }
}

function formatStatus(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const val = raw.toLowerCase().trim();
  if (val === "true" || val === "yes" || val === "done" || val === "completed" || val === "delivered") {
    return "done";
  }
  if (val === "false" || val === "no" || val === "pending") {
    return "pending";
  }
  return raw;
}
