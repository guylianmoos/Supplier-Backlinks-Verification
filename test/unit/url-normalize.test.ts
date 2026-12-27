import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeUrl,
  extractDomain,
  isUrl,
} from "../../src/lib/import/url-normalize";

test("normalizeUrl lowercases, strips www and trailing slash", () => {
  assert.equal(
    normalizeUrl("https://www.Example.com/Path/"),
    "https://example.com/path"
  );
});

test("normalizeUrl adds https:// to a bare domain", () => {
  assert.equal(normalizeUrl("Example.com"), "https://example.com");
});

test("normalizeUrl drops the fragment but keeps the query", () => {
  assert.equal(
    normalizeUrl("https://example.com/a#section"),
    "https://example.com/a"
  );
  assert.equal(
    normalizeUrl("https://example.com/a?x=1"),
    "https://example.com/a?x=1"
  );
});

test("normalizeUrl collapses the same URL to one key (dedup invariant)", () => {
  const a = normalizeUrl("http://WWW.site.com/page/");
  const b = normalizeUrl("http://site.com/page");
  assert.equal(a, b);
});

test("normalizeUrl returns empty string for blank input", () => {
  assert.equal(normalizeUrl("   "), "");
});

test("normalizeUrl leaves free text (with spaces) untouched but lowercased", () => {
  assert.equal(normalizeUrl("not a url"), "not a url");
});

test("extractDomain strips protocol and www", () => {
  assert.equal(extractDomain("https://www.example.com/x?y=1"), "example.com");
  assert.equal(extractDomain("www.example.com/x"), "example.com");
});

test("isUrl recognises urls and bare domains, rejects plain text", () => {
  assert.equal(isUrl("https://x.com"), true);
  assert.equal(isUrl("example.com"), true);
  assert.equal(isUrl("hello world"), false);
  assert.equal(isUrl(""), false);
});
