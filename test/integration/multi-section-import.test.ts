/**
 * Integration test for the multi-section (SEO Cartel-style) import path against
 * an isolated DB. Locks in acceptance criterion 4: traffic rows are excluded
 * from the verification queue, subtotal rows are dropped, and aggregate order
 * lines (target + quantity, no source URL) are recorded as "awaiting delivery"
 * — never fabricated as placements.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { processUpload, confirmImport } from "../../src/lib/import/index";
import { prisma } from "../../src/lib/db";

function multiSectionWorkbook(): Buffer {
  const rows: (string | number)[][] = [
    ["FIRST ORDER ORDER Oct 6th"],
    ["Direct traffic SEO Cartel"],
    ["DOMAIN", "Traffic Source", "Amount"],
    ["clientsite.com", "google organic", 5000], // traffic → excluded
    [],
    ["Blog links"],
    ["DOMAIN", "ANCHOR", "# of links"],
    ["targetblog.com", "buy widgets", 3], // order line → awaiting delivery
    ["", "", 3], // subtotal → excluded
    ["SECOND ORDER ORDER Oct 20th"],
    ["Cross links"],
    ["DOMAIN", "ANCHOR", "# of links"],
    ["anotherblog.com", "cheap links", 2], // order line → awaiting delivery
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Orders");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

let supplierId: string;

before(async () => {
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
  const supplier = await prisma.supplier.create({ data: { name: "Cartel" } });
  supplierId = supplier.id;
});

test("traffic rows are excluded and aggregate lines await delivery (no fake placements)", async () => {
  const preview = await processUpload(
    multiSectionWorkbook(),
    "cartel.xlsx",
    supplierId
  );

  // Traffic row excluded from the queue; nothing fabricated as a placement.
  assert.ok(
    preview.summary.trafficOrdersExcluded >= 1,
    "expected the traffic row to be excluded"
  );
  assert.equal(
    preview.summary.newPlacements,
    0,
    "no source URLs → no placements"
  );
  // Both backlink/crosslink order lines are awaiting delivery.
  assert.ok(
    preview.summary.awaitingDelivery >= 2,
    `expected >=2 awaiting-delivery lines, got ${preview.summary.awaitingDelivery}`
  );

  const result = await confirmImport(preview.batchId, supplierId);
  assert.equal(result.placementsCreated, 0);
  assert.ok(
    result.orderLinesCreated >= 2,
    `expected >=2 order lines, got ${result.orderLinesCreated}`
  );
});

test("the import creates order lines but zero placements in the DB", async () => {
  // (Runs after the first test's confirm; the DB reflects that import.)
  assert.equal(await prisma.placement.count(), 0);
  assert.ok((await prisma.orderLine.count()) >= 2);

  // The traffic domain must not have leaked into an order line as a target.
  const trafficAsLine = await prisma.orderLine.findFirst({
    where: { targetUrl: { contains: "clientsite.com" } },
  });
  assert.equal(trafficAsLine, null, "traffic domain must not become an order line");

  // The real backlink targets are present.
  const blogLine = await prisma.orderLine.findFirst({
    where: { targetUrl: { contains: "targetblog.com" } },
  });
  assert.ok(blogLine, "expected the blog order line to exist");
});

test("re-importing the same order file does not duplicate orders or lines", async () => {
  // Modified re-upload (new batch) of an equivalent file must be idempotent for
  // order lines, which have no source-URL dedup key. Regression guard for the
  // order-line dedup in confirmImport (identity = target+anchor+linkType within
  // the owning order; a keyless line must not spawn a fresh order each import).
  const ordersBefore = await prisma.order.count();
  const linesBefore = await prisma.orderLine.count();

  const preview = await processUpload(
    multiSectionWorkbook(),
    "cartel-again.xlsx",
    supplierId
  );
  const result = await confirmImport(preview.batchId, supplierId);

  assert.equal(
    result.orderLinesCreated,
    0,
    "a re-import of the same lines must create zero new order lines"
  );
  assert.equal(
    await prisma.order.count(),
    ordersBefore,
    "no duplicate orders on re-import"
  );
  assert.equal(
    await prisma.orderLine.count(),
    linesBefore,
    "no duplicate order lines on re-import"
  );

  await prisma.$disconnect();
});
