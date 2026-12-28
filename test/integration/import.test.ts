/**
 * Self-contained import-engine integration test. Builds synthetic workbooks in
 * memory (no dependency on real supplier files) and runs the real import +
 * dedup + confirm against an isolated SQLite DB (DATABASE_URL set by the
 * `test:integration` npm script). Locks in the headline acceptance criteria:
 * placements are created once, identical re-uploads add zero, and a modified
 * file is categorised new/existing correctly.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { processUpload, confirmImport } from "../../src/lib/import/index";
import { prisma } from "../../src/lib/db";

function workbook(rows: (string | number)[][]): Buffer {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const HEADER = ["Live Link", "Keyword", "Website"];
const BASE_ROWS = [
  HEADER,
  ["https://blog-a.example/post-1", "anchor one", "client.com"],
  ["https://blog-b.example/post-2", "anchor two", "client.com"],
  ["https://blog-c.example/post-3", "anchor three", "client.com"],
];

let supplierId: string;

before(async () => {
  // Reset the (isolated) test DB in FK-safe order.
  await prisma.verificationResult.deleteMany();
  await prisma.orderPlacement.deleteMany();
  await prisma.placement.deleteMany();
  await prisma.orderLine.deleteMany();
  await prisma.order.deleteMany();
  await prisma.importException.deleteMany();
  await prisma.sourceRow.deleteMany();
  await prisma.importBatch.deleteMany();
  await prisma.columnMapping.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.project.deleteMany();
  const supplier = await prisma.supplier.create({ data: { name: "Test Supplier" } });
  supplierId = supplier.id;
});

test("first import creates one placement per source URL", async () => {
  const preview = await processUpload(workbook(BASE_ROWS), "base.xlsx", supplierId);
  assert.equal(preview.summary.newPlacements, 3);
  const result = await confirmImport(preview.batchId, supplierId);
  assert.equal(result.placementsCreated, 3);
  assert.equal(await prisma.placement.count(), 3);
});

test("re-uploading the identical file creates zero duplicates", async () => {
  const preview = await processUpload(workbook(BASE_ROWS), "base.xlsx", supplierId);
  assert.equal(preview.isDuplicateFile, true);
  assert.equal(preview.summary.newPlacements, 0);
  assert.equal(await prisma.placement.count(), 3);
});

test("a modified file adds only the new URL", async () => {
  const modified = [
    ...BASE_ROWS,
    ["https://blog-d.example/post-4", "anchor four", "client.com"],
  ];
  const preview = await processUpload(workbook(modified), "modified.xlsx", supplierId);
  assert.equal(preview.summary.newPlacements, 1);
  const result = await confirmImport(preview.batchId, supplierId);
  assert.equal(result.placementsCreated, 1);
  assert.equal(await prisma.placement.count(), 4);
});

test("URL variants (www / trailing slash / case) dedupe to the same placement", async () => {
  const variant = [
    HEADER,
    ["https://WWW.blog-a.example/post-1/", "anchor one", "client.com"],
  ];
  const preview = await processUpload(workbook(variant), "variant.xlsx", supplierId);
  assert.equal(preview.summary.newPlacements, 0);
  assert.equal(await prisma.placement.count(), 4);
});

test("a changed anchor on an existing source URL is categorised 'changed' (not new) and updates the placement in place — no duplicate row", async () => {
  const changed = [
    HEADER,
    ["https://blog-a.example/post-1", "a totally different anchor", "client.com"],
  ];
  const preview = await processUpload(workbook(changed), "changed.xlsx", supplierId);
  assert.equal(preview.summary.newPlacements, 0);
  assert.equal(preview.summary.changedRecords, 1);

  const result = await confirmImport(preview.batchId, supplierId);
  // No new placement row is created — the same source URL is updated in place.
  assert.equal(result.placementsCreated, 0);
  assert.equal(await prisma.placement.count(), 4);

  // The placement's current anchor reflects the latest delivered value. (The
  // append-only guarantee is about VerificationResult history, not the
  // placement's current anchor/target.)
  const p = await prisma.placement.findUnique({
    where: { normalizedSourceUrl: "https://blog-a.example/post-1" },
  });
  assert.equal(p?.anchor, "a totally different anchor");

  await prisma.$disconnect();
});
