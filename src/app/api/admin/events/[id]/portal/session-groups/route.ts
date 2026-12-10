import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { authorizeEventPortalApi } from "@/lib/server/admin-api";
import {
  HSCC_MIGRATION_HINT,
  isMissingHsccSchemaError,
  isValidUuid,
  mapSessionGroupRow,
  verifyEventExists,
  verifyEventSpeakerOwnership,
} from "@/lib/server/hscc-portal";

export const runtime = "nodejs";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GROUP_SELECT =
  "id, event_id, name, session_date, hall_name, time, chair_ids, sort_order, created_at, updated_at";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { id: eventId } = await context.params;
  if (!isValidUuid(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const auth = await authorizeEventPortalApi(request, eventId, "read");
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { data, error } = await auth.service
    .from("event_session_groups")
    .select(GROUP_SELECT)
    .eq("event_id", eventId)
    .order("session_date", { ascending: true })
    .order("sort_order", { ascending: true })
    .limit(500);

  if (error) {
    if (isMissingHsccSchemaError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: HSCC_MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const sessionGroups = ((data ?? []) as Record<string, unknown>[]).map(mapSessionGroupRow);
  return NextResponse.json({ ok: true, sessionGroups }, { headers: { "Cache-Control": "no-store" } });
}

type GroupBody = {
  id?: string;
  name?: string;
  sessionDate?: string;
  session_date?: string;
  hallName?: string;
  hall_name?: string;
  time?: string;
  chairIds?: string[];
  chair_ids?: string[];
  sortOrder?: number;
  sort_order?: number;
};

function parseChairIds(body: GroupBody | null): string[] | undefined {
  const raw = body?.chairIds ?? body?.chair_ids;
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((s) => s.trim()))];
}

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

  const body = (await request.json().catch(() => null)) as GroupBody | null;
  const name = body?.name?.trim().slice(0, 240) ?? "";
  const hallName = (body?.hallName ?? body?.hall_name ?? "").trim().slice(0, 140);
  const rawDate = (body?.sessionDate ?? body?.session_date ?? eventRow.event_date ?? "").trim();
  const sessionDate = ISO_DATE_RE.test(rawDate) ? rawDate : new Date().toISOString().slice(0, 10);

  if (!name) {
    return NextResponse.json({ ok: false, error: "Vui lòng nhập tên phiên." }, { status: 400 });
  }
  if (!hallName) {
    return NextResponse.json({ ok: false, error: "Vui lòng chọn hoặc nhập tên hội trường." }, { status: 400 });
  }

  const chairIds = parseChairIds(body) ?? [];
  if (chairIds.length > 0) {
    const check = await verifyEventSpeakerOwnership(auth.service, eventId, chairIds);
    if (!check.ok) {
      return NextResponse.json(
        { ok: false, error: "Danh sách chủ tọa có diễn giả không thuộc sự kiện này." },
        { status: 400 },
      );
    }
  }

  const sortOrderRaw = body?.sortOrder ?? body?.sort_order;
  const sortOrder = Number.isFinite(Number(sortOrderRaw)) ? Math.round(Number(sortOrderRaw)) : 0;

  const { data, error } = await auth.service
    .from("event_session_groups")
    .insert({
      event_id: eventId,
      name,
      session_date: sessionDate,
      hall_name: hallName,
      time: (body?.time ?? "").trim().slice(0, 80),
      chair_ids: chairIds,
      sort_order: sortOrder,
      updated_at: new Date().toISOString(),
    })
    .select(GROUP_SELECT)
    .single();

  if (error || !data) {
    if (isMissingHsccSchemaError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: HSCC_MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: error?.message || "Không thể tạo phiên." }, { status: 500 });
  }

  if (eventRow.slug) revalidatePath(`/e/${eventRow.slug}`);
  return NextResponse.json({ ok: true, sessionGroup: mapSessionGroupRow(data as Record<string, unknown>) });
}

export async function PATCH(request: Request, context: RouteContext) {
  const { id: eventId } = await context.params;
  if (!isValidUuid(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const auth = await authorizeEventPortalApi(request, eventId, "write_content");
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await request.json().catch(() => null)) as GroupBody | null;
  const groupId = body?.id?.trim();
  if (!isValidUuid(groupId)) {
    return NextResponse.json({ ok: false, error: "ID phiên không hợp lệ." }, { status: 400 });
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (body?.name !== undefined) {
    const name = body.name.trim().slice(0, 240);
    if (!name) return NextResponse.json({ ok: false, error: "Tên phiên không được để trống." }, { status: 400 });
    patch.name = name;
  }
  const hallRaw = body?.hallName ?? body?.hall_name;
  if (hallRaw !== undefined) {
    const hall = hallRaw.trim().slice(0, 140);
    if (!hall) return NextResponse.json({ ok: false, error: "Tên hội trường không được để trống." }, { status: 400 });
    patch.hall_name = hall;
  }
  const dateRaw = body?.sessionDate ?? body?.session_date;
  if (dateRaw !== undefined) {
    if (!ISO_DATE_RE.test(dateRaw.trim())) {
      return NextResponse.json({ ok: false, error: "Ngày phiên không hợp lệ (YYYY-MM-DD)." }, { status: 400 });
    }
    patch.session_date = dateRaw.trim();
  }
  if (body?.time !== undefined) {
    patch.time = body.time.trim().slice(0, 80);
  }
  const chairIds = parseChairIds(body);
  if (chairIds !== undefined) {
    if (chairIds.length > 0) {
      const check = await verifyEventSpeakerOwnership(auth.service, eventId, chairIds);
      if (!check.ok) {
        return NextResponse.json(
          { ok: false, error: "Danh sách chủ tọa có diễn giả không thuộc sự kiện này." },
          { status: 400 },
        );
      }
    }
    patch.chair_ids = chairIds;
  }
  const sortOrderRaw = body?.sortOrder ?? body?.sort_order;
  if (sortOrderRaw !== undefined && Number.isFinite(Number(sortOrderRaw))) {
    patch.sort_order = Math.round(Number(sortOrderRaw));
  }

  const { data, error } = await auth.service
    .from("event_session_groups")
    .update(patch)
    .eq("event_id", eventId)
    .eq("id", groupId)
    .select(GROUP_SELECT)
    .maybeSingle();

  if (error) {
    if (isMissingHsccSchemaError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: HSCC_MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy phiên trong sự kiện này." }, { status: 404 });
  }

  if (eventRow.slug) revalidatePath(`/e/${eventRow.slug}`);
  return NextResponse.json({ ok: true, sessionGroup: mapSessionGroupRow(data as Record<string, unknown>) });
}

export async function DELETE(request: Request, context: RouteContext) {
  const { id: eventId } = await context.params;
  if (!isValidUuid(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const auth = await authorizeEventPortalApi(request, eventId, "write_content");
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const groupId = new URL(request.url).searchParams.get("groupId")
    || new URL(request.url).searchParams.get("id");
  if (!isValidUuid(groupId)) {
    return NextResponse.json({ ok: false, error: "Thiếu hoặc sai ID phiên." }, { status: 400 });
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const { data: deleted, error } = await auth.service
    .from("event_session_groups")
    .delete()
    .eq("event_id", eventId)
    .eq("id", groupId)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!deleted) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy phiên trong sự kiện này." }, { status: 404 });
  }

  if (eventRow.slug) revalidatePath(`/e/${eventRow.slug}`);
  return NextResponse.json({ ok: true, id: groupId });
}
