/**
 * Normalize any supported document into a list of sheets (`{ name, data[][] }`)
 * so a single import pipeline (classify → extract → dedup) handles every
 * format. Spreadsheets, Word documents and PDFs are read here; Google Sheets
 * links are turned into a CSV upload before reaching this point.
 */
import * as XLSX from "xlsx";
import type { SheetInput } from "./types";
import { docxToSheets } from "./docx";
import { pdfToSheets } from "./pdf";

export type { SheetInput } from "./types";

function fileExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1).toLowerCase();
}

export async function readSheets(
  buffer: Buffer,
  filename: string
): Promise<SheetInput[]> {
  const ext = fileExtension(filename);

  if (ext === "docx") return docxToSheets(buffer);
  if (ext === "pdf") return pdfToSheets(buffer);

  // Spreadsheets (xlsx / xls / csv) — the original path.
  const wb = XLSX.read(buffer, { type: "buffer" });
  return wb.SheetNames.map((name) => ({
    name,
    data: XLSX.utils.sheet_to_json(wb.Sheets[name], {
      header: 1,
      defval: "",
    }) as unknown[][],
  }));
}
