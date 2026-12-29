import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAuth, authErrorResponse } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { reconcileOrder, type PlacementInput } from "@/lib/reconcile";

/**
 * Delivery reconciliation per order: "did we get what we bought?". For each
 * order, match its ordered lines (target + anchor + qty) against the delivered
 * placements in the same supplier (and project) scope, counting live / missing
 * / wrong-anchor. See src/lib/reconcile.ts for the matching logic.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const supplierId = searchParams.get("supplierId") || undefined;
  const projectId = searchParams.get("projectId") || undefined;

  try {
    await requireAuth(await cookies());

    const scope: { supplierId?: string; projectId?: string } = {};
    if (supplierId) scope.supplierId = supplierId;
    if (projectId) scope.projectId = projectId;

    const [orders, placements] = await Promise.all([
      prisma.order.findMany({
        where: scope,
        include: {
          orderLines: true,
          supplier: { select: { name: true } },
          project: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.placement.findMany({
        where: scope,
        select: {
          id: true,
          targetUrl: true,
          anchor: true,
          liveStatus: true,
          ahrefsStatus: true,
          supplierId: true,
          projectId: true,
        },
      }),
    ]);

    const orderResults = orders.map((o) => {
      // Candidate placements: same supplier, and same project when the order
      // is scoped to one.
      const candidates = placements.filter(
        (p) =>
          p.supplierId === o.supplierId &&
          (o.projectId ? p.projectId === o.projectId : true)
      ) as PlacementInput[];

      const rec = reconcileOrder(
        o.orderLines.map((l) => ({
          id: l.id,
          targetUrl: l.targetUrl,
          anchor: l.anchor,
          expectedQty: l.expectedQty,
        })),
        candidates
      );

      return {
        orderId: o.id,
        supplier: o.supplier?.name ?? null,
        project: o.project?.name ?? null,
        orderDate: o.orderDate,
        externalRef: o.externalRef,
        lineCount: o.orderLines.length,
        ...rec,
      };
    });

    const sum = (sel: (r: (typeof orderResults)[number]) => number) =>
      orderResults.reduce((acc, r) => acc + sel(r), 0);

    return NextResponse.json({
      orders: orderResults,
      totals: {
        orders: orderResults.length,
        ordered: sum((r) => r.ordered),
        delivered: sum((r) => r.delivered),
        live: sum((r) => r.live),
        missing: sum((r) => r.missing),
        wrongAnchor: sum((r) => r.wrongAnchor),
        // Only orders that actually ordered links can be "fulfilled" —
        // traffic-only orders (0 lines) are not counted either way.
        fulfilledOrders: orderResults.filter(
          (r) => r.lineCount > 0 && r.fulfilled
        ).length,
      },
    });
  } catch (e) {
    const authErr = authErrorResponse(e);
    if (authErr) return authErr;
    console.error("Reconciliation error:", e);
    return NextResponse.json(
      { error: "Failed to build reconciliation" },
      { status: 500 }
    );
  }
}
