import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireRole, authErrorResponse } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ batchId: string }> }
) {
  try {
    const { batchId } = await params;
    const batch = await prisma.importBatch.findUnique({
      where: { id: batchId },
      include: {
        sourceRows: {
          orderBy: { rowNumber: "asc" },
        },
        exceptions: true,
        supplier: true,
      },
    });

    if (!batch) {
      return NextResponse.json(
        { error: "Batch not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(batch);
  } catch (error) {
    console.error("Batch fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch batch" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ batchId: string }> }
) {
  try {
    await requireRole(await cookies(), "editor");
    const { batchId } = await params;
    await prisma.importBatch.update({
      where: { id: batchId },
      data: { status: "cancelled" },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const authErr = authErrorResponse(error);
    if (authErr) return authErr;
    console.error("Cancel error:", error);
    return NextResponse.json(
      { error: "Failed to cancel import" },
      { status: 500 }
    );
  }
}
