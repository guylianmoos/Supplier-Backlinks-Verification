# Supplier Delivery Verification

[![CI](https://github.com/guylianmoos/Supplier-Backlinks-Verification/actions/workflows/ci.yml/badge.svg)](https://github.com/guylianmoos/Supplier-Backlinks-Verification/actions/workflows/ci.yml)

An intelligent Excel import and backlink deduplication engine. The team buys
backlinks from multiple suppliers who each deliver spreadsheets in wildly
different formats. This tool ingests any of those formats, deduplicates against
a central database, and independently verifies that the delivered links are
actually live — so a supplier's "Done" is never taken at face value.

## What it does

- **Smart Excel/CSV import** — auto-detects the file shape (flat placement
  lists, multi-section order sheets, cost/payment order summaries) and
  fuzzy-matches column headers; no per-supplier hardcoding.
- **Deduplication** — normalizes every source URL (lowercase, no `www`, no
  trailing slash, no fragment) and cross-checks against the whole database.
  Re-uploading the same file produces zero duplicates; changed anchors/targets
  are surfaced as "changed".
- **Orders vs. placements** — aggregate orders (e.g. "200 blog links") are kept
  strictly separate from individual placement URLs. Order lines without a
  delivered URL sit in "awaiting delivery".
- **Independent verification** — three independent checks per placement:
  - **Live** — crawls the source page and confirms the target link + anchor.
  - **Google** — indexability via SerpApi (falls back to a direct crawl that
    inspects `noindex` / canonical when no API key is set).
  - **Ahrefs** — backlink discovery via the Ahrefs API.
- **Compliance review** — automatically flags suspicious placements
  (e.g. casino/gambling spam on `.edu` domains) for human review; nothing is
  auto-approved.
- **Team & roles** — email/password auth with `admin` / `editor` / `viewer`
  roles. Viewers read, editors import and verify, admins manage the team and
  settings.

### Design principles

Baked into the engine, by requirement:

- A supplier's **"Done" status is never treated as verification**.
- Temporary failures, incomplete evidence, and unavailable integrations are
  marked **`unknown` / `error`, never `failed`** (only a 404/410 marks a link
  gone).
- History is append-only — absence from a later spreadsheet never deletes a
  prior observation, and unrelated orders are never silently merged.
- Suspected compromised/unauthorized placements are **flagged for review**, not
  optimized or auto-approved.

## Tech stack

Next.js 16 (App Router, Turbopack) · React 19 · Prisma 6 · SQLite ·
Tailwind CSS 4 · TypeScript · `xlsx` · `jose` (JWT) · `bcryptjs`.

## Getting started

Requires Node.js 20+.

```bash
npm install
```

```bash
npm run db:push
```

```bash
npm run db:seed
```

```bash
npm run dev
```

Open [http://localhost:3456](http://localhost:3456) and sign in with the seeded
admin account:

```
admin@backlink-monitor.local  /  admin1234
```

> Change this password immediately in any shared or production environment.

## Environment variables

Copy `.env.example` to `.env` and fill in what you need. Only `DATABASE_URL`
is required; the verification integrations degrade gracefully to `unknown`
when their keys are absent.

| Variable          | Required | Purpose                                                        |
| ----------------- | -------- | -------------------------------------------------------------- |
| `DATABASE_URL`    | yes      | SQLite connection string, e.g. `file:./prisma/dev.db`          |
| `AUTH_SECRET`     | prod     | Secret used to sign JWT session tokens. Set a strong value.    |
| `SERPAPI_API_KEY` | no       | Enables Google indexability checks via SerpApi.                |
| `AHREFS_API_KEY`  | no       | Enables Ahrefs backlink discovery.                             |
| `CRON_SECRET`     | prod     | Shared secret authorizing the scheduled re-verification endpoint (`GET /api/cron/verify`). Required for the cron to run unattended. |

Without `AUTH_SECRET` a development default is used — never rely on that in
production.

## Scripts

| Script            | Description                                             |
| ----------------- | ------------------------------------------------------- |
| `npm run dev`     | Start the dev server on port 3456                       |
| `npm run build`   | Production build                                        |
| `npm run start`   | Serve the production build                              |
| `npm run db:push` | Create/update the SQLite schema from `schema.prisma`    |
| `npm run db:seed` | Create the default admin user                           |
| `npm run db:reset`| Delete the local DB and recreate the schema             |
| `npm run verify`  | Re-run verification on new/errored/stale placements (`-- all` for live+Google+Ahrefs) |
| `npm run test:unit`| Unit tests for the core logic (no DB required)         |
| `npm run test:integration`| Import/dedup engine tests on an isolated test DB (synthetic workbooks) |
| `npm run test`    | Run the acceptance suite against the two sample files   |
| `npm run lint`    | ESLint                                                  |

## Importing a file

1. Go to **Upload**, pick a supplier (or create one), and drop a file. Supported
   formats: Excel (`.xlsx`/`.xls`), CSV, **Word (`.docx`)** and **PDF** — or paste
   a **Google Sheets** share link (shared as "Anyone with the link"). Word tables
   and PDF tables/links are normalized into the same rows as a spreadsheet, so
   dedup/verification work identically regardless of source format.
2. Review the **preview** — new / existing / changed / duplicate / excluded
   (traffic orders) / awaiting-delivery counts, per sheet.
3. **Confirm** to commit. New placements are queued for verification and scanned
   for compliance.

The import engine is validated against two reference workbooks:

- **500 PBN** — a flat list → 512 distinct placements; re-upload → 0 duplicates.
- **SEO Cartel order** — a complex multi-section sheet → traffic rows excluded,
  aggregate orders preserved, order-summary sheet parsed into cost/payment-
  tracked orders, zero fabricated placements.

Run `npm run test` to execute these acceptance checks.

## Verification

From the **Verification** page, pick which checks to run (live / Google /
Ahrefs) and a batch size, then start a run. Recheck freshness (per check type)
and batch size are configurable from the same page and stored in the database.

### Scheduled "always-on" re-verification

The **Scheduled re-verification** card on the Verification page drives an
automatic sweep: `GET /api/cron/verify` re-checks a bounded batch of the
stalest (and never-checked / errored) placements across all three check types,
honouring the freshness windows. `vercel.json` registers it with Vercel Cron
every 6 hours; the call is authenticated by `CRON_SECRET`
(`Authorization: Bearer $CRON_SECRET`). Each tick is capped (default 25
placements per check type, configurable from the card) so it fits a serverless
time limit — the next tick continues where it left off. Admins can also trigger
a sweep on demand with **Run sweep now**, and toggle the schedule on/off.

Not on Vercel? Point any scheduler at the same endpoint, e.g.
`curl -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/cron/verify`,
or use `npm run verify` locally (see **Scripts**).

## Deployment

See [DEPLOY.md](DEPLOY.md) for the production checklist: build/run, environment
variables, generating `AUTH_SECRET`, SQLite persistence & backups, scheduled
re-verification via cron, and upgrades.

## Project structure

```
src/
  app/
    api/            REST route handlers (auth, upload, import, placements,
                    orders, verification, compliance, team, settings)
    upload/ placements/ orders/ verification/ compliance/ team/ login/
    nav.tsx         Top navigation (role-aware)
  lib/
    import/         File-type detection, column mapping, section parsing,
                    row extraction, deduplication, import orchestration
    verification/   Live, Google and Ahrefs checkers + queue orchestrator
    compliance.ts   Suspicious-placement heuristics
    auth.ts         Password hashing, JWT, session, role enforcement
    settings.ts     Key-value runtime settings (freshness, batch size)
    db.ts           Prisma client
  proxy.ts          Route protection (verifies the JWT on every request)
prisma/
  schema.prisma     Data model
  seed.ts           Default admin user
test/
  acceptance.ts     End-to-end import tests against the sample workbooks
```

## Security notes

- Every request passes through `proxy.ts`, which verifies the JWT signature —
  not just the presence of a cookie.
- All mutating API routes additionally enforce a minimum role (`editor` for
  imports/verification, `admin` for team and settings).
- Repeated failed logins are rate-limited (per IP + email).
- Sensitive mutations (compliance reviews, role changes, settings edits, import
  confirmations) are written to an append-only audit log, viewable by admins at
  `/audit`.
- Use anonymized fixtures for automated tests; handle real commercial data only
  in an approved environment with company credentials.
