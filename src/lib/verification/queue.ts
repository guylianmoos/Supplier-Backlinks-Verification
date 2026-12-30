import { prisma } from "../db";
import { getSetting } from "../settings";
import { checkLive } from "./live-checker";
import { checkGoogleIndexDirect, checkGoogleIndex } from "./google-checker";
import { checkAhrefs } from "./ahrefs-checker";
import type { CheckType, CheckResult, PlacementToCheck, VerificationProgress } from "./types";

interface QueueOptions {
  checkTypes?: CheckType[];
  placementIds?: string[];
  freshnessHours?: number;
  batchSize?: number;
  /** Cap on how many placements a single run processes per check type. Keeps a
   *  scheduled/serverless tick bounded; the next tick picks up the rest
   *  (stalest first). Defaults to 500. */
  maxPlacements?: number;
  supplierId?: string;
  projectId?: string;
  onProgress?: (progress: VerificationProgress) => void;
}

export async function runVerificationQueue(
  options: QueueOptions = {}
): Promise<Record<CheckType, VerificationProgress>> {
  const {
    checkTypes = ["live", "google", "ahrefs"],
    placementIds,
    batchSize,
    supplierId,
    projectId,
    onProgress,
  } = options;

  const configuredBatchSize =
    batchSize ?? (parseInt(await getSetting("verification.batchSize")) || 10);
  const delayMs = parseInt(await getSetting("verification.delayMs")) || 1000;

  const results: Record<string, VerificationProgress> = {};

  for (const checkType of checkTypes) {
    const freshnessHours =
      options.freshnessHours ??
      (parseInt(await getSetting(`freshness.${checkType}`)) || 168);

    const placements = await getPlacementsNeedingCheck(
      checkType,
      freshnessHours,
      placementIds,
      supplierId,
      projectId,
      options.maxPlacements
    );

    const progress: VerificationProgress = {
      total: placements.length,
      completed: 0,
      passed: 0,
      failed: 0,
      errors: 0,
      checkType,
    };

    // Process in batches
    for (let i = 0; i < placements.length; i += configuredBatchSize) {
      const batch = placements.slice(i, i + configuredBatchSize);

      await Promise.all(
        batch.map(async (placement) => {
          const result = await runSingleCheck(checkType, placement);
          await saveResult(checkType, placement, result);

          progress.completed++;
          if (result.status === "passed") progress.passed++;
          else if (result.status === "failed") progress.failed++;
          else if (result.status === "error") progress.errors++;

          onProgress?.(progress);
        })
      );

      // Rate limiting between batches
      if (i + configuredBatchSize < placements.length) {
        await sleep(delayMs);
      }
    }

    results[checkType] = progress;
  }

  return results as Record<CheckType, VerificationProgress>;
}

export async function runSinglePlacementCheck(
  placementId: string,
  checkType: CheckType
): Promise<CheckResult> {
  const placement = await prisma.placement.findUnique({
    where: { id: placementId },
  });

  if (!placement) throw new Error("Placement not found");

  const result = await runSingleCheck(checkType, placement as PlacementToCheck);
  await saveResult(checkType, placement as PlacementToCheck, result);
  return result;
}

async function runSingleCheck(
  checkType: CheckType,
  placement: PlacementToCheck
): Promise<CheckResult> {
  switch (checkType) {
    case "live":
      return checkLive(
        placement.sourceUrl,
        placement.targetUrl,
        placement.anchor
      );

    case "google":
      // Try SerpApi first, fall back to direct crawl check
      if (process.env.SERPAPI_API_KEY) {
        return checkGoogleIndex(placement.sourceUrl);
      }
      return checkGoogleIndexDirect(placement.sourceUrl);

    case "ahrefs":
      return checkAhrefs(
        placement.sourceUrl,
        placement.targetUrl,
        placement.anchor
      );

    default:
      return { status: "unknown", evidence: { reason: `Unknown check type: ${checkType}` } };
  }
}

async function saveResult(
  checkType: CheckType,
  placement: PlacementToCheck,
  result: CheckResult
): Promise<void> {
  // Save verification result (append-only history)
  await prisma.verificationResult.create({
    data: {
      placementId: placement.id,
      checkType,
      status: result.status,
      evidence: JSON.stringify(result.evidence),
    },
  });

  // Update placement status
  const statusField = {
    live: "liveStatus",
    google: "googleStatus",
    ahrefs: "ahrefsStatus",
  }[checkType];

  const statusValue = {
    passed: checkType === "live" ? "live" : checkType === "google" ? "indexed" : "found",
    failed: checkType === "live" ? "dead" : checkType === "google" ? "not_indexed" : "not_found",
    error: "error",
    unknown: "unknown",
  }[result.status];

  await prisma.placement.update({
    where: { id: placement.id },
    data: {
      [statusField]: statusValue,
      lastCheckedAt: new Date(),
    },
  });
}

async function getPlacementsNeedingCheck(
  checkType: CheckType,
  freshnessHours: number,
  specificIds?: string[],
  supplierId?: string,
  projectId?: string,
  maxPlacements?: number
): Promise<PlacementToCheck[]> {
  const freshnessCutoff = new Date(
    Date.now() - freshnessHours * 60 * 60 * 1000
  );

  const statusField = {
    live: "liveStatus",
    google: "googleStatus",
    ahrefs: "ahrefsStatus",
  }[checkType];

  const where: Record<string, unknown> = {};

  if (specificIds && specificIds.length > 0) {
    where.id = { in: specificIds };
  } else {
    // Get placements that are either:
    // 1. Never checked (status = unknown)
    // 2. Checked but stale (lastCheckedAt < cutoff)
    // 3. Had an error last time
    where.OR = [
      { [statusField]: "unknown" },
      { [statusField]: "error" },
      { lastCheckedAt: { lt: freshnessCutoff } },
      { lastCheckedAt: null },
    ];
  }

  if (supplierId) where.supplierId = supplierId;
  if (projectId) where.projectId = projectId;

  return prisma.placement.findMany({
    where,
    select: {
      id: true,
      sourceUrl: true,
      normalizedSourceUrl: true,
      targetUrl: true,
      normalizedTargetUrl: true,
      anchor: true,
      liveStatus: true,
      googleStatus: true,
      ahrefsStatus: true,
      lastCheckedAt: true,
    },
    orderBy: [
      { lastCheckedAt: { sort: "asc", nulls: "first" } },
    ],
    // Bound the batch; stalest (and never-checked) placements come first, so a
    // capped run always makes progress and the next run continues from there.
    take: Math.max(1, Math.min(maxPlacements ?? 500, 500)),
  });
}

export async function getQueueStats(): Promise<{
  live: { pending: number; checked: number; total: number };
  google: { pending: number; checked: number; total: number };
  ahrefs: { pending: number; checked: number; total: number };
}> {
  const total = await prisma.placement.count();

  const [liveUnknown, googleUnknown, ahrefsUnknown] = await Promise.all([
    prisma.placement.count({ where: { liveStatus: "unknown" } }),
    prisma.placement.count({ where: { googleStatus: "unknown" } }),
    prisma.placement.count({ where: { ahrefsStatus: "unknown" } }),
  ]);

  return {
    live: { pending: liveUnknown, checked: total - liveUnknown, total },
    google: { pending: googleUnknown, checked: total - googleUnknown, total },
    ahrefs: { pending: ahrefsUnknown, checked: total - ahrefsUnknown, total },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
