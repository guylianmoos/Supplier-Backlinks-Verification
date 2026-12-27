import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";

export async function GET() {
  try {
    const user = await requireAuth(await cookies());
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }
    const users = await prisma.user.findMany({
      select: { id: true, email: true, name: true, role: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ users });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 401 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(await cookies());
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }

    const { userId, role } = await req.json();
    if (!userId || !role || !["admin", "editor", "viewer"].includes(role)) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    // Prevent demoting the last remaining admin.
    if (role !== "admin") {
      const target = await prisma.user.findUnique({ where: { id: userId } });
      if (target?.role === "admin") {
        const adminCount = await prisma.user.count({
          where: { role: "admin" },
        });
        if (adminCount <= 1) {
          return NextResponse.json(
            { error: "Cannot demote the last admin" },
            { status: 400 }
          );
        }
      }
    }

    await prisma.user.update({
      where: { id: userId },
      data: { role },
    });

    await logAudit({
      userId: user.id,
      userEmail: user.email,
      action: "team.role",
      entity: "user",
      entityId: userId,
      details: { role },
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await requireAuth(await cookies());
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }

    const { userId } = await req.json();
    if (!userId || userId === user.id) {
      return NextResponse.json({ error: "Cannot remove yourself" }, { status: 400 });
    }

    // Prevent removing the last remaining admin.
    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (target?.role === "admin") {
      const adminCount = await prisma.user.count({ where: { role: "admin" } });
      if (adminCount <= 1) {
        return NextResponse.json(
          { error: "Cannot remove the last admin" },
          { status: 400 }
        );
      }
    }

    await prisma.user.delete({ where: { id: userId } });
    await logAudit({
      userId: user.id,
      userEmail: user.email,
      action: "team.remove",
      entity: "user",
      entityId: userId,
      details: { removedEmail: target?.email ?? null },
    });
    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
