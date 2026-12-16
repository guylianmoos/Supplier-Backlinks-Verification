import { NextRequest, NextResponse } from "next/server";
import { runSinglePlacementCheck } from "@/lib/verification/queue";
import type { CheckType } from "@/lib/verification/types";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const checkType = (body.checkType as CheckType) || "live";

    const result = await runSinglePlacementCheck(id, checkType);

    return NextResponse.json({ checkType, result });
  } catch (error) {
    console.error("Single verify error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Verification failed" },
      { status: 500 }
    );
  }
}
