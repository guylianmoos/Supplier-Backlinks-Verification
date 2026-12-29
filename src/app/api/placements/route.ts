import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(request: NextRequest) {
  // Read request params outside the try so Next's prerender-bail signal
  // propagates cleanly instead of being caught and logged as an error.
  const { searchParams } = request.nextUrl;
  const supplierId = searchParams.get("supplierId");
  const projectId = searchParams.get("projectId");
  const liveStatus = searchParams.get("liveStatus");
  const q = searchParams.get("q")?.trim();
  // Guard against non-numeric params: parseInt("abc") is NaN, which would make
  // Prisma's skip/take NaN and 500 the request. Clamp to sane bounds.
  const page = Math.max(parseInt(searchParams.get("page") || "1", 10) || 1, 1);
  const limit = Math.min(
    Math.max(parseInt(searchParams.get("limit") || "50", 10) || 50, 1),
    100000
  );

  try {
    const where: Record<string, unknown> = {};
    if (supplierId) where.supplierId = supplierId;
    if (projectId) where.projectId = projectId;
    if (liveStatus) where.liveStatus = liveStatus;
    if (q) {
      // Free-text search over the URL/anchor fields. SQLite's LIKE is
      // case-insensitive for ASCII, which is all URLs/anchors contain here.
      where.OR = [
        { sourceUrl: { contains: q } },
        { targetUrl: { contains: q } },
        { anchor: { contains: q } },
      ];
    }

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
