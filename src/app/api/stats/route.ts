import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

type Counts = Record<string, number>;

function tally(rows: Array<{ status: string | null; _count: number }>): Counts {
  const out: Counts = {};
  for (const r of rows) out[r.status ?? "unknown"] = r._count;
  return out;
}

export async function GET() {
  try {
    const [
      totalPlacements,
      totalOrders,
      totalSuppliers,
      totalProjects,
      liveGroups,
      googleGroups,
      ahrefsGroups,
      supplierGroups,
      suppliers,
      recentBatches,
    ] = await Promise.all([
      prisma.placement.count(),
      prisma.order.count(),
      prisma.supplier.count(),
      prisma.project.count(),
      prisma.placement.groupBy({ by: ["liveStatus"], _count: true }),
      prisma.placement.groupBy({ by: ["googleStatus"], _count: true }),
      prisma.placement.groupBy({ by: ["ahrefsStatus"], _count: true }),
      prisma.placement.groupBy({
        by: ["supplierId", "liveStatus"],
        _count: true,
      }),
      prisma.supplier.findMany({ select: { id: true, name: true } }),
      prisma.importBatch.findMany({
        where: { status: "confirmed" },
        orderBy: { confirmedAt: "desc" },
        take: 5,
        include: { supplier: true },
      }),
    ]);

    const live = tally(
      liveGroups.map((g) => ({ status: g.liveStatus, _count: g._count as number }))
    );
    const google = tally(
      googleGroups.map((g) => ({ status: g.googleStatus, _count: g._count as number }))
    );
    const ahrefs = tally(
      ahrefsGroups.map((g) => ({ status: g.ahrefsStatus, _count: g._count as number }))
    );

    // Per-supplier live-status breakdown
    const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
    const bySupplier = new Map<
      string,
      { id: string; name: string; total: number; live: number; dead: number; error: number; unknown: number }
    >();
    for (const g of supplierGroups) {
      const id = g.supplierId ?? "unassigned";
      if (!bySupplier.has(id)) {
        bySupplier.set(id, {
          id,
          name: supplierName.get(id) ?? "Unassigned",
          total: 0,
          live: 0,
          dead: 0,
          error: 0,
          unknown: 0,
        });
      }
      const entry = bySupplier.get(id)!;
      const n = g._count as number;
      entry.total += n;
      if (g.liveStatus === "live") entry.live += n;
      else if (g.liveStatus === "dead") entry.dead += n;
      else if (g.liveStatus === "error") entry.error += n;
      else entry.unknown += n;
    }
    const supplierBreakdown = Array.from(bySupplier.values()).sort(
      (a, b) => b.total - a.total
    );

    return NextResponse.json({
      totals: {
        placements: totalPlacements,
        orders: totalOrders,
        suppliers: totalSuppliers,
        projects: totalProjects,
      },
      live,
      google,
      ahrefs,
      suppliers: supplierBreakdown,
      recentBatches,
      // Whether Google indexing can be *confirmed*. Without a SerpApi key the
      // checker falls back to a direct crawl, which can only prove a page
      // blocks indexing (noindex); it can never prove a page is actually in
      // Google's index, so "Indexed" stays 0 and crawlable pages read as
      // unconfirmed. Surfaced so the dashboard can explain that honestly.
      serpApiConfigured: Boolean(process.env.SERPAPI_API_KEY),
    });
  } catch (error) {
    console.error("Stats error:", error);
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}
