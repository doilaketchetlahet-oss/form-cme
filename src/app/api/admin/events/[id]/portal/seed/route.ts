import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { authorizeEventPortalApi } from "@/lib/server/admin-api";
import {
  HSCC_MIGRATION_HINT,
  isValidUuid,
  seedHsccSampleForEvent,
  verifyEventExists,
} from "@/lib/server/hscc-portal";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const { id: eventId } = await context.params;
  if (!isValidUuid(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const auth = await authorizeEventPortalApi(request, eventId, "write_content");
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as { force?: boolean } | null;
  const result = await seedHsccSampleForEvent(auth.service, eventRow, {
    force: Boolean(body?.force),
  });

  if (!result.ok) {
    const isMigration = result.error === HSCC_MIGRATION_HINT;
    return NextResponse.json(
      { ok: false, error: result.error || "Không thể nạp dữ liệu mẫu.", ...(isMigration ? { migrationRequired: true } : {}) },
      { status: isMigration ? 503 : 500 },
    );
  }

  if (eventRow.slug) {
    revalidatePath(`/e/${eventRow.slug}`);
  }

  return NextResponse.json({
    ok: true,
    seeded: result.seeded,
    speakersCount: result.speakersCount,
    groupsCount: result.groupsCount,
    sessionsCount: result.sessionsCount,
  });
}
