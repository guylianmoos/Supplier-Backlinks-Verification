import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireRole, authErrorResponse } from "@/lib/auth";
import { confirmImport } from "@/lib/import";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ batchId: string }> }
) {
  try {
    await requireRole(await cookies(), "editor");
    const { batchId } = await params;
    const body = await request.json();
    const { supplierId, projectId } = body;

    if (!supplierId) {
      return NextResponse.json(
        { error: "supplierId is required" },
        { status: 400 }
      );
    }

    const result = await confirmImport(batchId, supplierId, projectId);
    return NextResponse.json(result);
  } catch (error) {
    const authErr = authErrorResponse(error);
    if (authErr) return authErr;
    if (error instanceof Error) {
      if (error.message === "Import batch not found") {
        return NextResponse.json({ error: error.message }, { status: 404 });
      }
      if (error.message === "Batch already confirmed") {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
    }
    console.error("Confirm error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Confirm failed" },
      { status: 500 }
    );
  }
}
