import * as crypto from "crypto";
import { classifySheet } from "./detect-file-type";
import { readSheets } from "./readers";
import { extractRows } from "./row-extractor";
import { deduplicateRows } from "./dedup-engine";
import { normalizeUrl } from "./url-normalize";
import { prisma } from "../db";
import { assessCompliance } from "../compliance";
import type {
  ImportPreview,
  ImportSummary,
  DedupResult,
  SheetClassification,
  ExtractedRow,
  SheetType,
  ColumnMapping,
} from "./types";

interface RememberedMapping {
  type: SheetType;
  headerRow?: number;
  columns?: ColumnMapping;
}

async function loadSavedMappings(
  supplierId: string
): Promise<Record<string, RememberedMapping>> {
  const rows = await prisma.columnMapping.findMany({
    where: { supplierId },
    orderBy: { updatedAt: "asc" },
  });
  const merged: Record<string, RememberedMapping> = {};
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.mappings) as Record<
        string,
        RememberedMapping
      >;
      Object.assign(merged, parsed);
    } catch {}
  }
  return merged;
}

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

  // Read the document into sheets. Spreadsheets, Word (.docx) and PDF are all
  // normalized to the same { name, data[][] } shape here.
  const sheets = await readSheets(buffer, filename);

  // A reader returning no sheets means nothing could be read — most often a
  // scanned PDF (images, no text layer) or a .docx with neither tables nor
  // links. Fail with a clear message instead of creating an empty batch.
  if (sheets.length === 0) {
    throw new Error(
      "No readable tables or links were found in this file. A scanned/image-only PDF has no text to extract — re-export it as a text-based PDF or a spreadsheet."
    );
  }

  // Load remembered column mappings for this supplier, to rescue sheets that
  // automatic detection can't classify (e.g. supplier renamed its columns).
  const savedMappings = supplierId
    ? await loadSavedMappings(supplierId)
    : {};

  const allSheets: SheetClassification[] = [];
  const allExtracted: ExtractedRow[] = [];

  for (const { name: sheetName, data } of sheets) {
    let classification = classifySheet(sheetName, data);

    // Fallback: apply a remembered mapping when detection failed.
    if (classification.type === "unknown" && savedMappings[sheetName]) {
      const remembered = savedMappings[sheetName];
      classification = {
        sheetName,
        type: remembered.type,
        headerRow: remembered.headerRow,
        columns: remembered.columns,
      };
    }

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
          orderLabel: result.row.orderLabel,
          sectionType: result.row.sectionType,
          totalCost: result.row.totalCost,
          paymentStatus: result.row.paymentStatus,
          isOrderSummary: result.row.isOrderSummary,
        }),
        category: result.category,
      },
    });
  }

  const summary = computeSummary(dedupResults, 1, allSheets.length);

  // Store column mappings in summary for later saving
  const sheetMappings: Record<string, unknown> = {};
  for (const sheet of allSheets) {
    if (sheet.columns) {
      sheetMappings[sheet.sheetName] = {
        type: sheet.type,
        headerRow: sheet.headerRow,
        columns: sheet.columns,
      };
    }
  }
  const summaryWithMappings = { ...summary, _columnMappings: sheetMappings };

  await prisma.importBatch.update({
    where: { id: batch.id },
    data: { summary: JSON.stringify(summaryWithMappings) },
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
      const originalValues = JSON.parse(sourceRow.originalValues || "{}");
      const orderNotes = originalValues.Notes
        ? String(originalValues.Notes)
        : null;

      if (sourceRow.category === "new" && parsed.sourceUrl) {
        const normalizedSource = normalizeUrl(parsed.sourceUrl);
        const normalizedTarget = parsed.targetUrl
          ? normalizeUrl(parsed.targetUrl)
          : null;

        // Create the placement if its normalized source URL is new; a unique
        // constraint on normalizedSourceUrl backstops concurrent confirms.
        const existing = await tx.placement.findUnique({
          where: { normalizedSourceUrl: normalizedSource },
        });

        if (!existing) {
          const compliance = assessCompliance(parsed.sourceUrl);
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
              complianceStatus: compliance.status,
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
      } else if (sourceRow.category === "awaiting-delivery") {
        if (parsed.isOrderSummary) {
          // Each order summary row is a distinct order, identified by its name.
          const externalRef = parsed.orderLabel || `row-${sourceRow.rowNumber}`;
          let order = await tx.order.findFirst({
            where: { supplierId, externalRef },
          });

          if (!order) {
            order = await tx.order.create({
              data: {
                supplierId,
                projectId: projectId || null,
                externalRef,
                orderDate: parsed.orderDate
                  ? new Date(parsed.orderDate)
                  : null,
                totalCost: parsed.totalCost || null,
                paymentStatus: parsed.paymentStatus || parsed.status || null,
                notes: orderNotes,
              },
            });
          } else {
            await tx.order.update({
              where: { id: order.id },
              data: {
                totalCost: parsed.totalCost || order.totalCost,
                paymentStatus:
                  parsed.paymentStatus ||
                  parsed.status ||
                  order.paymentStatus,
              },
            });
          }
          orderLinesCreated++;
        } else if (parsed.targetUrl) {
          // Order line without source URL — awaiting delivery evidence.
          // Group lines into an order only by a stable key (supplier + date +
          // label); never match on an omitted filter, which would merge
          // unrelated orders.
          const orderDateVal = parsed.orderDate
            ? new Date(parsed.orderDate)
            : null;
          const externalRef = parsed.orderLabel || null;

          const hasKey = Boolean(orderDateVal || externalRef);
          const lineIdentity = {
            targetUrl: parsed.targetUrl,
            anchor: parsed.anchor || null,
            linkType: parsed.linkType || null,
          };

          let order = null;
          if (hasKey) {
            order = await tx.order.findFirst({
              where: { supplierId, orderDate: orderDateVal, externalRef },
            });
          }

          // Order lines have no source URL (the dedup key), so guard against
          // re-creating the same line when a modified file (new hash) re-lists
          // it. Identity = (target, anchor, link type) within the owning order.
          // Crucially, dedup BEFORE creating an order: a keyless line (no date
          // and no label) must not spawn a fresh order on every re-import, so
          // match an identical line under any keyless order of this supplier.
          let existingLine = null;
          if (order) {
            existingLine = await tx.orderLine.findFirst({
              where: { orderId: order.id, ...lineIdentity },
            });
          } else if (!hasKey) {
            existingLine = await tx.orderLine.findFirst({
              where: {
                ...lineIdentity,
                order: { supplierId, orderDate: null, externalRef: null },
              },
            });
          }

          if (!existingLine) {
            if (!order) {
              order = await tx.order.create({
                data: {
                  supplierId,
                  projectId: projectId || null,
                  orderDate: orderDateVal,
                  externalRef,
                },
              });
            }
            await tx.orderLine.create({
              data: {
                orderId: order.id,
                ...lineIdentity,
                expectedQty: parsed.quantity || 1,
                supplierStatus: parsed.status || null,
              },
            });
            orderLinesCreated++;
          }
        }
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

  // Save column mappings for the supplier (outside transaction)
  if (supplierId) {
    const summary = batch.summary ? JSON.parse(batch.summary) : null;
    if (summary?._columnMappings) {
      const existing = await prisma.columnMapping.findFirst({
        where: { supplierId, filePattern: batch.filename },
      });
      const mappingsJson = JSON.stringify(summary._columnMappings);
      if (existing) {
        await prisma.columnMapping.update({
          where: { id: existing.id },
          data: { mappings: mappingsJson },
        });
      } else {
        await prisma.columnMapping.create({
          data: {
            supplierId,
            filePattern: batch.filename,
            mappings: mappingsJson,
          },
        });
      }
    }
  }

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
