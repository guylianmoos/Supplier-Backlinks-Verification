import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireRole, authErrorResponse } from "@/lib/auth";
import { runVerificationQueue } from "@/lib/verification/queue";
import type { CheckType } from "@/lib/verification/types";

// Track running state to prevent concurrent runs
let isRunning = false;
let currentProgress: Record<string, unknown> = {};

export async function POST(request: NextRequest) {
  try {
    await requireRole(await cookies(), "editor");
  } catch (error) {
    const authErr = authErrorResponse(error);
    if (authErr) return authErr;
    throw error;
  }

  if (isRunning) {
    return NextResponse.json(
      { error: "Verification is already running", progress: currentProgress },
      { status: 409 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const checkTypes = (body.checkTypes as CheckType[]) || ["live"];
    const placementIds = body.placementIds as string[] | undefined;
    const batchSize = body.batchSize as number | undefined;
    const supplierId = body.supplierId as string | undefined;
    const projectId = body.projectId as string | undefined;

    isRunning = true;
    currentProgress = {};

    const results = await runVerificationQueue({
      checkTypes,
      placementIds,
      batchSize: batchSize || 5,
      supplierId,
      projectId,
      onProgress: (progress) => {
        currentProgress[progress.checkType] = progress;
      },
    });

    isRunning = false;
    currentProgress = {};

    return NextResponse.json({ results });
  } catch (error) {
    isRunning = false;
    currentProgress = {};
    console.error("Verification run error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Verification failed" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    isRunning,
    progress: currentProgress,
  });
}
