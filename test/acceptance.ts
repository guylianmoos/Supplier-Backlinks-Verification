/**
 * End-to-end acceptance suite against the two real reference workbooks. Run
 * with `npm test`. NOTE: this uses the Prisma *Client*, which resolves a
 * relative SQLite `DATABASE_URL` relative to the schema dir (prisma/), so the
 * npm script must pass `file:./dev.db` (NOT `file:./prisma/dev.db`, which is
 * what the db:* CLI scripts use — the Prisma CLI resolves relative to CWD).
 * It wipes the dev DB, so keep it separate from the dev server's data.
 */
import { processUpload, confirmImport } from "../src/lib/import/index";
import { prisma } from "../src/lib/db";
import * as fs from "fs";
import * as path from "path";

async function runTests() {
  console.log("=== Acceptance Tests ===\n");

  // Reset database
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
  console.log("Database reset.\n");

  // Create test supplier
  const supplier = await prisma.supplier.create({
    data: { name: "500 PBN Supplier" },
  });
  const supplier2 = await prisma.supplier.create({
    data: { name: "SEO Cartel" },
  });

  // Test 1: Import 500 PBN file
  console.log("--- Test 1: Import 500 PBN file ---");
  const pbnPath = path.resolve("/Users/guylianmoos/Downloads/500 PBN .xlsx");
  const pbnBuffer = fs.readFileSync(pbnPath);
  const pbnPreview = await processUpload(pbnBuffer, "500 PBN .xlsx", supplier.id);

  console.log("Sheets:", pbnPreview.sheets.map((s) => `${s.sheetName} (${s.type})`).join(", "));
  console.log("Summary:", JSON.stringify(pbnPreview.summary, null, 2));

  const newPlacements = pbnPreview.rows.filter((r) => r.category === "new");
  console.log(`\nNew placements: ${newPlacements.length}`);
  assert(
    newPlacements.length === 512,
    `Expected 512 new placements, got ${newPlacements.length}`
  );

  // Confirm the import
  const result1 = await confirmImport(pbnPreview.batchId, supplier.id);
  console.log(`Confirmed: ${result1.placementsCreated} placements, ${result1.orderLinesCreated} order lines`);
  assert(
    result1.placementsCreated === 512,
    `Expected 512 placements created, got ${result1.placementsCreated}`
  );

  const totalPlacements = await prisma.placement.count();
  console.log(`Total placements in DB: ${totalPlacements}`);
  assert(totalPlacements === 512, `Expected 512 in DB, got ${totalPlacements}`);
  console.log("PASS: 512 distinct placement records created.\n");

  // Test 2: Re-upload same file (deduplication)
  console.log("--- Test 2: Re-upload identical file ---");
  const pbnPreview2 = await processUpload(pbnBuffer, "500 PBN .xlsx", supplier.id);

  const duplicates = pbnPreview2.rows.filter((r) => r.category === "duplicate");
  const newInSecond = pbnPreview2.rows.filter((r) => r.category === "new");
  console.log(`Duplicates: ${duplicates.length}, New: ${newInSecond.length}`);
  console.log(`isDuplicateFile: ${pbnPreview2.isDuplicateFile}`);

  // The file hash should match, but since we haven't confirmed the second batch yet,
  // we check the duplicate detection
  assert(
    newInSecond.length === 0,
    `Expected 0 new placements on re-upload, got ${newInSecond.length}`
  );
  console.log("PASS: Zero new duplicates on re-upload.\n");

  // Cancel the duplicate import
  await prisma.importBatch.update({
    where: { id: pbnPreview2.batchId },
    data: { status: "cancelled" },
  });

  // Test 3: Import SEO Cartel file
  console.log("--- Test 3: Import SEO Cartel file ---");
  const cartelPath = path.resolve("/Users/guylianmoos/Downloads/SEO cartel order.xlsx");
  const cartelBuffer = fs.readFileSync(cartelPath);
  const cartelPreview = await processUpload(cartelBuffer, "SEO cartel order.xlsx", supplier2.id);

  console.log(
    "Sheets:",
    cartelPreview.sheets.map((s) => `${s.sheetName} (${s.type})`).join(", ")
  );
  console.log("Summary:", JSON.stringify(cartelPreview.summary, null, 2));

  const trafficExcluded = cartelPreview.rows.filter(
    (r) => r.row.isTrafficOrder
  );
  const awaitingDelivery = cartelPreview.rows.filter(
    (r) => r.category === "awaiting-delivery"
  );
  const orderSummaries = cartelPreview.rows.filter(
    (r) => r.row.isSectionHeader
  );
  const subtotals = cartelPreview.rows.filter((r) => r.row.isSubtotal);
  const newCartel = cartelPreview.rows.filter((r) => r.category === "new");

  console.log(`Traffic orders excluded: ${trafficExcluded.length}`);
  console.log(`Awaiting delivery (order lines): ${awaitingDelivery.length}`);
  console.log(`Order summaries: ${orderSummaries.length}`);
  console.log(`Subtotals (excluded): ${subtotals.length}`);
  console.log(`New individual placements: ${newCartel.length}`);

  assert(
    trafficExcluded.length > 0,
    "Expected traffic orders to be excluded"
  );
  assert(
    awaitingDelivery.length > 0,
    "Expected order lines awaiting delivery evidence"
  );
  assert(
    newCartel.length === 0,
    `Expected 0 new placements from order file (no source URLs), got ${newCartel.length}`
  );
  console.log("PASS: Traffic excluded, aggregate orders preserved, no fabricated placements.\n");

  // Confirm SEO Cartel import
  const result3 = await confirmImport(cartelPreview.batchId, supplier2.id);
  console.log(`Confirmed: ${result3.placementsCreated} placements, ${result3.orderLinesCreated} order lines`);
  assert(
    result3.placementsCreated === 0,
    `Expected 0 placements from order file, got ${result3.placementsCreated}`
  );
  assert(
    result3.orderLinesCreated > 0,
    `Expected order lines to be created, got ${result3.orderLinesCreated}`
  );

  // Test 4: Historical results survive
  console.log("--- Test 4: Historical results survive ---");
  const finalPlacementCount = await prisma.placement.count();
  assert(
    finalPlacementCount === 512,
    `Expected 512 placements still in DB, got ${finalPlacementCount}`
  );

  const orderCount = await prisma.order.count();
  const orderLineCount = await prisma.orderLine.count();
  console.log(`Orders: ${orderCount}, Order lines: ${orderLineCount}`);
  assert(orderCount > 0, "Expected orders in DB");
  assert(orderLineCount > 0, "Expected order lines in DB");
  console.log("PASS: Historical data preserved.\n");

  console.log("=== ALL TESTS PASSED ===");
}

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exit(1);
  }
}

runTests()
  .catch((e) => {
    console.error("Test error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
