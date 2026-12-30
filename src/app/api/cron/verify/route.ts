import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireRole, authErrorResponse } from "@/lib/auth";
import { runVerificationQueue } from "@/lib/verification/queue";
import { getSetting, setSetting } from "@/lib/settings";
import { isCronAuthorized } from "@/lib/verification/cron";
import type { CheckType, VerificationProgress } from "@/lib/verification/types";

// Allow a scheduled sweep up to a minute of server time (deployment platforms
// read this from the build output). Keep the per-tick cap low enough to fit.
export const maxDuration = 60;

// In-process guard against overlapping scheduled runs on the same instance.
let isRunning = false;

/**
 * Scheduled re-verification sweep. Processes a bounded batch of the stalest
 * (and never-checked / errored) placements across all check types, honoring the
 * freshness windows, then records when it ran. Designed to be invoked
 * repeatedly by a scheduler — each tick makes progress and the next continues.
 *
 * Auth: either the cron secret (`Authorization: Bearer $CRON_SECRET`, how Vercel
 * Cron calls it) or an admin session (so the UI can trigger a sweep on demand).
 */
async function handle(request: NextRequest): Promise<NextResponse> {
  const authedByCron = isCronAuthorized(
    request.headers.get("authorization"),
    process.env.CRON_SECRET
  );

  if (!authedByCron) {
    try {
      await requireRole(await cookies(), "admin");
    } catch (error) {
      const authErr = authErrorResponse(error);
      if (authErr) return authErr;
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const enabled = (await getSetting("verification.cronEnabled")) !== "false";
  if (!enabled) {
    return NextResponse.json({
      skipped: true,
      reason: "Scheduled verification is disabled",
    });
  }

  if (isRunning) {
    return NextResponse.json(
      { error: "A verification sweep is already running" },
      { status: 409 }
    );
  }

  const maxPlacements =
    parseInt(await getSetting("verification.cronMaxPlacements"), 10) || 25;

  isRunning = true;
  try {
    const results = await runVerificationQueue({
      checkTypes: ["live", "google", "ahrefs"],
      maxPlacements,
    });

    const summary = Object.fromEntries(
      (Object.entries(results) as [CheckType, VerificationProgress][]).map(
        ([type, p]) => [
          type,
          {
            completed: p.completed,
            passed: p.passed,
            failed: p.failed,
            errors: p.errors,
          },
        ]
      )
    );

    const ranAt = new Date().toISOString();
    await setSetting("verification.lastCronRun", ranAt);
    await setSetting("verification.lastCronSummary", JSON.stringify(summary));

    return NextResponse.json({ ranAt, maxPlacements, results: summary });
  } catch (error) {
    console.error("Scheduled verification error:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Verification failed",
      },
      { status: 500 }
    );
  } finally {
    isRunning = false;
  }
}

// Vercel Cron issues GET; POST is accepted for manual/admin triggering.
export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
