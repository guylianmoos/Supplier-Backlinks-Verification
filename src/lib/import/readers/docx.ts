/**
 * Read a Word (.docx) document into the same `{ name, data[][] }` sheet shape
 * the spreadsheet importer uses. A .docx is a ZIP whose `word/document.xml`
 * holds the body; we pull every table (`<w:tbl>`) out as a row grid, and if
 * there are no tables we fall back to a one-column list of the URLs found in
 * the text. The XML→rows parsing is pure and unit tested; only the unzip step
 * touches the file bytes.
 */
import { unzipSync, strFromU8 } from "fflate";
import type { SheetInput } from "./types";

const URL_RE = /https?:\/\/[^\s"'<>)\]]+/gi;

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, "&");
}

/** Concatenate the text of all `<w:t>` runs inside an XML fragment. */
function cellText(fragment: string): string {
  const parts: string[] = [];
  const re = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fragment))) parts.push(m[1]);
  return decodeXmlEntities(parts.join("")).replace(/\s+/g, " ").trim();
}

/**
 * Pure: parse the tables out of a `word/document.xml` string into a list of
 * tables, each a grid of cell strings (first row typically the header).
 */
export function extractTablesFromDocumentXml(xml: string): string[][][] {
  const tables: string[][][] = [];
  const tblRe = /<w:tbl\b[\s\S]*?<\/w:tbl>/g;
  let tbl: RegExpExecArray | null;
  while ((tbl = tblRe.exec(xml))) {
    const rows: string[][] = [];
    const trRe = /<w:tr\b[\s\S]*?<\/w:tr>/g;
    let tr: RegExpExecArray | null;
    while ((tr = trRe.exec(tbl[0]))) {
      const cells: string[] = [];
      const tcRe = /<w:tc\b[\s\S]*?<\/w:tc>/g;
      let tc: RegExpExecArray | null;
      while ((tc = tcRe.exec(tr[0]))) cells.push(cellText(tc[0]));
      if (cells.length) rows.push(cells);
    }
    if (rows.length) tables.push(rows);
  }
  return tables;
}

/**
 * Pure: when a document has no tables, pull the URLs out of its paragraph text
 * so a plain list of links still imports. Each paragraph's non-URL text is kept
 * as the anchor. Returns a sheet grid with a recognizable header, or [] when no
 * URLs are present.
 */
export function extractLinksFromDocumentXml(xml: string): string[][] {
  const rows: string[][] = [["Live Link", "Anchor"]];
  const paraRe = /<w:p\b[\s\S]*?<\/w:p>/g;
  let p: RegExpExecArray | null;
  while ((p = paraRe.exec(xml))) {
    const text = cellText(p[0]);
    const urls = text.match(URL_RE);
    if (!urls) continue;
    for (const url of urls) {
      const anchor = text.replace(url, "").replace(/\s+/g, " ").trim();
      rows.push([url, anchor]);
    }
  }
  return rows.length > 1 ? rows : [];
}

export function docxToSheets(buffer: Buffer): SheetInput[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(buffer));
  } catch {
    throw new Error("Could not read .docx file (not a valid Word document)");
  }
  const docEntry = files["word/document.xml"];
  if (!docEntry) {
    throw new Error("Word document has no readable body (word/document.xml)");
  }
  const xml = strFromU8(docEntry);

  const tables = extractTablesFromDocumentXml(xml);
  const sheets: SheetInput[] = tables.map((rows, i) => ({
    name: tables.length === 1 ? "Table" : `Table ${i + 1}`,
    data: rows as unknown[][],
  }));

  if (sheets.length === 0) {
    const links = extractLinksFromDocumentXml(xml);
    if (links.length > 0) sheets.push({ name: "Links", data: links as unknown[][] });
  }

  return sheets;
}
