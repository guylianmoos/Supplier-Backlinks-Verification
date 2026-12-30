/**
 * Read a PDF into the same `{ name, data[][] }` sheet shape. PDFs carry no
 * reliable table structure, so we try pdf-parse's table detection first and
 * fall back to scanning the extracted text for URLs (each URL becomes a source
 * link, with the rest of its line as the anchor). The text→rows logic is pure
 * and unit tested; pdf-parse is imported lazily so it only loads when a PDF is
 * actually processed.
 */
import type { SheetInput } from "./types";

const URL_RE = /https?:\/\/[^\s"'<>)\]]+/i;
const URL_RE_G = /https?:\/\/[^\s"'<>)\]]+/gi;

/**
 * Pure: turn extracted PDF text into a sheet grid. Lines containing a URL
 * become `[url, anchor]` rows (anchor = the line minus the URL); lines without
 * a URL are ignored. Returns [] when the text has no links at all.
 */
export function pdfTextToRows(text: string): string[][] {
  const rows: string[][] = [["Live Link", "Anchor"]];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !URL_RE.test(line)) continue;
    const urls = line.match(URL_RE_G) ?? [];
    for (const url of urls) {
      const anchor = line.replace(url, "").replace(/\s{2,}/g, " ").trim();
      rows.push([url, anchor]);
    }
  }
  return rows.length > 1 ? rows : [];
}

export async function pdfToSheets(buffer: Buffer): Promise<SheetInput[]> {
  // Lazy import keeps pdf-parse (and its pdfjs dependency) out of the bundle
  // until a PDF is actually uploaded.
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });

  const sheets: SheetInput[] = [];
  try {
    // 1) Structured tables, when pdf-parse can find them.
    try {
      const tableResult = await parser.getTable();
      const tables = tableResult.mergedTables ?? [];
      tables.forEach((table, i) => {
        const rows = (table as unknown[][]).filter(
          (r) => Array.isArray(r) && r.some((c) => String(c ?? "").trim())
        );
        if (rows.length) {
          sheets.push({
            name: tables.length === 1 ? "Table" : `Table ${i + 1}`,
            data: rows,
          });
        }
      });
    } catch {
      // table detection is best-effort; fall through to text
    }

    // 2) Fall back to URL-from-text extraction when no usable table was found.
    if (sheets.length === 0) {
      const textResult = await parser.getText();
      const rows = pdfTextToRows(textResult.text || "");
      if (rows.length > 0) {
        sheets.push({ name: "PDF links", data: rows as unknown[][] });
      }
    }
  } finally {
    await parser.destroy?.();
  }

  return sheets;
}
