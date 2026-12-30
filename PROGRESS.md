# Autonomous development log

Running record of analysis, decisions, tasks, and findings while hardening the
Supplier Delivery Verification app. Newest iteration on top.

## Backlog (prioritised)

- [x] Automated unit tests for pure core logic (url-normalize, classify,
      column-mapper, compliance, auth) — biggest quality gap
- [x] UI export (CSV) on Placements and Compliance pages
- [x] Placements: supplier filter + single-row re-verify
- [x] Login rate limiting (brute-force hardening)
- [x] `/api/placements/[id]/verify` surfaced in the UI (iteration 2 re-verify)
- [x] Audit log for sensitive mutations (Phase 4 of the original plan)
- [x] Empty/error states and accessibility polish (iteration 29)

## Decisions & assumptions

- **Target project:** `supplier-verification` — the app this session has built
  throughout. The parent kit holds other apps, out of scope here.
- **Test runner:** Node's built-in `node:test` via `tsx` — no new dependency.
  Unit tests cover deterministic, DB-free functions; the DB-backed
  `test/acceptance.ts` stays separate (it wipes the dev DB).
- **`GET /api/settings`** intentionally readable by any authenticated user
  (non-sensitive operational config the Verification page needs); only writes
  are admin-only.
- Commits go straight to `main` and are pushed (owner authorised autonomous
  push for this repo).

## ⚠ Blocker — git push (as of 2026-12-27)

The GitHub token used earlier has expired and the keychain won't release a new
one non-interactively (`could not read Username`). **Commits are landing on
local `main` but are NOT pushed.** Resolve by running `git push origin main`
once (GitHub Desktop / `gh auth login` will supply credentials). All work below
is committed locally and ready to push.

## Iteration 40 — Verify PDF runtime + lock document reading with integration tests (done)

- Verified the PDF reader actually runs (it had only been exercised via the pure
  `pdfTextToRows` unit test). Generated a minimal valid PDF (correct xref) and
  ran it through `readSheets` → pdf-parse v2 extracted the text in Node and
  produced `[["Live Link","Anchor"],["https://…","best casino anchor"]]`. No
  runtime error — the shipped PDF path works, no fix needed.
- Added `test/integration/document-import.test.ts` (3 tests) running a real
  in-memory `.docx` through the full `processUpload → dedup → confirm` pipeline:
  a table imports as placements, an identical re-upload dedupes to zero, and a
  no-table/no-link document is rejected with the clear guard message and leaves
  no batch behind.
- Gate green: typecheck, lint, build, 85 unit + 36 integration tests.

## Iteration 39 — Low-yield import guard + per-supplier delivery rollup (done)

