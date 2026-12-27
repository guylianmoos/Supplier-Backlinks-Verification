# Autonomous development log

Running record of analysis, decisions, tasks, and findings while hardening the
Supplier Delivery Verification app. Newest iteration on top.

## Backlog (prioritised)

- [x] Automated unit tests for pure core logic (url-normalize, classify,
      column-mapper, compliance, auth) — biggest quality gap
- [ ] UI export (CSV) on Placements and Compliance pages
- [ ] Placements: supplier filter + text search + single-row re-verify
- [ ] Login rate limiting (brute-force hardening)
- [ ] Audit log for mutations (Phase 4 of the original plan)
- [ ] `/api/placements/[id]/verify` surfaced in the UI
- [ ] Empty/error states and accessibility polish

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

## Iteration 1 — automated test suite (done)

- Added `test/unit/`: 27 tests across url-normalize, detect-file-type,
  column-mapper, compliance, auth. `npm run test:unit`.
- Result: 27 pass / 0 fail. tsc + eslint + next build already clean.
- Review note: these lock in the dedup invariant (same URL → same key), the
  sheet-classification branches, and that temporary states never become
  "failed" — the core domain rules.
