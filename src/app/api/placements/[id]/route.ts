import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAuth, authErrorResponse } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth(await cookies());
    const { id } = await params;

    const placement = await prisma.placement.findUnique({
      where: { id },
      include: {
        supplier: { select: { name: true } },
        project: { select: { name: true } },
        verifications: {
          orderBy: { checkedAt: "desc" },
          take: 30,
        },
      },
    });

    if (!placement) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json({ placement });
  } catch (error) {
    const authErr = authErrorResponse(error);
    if (authErr) return authErr;
    console.error("Placement detail error:", error);
    return NextResponse.json(
      { error: "Failed to fetch placement" },
      { status: 500 }
    );
  }
}
