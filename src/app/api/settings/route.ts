import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAuth } from "@/lib/auth";
import { getAllSettings, setSetting } from "@/lib/settings";
import { logAudit } from "@/lib/audit";

export async function GET() {
  try {
    await requireAuth(await cookies());
    const settings = await getAllSettings();
    return NextResponse.json(settings);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 401 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireAuth(await cookies());
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }

    const body = await request.json();
    for (const [key, value] of Object.entries(body)) {
      await setSetting(key, String(value));
    }

    await logAudit({
      userId: user.id,
      userEmail: user.email,
      action: "settings.update",
      entity: "setting",
      details: body,
    });

    const settings = await getAllSettings();
    return NextResponse.json(settings);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
