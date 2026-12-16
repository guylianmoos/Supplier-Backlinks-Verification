import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const [
      totalPlacements,
      livePlacements,
      deadPlacements,
      unknownPlacements,
      totalOrders,
      totalSuppliers,
      totalProjects,
      recentBatches,
    ] = await Promise.all([
      prisma.placement.count(),
      prisma.placement.count({ where: { liveStatus: "live" } }),
      prisma.placement.count({ where: { liveStatus: "dead" } }),
      prisma.placement.count({ where: { liveStatus: "unknown" } }),
      prisma.order.count(),
      prisma.supplier.count(),
      prisma.project.count(),
      prisma.importBatch.findMany({
        where: { status: "confirmed" },
        orderBy: { confirmedAt: "desc" },
        take: 5,
        include: { supplier: true },
      }),
    ]);

    return NextResponse.json({
      totalPlacements,
      livePlacements,
      deadPlacements,
      unknownPlacements,
      totalOrders,
      totalSuppliers,
      totalProjects,
      recentBatches,
    });
  } catch (error) {
    console.error("Stats error:", error);
    return NextResponse.json(
      { error: "Failed to fetch stats" },
      { status: 500 }
    );
  }
}
