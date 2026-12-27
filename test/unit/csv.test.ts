import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell } from "../../src/lib/csv";

test("plain values pass through unquoted", () => {
  assert.equal(csvCell("hello"), "hello");
  assert.equal(csvCell("https://example.com/post"), "https://example.com/post");
  assert.equal(csvCell(42), "42");
});

test("null/undefined become empty", () => {
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(undefined), "");
});

test("values with comma/quote/newline are RFC-4180 quoted", () => {
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('he said "hi"'), '"he said ""hi"""');
  assert.equal(csvCell("line1\nline2"), '"line1\nline2"');
});

test("formula-trigger leading chars are neutralised with a quote", () => {
  // =, +, -, @ and control chars would be evaluated as formulas in Excel.
  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell("-1"), "'-1");
  assert.equal(csvCell("@cmd"), "'@cmd");
});

test("a formula that also contains a comma is both neutralised and quoted", () => {
  // Leading '=' → prefix apostrophe; the comma then forces quoting.
  assert.equal(csvCell('=HYPERLINK("http://x","go")'), '"\'=HYPERLINK(""http://x"",""go"")"');
});
