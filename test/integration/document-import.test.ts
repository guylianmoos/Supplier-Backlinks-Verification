/**
 * Integration test for multi-format document reading (iteration 38/39). Builds
 * a real .docx (a ZIP with a table) in memory and runs it through the full
 * processUpload → dedup → confirm pipeline against the isolated test DB, so the
 * document readers stay wired to the importer. Also pins the low-yield guard.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { processUpload, confirmImport } from "../../src/lib/import/index";
import { prisma } from "../../src/lib/db";

/** Build a minimal valid .docx whose body is a single table of `rows`. */
function docx(rows: string[][]): Buffer {
  const trs = rows
    .map(
      (r) =>
        `<w:tr>${r
          .map(
            (c) => `<w:tc><w:p><w:r><w:t>${c}</w:t></w:r></w:p></w:tc>`
          )
          .join("")}</w:tr>`
    )
    .join("");
  const xml = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body><w:tbl>${trs}</w:tbl></w:body></w:document>`;
  const zip = zipSync({
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types/>'),
    "word/document.xml": strToU8(xml),
  });
  return Buffer.from(zip);
}

const DOC_ROWS = [
  ["Live Link", "Keyword", "Website"],
  ["https://doc-a.example/x", "anchor a", "client.com"],
  ["https://doc-b.example/y", "anchor b", "client.com"],
];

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
  const supplier = await prisma.supplier.create({ data: { name: "Doc Supplier" } });
  supplierId = supplier.id;
});

test("a .docx table imports as placements through the full pipeline", async () => {
  const preview = await processUpload(docx(DOC_ROWS), "delivery.docx", supplierId);
  assert.equal(preview.summary.newPlacements, 2);
  const result = await confirmImport(preview.batchId, supplierId);
  assert.equal(result.placementsCreated, 2);
  assert.equal(await prisma.placement.count(), 2);
});

test("re-uploading the identical .docx adds zero placements (dedup)", async () => {
  const preview = await processUpload(docx(DOC_ROWS), "delivery.docx", supplierId);
  assert.equal(preview.isDuplicateFile, true);
  assert.equal(preview.summary.newPlacements, 0);
});

test("a document with no tables or links is rejected with a clear message", async () => {
  const emptyXml =
    '<?xml version="1.0"?><w:document xmlns:w="x"><w:body><w:p><w:r><w:t>scanned image, no data</w:t></w:r></w:p></w:body></w:document>';
  const emptyDocx = Buffer.from(
    zipSync({
      "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types/>'),
      "word/document.xml": strToU8(emptyXml),
    })
  );
  await assert.rejects(
    () => processUpload(emptyDocx, "scanned.docx", supplierId),
    /No readable tables or links/
  );
  // The rejected import must not leave a batch behind.
  assert.equal(await prisma.importBatch.count({ where: { filename: "scanned.docx" } }), 0);
});
