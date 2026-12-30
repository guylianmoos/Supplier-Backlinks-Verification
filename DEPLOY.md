# Deployment & production checklist

This app is a standard Next.js 16 server plus a SQLite database. It can run on
any host that runs Node.js 20+ (a small VPS, a container, or a Node-capable
PaaS). SQLite keeps ops simple but means **the database is a file on disk** —
plan persistence accordingly (see below).

## 1. Build & run

```bash
npm ci
```

```bash
npm run db:push
```

```bash
npm run build
```

```bash
npm run start
```

`next start` serves on port 3000 by default. Put it behind a reverse proxy
(nginx, Caddy) that terminates HTTPS and forwards to it. Run the process under
a supervisor (systemd, pm2, or your platform's process manager) so it restarts
on crash/reboot.

## 2. Environment variables

Set these in the production environment (never commit real values — `.env` is
gitignored):

| Variable          | Required | Notes                                                       |
| ----------------- | -------- | ----------------------------------------------------------- |
| `DATABASE_URL`    | yes      | Absolute path in production, e.g. `file:/var/app/data/prod.db` |
| `AUTH_SECRET`     | **yes**  | Strong random secret for signing JWTs (see below)           |
| `SERPAPI_API_KEY` | no       | Enables real Google indexability checks                     |
| `AHREFS_API_KEY`  | no       | Enables Ahrefs backlink discovery                           |

Generate a strong `AUTH_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Without `AUTH_SECRET` the app falls back to a development default — sessions
would be forgeable, so treat setting it as mandatory.

## 3. First-run security

- Seed the admin user once: `npm run db:seed` (creates
  `admin@backlink-monitor.local` / `admin1234`).
- **Change that password immediately** after first login — it is a well-known
  default.
- Create individual accounts per team member (Team page) rather than sharing
  the admin login; use `viewer` for read-only access.

## 4. Database persistence & backups

SQLite stores everything in one file (`DATABASE_URL`). On ephemeral/container
hosts, mount it on a **persistent volume** or the data is lost on redeploy.

Back it up with a consistent snapshot:

```bash
sqlite3 /var/app/data/prod.db ".backup '/var/app/backups/prod-$(date +%F).db'"
```

If the team outgrows SQLite (concurrent writers, multiple app instances),
migrate to Postgres: change the Prisma datasource provider and `DATABASE_URL`,
then `prisma migrate`.

## 5. Scheduled re-verification

Links rot over time. Re-run verification on a schedule so new dead links
surface automatically. Example weekly crontab entry:

```bash
0 6 * * 1  cd /var/app/supplier-verification && npm run verify -- all >> /var/log/verify.log 2>&1
```

`npm run verify` rechecks only placements that are new, previously errored, or
past their freshness window, so repeated runs are cheap. Freshness windows and
batch size are configurable in-app on the Verification page.

### Hosted (Vercel Cron / any HTTP scheduler)

The app ships a `vercel.json` cron that calls `GET /api/cron/verify` every 6
hours. Set a `CRON_SECRET` env var; Vercel Cron sends it automatically as
`Authorization: Bearer $CRON_SECRET`, and the endpoint **fails closed** if the
secret is unset (no unauthenticated sweeps). Each tick processes a bounded batch
(default 25 placements per check type, set on the Verification page's
*Scheduled re-verification* card) so it stays within the serverless time limit;
the next tick continues from the stalest remaining placements.

Any other scheduler works too:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/cron/verify
```

Admins can trigger a sweep on demand (and enable/disable the schedule) from the
same card.

## 6. Upgrades

```bash
git pull
```

```bash
npm ci && npm run db:push && npm run build
```

Then restart the process. Review any Next.js upgrade reminders emitted during
`build` (see `AGENTS.md`).
