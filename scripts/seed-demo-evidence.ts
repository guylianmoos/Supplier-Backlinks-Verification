/**
 * Dev-only: seed one existing placement with representative verification
 * evidence (Ahrefs passed + anchor compare, Google indexed, Live found) so the
 * placements detail panel's structured evidence rendering can be eyeballed
 * locally. Safe to re-run; it targets the first placement and appends records.
 */
import { prisma } from "../src/lib/db";

async function main() {
  const p = await prisma.placement.findFirst({ orderBy: { createdAt: "desc" } });
  if (!p) {
    console.log("No placements to seed.");
    return;
  }

  const now = new Date();
  const records = [
    {
      checkType: "ahrefs",
      status: "passed",
      evidence: JSON.stringify({
        found: true,
        sourceUrl: p.sourceUrl,
        matchedUrlFrom: p.sourceUrl,
        urlTo: p.targetUrl,
        ahrefsAnchor: p.anchor || "best online casino",
        expectedAnchor: p.anchor || "best online casino",
        anchorExactMatch: true,
        anchorContainsExpected: true,
        anchorMatch: true,
        isDofollow: true,
        firstSeen: "2024-11-02",
        lastSeen: "2026-12-28",
        domainRatingSource: 54,
        sourceHttpCode: 200,
        linkType: "text",
        checkedAt: now.toISOString(),
      }),
    },
    {
      checkType: "google",
      status: "passed",
      evidence: JSON.stringify({
        query: `site:${p.sourceUrl}`,
        totalResults: 1240,
        resultsReturned: 3,
        found: true,
        topResults: [
          { link: p.sourceUrl, title: "Indexed source page — demo result" },
        ],
        checkedAt: now.toISOString(),
      }),
    },
    {
      checkType: "live",
      status: "passed",
      evidence: JSON.stringify({
        targetFound: true,
        anchor: p.anchor || "best online casino",
        httpStatus: 200,
        checkedAt: now.toISOString(),
      }),
    },
  ];

  for (const r of records) {
    await prisma.verificationResult.create({
      data: { placementId: p.id, ...r },
    });
  }

  await prisma.placement.update({
    where: { id: p.id },
    data: { liveStatus: "live", googleStatus: "indexed", ahrefsStatus: "found" },
  });

  console.log(`Seeded demo evidence on placement ${p.id} (${p.sourceUrl})`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
