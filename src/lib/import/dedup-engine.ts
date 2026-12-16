import { prisma } from "../db";
import type { ExtractedRow, DedupResult, DedupCategory } from "./types";
import { normalizeUrl } from "./url-normalize";

export async function deduplicateRows(
  rows: ExtractedRow[],
  fileHash: string
): Promise<DedupResult[]> {
  // Check for identical file re-upload
  const existingBatch = await prisma.importBatch.findFirst({
    where: { fileHash, status: "confirmed" },
  });

  if (existingBatch) {
    return rows.map((row) => ({
      row,
      category: "duplicate" as DedupCategory,
      reason: `Identical file already imported on ${existingBatch.confirmedAt?.toISOString() || existingBatch.createdAt.toISOString()}`,
    }));
  }

  // Load all existing placements for comparison
  const existingPlacements = await prisma.placement.findMany({
    select: {
      id: true,
      normalizedSourceUrl: true,
      normalizedTargetUrl: true,
      anchor: true,
      linkType: true,
    },
  });

  const placementBySource = new Map<
    string,
    (typeof existingPlacements)[number]
  >();
  for (const p of existingPlacements) {
    placementBySource.set(p.normalizedSourceUrl, p);
  }

  // Track in-batch duplicates
  const seenInBatch = new Map<string, number>();

  const results: DedupResult[] = [];

  for (const row of rows) {
    // Excluded categories
    if (row.isTrafficOrder) {
      results.push({
        row,
        category: "excluded",
        reason: "Traffic order — not a backlink",
      });
      continue;
    }

    if (row.isSubtotal) {
      results.push({
        row,
        category: "excluded",
        reason: "Subtotal row",
      });
      continue;
    }

    if (row.isSectionHeader && !row.isOrderSummary) {
      results.push({
        row,
        category: "excluded",
        reason: "Section header",
      });
      continue;
    }

    if (row.isOrderSummary) {
      results.push({
        row,
        category: "awaiting-delivery",
        reason: "Order summary record — cost/payment tracking",
      });
      continue;
    }

    // Order lines without source URLs (multi-section order files)
    if (!row.sourceUrl && row.targetUrl && row.quantity) {
      results.push({
        row,
        category: "awaiting-delivery",
        reason:
          "Order line without individual placement URL — awaiting delivery evidence",
      });
      continue;
    }

    // Rows without any URL
    if (!row.sourceUrl && !row.targetUrl) {
      results.push({
        row,
        category: "excluded",
        reason: "No URL found in row",
      });
      continue;
    }

    // Has source URL — this is a placement
    if (row.sourceUrl) {
      const normalizedSource = normalizeUrl(row.sourceUrl);

      // In-batch duplicate check
      const prevRow = seenInBatch.get(normalizedSource);
      if (prevRow !== undefined) {
        results.push({
          row,
          category: "duplicate",
          reason: `Duplicate of row ${prevRow} in same file`,
        });
        continue;
      }
      seenInBatch.set(normalizedSource, row.rowNumber);

      // Cross-database check
      const existing = placementBySource.get(normalizedSource);
      if (existing) {
        const changes: Record<string, { old: unknown; new: unknown }> = {};
        const normalizedTarget = row.targetUrl
          ? normalizeUrl(row.targetUrl)
          : null;

        if (
          normalizedTarget &&
          existing.normalizedTargetUrl &&
          normalizedTarget !== existing.normalizedTargetUrl
        ) {
          changes["targetUrl"] = {
            old: existing.normalizedTargetUrl,
            new: normalizedTarget,
          };
        }
        if (row.anchor && existing.anchor && row.anchor !== existing.anchor) {
          changes["anchor"] = { old: existing.anchor, new: row.anchor };
        }

        if (Object.keys(changes).length > 0) {
          results.push({
            row,
            category: "changed",
            existingPlacementId: existing.id,
            changes,
          });
        } else {
          results.push({
            row,
            category: "existing",
            existingPlacementId: existing.id,
            reason: "Placement already in database",
          });
        }
      } else {
        results.push({
          row,
          category: "new",
        });
      }
    } else {
      // Has target but no source — awaiting delivery
      results.push({
        row,
        category: "awaiting-delivery",
        reason: "No source URL — awaiting delivery evidence",
      });
    }
  }

  return results;
}
