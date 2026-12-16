import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const supplierId = url.searchParams.get("supplierId");
    const projectId = url.searchParams.get("projectId");
    const liveStatus = url.searchParams.get("liveStatus");
    const page = parseInt(url.searchParams.get("page") || "1");
    const limit = parseInt(url.searchParams.get("limit") || "50");

    const where: Record<string, unknown> = {};
    if (supplierId) where.supplierId = supplierId;
    if (projectId) where.projectId = projectId;
    if (liveStatus) where.liveStatus = liveStatus;

    const [placements, total] = await Promise.all([
      prisma.placement.findMany({
        where,
        include: { supplier: true, project: true },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.placement.count({ where }),
    ]);

    return NextResponse.json({
      placements,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Placements fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch placements" },
      { status: 500 }
    );
  }
}
