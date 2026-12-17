import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { sanitizeHsccUrl } from "@/lib/hscc";
import { authorizeEventPortalApi } from "@/lib/server/admin-api";
import {
  ensureUniqueSpeakerSlug,
  HSCC_MIGRATION_HINT,
  isMissingHsccSchemaError,
  isValidUuid,
  mapSessionGroupRow,
  mapSessionRow,
  mapSpeakerRow,
  verifyEventExists,
  verifyEventGroupOwnership,
  verifyEventSpeakerOwnership,
} from "@/lib/server/hscc-portal";

export const runtime = "nodejs";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SESSION_SELECT =
  "id, event_id, title, time, session_date, hall_name, speaker_id, group_id, poster_session, report_pdf_url, report_pdf_label, sort_order, created_at, updated_at";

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
    .from("event_sessions")
    .select(SESSION_SELECT)
    .eq("event_id", eventId)
    .order("session_date", { ascending: true })
    .order("sort_order", { ascending: true })
    .limit(1000);

  if (error) {
    if (isMissingHsccSchemaError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: HSCC_MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const sessions = ((data ?? []) as Record<string, unknown>[]).map(mapSessionRow);
  return NextResponse.json({ ok: true, sessions }, { headers: { "Cache-Control": "no-store" } });
}

type SessionBody = {
  id?: string;
  title?: string;
  time?: string;
  sessionDate?: string;
  session_date?: string;
  hallName?: string;
  hall_name?: string;
  speakerId?: string | null;
  speaker_id?: string | null;
  newSpeakerName?: string | null;
  newSpeakerTitle?: string | null;
  groupId?: string | null;
  group_id?: string | null;
  newGroupName?: string | null;
  posterSession?: 1 | 2 | null;
  poster_session?: 1 | 2 | null;
  reportPdfUrl?: string | null;
  report_pdf_url?: string | null;
  reportPdfLabel?: string | null;
  report_pdf_label?: string | null;
  sortOrder?: number;
  sort_order?: number;
};

function sanitizeReportPdfUrl(raw: unknown): string {
  const safe = sanitizeHsccUrl(raw);
  if (!safe || safe.startsWith("#") || /^(?:mailto:|tel:)/i.test(safe)) return "";
  return safe;
}

function sanitizeReportPdfLabel(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, 80) : "";
}

