import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireRole, authErrorResponse } from "@/lib/auth";
import { processUpload } from "@/lib/import";
import {
  parseGoogleSheetUrl,
  googleSheetCsvUrl,
} from "@/lib/import/readers/gsheet";

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(await cookies(), "editor");
    const formData = await request.formData();
    const files = formData.getAll("files") as File[];
    const supplierId = formData.get("supplierId") as string | null;
    const googleSheetUrl = (formData.get("googleSheetUrl") as string | null)?.trim();

    if ((!files || files.length === 0) && !googleSheetUrl) {
      return NextResponse.json(
        { error: "No files or Google Sheets link provided" },
        { status: 400 }
      );
    }

    const results = [];

    // Google Sheets link → fetch the sheet as CSV, then run the normal pipeline.
    // The URL is validated to the docs.google.com host, so the fetch can't be
    // pointed at an arbitrary origin.
    if (googleSheetUrl) {
      const ref = parseGoogleSheetUrl(googleSheetUrl);
      if (!ref) {
        return NextResponse.json(
          { error: "That doesn't look like a Google Sheets link." },
          { status: 400 }
        );
      }
      let resp: Response;
      try {
        resp = await fetch(googleSheetCsvUrl(ref), { redirect: "follow" });
      } catch {
        return NextResponse.json(
          { error: "Could not reach Google Sheets." },
          { status: 502 }
        );
      }
      const contentType = resp.headers.get("content-type") || "";
      if (!resp.ok || contentType.includes("text/html")) {
        return NextResponse.json(
          {
            error:
              "Could not read the sheet. Share it as 'Anyone with the link' (Viewer) and try again.",
          },
          { status: 400 }
        );
      }
      const buffer = Buffer.from(await resp.arrayBuffer());
      results.push(
        await processUpload(
          buffer,
          `google-sheet-${ref.id}.csv`,
          supplierId || undefined,
          user?.id
        )
      );
    }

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
