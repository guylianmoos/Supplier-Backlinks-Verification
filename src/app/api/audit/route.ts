import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAuth, authErrorResponse } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const pageSize = Math.min(
    Math.max(parseInt(searchParams.get("pageSize") || "50", 10) || 50, 1),
    200
  );
  const page = Math.max(parseInt(searchParams.get("page") || "1", 10) || 1, 1);
  const action = searchParams.get("action")?.trim() || undefined;
  const entity = searchParams.get("entity")?.trim() || undefined;

  try {
    const user = await requireAuth(await cookies());
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }

    const where: Prisma.AuditLogWhereInput = {};
    if (action) where.action = action;
    if (entity) where.entity = entity;

    const [entries, total, actionGroups, entityGroups] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.auditLog.count({ where }),
      // Distinct values across the WHOLE log (not the filtered/paged slice) so
      // the filter dropdowns stay stable regardless of the current selection.
      prisma.auditLog.groupBy({ by: ["action"], orderBy: { action: "asc" } }),
      prisma.auditLog.groupBy({ by: ["entity"], orderBy: { entity: "asc" } }),
    ]);

    return NextResponse.json({
      entries,
      total,
      page,
      pageSize,
      actions: actionGroups.map((g) => g.action),
      entities: entityGroups.map((g) => g.entity),
    });
  } catch (e) {
    // Map auth failures to 401/403; anything else is a server error (don't
    // echo the raw message to the client — log it server-side instead).
    const authErr = authErrorResponse(e);
    if (authErr) return authErr;
    console.error("Audit fetch error:", e);
    return NextResponse.json(
      { error: "Failed to fetch audit log" },
      { status: 500 }
    );
  }
}
