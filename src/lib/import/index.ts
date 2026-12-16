import * as XLSX from "xlsx";
import * as crypto from "crypto";
import { classifySheet } from "./detect-file-type";
import { extractRows } from "./row-extractor";
import { deduplicateRows } from "./dedup-engine";
import { normalizeUrl } from "./url-normalize";
import { prisma } from "../db";
import type {
  ImportPreview,
  ImportSummary,
  DedupResult,
  SheetClassification,
  ExtractedRow,
} from "./types";

export async function processUpload(
  buffer: Buffer,
  filename: string,
  supplierId?: string,
  userId?: string
): Promise<ImportPreview> {
  const fileHash = crypto.createHash("sha256").update(buffer).digest("hex");

  // Check for exact duplicate file
  const existingBatch = await prisma.importBatch.findFirst({
    where: { fileHash, status: "confirmed" },
  });

  const wb = XLSX.read(buffer, { type: "buffer" });

  const allSheets: SheetClassification[] = [];
  const allExtracted: ExtractedRow[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const data: unknown[][] = XLSX.utils.sheet_to_json(ws, {
      header: 1,
      defval: "",
    });

    const classification = classifySheet(sheetName, data);
    allSheets.push(classification);

    if (classification.type !== "unknown") {
      const rows = extractRows(classification, data);
      allExtracted.push(...rows);
    }
  }

  // Create import batch
  const batch = await prisma.importBatch.create({
    data: {
      filename,
      fileHash,
      status: "previewing",
      supplierId: supplierId || undefined,
      userId: userId || undefined,
    },
  });

  // Run deduplication
  const dedupResults = await deduplicateRows(allExtracted, fileHash);

  // Store source rows
  for (const result of dedupResults) {
    await prisma.sourceRow.create({
      data: {
        importBatchId: batch.id,
        sheetName: result.row.sheetName,
        rowNumber: result.row.rowNumber,
        originalValues: JSON.stringify(result.row.originalValues),
        parsedValues: JSON.stringify({
          sourceUrl: result.row.sourceUrl,
          targetUrl: result.row.targetUrl,
          anchor: result.row.anchor,
          quantity: result.row.quantity,
          linkType: result.row.linkType,
          status: result.row.status,
          orderDate: result.row.orderDate,
          sectionType: result.row.sectionType,
        }),
        category: result.category,
      },
    });
  }

  const summary = computeSummary(dedupResults, 1, allSheets.length);

  await prisma.importBatch.update({
    where: { id: batch.id },
    data: { summary: JSON.stringify(summary) },
  });

  return {
    batchId: batch.id,
    filename,
    fileHash,
    isDuplicateFile: !!existingBatch,
    sheets: allSheets,
    rows: dedupResults,
    summary,
  };
}

export async function confirmImport(
  batchId: string,
  supplierId: string,
  projectId?: string
): Promise<{ placementsCreated: number; orderLinesCreated: number }> {
  const batch = await prisma.importBatch.findUnique({
    where: { id: batchId },
    include: { sourceRows: true },
  });

  if (!batch) throw new Error("Import batch not found");
  if (batch.status === "confirmed") throw new Error("Batch already confirmed");

  const sourceRows = batch.sourceRows;
  let placementsCreated = 0;
  let orderLinesCreated = 0;

  // Process in a transaction
  await prisma.$transaction(async (tx) => {
    for (const sourceRow of sourceRows) {
      const parsed = JSON.parse(sourceRow.parsedValues || "{}");

      if (sourceRow.category === "new" && parsed.sourceUrl) {
        const normalizedSource = normalizeUrl(parsed.sourceUrl);
        const normalizedTarget = parsed.targetUrl
          ? normalizeUrl(parsed.targetUrl)
          : null;

        // Create placement (upsert to handle race conditions)
        const existing = await tx.placement.findUnique({
          where: { normalizedSourceUrl: normalizedSource },
        });

        if (!existing) {
          await tx.placement.create({
            data: {
              sourceUrl: parsed.sourceUrl,
              normalizedSourceUrl: normalizedSource,
              targetUrl: parsed.targetUrl || null,
              normalizedTargetUrl: normalizedTarget,
              anchor: parsed.anchor || null,
              linkType: parsed.linkType || null,
              supplierId,
              projectId: projectId || null,
            },
          });
          placementsCreated++;
        }
      } else if (sourceRow.category === "changed" && parsed.sourceUrl) {
        const normalizedSource = normalizeUrl(parsed.sourceUrl);
        const existing = await tx.placement.findUnique({
          where: { normalizedSourceUrl: normalizedSource },
        });

        if (existing) {
          const updates: Record<string, unknown> = {};
          if (parsed.targetUrl) {
            updates.targetUrl = parsed.targetUrl;
            updates.normalizedTargetUrl = normalizeUrl(parsed.targetUrl);
          }
          if (parsed.anchor) updates.anchor = parsed.anchor;
          if (Object.keys(updates).length > 0) {
            await tx.placement.update({
              where: { id: existing.id },
              data: updates,
            });
          }
        }
      } else if (
        sourceRow.category === "awaiting-delivery" &&
        parsed.targetUrl
      ) {
        // Create order line for aggregate orders
        let order = await tx.order.findFirst({
          where: {
            supplierId,
            orderDate: parsed.orderDate
              ? new Date(parsed.orderDate)
              : undefined,
          },
        });

        if (!order) {
          order = await tx.order.create({
            data: {
              supplierId,
              projectId: projectId || null,
              orderDate: parsed.orderDate
                ? new Date(parsed.orderDate)
                : null,
              externalRef: parsed.orderLabel || null,
            },
          });
        }

        await tx.orderLine.create({
          data: {
            orderId: order.id,
            targetUrl: parsed.targetUrl,
            anchor: parsed.anchor || null,
            expectedQty: parsed.quantity || 1,
            linkType: parsed.linkType || null,
            supplierStatus: parsed.status || null,
          },
        });
        orderLinesCreated++;
      }
    }

    // Mark batch as confirmed
    await tx.importBatch.update({
      where: { id: batchId },
      data: {
        status: "confirmed",
        supplierId,
        confirmedAt: new Date(),
      },
    });
  });

  return { placementsCreated, orderLinesCreated };
}

function computeSummary(
  results: DedupResult[],
  filesCount: number,
  sheetsCount: number
): ImportSummary {
  const summary: ImportSummary = {
    totalFilesProcessed: filesCount,
    totalSheetsProcessed: sheetsCount,
    totalRowsExtracted: results.length,
    newPlacements: 0,
    existingPlacements: 0,
    changedRecords: 0,
    duplicateRows: 0,
    excludedRows: 0,
    awaitingDelivery: 0,
    errors: 0,
    trafficOrdersExcluded: 0,
  };

  for (const r of results) {
    switch (r.category) {
      case "new":
        summary.newPlacements++;
        break;
      case "existing":
        summary.existingPlacements++;
        break;
      case "changed":
        summary.changedRecords++;
        break;
      case "duplicate":
        summary.duplicateRows++;
        break;
      case "excluded":
        if (r.row.isTrafficOrder) summary.trafficOrdersExcluded++;
        else summary.excludedRows++;
        break;
      case "awaiting-delivery":
        summary.awaitingDelivery++;
        break;
      case "error":
        summary.errors++;
        break;
    }
  }

  return summary;
}

export type { ImportPreview, ImportSummary, DedupResult, ExtractedRow };
