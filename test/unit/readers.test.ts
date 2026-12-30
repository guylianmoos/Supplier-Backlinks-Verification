import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseGoogleSheetUrl,
  googleSheetCsvUrl,
} from "../../src/lib/import/readers/gsheet";
import {
  extractTablesFromDocumentXml,
  extractLinksFromDocumentXml,
} from "../../src/lib/import/readers/docx";
import { pdfTextToRows } from "../../src/lib/import/readers/pdf";

// ---- Google Sheets link ----

test("parseGoogleSheetUrl: extracts id and gid from an edit link", () => {
  const ref = parseGoogleSheetUrl(
    "https://docs.google.com/spreadsheets/d/1AbC_dEF-123/edit#gid=456"
  );
  assert.deepEqual(ref, { id: "1AbC_dEF-123", gid: "456" });
});

test("parseGoogleSheetUrl: no gid → null gid", () => {
  const ref = parseGoogleSheetUrl(
    "https://docs.google.com/spreadsheets/d/1AbC_dEF-123/edit"
  );
  assert.deepEqual(ref, { id: "1AbC_dEF-123", gid: null });
});

test("parseGoogleSheetUrl: rejects non-Google and non-spreadsheet URLs", () => {
  assert.equal(parseGoogleSheetUrl("https://evil.example.com/x"), null);
  assert.equal(parseGoogleSheetUrl("https://docs.google.com/document/d/1x/edit"), null);
  assert.equal(parseGoogleSheetUrl("not a url"), null);
  // look-alike host must not pass (exact host match)
  assert.equal(
    parseGoogleSheetUrl("https://docs.google.com.evil.com/spreadsheets/d/1x"),
    null
  );
});

test("googleSheetCsvUrl: builds the CSV export URL", () => {
  assert.equal(
    googleSheetCsvUrl({ id: "ID1", gid: "7" }),
    "https://docs.google.com/spreadsheets/d/ID1/export?format=csv&gid=7"
  );
  assert.equal(
    googleSheetCsvUrl({ id: "ID1", gid: null }),
    "https://docs.google.com/spreadsheets/d/ID1/export?format=csv"
  );
});

// ---- DOCX ----

const DOCX_TABLE_XML = `
<w:document><w:body>
<w:tbl>
  <w:tr><w:tc><w:p><w:r><w:t>Live Link</w:t></w:r></w:tc><w:tc><w:p><w:r><w:t>Anchor</w:t></w:r></w:tc></w:tr>
  <w:tr><w:tc><w:p><w:r><w:t>https://a.com/p</w:t></w:r></w:tc><w:tc><w:p><w:r><w:t>best </w:t></w:r><w:r><w:t>casino</w:t></w:r></w:tc></w:tr>
</w:tbl>
</w:body></w:document>`;

test("extractTablesFromDocumentXml: reads rows/cells and joins runs", () => {
  const tables = extractTablesFromDocumentXml(DOCX_TABLE_XML);
  assert.equal(tables.length, 1);
  assert.deepEqual(tables[0], [
    ["Live Link", "Anchor"],
    ["https://a.com/p", "best casino"],
  ]);
});

test("extractTablesFromDocumentXml: no table → empty", () => {
  assert.deepEqual(extractTablesFromDocumentXml("<w:body/>"), []);
});

test("extractLinksFromDocumentXml: pulls URLs from paragraphs with a header", () => {
  const xml = `<w:body>
    <w:p><w:r><w:t>Delivered: https://x.com/post anchor words</w:t></w:r></w:p>
    <w:p><w:r><w:t>no link here</w:t></w:r></w:p>
  </w:body>`;
  const rows = extractLinksFromDocumentXml(xml);
  assert.deepEqual(rows[0], ["Live Link", "Anchor"]);
  assert.deepEqual(rows[1], ["https://x.com/post", "Delivered: anchor words"]);
  assert.equal(rows.length, 2);
});

test("extractLinksFromDocumentXml: no URLs → empty", () => {
  assert.deepEqual(extractLinksFromDocumentXml("<w:p><w:t>hi</w:t></w:p>"), []);
});

// ---- PDF text ----

test("pdfTextToRows: lines with URLs become [url, anchor] rows", () => {
  const text = [
    "Your backlinks report",
    "https://site.com/article   best online casino",
    "plain line with no link",
    "anchor text https://other.com/x",
  ].join("\n");
  const rows = pdfTextToRows(text);
  assert.deepEqual(rows[0], ["Live Link", "Anchor"]);
  assert.deepEqual(rows[1], ["https://site.com/article", "best online casino"]);
  assert.deepEqual(rows[2], ["https://other.com/x", "anchor text"]);
  assert.equal(rows.length, 3);
});

test("pdfTextToRows: no URLs → empty", () => {
  assert.deepEqual(pdfTextToRows("just some prose\nwith no links"), []);
});
