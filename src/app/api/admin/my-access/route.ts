import { NextResponse } from "next/server";
import { loadAuthenticatedUserAccess } from "@/lib/server/admin-api";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = await loadAuthenticatedUserAccess(request);
  if ("error" in access) {
    return NextResponse.json({ ok: false, error: access.error }, { status: access.status });
  }

  return NextResponse.json(
    {
      ok: true,
      email: access.email,
      globalRole: access.globalRole,
      isGlobalAdmin: access.isGlobalAdmin,
      isOwner: access.isOwner,
      canManageForms: access.canManageForms,
      canAccessPrizeDraw: access.canAccessPrizeDraw,
      setupRequired: access.setupRequired,
      eventAssignments: access.eventAssignments,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
