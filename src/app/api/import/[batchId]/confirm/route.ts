import { NextRequest, NextResponse } from "next/server";
import { confirmImport } from "@/lib/import";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ batchId: string }> }
) {
  try {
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
    console.error("Confirm error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Confirm failed" },
      { status: 500 }
    );
  }
}
