import { prisma } from "./db";

const SUSPICIOUS_PATTERNS = [
  /\.edu\.[a-z]{2}\/.*casino/i,
  /\.edu\.[a-z]{2}\/.*slot/i,
  /\.edu\.[a-z]{2}\/.*poker/i,
  /\.edu\.[a-z]{2}\/.*betting/i,
  /\.edu\.[a-z]{2}\/.*judi/i,
  /\.edu\.[a-z]{2}\/.*togel/i,
  /\.gov\./i,
  /\.mil\./i,
];

const SUSPICIOUS_TLDS = [".xyz", ".top", ".buzz", ".click", ".loan", ".work"];

// Compliance is assessed on the source page (where the link lives); the
// target is our own client site, so it is not inspected here.
export function assessCompliance(
  sourceUrl: string
): { status: "pending" | "flagged"; reasons: string[] } {
  const reasons: string[] = [];

  for (const pattern of SUSPICIOUS_PATTERNS) {
    if (pattern.test(sourceUrl)) {
      reasons.push(`Source URL matches suspicious pattern: ${pattern.source}`);
    }
  }

  try {
    const url = new URL(sourceUrl);
    const hostname = url.hostname.toLowerCase();

    if (hostname.match(/\.edu\./)) {
      reasons.push("Placement on .edu domain — possible compromised site");
    }

    for (const tld of SUSPICIOUS_TLDS) {
      if (hostname.endsWith(tld)) {
        reasons.push(`Suspicious TLD: ${tld}`);
      }
    }
  } catch {}

  return {
    status: reasons.length > 0 ? "flagged" : "pending",
    reasons,
  };
}

export async function runComplianceScan(): Promise<{
  scanned: number;
  flagged: number;
}> {
  const placements = await prisma.placement.findMany({
    where: { complianceStatus: "pending" },
    select: { id: true, sourceUrl: true },
  });

  let flagged = 0;

  for (const p of placements) {
    const result = assessCompliance(p.sourceUrl);
    if (result.status === "flagged") {
      await prisma.placement.update({
        where: { id: p.id },
        data: { complianceStatus: "flagged" },
      });
      flagged++;
    }
  }

  return { scanned: placements.length, flagged };
}

export async function updateComplianceStatus(
  placementId: string,
  status: "approved" | "rejected",
): Promise<void> {
  await prisma.placement.update({
    where: { id: placementId },
    data: { complianceStatus: status },
  });
}
