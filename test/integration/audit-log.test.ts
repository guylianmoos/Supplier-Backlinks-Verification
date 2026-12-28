/**
 * Integration test for logAudit against an isolated DB. Locks in the two
 * guarantees the audit trail depends on:
 *   1. It persists an entry with the acting user, action, entity, entityId and
 *      JSON-serialised details.
 *   2. It NEVER throws — a failure to write the audit row must not break the
 *      operation being audited.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { logAudit } from "../../src/lib/audit";
import { prisma } from "../../src/lib/db";

before(async () => {
  await prisma.auditLog.deleteMany();
});

test("logAudit persists an entry with all fields and serialised details", async () => {
  await logAudit({
    userId: "user-1",
    userEmail: "admin@test.local",
    action: "team.role",
    entity: "user",
    entityId: "target-9",
    details: { role: "editor" },
  });

  const row = await prisma.auditLog.findFirst({
    where: { action: "team.role" },
  });
  assert.ok(row, "audit row should exist");
  assert.equal(row?.userId, "user-1");
  assert.equal(row?.userEmail, "admin@test.local");
  assert.equal(row?.entity, "user");
  assert.equal(row?.entityId, "target-9");
  assert.deepEqual(JSON.parse(row?.details ?? "null"), { role: "editor" });
});

test("logAudit stores null details when none are provided", async () => {
  await logAudit({
    userEmail: "admin@test.local",
    action: "settings.update-nodetails",
    entity: "setting",
  });
  const row = await prisma.auditLog.findFirst({
    where: { action: "settings.update-nodetails" },
  });
  assert.ok(row);
  assert.equal(row?.details, null);
  assert.equal(row?.userId, null);
});

test("logAudit never throws even when details can't be serialised", async () => {
  // A BigInt makes JSON.stringify throw; logAudit must swallow it and resolve
  // so the audited operation is never broken by a logging failure.
  await assert.doesNotReject(() =>
    logAudit({
      userEmail: "admin@test.local",
      action: "compliance.review-bad",
      entity: "placement",
      // @ts-expect-error — deliberately unserialisable value for the test
      details: { bad: 10n },
    })
  );

  // And no partial/broken row was written for that action.
  const row = await prisma.auditLog.findFirst({
    where: { action: "compliance.review-bad" },
  });
  assert.equal(row, null);

  await prisma.$disconnect();
});
