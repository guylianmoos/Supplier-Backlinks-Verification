import { prisma } from "./db";

const DEFAULTS: Record<string, string> = {
  "freshness.live": "168",
  "freshness.google": "168",
  "freshness.ahrefs": "336",
  "verification.batchSize": "10",
  "verification.delayMs": "1000",
  // Scheduled re-verification sweep (driven by GET /api/cron/verify).
  "verification.cronEnabled": "true",
  "verification.cronMaxPlacements": "25",
};

export async function getSetting(key: string): Promise<string> {
  const row = await prisma.setting.findUnique({ where: { key } });
  return row?.value ?? DEFAULTS[key] ?? "";
}

export async function getSettings(
  keys: string[]
): Promise<Record<string, string>> {
  const rows = await prisma.setting.findMany({
    where: { key: { in: keys } },
  });
  const result: Record<string, string> = {};
  for (const key of keys) {
    const row = rows.find((r) => r.key === key);
    result[key] = row?.value ?? DEFAULTS[key] ?? "";
  }
  return result;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await prisma.setting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}

export async function getAllSettings(): Promise<Record<string, string>> {
  const rows = await prisma.setting.findMany();
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(DEFAULTS)) {
    result[key] = val;
  }
  for (const row of rows) {
    result[row.key] = row.value;
  }
  return result;
}
