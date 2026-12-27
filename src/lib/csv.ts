/**
 * Escape a single value for a CSV cell.
 *
 * Two concerns:
 *  1. RFC 4180 quoting — a value containing a comma, quote, CR or LF is wrapped
 *     in double quotes with embedded quotes doubled.
 *  2. Formula-injection neutralization — spreadsheet apps (Excel, Google
 *     Sheets, LibreOffice) treat a cell beginning with = + - @ or a control
 *     char (tab, CR) as a formula. Since our exports carry supplier-controlled
 *     text (anchor text, URLs), prefix such a value with a single quote so it
 *     is rendered literally instead of evaluated.
 */
export function csvCell(value: unknown): string {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
