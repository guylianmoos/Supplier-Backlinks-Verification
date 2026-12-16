import { NextResponse } from "next/server";
import { getQueueStats } from "@/lib/verification/queue";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const [stats, recentResults] = await Promise.all([
      getQueueStats(),
      prisma.verificationResult.findMany({
        orderBy: { checkedAt: "desc" },
        take: 20,
        include: {
          placement: {
            select: { sourceUrl: true, targetUrl: true },
          },
        },
      }),
    ]);

    return NextResponse.json({ stats, recentResults });
  } catch (error) {
    console.error("Verification stats error:", error);
    return NextResponse.json(
      { error: "Failed to fetch verification stats" },
      { status: 500 }
    );
  }
}
