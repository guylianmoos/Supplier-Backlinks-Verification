/**
 * Standalone verification runner — for manual runs and scheduling (cron).
 *
 * Usage:
 *   npm run verify              # recheck live links that are new/errored/stale
 *   npm run verify -- all       # live + google + ahrefs
 *   npm run verify -- google,ahrefs
 *
 * Which placements get checked is decided by src/lib/verification/queue.ts:
 * anything never checked, previously errored, or past its freshness window.
 * API keys (SERPAPI_API_KEY, AHREFS_API_KEY) are read from .env via the
 * `node --env-file-if-exists` flag in the npm script.
 *
 * To run weekly, add a crontab entry pointing at this project, e.g.:
 *   0 6 * * 1  cd /path/to/supplier-verification && npm run verify -- all
 */
import { prisma } from "../src/lib/db";
import { runVerificationQueue } from "../src/lib/verification/queue";
import type { CheckType } from "../src/lib/verification/types";

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = "file:./prisma/dev.db";
}

const VALID: CheckType[] = ["live", "google", "ahrefs"];

function parseChecks(arg: string | undefined): CheckType[] {
  if (!arg) return ["live"];
  if (arg === "all") return [...VALID];
  const picked = arg
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is CheckType => (VALID as string[]).includes(s));
  return picked.length > 0 ? picked : ["live"];
}

async function main() {
  const checkTypes = parseChecks(process.argv[2]);
  const started = Date.now();
  console.log(
    `[verify] ${new Date().toISOString()} — running: ${checkTypes.join(", ")}`
  );

  const results = await runVerificationQueue({
    checkTypes,
    onProgress: (p) => {
      if (p.completed % 25 === 0 || p.completed === p.total) {
        process.stdout.write(
          `\r[verify] ${p.checkType}: ${p.completed}/${p.total} ` +
            `(passed ${p.passed}, failed ${p.failed}, errors ${p.errors})   `
        );
      }
    },
  });
  process.stdout.write("\n");

  for (const type of checkTypes) {
    const p = results[type];
    if (p) {
      console.log(
        `[verify] ${type}: checked ${p.total} — passed ${p.passed}, ` +
          `failed ${p.failed}, errors ${p.errors}`
      );
    }
  }
  console.log(
    `[verify] done in ${((Date.now() - started) / 1000).toFixed(0)}s`
  );

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("[verify] FAILED:", err);
  await prisma.$disconnect();
  process.exit(1);
});
