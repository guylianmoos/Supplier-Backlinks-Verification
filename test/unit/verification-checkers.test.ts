/**
 * Unit tests for the verification checkers with a stubbed global fetch (no
 * network). These lock in the core domain rules:
 *   - live: only 404/410 is a dead link ("failed"); other non-OK responses are
 *     temporary → "error"; a reachable page passes iff the target link is found.
 *   - google (direct crawl): an explicit noindex is "failed"; a merely
 *     indexable page is inconclusive → "unknown", never a false "passed".
 */
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { checkLive } from "../../src/lib/verification/live-checker";
import { checkGoogleIndexDirect } from "../../src/lib/verification/google-checker";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

interface FakeResponseInit {
  ok?: boolean;
  status?: number;
  statusText?: string;
  url?: string;
  body?: string;
  headers?: Record<string, string>;
}

function stubFetch(init: FakeResponseInit | (() => never)): void {
  if (typeof init === "function") {
    globalThis.fetch = (async () => init()) as typeof fetch;
    return;
  }
  const {
    ok = true,
    status = 200,
    statusText = "OK",
    url = "https://src.example/post",
    body = "",
    headers = {},
  } = init;
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = v;
  globalThis.fetch = (async () =>
    ({
      ok,
      status,
      statusText,
      url,
      text: async () => body,
      headers: { get: (k: string) => lower[k.toLowerCase()] ?? null },
    }) as unknown as Response) as typeof fetch;
}

// ---- checkLive ----

test("live: 404 is a dead link (failed)", async () => {
  stubFetch({ ok: false, status: 404, statusText: "Not Found" });
  const r = await checkLive("https://src.example/post", null, null);
  assert.equal(r.status, "failed");
  assert.equal((r.evidence as { httpStatus: number }).httpStatus, 404);
});

test("live: 410 Gone is a dead link (failed)", async () => {
  stubFetch({ ok: false, status: 410, statusText: "Gone" });
  const r = await checkLive("https://src.example/post", null, null);
  assert.equal(r.status, "failed");
});

test("live: 403 bot-block is temporary → error, not failed", async () => {
  stubFetch({ ok: false, status: 403, statusText: "Forbidden" });
  const r = await checkLive("https://src.example/post", null, null);
  assert.equal(r.status, "error");
});

test("live: 500 is temporary → error", async () => {
  stubFetch({ ok: false, status: 500, statusText: "Server Error" });
  const r = await checkLive("https://src.example/post", null, null);
  assert.equal(r.status, "error");
});

test("live: reachable page with the target link → passed, targetFound", async () => {
  stubFetch({
    body: `<html><body><a href="https://target.com/page">buy widgets</a></body></html>`,
  });
  const r = await checkLive(
    "https://src.example/post",
    "https://target.com/page",
    "buy widgets"
  );
  assert.equal(r.status, "passed");
  assert.equal((r.evidence as { targetFound: boolean }).targetFound, true);
});

test("live: reachable page WITHOUT the target link → failed", async () => {
  stubFetch({
    body: `<html><body><a href="https://somewhere-else.com">nope</a></body></html>`,
  });
  const r = await checkLive(
    "https://src.example/post",
    "https://target.com/page",
    null
  );
  assert.equal(r.status, "failed");
  assert.equal((r.evidence as { targetFound: boolean }).targetFound, false);
});

test("live: reachable page with no target to check → passed", async () => {
  stubFetch({ body: `<html><body>hello</body></html>` });
  const r = await checkLive("https://src.example/post", null, null);
  assert.equal(r.status, "passed");
});

test("live: a thrown network error → error (rechecked, not dead)", async () => {
  stubFetch(() => {
    throw new Error("ECONNREFUSED");
  });
  const r = await checkLive("https://src.example/post", null, null);
  assert.equal(r.status, "error");
});

test("live: an abort/timeout → error with a timeout reason", async () => {
  stubFetch(() => {
    throw new Error("The operation was aborted");
  });
  const r = await checkLive("https://src.example/post", null, null);
  assert.equal(r.status, "error");
  assert.equal((r.evidence as { reason: string }).reason, "Timeout");
});

// ---- checkGoogleIndexDirect ----

test("google(direct): a noindex meta tag → failed", async () => {
  stubFetch({
    body: `<html><head><meta name="robots" content="noindex, follow"></head></html>`,
  });
  const r = await checkGoogleIndexDirect("https://src.example/post");
  assert.equal(r.status, "failed");
});

test("google(direct): an X-Robots-Tag noindex header → failed", async () => {
  stubFetch({
    headers: { "x-robots-tag": "noindex" },
    body: `<html><head></head></html>`,
  });
  const r = await checkGoogleIndexDirect("https://src.example/post");
  assert.equal(r.status, "failed");
});

test("google(direct): an indexable page is inconclusive → unknown (never passed)", async () => {
  stubFetch({
    body: `<html><head><meta name="robots" content="index, follow"></head></html>`,
  });
  const r = await checkGoogleIndexDirect("https://src.example/post");
  assert.equal(r.status, "unknown");
  assert.equal((r.evidence as { indexingConfirmed: boolean }).indexingConfirmed, false);
});

test("google(direct): an unreachable page → error", async () => {
  stubFetch({ ok: false, status: 500 });
  const r = await checkGoogleIndexDirect("https://src.example/post");
  assert.equal(r.status, "error");
});
