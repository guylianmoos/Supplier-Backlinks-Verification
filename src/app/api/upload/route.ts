import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireRole, authErrorResponse } from "@/lib/auth";
import { processUpload } from "@/lib/import";

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(await cookies(), "editor");
    const formData = await request.formData();
    const files = formData.getAll("files") as File[];
    const supplierId = formData.get("supplierId") as string | null;

    if (!files || files.length === 0) {
      return NextResponse.json({ error: "No files uploaded" }, { status: 400 });
    }

    const results = [];
    for (const file of files) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const preview = await processUpload(
        buffer,
        file.name,
        supplierId || undefined,
        user?.id
      );
      results.push(preview);
    }

    return NextResponse.json({ previews: results });
  } catch (error) {
    const authErr = authErrorResponse(error);
    if (authErr) return authErr;
    console.error("Upload error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload failed" },
      { status: 500 }
    );
  }
}
