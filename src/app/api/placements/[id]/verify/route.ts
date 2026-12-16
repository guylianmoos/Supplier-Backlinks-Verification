import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireRole, authErrorResponse } from "@/lib/auth";
import { runSinglePlacementCheck } from "@/lib/verification/queue";
import type { CheckType } from "@/lib/verification/types";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRole(await cookies(), "editor");
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const checkType = (body.checkType as CheckType) || "live";

    const result = await runSinglePlacementCheck(id, checkType);

    return NextResponse.json({ checkType, result });
  } catch (error) {
    const authErr = authErrorResponse(error);
    if (authErr) return authErr;
    console.error("Single verify error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Verification failed" },
      { status: 500 }
    );
  }
}
