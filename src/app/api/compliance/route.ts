import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { runComplianceScan, updateComplianceStatus } from "@/lib/compliance";

export async function GET(request: NextRequest) {
  try {
    await requireAuth(await cookies());
    const url = new URL(request.url);
    const status = url.searchParams.get("status") || "flagged";
    const page = parseInt(url.searchParams.get("page") || "1");
    const limit = parseInt(url.searchParams.get("limit") || "50");

    const where: Record<string, unknown> = {};
    if (status !== "all") where.complianceStatus = status;

    const [placements, total, counts] = await Promise.all([
      prisma.placement.findMany({
        where,
        include: { supplier: true },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.placement.count({ where }),
      Promise.all([
        prisma.placement.count({ where: { complianceStatus: "pending" } }),
        prisma.placement.count({ where: { complianceStatus: "flagged" } }),
        prisma.placement.count({ where: { complianceStatus: "approved" } }),
        prisma.placement.count({ where: { complianceStatus: "rejected" } }),
      ]),
    ]);

    return NextResponse.json({
      placements,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      counts: {
        pending: counts[0],
        flagged: counts[1],
        approved: counts[2],
        rejected: counts[3],
      },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(await cookies());
    if (user.role === "viewer") {
      return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
    }

    const body = await request.json();
    const { action, placementId, status } = body;

    if (action === "scan") {
      const result = await runComplianceScan();
      return NextResponse.json(result);
    }

    if (action === "review" && placementId && status) {
      if (!["approved", "rejected"].includes(status)) {
        return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      }
      await updateComplianceStatus(placementId, status);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
