import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { authorizeEventPortalApi } from "@/lib/server/admin-api";
import { sanitizeHsccImageUrl } from "@/lib/hscc";
import {
  ensureUniqueSpeakerSlug,
  HSCC_MIGRATION_HINT,
  isMissingHsccSchemaError,
  isValidUuid,
  mapSpeakerRow,
  verifyEventExists,
} from "@/lib/server/hscc-portal";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const SPEAKER_SELECT =
  "id, event_id, slug, name, title, hospital, avatar_url, bio, show_on_landing, sort_order, created_at, updated_at";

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
    .from("event_speakers")
    .select(SPEAKER_SELECT)
    .eq("event_id", eventId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true })
    .limit(500);

  if (error) {
    if (isMissingHsccSchemaError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: HSCC_MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const speakers = ((data ?? []) as Record<string, unknown>[]).map(mapSpeakerRow);
  return NextResponse.json({ ok: true, speakers }, { headers: { "Cache-Control": "no-store" } });
}

type SpeakerBody = {
  id?: string;
  name?: string;
  title?: string;
  hospital?: string;
  avatarUrl?: string;
  avatar_url?: string;
  bio?: string;
  showOnLanding?: boolean;
  show_on_landing?: boolean;
  sortOrder?: number;
  sort_order?: number;
  slug?: string;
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

  const body = (await request.json().catch(() => null)) as SpeakerBody | null;
  const name = body?.name?.trim().slice(0, 180) ?? "";
  if (!name) {
    return NextResponse.json({ ok: false, error: "Vui lòng nhập họ tên diễn giả." }, { status: 400 });
  }

  const slug = await ensureUniqueSpeakerSlug(auth.service, eventId, body?.slug?.trim() || name);
  const avatarUrl = sanitizeHsccImageUrl(body?.avatarUrl ?? body?.avatar_url, "");
  const showOnLanding =
    typeof body?.showOnLanding === "boolean"
      ? body.showOnLanding
      : typeof body?.show_on_landing === "boolean"
        ? body.show_on_landing
        : true;
  const sortOrderRaw = body?.sortOrder ?? body?.sort_order;
  const sortOrder = Number.isFinite(Number(sortOrderRaw)) ? Math.round(Number(sortOrderRaw)) : 0;

  const { data, error } = await auth.service
    .from("event_speakers")
    .insert({
      event_id: eventId,
      slug,
      name,
      title: (body?.title ?? "").trim().slice(0, 220),
      hospital: (body?.hospital ?? "").trim().slice(0, 220),
      avatar_url: avatarUrl,
      bio: (body?.bio ?? "").trim().slice(0, 2000),
      show_on_landing: showOnLanding,
      sort_order: sortOrder,
      updated_at: new Date().toISOString(),
    })
    .select(SPEAKER_SELECT)
    .single();

  if (error || !data) {
    if (isMissingHsccSchemaError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: HSCC_MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json(
      { ok: false, error: error?.message || "Không thể thêm diễn giả." },
      { status: error?.code === "23505" ? 409 : 500 },
    );
  }

  if (eventRow.slug) revalidatePath(`/e/${eventRow.slug}`);
  return NextResponse.json({ ok: true, speaker: mapSpeakerRow(data as Record<string, unknown>) });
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

  const body = (await request.json().catch(() => null)) as SpeakerBody | null;
  const speakerId = body?.id?.trim();
  if (!isValidUuid(speakerId)) {
    return NextResponse.json({ ok: false, error: "ID diễn giả không hợp lệ." }, { status: 400 });
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (body?.name !== undefined) {
    const name = body.name.trim().slice(0, 180);
    if (!name) {
      return NextResponse.json({ ok: false, error: "Họ tên diễn giả không được để trống." }, { status: 400 });
    }
    patch.name = name;
  }
  if (body?.title !== undefined) patch.title = body.title.trim().slice(0, 220);
  if (body?.hospital !== undefined) patch.hospital = body.hospital.trim().slice(0, 220);
  if (body?.bio !== undefined) patch.bio = body.bio.trim().slice(0, 2000);
  if (body?.avatarUrl !== undefined || body?.avatar_url !== undefined) {
    patch.avatar_url = sanitizeHsccImageUrl(body.avatarUrl ?? body.avatar_url, "");
  }
  if (typeof body?.showOnLanding === "boolean") {
    patch.show_on_landing = body.showOnLanding;
  } else if (typeof body?.show_on_landing === "boolean") {
    patch.show_on_landing = body.show_on_landing;
  }
  const sortOrderRaw = body?.sortOrder ?? body?.sort_order;
  if (sortOrderRaw !== undefined && Number.isFinite(Number(sortOrderRaw))) {
    patch.sort_order = Math.round(Number(sortOrderRaw));
  }
  if (body?.slug !== undefined && body.slug.trim()) {
    patch.slug = await ensureUniqueSpeakerSlug(auth.service, eventId, body.slug.trim(), speakerId);
  }

  const { data, error } = await auth.service
    .from("event_speakers")
    .update(patch)
    .eq("event_id", eventId)
    .eq("id", speakerId)
    .select(SPEAKER_SELECT)
    .maybeSingle();

  if (error) {
    if (isMissingHsccSchemaError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: HSCC_MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: error.code === "23505" ? 409 : 500 },
    );
  }
  if (!data) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy diễn giả trong sự kiện này." }, { status: 404 });
  }

  if (eventRow.slug) revalidatePath(`/e/${eventRow.slug}`);
  return NextResponse.json({ ok: true, speaker: mapSpeakerRow(data as Record<string, unknown>) });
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

  const speakerId = new URL(request.url).searchParams.get("speakerId")
    || new URL(request.url).searchParams.get("id");
  if (!isValidUuid(speakerId)) {
    return NextResponse.json({ ok: false, error: "Thiếu hoặc sai ID diễn giả." }, { status: 400 });
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  // Check if speaker is assigned to any talks (explicit 409 before delete + DB FK restrict safeguard)
  const { count: assignedCount } = await auth.service
    .from("event_sessions")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId)
    .eq("speaker_id", speakerId);

  if ((assignedCount ?? 0) > 0) {
    return NextResponse.json(
      {
        ok: false,
        code: "SPEAKER_IN_USE",
        error: `Diễn giả đang được gán vào ${assignedCount} bài báo cáo trong lịch trình. Hãy gỡ khỏi lịch trình trước khi xóa.`,
      },
      { status: 409 },
    );
  }

  const { data: deleted, error } = await auth.service
    .from("event_speakers")
    .delete()
    .eq("event_id", eventId)
    .eq("id", speakerId)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23503") {
      return NextResponse.json(
        {
          ok: false,
          code: "SPEAKER_IN_USE",
          error: "Diễn giả đang được gán vào bài báo cáo. Hãy gỡ khỏi lịch trình trước khi xóa.",
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!deleted) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy diễn giả trong sự kiện này." }, { status: 404 });
  }

  // Cleanly remove speakerId from any session_groups.chair_ids within this event
  const { data: groups } = await auth.service
    .from("event_session_groups")
    .select("id, chair_ids")
    .eq("event_id", eventId);

  for (const group of (groups ?? []) as Array<{ id: string; chair_ids: unknown }>) {
    if (!Array.isArray(group.chair_ids) || !group.chair_ids.includes(speakerId)) continue;
    const nextChairs = group.chair_ids.filter((cid) => cid !== speakerId);
    await auth.service
      .from("event_session_groups")
      .update({ chair_ids: nextChairs, updated_at: new Date().toISOString() })
      .eq("event_id", eventId)
      .eq("id", group.id);
  }

  if (eventRow.slug) revalidatePath(`/e/${eventRow.slug}`);
  return NextResponse.json({ ok: true, id: speakerId });
}
