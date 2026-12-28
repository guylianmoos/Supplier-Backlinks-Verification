import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireRole, authErrorResponse } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { projectDeletionBlockReason } from "@/lib/projects";
import { prisma } from "@/lib/db";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(await cookies(), "editor");
    const { id } = await params;
    const body = await request.json();
    const { name, domain, market } = body;

    // Only allow editing the three user-facing fields. A field that is sent
    // must be non-empty for name/domain (market may be cleared to null).
    const data: { name?: string; domain?: string; market?: string | null } = {};
    if (name !== undefined) {
      if (!name) {
        return NextResponse.json(
          { error: "name cannot be empty" },
          { status: 400 }
        );
      }
      data.name = name;
    }
    if (domain !== undefined) {
      if (!domain) {
        return NextResponse.json(
          { error: "domain cannot be empty" },
          { status: 400 }
        );
      }
      data.domain = domain;
    }
    if (market !== undefined) {
      data.market = market || null;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json(
        { error: "no editable fields provided" },
        { status: 400 }
      );
    }

    const existing = await prisma.project.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const project = await prisma.project.update({ where: { id }, data });

    await logAudit({
      userId: user.id,
      userEmail: user.email,
      action: "project.update",
      entity: "project",
      entityId: id,
      details: data,
    });

    return NextResponse.json(project);
  } catch (error) {
    const authErr = authErrorResponse(error);
    if (authErr) return authErr;
    console.error("Project update error:", error);
    return NextResponse.json(
      { error: "Failed to update project" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(await cookies(), "editor");
    const { id } = await params;

    const { exists, reason } = await projectDeletionBlockReason(id);
    if (!exists) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (reason) {
      // Linked placements/orders — refuse so the assignment isn't silently lost.
      return NextResponse.json({ error: reason }, { status: 409 });
    }

    const deleted = await prisma.project.delete({ where: { id } });

    await logAudit({
      userId: user.id,
      userEmail: user.email,
      action: "project.delete",
      entity: "project",
      entityId: id,
      details: { name: deleted.name, domain: deleted.domain },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const authErr = authErrorResponse(error);
    if (authErr) return authErr;
    console.error("Project delete error:", error);
    return NextResponse.json(
      { error: "Failed to delete project" },
      { status: 500 }
    );
  }
}