- Hardening of iteration 38: a scanned/image-only PDF (or an empty .docx)
  produced a silent empty preview. `processUpload` now throws a clear message
  when the reader yields zero sheets ("…a scanned/image-only PDF has no text to
  extract…") before any batch is created, so the upload page shows a useful
  error. Verified: an empty .docx → `readSheets` returns 0 sheets.
- New per-supplier accountability rollup — the delivery-vs-ordered question is
  ultimately "which supplier owes us what". `summarizeBySupplier` (pure, in
  `src/lib/reconcile.ts`) groups per-order results by supplier (traffic-only
  0-line orders don't count toward order/fulfilled totals) and sorts by biggest
  shortfall. Rendered as a "By supplier" table on the reconciliation page, shown
  only in the all-suppliers view with >1 supplier.
- Test: `summarizeBySupplier` unit test (grouping, 0-line handling, sort).
- Verified in-browser (temp 2nd-supplier order, then removed): table renders two
  rows sorted by missing desc; correctly hidden when only one supplier has
  orders. No console errors.
- Gate green: typecheck, lint, build, 85 unit + 33 integration tests.

## Iteration 38 — Read Word, PDF and Google Sheets documents (done)

- User directive: "Het moet documenten kunnen lezen." Chosen formats (asked):
  PDF, Word (.docx), and Google Sheets links. (Plain text declined.)
- Design: every input is normalized to the existing `{ name, data[][] }` sheet
  shape, so one classify → extract → dedup pipeline handles all formats.
  `src/lib/import/readers/`:
  - `gsheet.ts` (pure): `parseGoogleSheetUrl` (host-locked to docs.google.com →
    also the SSRF guard) + `googleSheetCsvUrl`.
  - `docx.ts`: unzip via `fflate`, pure `extractTablesFromDocumentXml`
    (`<w:tbl>`→rows) and `extractLinksFromDocumentXml` (URL fallback).
  - `pdf.ts`: lazy `pdf-parse` v2 — `getTable()` first, else pure
    `pdfTextToRows` scanning text for URLs (+line as anchor).
  - `index.ts`: `readSheets(buffer, filename)` dispatches by extension.
  - `processUpload` now calls `readSheets` instead of reading XLSX directly.
- Upload route: a `googleSheetUrl` field is fetched as CSV (host-validated) and
  run through the same pipeline. Upload page: accepts `.docx`/`.pdf`, drag-drop
  filter widened, and a "Import from a Google Sheets link" field added.
- Deps added: `fflate`, `pdf-parse`.
- Tests: `test/unit/readers.test.ts` (10) for the pure parsers. Verified a real
  .docx zip end-to-end via `readSheets` → correct sheet rows; upload UI renders
  the new formats + link field; non-Google link → 400 (SSRF-safe).
- Gate green: typecheck, lint, build, 84 unit + 33 integration tests.

## Iteration 37 — CSV export on the reconciliation page (done)

- Reconciliation had no export, unlike Placements/Compliance. Added a
  filter-aware **Export CSV** button that writes one row per order line —
  order / supplier / project / orderDate / target / anchor / ordered /
  delivered / live / wrongAnchor / missing — a concrete "what's still owed"
  report to send a supplier. Uses `csvCell` (RFC-4180 + formula-injection
  safe), respects the active supplier/project filter, and is disabled when no
  lines are shown. No extra fetch (exports the already-loaded data).
- Verified in-browser by capturing the blob: 120 rows with correct header and
  real shortfall values (ordered 20 / delivered 0 / missing 20); no console
  errors.
- Gate green: typecheck, lint, build, 74 unit + 33 integration tests.

## Iteration 36 — Supplier/project filters on the reconciliation page (done)

- The /api/reconciliation route already accepted `supplierId`/`projectId` but
  the page never exposed them, so you couldn't isolate one supplier's shortfall.
- Added supplier + project `<select>` filters (supplier shown when >1 exists,
  project when any exist) plus a "Clear filters" button to
  `src/app/reconciliation/page.tsx`. The data effect re-fetches on filter
  change; the loading flag is raised in the change handlers (not the effect) to
  satisfy `react-hooks/set-state-in-effect`. Empty-state message distinguishes
  "no match for these filters" from "nothing to reconcile yet".
- Verified in-browser: SEO Cartel → 3,386 ordered / 3,386 missing across its 29
  orders; 500 PBN Supplier → "No orders match these filters" (placements but no
  orders); no console errors.
- Gate green: typecheck, lint, build, 74 unit + 33 integration tests.

## Iteration 35 — Delivery fulfilment summary on the dashboard (done)

- Gap: the dashboard surfaced verification health well but not the core
  business question the reconciliation engine answers — "did we get what we
  bought?". That data lived only on /reconciliation.
- Added a **Delivery fulfilment** panel to the dashboard (`src/app/page.tsx`):
  ordered / delivered / live / wrong-anchor / missing / fulfilled-orders
  (X/N), a live-vs-missing progress bar, a one-line "% of ordered links
  confirmed live; N still owed" summary, and a link to /reconciliation.
  Fetches `/api/reconciliation` independently of `/api/stats` so a slow
  rollup never blocks the main dashboard; hidden when nothing was ordered.
- Also bumped CI actions to v5 (prior step) — no deprecation annotations left.
- Verified in-browser: panel shows 3,386 ordered / 0 live / 3,386 missing /
  0 of 29 orders fulfilled (honest — SEO Cartel orders are awaiting delivery),
  no console errors.
- Gate green: typecheck, lint, build, 74 unit + 33 integration tests.
- Next: supplier/project filters on /reconciliation (API already supports
  them); wire owner secrets to light up live data.

## Iteration 34 — Scheduled "always-on" re-verification (done)

- User directive: the system must *always* keep checking every backlink, not
  just on a manual button press.
- The engine already re-checks on freshness (`runVerificationQueue` pulls
  unknown/errored/stale placements). The gap was an unattended, safe trigger.
- Added:
  - `maxPlacements` cap on `runVerificationQueue` / `getPlacementsNeedingCheck`
    (stalest-first `take`, clamped 1–500) so a serverless tick is bounded and
    the next tick continues where it left off.
  - `src/lib/verification/cron.ts`: pure `isCronAuthorized` / `extractBearer` /
    `constantTimeEqual`. Fails closed — no `CRON_SECRET` ⇒ no bearer ever
    authorizes. `test/unit/cron.test.ts` (3 tests).
  - `GET|POST /api/cron/verify`: authorized by the cron secret
    (`Authorization: Bearer $CRON_SECRET`, how Vercel Cron calls it) **or** an
    admin session (for on-demand sweeps). Honors a `verification.cronEnabled`
    toggle, caps per `verification.cronMaxPlacements` (default 25), runs all
    three checks, and records `lastCronRun` + `lastCronSummary`. `maxDuration=60`.
  - `vercel.json`: Vercel Cron every 6 h → `/api/cron/verify`.
  - Verification page: a *Scheduled re-verification* card — enabled badge, plain
    explanation, last-sweep summary, enable toggle, per-tick cap, and a **Run
    sweep now** button (admin).
  - README + DEPLOY docs for `CRON_SECRET` and the endpoint.
- Verified in-browser: unauthenticated POST → 401 (fail-closed); admin POST →
  200 running a bounded sweep; dead external URLs resolved to **error** (not
  "dead"/"failed") per the domain rule; card shows the last sweep + cap.
- Gate green: typecheck, lint, build, 74 unit + 33 integration tests.
- Next: wire the owner's real AHREFS_API_KEY / SERPAPI_API_KEY so sweeps light
  up live/Google/Ahrefs; optional CI actions v5 bump.

## Iteration 33 — Surface Ahrefs + Google evidence in the placements UI (done)

- User directive: show the verification evidence (anchor texts, indexation,
  dofollow, first/last seen, DR) in the UI, not just a status word.
- The checkers already produce rich evidence JSON and `GET /api/placements/[id]`
  already returns the full `verifications` history — the gap was purely
  rendering: the detail panel collapsed everything to one truncated line via
  `summariseEvidence`.
- Rewrote the placements detail panel (`src/app/placements/page.tsx`): each
  verification record is now a card with a dedicated, typed evidence renderer:
  - **Ahrefs**: "Live in Ahrefs", anchor match (exact/contains/differs) with
    ordered-vs-found anchors, Dofollow/Nofollow, source DR, first/last seen,
    source HTTP. Not-found/unknown/error shapes show their reason + rows scanned.
  - **Google**: Indexed / Not indexed, total results, linked top result.
  - **Live**: target link found/missing, anchor on page, HTTP, note.
  - Unknown shapes fall back to reason/note then a trimmed JSON dump.
- `scripts/seed-demo-evidence.ts`: dev-only helper to populate one placement
  with representative evidence so the rendering can be eyeballed without API
  keys (the app has none locally). Verified in-browser: all three panels render
  correctly (anchor "matches (exact)", Dofollow, DR 54, first/last seen, indexed
  with 1,240 results, live target found).
- Gate green: typecheck, lint, build, 71 unit + 33 integration tests.
- Next: scheduled/batch "always" re-verification across the portfolio; wiring
  real AHREFS_API_KEY/SERPAPI_API_KEY (owner-provided) to light up live checks.

## Iteration 32 — Delivery reconciliation: ordered vs delivered (done)

- User directive (core goal): "we hebben gekregen wat we hebben gekocht" —
  prove, per order, whether delivered placements match what was ordered.
- Problem: the import never writes OrderLine↔Placement assignments, so ordered
  lines and delivered placements are unlinked. Solution: match heuristically on
  normalized **target domain + anchor**.
- `src/lib/reconcile.ts` (pure, unit-tested): `reconcileLine`/`reconcileOrder`
  compute ordered / delivered / live (live OR Ahrefs-found) / missing
  (shortfall) / wrongAnchor (same target domain, different anchor) per line and
  rolled up per order. `test/unit/reconcile.test.ts` (6 tests).
- `GET /api/reconciliation?supplierId=&projectId=` scopes candidate placements
  to the same supplier (+project) as each order and returns per-order + total
  rollup. `/reconciliation` page + nav link render it with expandable per-line
  detail. Orders with 0 lines (traffic-only) show "No lines", not "Fulfilled",
  and are excluded from the fulfilled count.
- Finding against live data: all 29 SEO Cartel orders (3386 ordered links) show
  delivered 0 / missing 3386 — correct, because no placements were ever
  imported for SEO Cartel (they are genuinely awaiting delivery), and the 512
  500-PBN placements belong to orders-less imports. The engine is honest about
  this rather than fabricating matches.
- Gate green: typecheck, lint, build, 71 unit + 33 integration tests.
- Next: surface Ahrefs evidence (anchorMatch/first-seen/dofollow) and Google
  indexation per placement in the UI; scheduled "always" re-verification.

## Iteration 31 — Ahrefs verification rewritten to API v3 + anchor check (done)

- User directive: the system must verify every backlink via Ahrefs — live?,
  did we get what we bought?, indexed?, anchor text?. Target domain:
  `25yearslatersite.com`. First piece: the Ahrefs integration itself.
- `ahrefs-checker.ts` was on the **dead Ahrefs API v2** (`apiv2.ahrefs.com`),
  returned only found/not-found, and did NO anchor verification. Rewrote to
  **API v3** (`api.ahrefs.com/v3/site-explorer/all-backlinks`, Bearer auth,
  real data shape validated via the Ahrefs connector: url_from, anchor,
  is_dofollow, first_seen, last_seen, http_code, domain_rating_source).
  - Queries narrowly (where url_from substring = source domain) so units stay
    tiny — important: the workspace was already over its monthly unit limit.
  - Pure, exported, unit-tested logic: `normalizeUrlForMatch`,
    `normalizeAnchor`, `compareAnchor`, `matchBacklink`, `buildAhrefsResult`.
  - Decision: matched live row → passed (link is live per Ahrefs); evidence
    carries anchorExactMatch/anchorContainsExpected/anchorMatch, isDofollow,
    first/last seen, source DR, http code. Anchor mismatch is surfaced as a
    delivery-quality signal, not a dead link. No match → failed; API/timeout →
    error (rechecked, per the temporary-failure rule); no key/target → unknown.
  - Queue now passes the placement's expected anchor into `checkAhrefs`.
- Tests: `test/unit/ahrefs-checker.test.ts` (+9, real v3 row shapes). Suite now
  **98 tests** (65 unit + 33 integration), all green. tsc/lint/build clean.
- The standalone app still needs `AHREFS_API_KEY` at runtime (the in-session
  connector is a Claude capability, not the app's).
- Next: delivery reconciliation (ordered vs delivered: target/anchor/quantity),
  indexation + anchor surfacing in the UI, and scheduled "always" re-checks.

## Iteration 30 — compliance page loading + fetch-error states (done)

- Closed the gap flagged in iteration 29: the compliance page had no loading
  indicator (empty-state flashed during load) and silently swallowed fetch
  errors (`if (res.ok)` / early-return), so a failed load looked like "no
  placements". Refactored to a single data path: one effect fetches (keyed on
  filter/page/refreshKey), mutations (scan/review) reload by bumping
  refreshKey, removing the duplicate `loadData` fetcher. Added `loading` and
  `error` state: a "Loading…" panel while fetching, and a `role="alert"` error
  banner (table hidden) on failure.
- Verified in-browser: page loads (tabs with live counts, table), and an
  injected 500 shows the error alert with the table hidden. tsc=0, eslint
  clean, build OK, 89 tests green, console clean.

## Iteration 29 — accessibility + empty/error-state polish (done)

- End-user / UX pass addressing the last open backlog item. App-wide a11y
  fixes (benefit every page at once):
  - **Global `:focus-visible` outline** in globals.css — a visible keyboard
    focus ring for every interactive element (WCAG 2.4.7); nav links and many
    buttons previously had none. `:focus-visible` so mouse clicks don't show it.
  - **Skip-to-content link** in layout.tsx (`.skip-link` → `#main`, off-screen
    until focused) + `id="main"` on the main landmark (WCAG 2.4.1 bypass).
  - **`aria-current="page"`** on the active nav link so AT announces the
    current page (colour alone no longer the only signal).
  - **`role="alert"`** on the login error (and the projects load-error) so
    failures are announced to screen readers.
  - **Font fix**: `body` hardcoded `font-family: Arial`, defeating the Geist
    font loaded in layout.tsx; now uses `var(--font-geist-sans)` (verified the
    computed body font is now Geist).
- Verified in-browser: skip link present with correct `#main` target, active
  nav carries `aria-current="page"`, focus-visible + skip-link:focus rules
  compiled, console clean. (The skip link's reveal-on-focus can't be exercised
  through the backgrounded preview window — `:focus` needs system window focus
  — but the rule/specificity are correct.) tsc=0, eslint clean, build OK, 89
  tests green.
- Minor noted gap (addressed in iteration 30): the compliance page lacked an
  explicit loading/fetch-error UI.

## Iteration 28 — fail closed on a missing AUTH_SECRET (security) (done)

- Security Specialist pass: both `auth.ts` and `proxy.ts` fell back to a
  hardcoded `"dev-secret"` when `AUTH_SECRET` was unset. Tokens are HS256, so
  in production a forgotten env var meant anyone could forge a valid admin JWT
  — full compromise, failing silently. High-severity production-readiness gap.
- Fix: new `src/lib/secret.ts` `getAuthSecret()` — returns the configured
  secret; in production with none set it THROWS (fail closed, app refuses to
  authenticate); in dev/test it uses a clearly-labelled default and warns once.
  Called per request (not at module load) so `next build` without the env var
  still succeeds and the loud failure lands at runtime where it's actionable.
  `auth.ts` and `proxy.ts` now both use it (removing the duplicated helper).
- Tests: `test/unit/secret.test.ts` (+3) — configured value is used,
  production+unset throws, dev+unset falls back. Suite now **89 tests** (56
  unit + 33 integration), all green. tsc=0, eslint clean, prod build compiles,
  and dev login still works (verified in-browser, admin session).

## Iteration 27 — code review of the accumulated diff + fixes (done)

- Ran a high-effort review over the 35-commit `origin/main..HEAD` diff (the
  REVIEW phase). The bulk of the code held up; found 5 genuine issues and fixed
  4 (the 5th is a documented deployment tradeoff):
  1. **(important) Order-line duplication on modified re-upload.** In
     `confirmImport`, an order line with neither date nor label created a fresh
     Order every import, so the dedup guard never matched → duplicate
     orders/lines on a modified re-upload. Fixed: dedup the line (incl. across a
     supplier's keyless orders) *before* creating an order; create the order
     only when the line is new. Added a re-import idempotency integration test.
  2. **(important) Date-only ISO order dates shifted back a day** in
     negative-UTC zones — `parseOrderDateValue` re-derived a UTC-parsed date
     with local getters. Fixed: return `YYYY-MM-DD` as-is (already UTC
     midnight); keep local→UTC normalization only for other formats.
  3. **(nit/security) Login limiter trusts X-Forwarded-For** — skipped: a
     trusted proxy is the intended mitigation, and dropping IP from the
     per-account key would open an account-lockout DoS. Documented, not changed.
  4. **(pre-existing) `/api/placements` 500 on non-numeric page/limit** —
     unguarded parseInt → NaN skip/take. Fixed with clamping (matches the audit
     route's pattern).
  5. **(nit/security) `/api/audit` returned 401 for all errors + leaked the raw
     message.** Fixed: route auth errors via `authErrorResponse`, generic 500
     otherwise, log detail server-side.
- Verified: tsc=0, eslint clean, 33 integration + 53 unit = **86 tests** green,
  and the acceptance suite still passes against the real workbooks (512
  placements, 29 orders / 119 order lines, stable across re-runs).

## Iteration 26 — name the project in the placements filter chip (done)

- Reviewed the iteration-22 placements `?project=` filter closely: state/effect
  wiring, page-reset on every filter change, and dedup are all correct — no
  correctness bug. Found one real usability weakness: the filter chip read a
  flat "Project filter" with no indication of *which* project (the page never
  fetched the name), so an active filter was hard to identify.
- Fix (`src/app/placements/page.tsx`): resolve the filtered project's name via
  a small `/api/projects` lookup (runs only while a project filter is active;
  setState stays in the async callback so it doesn't trip
  `react-hooks/set-state-in-effect`) and render it as "Project: <name> ×";
  clear `projectName` on dismiss. Left URL handling as-is for consistency with
  the other deep-linked filters (status/supplier also read the URL once and
  never write it back).
- tsc=0, eslint clean, build OK. Browser-verified: deep-linking
  `?project=<id>` shows "Project: Chip Test Project ×", the clear button
  removes the chip, console clean. (Throwaway test project deleted afterwards
  via the new DELETE endpoint.)

## Iteration 25 — fix broken `npm test` (acceptance suite) (done)

- Ran the headline acceptance suite (the product's reason for existing) and
  found `npm test` crashed immediately: `Error code 14: Unable to open the
  database file`. Root cause: the script passed `DATABASE_URL=file:./prisma/dev.db`,
  but the acceptance test uses the Prisma **Client**, which resolves a relative
  SQLite URL relative to the schema dir (`prisma/`) → it looked for
  `prisma/prisma/dev.db`. The `db:*` CLI scripts correctly use the same string
  because the Prisma **CLI** resolves relative to CWD — the two tools genuinely
  need different relative paths, which is why only this one was wrong.
- Fix: `test` script now uses `DATABASE_URL=file:./dev.db`; added a header
  comment in `test/acceptance.ts` documenting the CLI-vs-Client gotcha so it
  doesn't regress. Left the `db:*` scripts untouched (they're correct as-is).
- With the fix, **all acceptance tests pass** against the real workbooks:
  500 PBN → 512 distinct placements; identical re-upload → 0 new (dedup);
  SEO Cartel → 58 traffic orders excluded, 15 subtotals excluded, 138 order
  lines awaiting delivery, 0 fabricated placements, 136 order lines created;
  historical data preserved. The core engine meets every acceptance criterion.

## Iteration 24 — complete projects CRUD: guarded edit + delete (done)

- Projects could only be created/listed — a typo in a name/domain was stuck
  forever and there was no way to remove a project. Completed the CRUD.
- `src/app/api/projects/[id]/route.ts` (new): `PATCH` (editor) edits
  name/domain/market with per-field validation (name/domain non-empty; market
  may be cleared to null); `DELETE` (editor) removes a project but is **guarded**
  — it refuses with 409 when the project still has linked placements or orders,
  because `Placement.projectId`/`Order.projectId` are optional FKs and a raw
  delete would silently null them and lose the assignment. Both audited
  (`project.update` / `project.delete`).
- `src/lib/projects.ts` (new): `projectDeletionBlockReason(id)` — the deletion
  guard decision extracted so it is testable without a request scope (route
  handlers can't be driven through `cookies()` in node:test; same reason the
  gate is tested via `auth-gates.test.ts`).
- `src/app/projects/page.tsx`: inline per-row edit (name/domain/market inputs +
  Save/Cancel), a Delete button with a confirm, a per-row error line (surfaces
  the 409 guard message), all behind the editor/admin gate. New "Actions"
  column.
- Tests: extended `projects-api.test.ts` (+3) to cover the guard — blocks a
  project with placements/orders (message names the counts), allows an empty
  one, reports a missing project. Suite now **85 tests** (32 integration + 53
  unit), all green. tsc=0, eslint clean, build OK with `/api/projects/[id]`.
- Browser-verified: PATCH market→"DE" (200); DELETE on the non-empty project →
  409 with the linked-data message; DELETE on the empty project → 200, list
  dropped to "Projects (1)". The only console error was that intentional 409.

## Iteration 23 — test coverage for the projects API (done)

- The projects feature shipped in iteration 22 had only manual browser
  verification. Added `test/integration/projects-api.test.ts` (3 tests) that
  drives the real `GET /api/projects` handler against the isolated DB and locks
  in the contract the Projects page and the upload project-dropdown consume:
  projects come back ordered by name, each carries a `_count` of its placements
  and orders, and an omitted market round-trips as `null`.
- The POST role gate is already covered generically by `auth-gates.test.ts`
  (requireRole('editor')); this file guards the read shape the UI reads.
- Suite now 29 integration + 53 unit = **82 tests**, all green. tsc=0, eslint
  clean.

## Iteration 22 — projects management page + project filter (done)

- **Gap found:** `/upload` and the dedup engine already supported assigning an
  import to a *project* (and `/api/projects` had GET+POST), but there was **no
  UI to create a project** — so the upload dropdown was permanently empty and
  the project dimension was effectively dead. Fixed the dead dimension.
- `src/app/projects/page.tsx` (new): client page listing projects with their
  placement/order counts, an admin/editor-gated create form (name, domain,
  market), and deep-links from the placement count to
  `/placements?project=<id>`. Loading/empty/error states included.
- `src/app/nav.tsx`: added a "Projects" nav link after Orders.
- `src/app/placements/page.tsx`: added a URL-driven `?project=` filter (read on
  mount, sent as `projectId`) and a dismissible "Project filter ×" chip that
  clears it and resets paging.
- **Verified in browser:** created two projects via the form (list updated to
  "Projects (2)", form cleared); `/api/projects` returns them; the
  `/placements?project=<id>` deep-link shows the chip and the correct
  (empty, 0-placement) filtered state; the chip × clears the filter. tsc=0,
  eslint clean, `next build` compiled with `/projects` + `/api/projects`
  present. No app console errors (the only 401s were stale-cookie artifacts
  from the eval-based test harness, not reproducible via the login form).

## Iteration 21 — continuous-integration workflow (done)

- The repo had a comprehensive suite (53 unit + 26 integration) but nothing ran
  it automatically. Added `.github/workflows/ci.yml`: on push/PR to `main`,
  Node 22 + `npm ci` → `prisma generate` → tsc → lint → `next build` →
  unit tests → integration tests, with in-progress-run cancellation and
  explicit `DATABASE_URL`/`AUTH_SECRET` so a build never depends on a local env.
- Validated every step locally in the CI order — all green. Added a CI status
  badge to the README.
- Note: `prisma` CLI is only a transitive dep but is pinned in the lockfile, so
  `npm ci` installs it deterministically; CI calls `npx prisma generate`
  explicitly rather than relying on a postinstall hook.

## Iteration 20 — logAudit contract tests (done)

- Closes the last QA residual (audit-write wiring was browser-verified only).
  `test/integration/audit-log.test.ts` (3 tests): logAudit persists all fields
  with JSON-serialised details; stores null details/userId when omitted; and —
  the key guarantee — NEVER throws even when details can't be serialised (a
  BigInt forces JSON.stringify to throw), writing no partial row, so a logging
  failure can't break the audited operation.
- 53 unit + 26 integration tests green. tsc + eslint clean.

## Iteration 19 — dedup 'changed' test + fix concurrent-DB test race (done)

- Added a test for acceptance criterion 3's "changed" path: re-uploading an
  existing source URL with a different anchor is categorised `changed` (not
  new), and confirm updates the placement **in place** (no duplicate row); the
  placement's current anchor reflects the latest delivered value. (Clarified a
  wrong assumption: the append-only guarantee is about VerificationResult
  history, not the placement's current anchor/target.)
- **Fixed a real test-infra bug:** the integration files each wipe all tables
  in `before()`, but `node --test` runs files concurrently against one shared
  SQLite DB — the resets interleaved and made multi-section tests flap. Added
  `--test-concurrency=1` to the `test:integration` script so files run serially.
- 53 unit + 23 integration tests green. tsc + eslint clean.

## Iteration 18 — verification-checker unit tests (done)

- The live/Google checkers encode the core verification rules but had zero
  automated coverage (dismissed earlier as "needs network"). Closed that with a
  stubbed `globalThis.fetch`.
- `test/unit/verification-checkers.test.ts` (13 tests): live — 404/410 → failed,
  403/500 → error (temporary, rechecked not dead), target-link found → passed,
  missing → failed, no-target → passed, thrown error/abort → error; Google
  direct-crawl — noindex meta/header → failed, indexable → unknown (never a
  false passed), unreachable → error.
- 53 unit + 22 integration tests green. tsc + eslint clean.

## Iteration 17 — multi-section import test (criterion 4) (done)

- The SEO Cartel multi-section parser (order-date markers, interleaved
  traffic/backlink/crosslink sections, repeated headers, subtotals) was the
  most complex, least-tested code. Added `test/integration/multi-section-import.test.ts`.
- Builds a synthetic multi-section workbook in memory and runs the real
  classify → parseSections → dedup → confirm. Asserts: traffic rows excluded
  (`trafficOrdersExcluded >= 1`), zero placements fabricated (no source URLs),
  aggregate order lines recorded as awaiting-delivery, and that the traffic
  domain never leaks into an order line while the real backlink targets do.
- 40 unit + 22 integration tests green. tsc + eslint clean.

## Iteration 16 — order fulfilment status (done)

- Closes acceptance criterion 5 in the UI ("orders without placement URLs →
  awaiting delivery"). The orders API already fetched `_count.assignments` per
  line; the page never showed it.
- Orders page: each order header now carries a fulfilment badge — Awaiting
  delivery / Partial / Delivered — with a `delivered/expected` count; the
  expanded line table gains a Delivered column (amber when short of expected,
  green when met). Aggregation sums assignments vs expectedQty across lines.
- Verified in-browser: 29 orders render a badge; the SEO Cartel aggregate
  orders correctly read "Awaiting delivery · 0/150" (no source URLs delivered
  yet), expanded lines show Expected 20 / Delivered 0 in amber. tsc + eslint +
  build clean; console clean.

## Iteration 15 — correctness review of the 22 unpushed commits (done)

- Ran a medium code review over `origin/main..HEAD` (the whole unpushed stack).
  Verified the security-sensitive paths: `proxy.ts` now validates the JWT (not
  just presence) and 401s API routes; team PATCH/DELETE enforce admin and
  protect the last admin; the import/order-line dedup is append-safe; stats
  groupBy, remembered-mapping save/load keys, and the login-throttle wiring all
  check out.
- **Fixed (important, security):** CSV exports (placements + compliance) wrote
  supplier-controlled text with only RFC-4180 quoting → formula injection when
  opened in Excel/Sheets. Added `src/lib/csv.ts` `csvCell()` (apostrophe-prefix
  for leading `= + - @` / control chars, quotes CR too), wired into both
  exports, with `test/unit/csv.test.ts` (5 tests).
- **Reviewed, left as-is (nit):** `parseOrderDateValue` now drops bare numbers
  outside the Excel-serial range (e.g. a "2026" year cell) — defensible; real
  dates arrive as serials or date strings.
- 40 unit + 20 integration tests green. tsc + eslint + build clean.

## Iteration 14 — per-placement verification history (done)

- Status badges told you a link was dead/error but not *why*. Added a detail
  view so the evidence is one click away.
- New `GET /api/placements/[id]` (auth-gated) returns the placement with
  supplier/project and its last 30 `VerificationResult`s (append-only history).
- Placements page: a "Details" toggle per row expands an inline panel listing
  each check (when / type / status / summarised evidence), fetched lazily and
  cached; a re-verify refreshes the open panel. `summariseEvidence` turns the
  stored JSON into a short reason ("target link missing", "AHREFS_API_KEY not
  configured", HTTP code…). StatusBadge now also maps the raw check statuses
  passed/failed.
- Verified in-browser: expanding a dead row shows live Failed ("target link
  missing"), google/ahrefs history with reasons; detail endpoint returns the
  full chain; page renders clean after reload. tsc + eslint + build clean.

## Iteration 13 — placements text search (done)

- With 512 placements across paged lists there was no way to find a specific
  URL — only status/supplier filters. Added free-text search.
- `GET /api/placements` now accepts `q`, matching `sourceUrl`/`targetUrl`/
  `anchor` via `contains` (SQLite LIKE is case-insensitive for ASCII, which is
  all URLs/anchors hold). Combines with the existing status/supplier filters.
- Placements page: a debounced (300 ms) search input; typing resets to page 1;
  the empty state now reads "No placements match these filters" when any
  filter/search is active vs the first-run upload prompt otherwise.
- Verified in-browser: "betprime" → 2 matching rows (title "(2)"), a nonsense
  query → 0 rows + the filtered empty message; console clean. tsc + eslint +
  build clean.

## Iteration 12 — route-level login-throttle tests (done)

- The login route (`POST /api/auth/login`) is self-contained — takes a
  `NextRequest`, no `next/headers` — so it can be driven directly in a test.
- `test/integration/login-route.test.ts` (8 tests) constructs real
  NextRequests against the isolated DB and asserts: 400 on missing fields, 401
  on wrong password, 200 + httpOnly `auth_token` cookie on success; the 8-per
  IP+email cap (9th → 429 with Retry-After), that a correct password is also
  blocked once the cap is hit, that a success resets the counter, and that the
  per-IP cap (30) blocks credential stuffing across many emails while staying
  scoped to the IP.
- Now 35 unit + 20 integration tests, all green. tsc + eslint clean. This
  closes the login-throttle half of the route-test residual (the limiter itself
  already had unit tests; this proves the wiring in the route).

## Iteration 11 — accessibility: accessible names for form controls (done)

- Form controls that had only a *visual* label (a sibling `<label>` block, no
  `htmlFor`/`id`) or none were invisible to screen readers. Added `aria-label`s:
  placements supplier filter, verification batch-size select + freshness number
  inputs, team per-row role select (`Change role for <name>`).
- Verified in-browser: every `<select>`/`<input>` on placements, verification
  and team now has an accessible name (0 unlabelled, checkboxes excluded as they
  are wrapped in `<label>`). Login already used `htmlFor`/`id`. tsc + eslint +
  build clean.

## Iteration 10 — audit-log filtering + pagination (done)

- `GET /api/audit` now takes `action`, `entity`, `page`, `pageSize` (default 50,
  max 200) and returns `{ entries, total, page, pageSize, actions, entities }`.
  The `actions`/`entities` lists are distinct values across the whole log (via
  groupBy), so the filter dropdowns stay stable regardless of the active filter.
- `/audit` page: action + entity dropdowns (populated from the API), a Clear
  button, server-side pagination (Prev/Next, "Page x of y"), and filter-aware
  empty state. Page resets to 1 when a filter changes.
- Dropped the cosmetic loading-dim because a synchronous `setLoading(true)` in
  the fetch effect trips `react-hooks/set-state-in-effect`.
- Verified in-browser: dropdowns list the real action/entity; API filter
  matches (compliance.review→1, nonexistent→0, entity placement→1); pagination
  fields returned correctly. tsc + eslint + build clean.

## Iteration 9 — access-control gate tests (done)

- Closes the top self-review residual item (route-level security coverage).
- `test/integration/auth-gates.test.ts` (8 tests) exercises the real gates
  against the isolated test DB: `requireAuth` rejects missing/garbage tokens and
  tokens for deleted users, resolves valid ones; `requireRole` enforces the
  viewer<editor<admin rank (editor-gate blocks viewer, admin-gate blocks editor)
  and still 401s an unauthenticated caller before checking role; `authenticate`
  accepts correct creds and rejects wrong password / unknown email.
- `test/unit/auth.test.ts` (+3) covers the pure `authErrorResponse` mapping
  (ForbiddenError→403, "Not authenticated"→401, anything else→null so real
  errors propagate as 500).
- Now 35 unit + 12 integration tests, all green. tsc + eslint clean. These lock
  in the invariant that every route using these helpers fails closed.

## Iteration 8 — honest Google-indexing labelling (done)

- Closes the self-review item: a direct crawl proves *indexability*, not actual
  Google indexing, so the UI must not imply "indexed".
- `GET /api/stats` now returns `serpApiConfigured` (reads env server-side).
- Dashboard Google panel, when no SerpApi key: relabels "Unchecked" →
  **Unconfirmed** and "Not indexed" → **Blocks indexing**, and adds a caption
  explaining crawlable pages can't be confirmed as indexed. With a key the
  original wording stands.
- Placements `StatusBadge` now renders human labels ("Not indexed", "Not found",
  "Unknown") instead of raw snake_case DB values.
- Verified in-browser: dashboard shows Indexed 0 / Error 99 / Unconfirmed 413 +
  caption; placements badges read "Dead"/"Unknown". tsc + eslint + build clean;
  32 unit + 4 integration tests green.

## Iteration 7 — reproducible import integration test (done)

- Added `test/integration/import.test.ts`: builds synthetic `.xlsx` workbooks
  in memory and runs the real processUpload → dedup → confirmImport against an
  **isolated** SQLite DB (`prisma/test.db`, gitignored), so the headline
  acceptance criteria run anywhere without `~/Downloads` files or touching the
  dev DB.
- Covers: one placement per source URL, identical re-upload → 0 new, modified
  file → only the new URL, and www/trailing-slash/case variants dedupe to one.
- `npm run test:integration` (pushes schema to the test DB, then runs). 4/4
  green. Dropped a `--force-reset` that tripped Prisma's destructive-action
  guard — not needed (the test resets rows itself).

## Iteration 6 — actionable dashboard drill-down (done)

- Placements page now reads `?status=` and `?supplier=` from the URL on mount
  (effect, not lazy init, to avoid an SSR/client hydration mismatch).
- Dashboard supplier-health table links out: supplier name →
  `/placements?supplier=…`; non-zero Dead/Error counts →
  `…&status=dead|error`. Turns the dashboard from read-only into a jump-off
  point for investigation.
- Verified in-browser: `?supplier=…&status=dead` → "Placements (52)", dead
  button active, supplier preselected; console clean. tsc + eslint + build
  clean.

## Iteration 5 — Google indexability correctness (done)

- The direct-crawl fallback (no SerpApi key) marked any indexable page as
  `passed`/`indexed`, overstating a result the crawl can't prove. Per the
  project rule "inconclusive → unknown", changed it so **indexable → unknown**
  (actual indexing unconfirmed) and only an explicit **noindex → failed**.
- Data correction: with no SerpApi key every stored `indexed` came from the
  fallback, so reset 413 `indexed` → `unknown` (append-only VerificationResult
  history untouched). Dashboard now honestly shows Google as unconfirmed.
- tsc + eslint + build clean.

## Self-review round (multi-perspective)

Reviewed the 4 iterations critically; findings and disposition:

- **Security:** per-IP+email login limit still let one IP try 8 passwords
  against many accounts → **fixed**: added a per-IP cap (30/15 min). Limiter is
  per-process; multi-instance needs a shared store (documented).
- **QA:** no automated coverage for API routes / audit wiring (only libs +
  browser checks). Acceptable for now; a route-level integration harness is a
  future item. Audit writes swallow errors by design (log to console) so they
  never break the audited op.
- **Domain:** audit rows show entity IDs, not human names — fine for a trail.
  Re-verify runs the "live" check only; google/ahrefs re-check stays on the
  Verification page / `npm run verify`.
- **Product/end-user:** CSV exports cover the full filtered set (not just the
  page); empty/error states present on new pages.

### Residual backlog — ALL CLEARED (iterations 8–20)

- Route-level integration tests: role gates + authenticate (it. 9),
  login-throttle route (it. 12), audit writes / logAudit contract (it. 20). ✔
- Audit log pagination/filtering (it. 10). ✔
- Accessibility: accessible names on all form controls (it. 11). ✔
- Google "indexed" wording — labelled honestly when no SerpApi key (it. 8). ✔
- Verification checkers unit-tested via stubbed fetch (it. 18). ✔
- Multi-section / dedup paths (new/existing/changed/duplicate/awaiting/traffic/
  subtotal) covered (it. 17, 19); concurrent-DB test race fixed (it. 19). ✔
- Correctness review of the whole stack; CSV formula-injection fixed (it. 15). ✔

**State:** all five acceptance criteria implemented and test-covered; 53 unit +
26 integration tests green; tsc + eslint + build clean. No substantial in-scope
improvement remains without new requirements or external services (SerpApi /
Ahrefs keys, or a shared store for multi-instance rate-limiting — both
out-of-scope / speculative). The only thing blocking shipping is the git-push
auth (see the blocker note at the top).

## Iteration 4 — audit log for sensitive mutations (done)

- Added `AuditLog` model (schema + `prisma db push`, additive) and
  `src/lib/audit.ts` `logAudit()` (never throws).
- Wired into: compliance review + scan, team role-change + removal, settings
  update, import confirm — each records acting user, action, entity, entityId,
  and JSON details.
- `GET /api/audit` (admin-only) + `/audit` page (admin nav link) showing a
  colour-coded, timestamped trail.
- Verified in-browser: a compliance "approve" produced an audit row
  (`compliance.review`, entity `placement`, correct id, acting admin); page
  renders, console clean. tsc + eslint + build all clean; 32 unit tests green.

## Iteration 3 — login brute-force hardening (done)

- Added `src/lib/rate-limit.ts` (in-memory fixed-window limiter) and wired it
  into `POST /api/auth/login`: 8 failures per IP+email per 15 min → `429` with
  `Retry-After`; a successful login clears the counter.
- 5 unit tests for the limiter (window expiry, reset, key isolation); suite now
  32 tests, all green.
- Verified live: 8× wrong password → 401, then 429; admin login unaffected
  (separate key). tsc + eslint clean.
- Note: per-process state — documented that multi-instance deployments need a
  shared store (Redis) instead.

## Iteration 2 — UI exports, placements filters, re-verify (done)

- Placements page: supplier-filter dropdown, "Export CSV" (all rows matching
  the current filter, client-side download), and a per-row "Re-verify" action
  (POST `/api/placements/[id]/verify`, then refetch). Also added a launch.json
  entry so the dev server is previewable again.
- Compliance page: "Export CSV" for the current tab's placements.
- Verified in-browser (logged in as admin): filters render, re-verify fires
  `POST …/verify → 200` + refetch, compliance export fetch → 200 (250 flagged),
  console clean. tsc + eslint + next build all clean.
- Review note: exports fetch with a large `limit` so they cover the full
  filtered set, not just the visible page.

## Iteration 1 — automated test suite (done)

- Added `test/unit/`: 27 tests across url-normalize, detect-file-type,
  column-mapper, compliance, auth. `npm run test:unit`.
- Result: 27 pass / 0 fail. tsc + eslint + next build already clean.
- Review note: these lock in the dedup invariant (same URL → same key), the
  sheet-classification branches, and that temporary states never become
  "failed" — the core domain rules.