function parsePosterSession(raw: unknown): 1 | 2 | null {
  if (raw === 1 || raw === "1") return 1;
  if (raw === 2 || raw === "2") return 2;
  return null;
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

  const body = (await request.json().catch(() => null)) as SessionBody | null;
  const title = body?.title?.trim().slice(0, 400) ?? "";
  const hallName = (body?.hallName ?? body?.hall_name ?? "").trim().slice(0, 140);
  const rawDate = (body?.sessionDate ?? body?.session_date ?? eventRow.event_date ?? "").trim();
  const sessionDate = ISO_DATE_RE.test(rawDate) ? rawDate : new Date().toISOString().slice(0, 10);

  if (!title) {
    return NextResponse.json({ ok: false, error: "Vui lòng nhập tiêu đề báo cáo / hoạt động." }, { status: 400 });
  }
  if (!hallName) {
    return NextResponse.json({ ok: false, error: "Vui lòng chọn hoặc nhập hội trường." }, { status: 400 });
  }

  let speakerId = (body?.speakerId ?? body?.speaker_id ?? null)?.trim() || null;
  let createdSpeaker = null;
  const newSpeakerName = body?.newSpeakerName?.trim().slice(0, 180) ?? "";

  if (!speakerId && newSpeakerName) {
    const slug = await ensureUniqueSpeakerSlug(auth.service, eventId, newSpeakerName);
    const { data: sp, error: spErr } = await auth.service
      .from("event_speakers")
      .insert({
        event_id: eventId,
        slug,
        name: newSpeakerName,
        title: (body?.newSpeakerTitle ?? "").trim().slice(0, 220),
        hospital: "",
        avatar_url: "",
        bio: "",
        show_on_landing: false,
        sort_order: 0,
        updated_at: new Date().toISOString(),
      })
      .select("id, event_id, slug, name, title, hospital, avatar_url, bio, show_on_landing, sort_order, created_at, updated_at")
      .single();
    if (spErr || !sp) {
      return NextResponse.json(
        { ok: false, error: spErr?.message || "Không thể tự tạo diễn giả mới." },
        { status: 500 },
      );
    }
    speakerId = String(sp.id);
    createdSpeaker = mapSpeakerRow(sp as Record<string, unknown>);
  } else if (speakerId) {
    const check = await verifyEventSpeakerOwnership(auth.service, eventId, [speakerId]);
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: "Diễn giả đã chọn không thuộc sự kiện này." }, { status: 400 });
    }
  }

  let groupId = (body?.groupId ?? body?.group_id ?? null)?.trim() || null;
  let createdGroup = null;
  const newGroupName = body?.newGroupName?.trim().slice(0, 240) ?? "";

  if (!groupId && newGroupName) {
    const { data: grp, error: grpErr } = await auth.service
      .from("event_session_groups")
      .insert({
        event_id: eventId,
        name: newGroupName,
        session_date: sessionDate,
        hall_name: hallName,
        time: (body?.time ?? "").trim().slice(0, 80),
        chair_ids: [],
        sort_order: 0,
        updated_at: new Date().toISOString(),
      })
      .select("id, event_id, name, session_date, hall_name, time, chair_ids, sort_order, created_at, updated_at")
      .single();
    if (grpErr || !grp) {
      return NextResponse.json(
        { ok: false, error: grpErr?.message || "Không thể tự tạo phiên mới." },
        { status: 500 },
      );
    }
    groupId = String(grp.id);
    createdGroup = mapSessionGroupRow(grp as Record<string, unknown>);
  } else if (groupId) {
    const ok = await verifyEventGroupOwnership(auth.service, eventId, groupId);
    if (!ok) {
      return NextResponse.json({ ok: false, error: "Phiên đã chọn không thuộc sự kiện này." }, { status: 400 });
    }
  }

  const posterSession = parsePosterSession(body?.posterSession ?? body?.poster_session);
  const reportPdfUrl = sanitizeReportPdfUrl(body?.reportPdfUrl ?? body?.report_pdf_url);
  const reportPdfLabel = sanitizeReportPdfLabel(body?.reportPdfLabel ?? body?.report_pdf_label);
  const sortOrderRaw = body?.sortOrder ?? body?.sort_order;
  const sortOrder = Number.isFinite(Number(sortOrderRaw)) ? Math.round(Number(sortOrderRaw)) : 0;

  const { data, error } = await auth.service
    .from("event_sessions")
    .insert({
      event_id: eventId,
      title,
      time: (body?.time ?? "").trim().slice(0, 80),
      session_date: sessionDate,
      hall_name: hallName,
      speaker_id: speakerId,
      group_id: groupId,
      poster_session: posterSession,
      report_pdf_url: reportPdfUrl,
      report_pdf_label: reportPdfLabel,
      sort_order: sortOrder,
      updated_at: new Date().toISOString(),
    })
    .select(SESSION_SELECT)
    .single();

  if (error || !data) {
    if (isMissingHsccSchemaError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: HSCC_MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: error?.message || "Không thể thêm mục lịch trình." }, { status: 500 });
  }

  if (eventRow.slug) revalidatePath(`/e/${eventRow.slug}`);
  return NextResponse.json({
    ok: true,
    session: mapSessionRow(data as Record<string, unknown>),
    ...(createdSpeaker ? { createdSpeaker } : {}),
    ...(createdGroup ? { createdGroup } : {}),
  });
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

  const body = (await request.json().catch(() => null)) as SessionBody | null;
  const sessionId = body?.id?.trim();
  if (!isValidUuid(sessionId)) {
    return NextResponse.json({ ok: false, error: "ID lịch trình không hợp lệ." }, { status: 400 });
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (body?.title !== undefined) {
    const title = body.title.trim().slice(0, 400);
    if (!title) return NextResponse.json({ ok: false, error: "Tiêu đề không được để trống." }, { status: 400 });
    patch.title = title;
  }
  if (body?.time !== undefined) {
    patch.time = body.time.trim().slice(0, 80);
  }
  const dateRaw = body?.sessionDate ?? body?.session_date;
  if (dateRaw !== undefined) {
    if (!ISO_DATE_RE.test(dateRaw.trim())) {
      return NextResponse.json({ ok: false, error: "Ngày không hợp lệ (YYYY-MM-DD)." }, { status: 400 });
    }
    patch.session_date = dateRaw.trim();
  }
  const hallRaw = body?.hallName ?? body?.hall_name;
  if (hallRaw !== undefined) {
    const hall = hallRaw.trim().slice(0, 140);
    if (!hall) return NextResponse.json({ ok: false, error: "Hội trường không được để trống." }, { status: 400 });
    patch.hall_name = hall;
  }

  let createdSpeaker = null;
  const newSpeakerName = body?.newSpeakerName?.trim().slice(0, 180) ?? "";
  const speakerProvided = body?.speakerId !== undefined || body?.speaker_id !== undefined;
  const rawSpeakerId = (body?.speakerId ?? body?.speaker_id ?? null)?.trim() || null;

  if (!rawSpeakerId && newSpeakerName) {
    const slug = await ensureUniqueSpeakerSlug(auth.service, eventId, newSpeakerName);
    const { data: sp, error: spErr } = await auth.service
      .from("event_speakers")
      .insert({
        event_id: eventId,
        slug,
        name: newSpeakerName,
        title: (body?.newSpeakerTitle ?? "").trim().slice(0, 220),
        hospital: "",
        avatar_url: "",
        bio: "",
        show_on_landing: false,
        sort_order: 0,
        updated_at: new Date().toISOString(),
      })
      .select("id, event_id, slug, name, title, hospital, avatar_url, bio, show_on_landing, sort_order, created_at, updated_at")
      .single();
    if (spErr || !sp) {
      return NextResponse.json({ ok: false, error: spErr?.message || "Không thể tạo diễn giả mới." }, { status: 500 });
    }
    patch.speaker_id = String(sp.id);
    createdSpeaker = mapSpeakerRow(sp as Record<string, unknown>);
  } else if (speakerProvided) {
    if (rawSpeakerId) {
      const check = await verifyEventSpeakerOwnership(auth.service, eventId, [rawSpeakerId]);
      if (!check.ok) {
        return NextResponse.json({ ok: false, error: "Diễn giả đã chọn không thuộc sự kiện này." }, { status: 400 });
      }
      patch.speaker_id = rawSpeakerId;
    } else {
      patch.speaker_id = null;
    }
  }

  let createdGroup = null;
  const newGroupName = body?.newGroupName?.trim().slice(0, 240) ?? "";
  const groupProvided = body?.groupId !== undefined || body?.group_id !== undefined;
  const rawGroupId = (body?.groupId ?? body?.group_id ?? null)?.trim() || null;

  if (!rawGroupId && newGroupName) {
    const fallbackDate = (patch.session_date as string | undefined) || eventRow.event_date || new Date().toISOString().slice(0, 10);
    const fallbackHall = (patch.hall_name as string | undefined) || "Hội trường 1";
    const { data: grp, error: grpErr } = await auth.service
      .from("event_session_groups")
      .insert({
        event_id: eventId,
        name: newGroupName,
        session_date: fallbackDate,
        hall_name: fallbackHall,
        time: (body?.time ?? "").trim().slice(0, 80),
        chair_ids: [],
        sort_order: 0,
        updated_at: new Date().toISOString(),
      })
      .select("id, event_id, name, session_date, hall_name, time, chair_ids, sort_order, created_at, updated_at")
      .single();
    if (grpErr || !grp) {
      return NextResponse.json({ ok: false, error: grpErr?.message || "Không thể tạo phiên mới." }, { status: 500 });
    }
    patch.group_id = String(grp.id);
    createdGroup = mapSessionGroupRow(grp as Record<string, unknown>);
  } else if (groupProvided) {
    if (rawGroupId) {
      const ok = await verifyEventGroupOwnership(auth.service, eventId, rawGroupId);
      if (!ok) {
        return NextResponse.json({ ok: false, error: "Phiên đã chọn không thuộc sự kiện này." }, { status: 400 });
      }
      patch.group_id = rawGroupId;
    } else {
      patch.group_id = null;
    }
  }

  if (body?.posterSession !== undefined || body?.poster_session !== undefined) {
    patch.poster_session = parsePosterSession(body.posterSession ?? body.poster_session);
  }
  if (body?.reportPdfUrl !== undefined || body?.report_pdf_url !== undefined) {
    patch.report_pdf_url = sanitizeReportPdfUrl(body.reportPdfUrl ?? body.report_pdf_url);
  }
  if (body?.reportPdfLabel !== undefined || body?.report_pdf_label !== undefined) {
    patch.report_pdf_label = sanitizeReportPdfLabel(body.reportPdfLabel ?? body.report_pdf_label);
  }
  const sortOrderRaw = body?.sortOrder ?? body?.sort_order;
  if (sortOrderRaw !== undefined && Number.isFinite(Number(sortOrderRaw))) {
    patch.sort_order = Math.round(Number(sortOrderRaw));
  }

  const { data, error } = await auth.service
    .from("event_sessions")
    .update(patch)
    .eq("event_id", eventId)
    .eq("id", sessionId)
    .select(SESSION_SELECT)
    .maybeSingle();

  if (error) {
    if (isMissingHsccSchemaError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: HSCC_MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy mục lịch trình trong sự kiện này." }, { status: 404 });
  }

  if (eventRow.slug) revalidatePath(`/e/${eventRow.slug}`);
  return NextResponse.json({
    ok: true,
    session: mapSessionRow(data as Record<string, unknown>),
    ...(createdSpeaker ? { createdSpeaker } : {}),
    ...(createdGroup ? { createdGroup } : {}),
  });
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

  const sessionId = new URL(request.url).searchParams.get("sessionId")
    || new URL(request.url).searchParams.get("id");
  if (!isValidUuid(sessionId)) {
    return NextResponse.json({ ok: false, error: "Thiếu hoặc sai ID lịch trình." }, { status: 400 });
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const { data: deleted, error } = await auth.service
    .from("event_sessions")
    .delete()
    .eq("event_id", eventId)
    .eq("id", sessionId)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!deleted) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy mục lịch trình trong sự kiện này." }, { status: 404 });
  }

  if (eventRow.slug) revalidatePath(`/e/${eventRow.slug}`);
  return NextResponse.json({ ok: true, id: sessionId });
}
