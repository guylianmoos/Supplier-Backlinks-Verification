/**
 * Route-level integration test for GET /api/projects against an isolated DB.
 * Locks in the contract the Projects page and the upload project-dropdown both
 * consume: projects come back ordered by name and each carries a `_count` of
 * its placements and orders. (The POST gate is covered by auth-gates.test.ts;
 * this file guards the read shape the UI depends on.)
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { GET } from "../../src/app/api/projects/route";
import { projectDeletionBlockReason } from "../../src/lib/projects";
import { prisma } from "../../src/lib/db";

before(async () => {
  // Clear in FK-safe order (same sequence as import.test.ts).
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

  const supplier = await prisma.supplier.create({
    data: { name: "projects-api-supplier" },
  });

  // "Beta" created first but must sort AFTER "Alpha" by name.
  const beta = await prisma.project.create({
    data: { name: "Beta", domain: "beta.example", market: "NL" },
  });
  const alpha = await prisma.project.create({
    data: { name: "Alpha", domain: "alpha.example" }, // market omitted → null
  });

  // Alpha: 2 placements + 1 order. Beta: nothing.
  await prisma.placement.createMany({
    data: [
      {
        sourceUrl: "https://a.example/1",
        normalizedSourceUrl: "a.example/1",
        projectId: alpha.id,
        supplierId: supplier.id,
      },
      {
        sourceUrl: "https://a.example/2",
        normalizedSourceUrl: "a.example/2",
        projectId: alpha.id,
        supplierId: supplier.id,
      },
    ],
  });
  await prisma.order.create({
    data: { supplierId: supplier.id, projectId: alpha.id },
  });

  // Reference beta so the linter/compiler doesn't flag the unused binding and
  // the intent (Beta has zero children) is explicit.
  assert.ok(beta.id);
});

test("GET /api/projects returns projects ordered by name", async () => {
  const res = await GET();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body));
  assert.deepEqual(
    body.map((p: { name: string }) => p.name),
    ["Alpha", "Beta"]
  );
});

test("GET /api/projects includes placement and order counts per project", async () => {
  const res = await GET();
  const body = await res.json();
  const alpha = body.find((p: { name: string }) => p.name === "Alpha");
  const beta = body.find((p: { name: string }) => p.name === "Beta");

  assert.equal(alpha._count.placements, 2);
  assert.equal(alpha._count.orders, 1);
  assert.equal(beta._count.placements, 0);
  assert.equal(beta._count.orders, 0);
});

test("GET /api/projects preserves an omitted (null) market", async () => {
  const res = await GET();
  const body = await res.json();
  const alpha = body.find((p: { name: string }) => p.name === "Alpha");
  const beta = body.find((p: { name: string }) => p.name === "Beta");

  assert.equal(alpha.market, null);
  assert.equal(beta.market, "NL");
});

test("projectDeletionBlockReason blocks a project with linked placements/orders", async () => {
  const alpha = await prisma.project.findFirst({ where: { name: "Alpha" } });
  assert.ok(alpha);
  const { exists, reason } = await projectDeletionBlockReason(alpha!.id);
  assert.equal(exists, true);
  assert.ok(reason, "a non-empty project must report a block reason");
  assert.match(reason!, /2 placement\(s\)/);
  assert.match(reason!, /1 order\(s\)/);
});

test("projectDeletionBlockReason allows an empty project", async () => {
  const beta = await prisma.project.findFirst({ where: { name: "Beta" } });
  assert.ok(beta);
  const { exists, reason } = await projectDeletionBlockReason(beta!.id);
  assert.equal(exists, true);
  assert.equal(reason, null);
});

test("projectDeletionBlockReason reports a missing project", async () => {
  const { exists, reason } = await projectDeletionBlockReason(
    "00000000-0000-0000-0000-000000000000"
  );
  assert.equal(exists, false);
  assert.equal(reason, "Not found");

  await prisma.$disconnect();
});
