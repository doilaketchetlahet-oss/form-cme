import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { arrivalSummary, normalizeSessionConfig } from "@/lib/checkin-sessions";
import { attendanceQuestionPriority, formatAttendanceAnswer, type DisplayQuestion } from "@/lib/attendance-display";
import { isAttendeeNameQuestion, slugifyEmailField } from "@/lib/email-template";
import {
  buildDefaultHsccConfig,
  buildHsccSampleSeed,
  isEmptyHsccConfig,
  sanitizeHsccConfig,
  slugifySpeakerName,
  type HsccPortalAdminPayload,
  type HsccPortalEventMeta,
  type HsccPortalPermissions,
  type HsccPortalSummary,
  type HsccPublicPayload,
  type HsccRecentRegistration,
  type HsccSeedInput,
  type HsccSession,
  type HsccSessionGroup,
  type HsccSiteConfig,
  type HsccSpeaker,
  type PortalMode,
} from "@/lib/hscc";
import { isValidSlug } from "@/lib/landing/slug";
import {
  createEventPreviewToken,
  createStrictEventServiceClient,
  ensureUniqueEventSlug,
  loadAdminEventSurveysSummary,
  loadPublicSurveyBundle,
  verifyEventPreviewToken,
} from "@/lib/server/event-landing";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import type { CheckinTheme } from "@/lib/surveys";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_SIZE = 500;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

export const HSCC_MIGRATION_HINT =
  "Database chưa cập nhật schema HSCC Portal. Hãy chạy supabase/hscc-portal.sql hoặc node scripts/setup-hscc-portal.cjs.";

export function isMissingHsccSchemaError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  const isMissingObject =
    error.code === "42P01"
    || error.code === "PGRST205"
    || error.code === "PGRST204"
    || error.code === "42703"
    || msg.includes("does not exist")
    || msg.includes("could not find")
    || msg.includes("schema cache")
    || msg.includes("column");

  if (!isMissingObject) return false;
  return (
    msg.includes("portal_mode")
    || msg.includes("hscc_config")
    || msg.includes("hscc_published_config")
    || msg.includes("event_speakers")
    || msg.includes("event_session_groups")
    || msg.includes("event_sessions")
    || msg.includes("report_pdf_url")
    || msg.includes("report_pdf_label")
  );
}

/** Explicit column allowlist for public HSCC event reads (excludes owner_email, sender fields, form_ids). */
const PUBLIC_HSCC_EVENT_SELECT = [
  "id",
  "name",
  "description",
  "event_date",
  "event_end_date",
  "venue_name",
  "slug",
  "custom_domain",
  "portal_mode",
  "landing_enabled",
  "landing_status",
  "hscc_config",
  "hscc_published_config",
  "primary_survey_id",
  "landing_published_at",
  "landing_updated_at",
].join(", ");

export const ADMIN_HSCC_EVENT_SELECT = [
  "id",
  "name",
  "description",
  "event_date",
  "event_end_date",
  "venue_name",
  "form_ids",
  "primary_survey_id",
  "slug",
  "custom_domain",
  "portal_mode",
  "landing_enabled",
  "landing_status",
  "hscc_config",
  "hscc_published_config",
  "landing_published_at",
  "landing_updated_at",
  "from_name",
  "from_email",
].join(", ");

export function hsccSeedFromEventRow(row: {
  name: string;
  description?: string | null;
  event_date?: string | null;
  event_end_date?: string | null;
  venue_name?: string | null;
  from_name?: string | null;
  from_email?: string | null;
}): HsccSeedInput {
  return {
    name: row.name,
    description: row.description ?? null,
    eventDate: row.event_date ?? null,
    eventEndDate: row.event_end_date ?? null,
    venueName: row.venue_name ?? null,
    organizerName: row.from_name ?? null,
    contactEmail: row.from_email ?? null,
  };
}

export function normalizePortalEventMeta(row: Record<string, unknown>): HsccPortalEventMeta {
  const portalMode: PortalMode = row.portal_mode === "builder" ? "builder" : "hscc";
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    description: (row.description as string | null) ?? null,
    event_date: (row.event_date as string | null) ?? null,
    event_end_date: (row.event_end_date as string | null) ?? null,
    venue_name: (row.venue_name as string | null) ?? null,
    slug: (row.slug as string | null) ?? null,
    custom_domain: (row.custom_domain as string | null) ?? null,
    portal_mode: portalMode,
    landing_enabled: row.landing_enabled === undefined ? true : Boolean(row.landing_enabled),
    landing_status: row.landing_status === "published" ? "published" : "draft",
    primary_survey_id: (row.primary_survey_id as string | null) ?? null,
    form_ids: Array.isArray(row.form_ids)
      ? [...new Set((row.form_ids as unknown[]).filter((x): x is string => typeof x === "string" && x.length > 0))]
      : [],
    landing_published_at: (row.landing_published_at as string | null) ?? null,
    landing_updated_at: (row.landing_updated_at as string | null) ?? null,
  };
}

export function mapSpeakerRow(row: Record<string, unknown>): HsccSpeaker {
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    slug: String(row.slug ?? ""),
    name: String(row.name ?? ""),
    title: String(row.title ?? ""),
    hospital: String(row.hospital ?? ""),
    avatarUrl: String(row.avatar_url ?? ""),
    bio: String(row.bio ?? ""),
    showOnLanding: row.show_on_landing === undefined ? true : Boolean(row.show_on_landing),
    sortOrder: Number(row.sort_order ?? 0) || 0,
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function mapSessionGroupRow(row: Record<string, unknown>): HsccSessionGroup {
  const rawChairs = Array.isArray(row.chair_ids) ? row.chair_ids : [];
  const chairIds = rawChairs.filter((item): item is string => typeof item === "string" && item.length > 0);
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    name: String(row.name ?? ""),
    sessionDate: String(row.session_date ?? ""),
    hallName: String(row.hall_name ?? ""),
    time: String(row.time ?? ""),
    chairIds,
    sortOrder: Number(row.sort_order ?? 0) || 0,
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function mapSessionRow(row: Record<string, unknown>): HsccSession {
  const rawPoster = row.poster_session;
  const posterSession: 1 | 2 | null = rawPoster === 1 || rawPoster === 2 ? rawPoster : null;
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    title: String(row.title ?? ""),
    time: String(row.time ?? ""),
    sessionDate: String(row.session_date ?? ""),
    hallName: String(row.hall_name ?? ""),
    speakerId: row.speaker_id ? String(row.speaker_id) : null,
    groupId: row.group_id ? String(row.group_id) : null,
    posterSession,
    reportPdfUrl: String(row.report_pdf_url ?? ""),
    reportPdfLabel: String(row.report_pdf_label ?? ""),
    sortOrder: Number(row.sort_order ?? 0) || 0,
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function hydrateProgramRelations(
  speakers: HsccSpeaker[],
  sessionGroups: HsccSessionGroup[],
  sessions: HsccSession[],
): {
  speakers: HsccSpeaker[];
  sessionGroups: HsccSessionGroup[];
  sessions: HsccSession[];
} {
  const speakerById = new Map(speakers.map((s) => [s.id, s]));
  const hydratedGroups = sessionGroups.map((group) => ({
    ...group,
    chairs: group.chairIds
      .map((cid) => speakerById.get(cid))
      .filter((s): s is HsccSpeaker => Boolean(s)),
  }));
  const hydratedSessions = sessions.map((session) => ({
    ...session,
    speaker: session.speakerId ? speakerById.get(session.speakerId) ?? null : null,
  }));
  return {
    speakers,
    sessionGroups: hydratedGroups,
    sessions: hydratedSessions,
  };
}

export async function verifyEventExists(
  service: SupabaseClient,
  eventId: string,
): Promise<{ id: string; slug: string | null; name: string; event_date: string | null; event_end_date: string | null; venue_name: string | null; primary_survey_id: string | null } | null> {
  const { data } = await service
    .from("events")
    .select("id, slug, name, event_date, event_end_date, venue_name, primary_survey_id")
    .eq("id", eventId)
    .maybeSingle();
  return (data as {
    id: string;
    slug: string | null;
    name: string;
    event_date: string | null;
    event_end_date: string | null;
    venue_name: string | null;
    primary_survey_id: string | null;
  } | null) ?? null;
}

export async function verifyEventSpeakerOwnership(
  service: SupabaseClient,
  eventId: string,
  speakerIds: string[],
): Promise<{ ok: boolean; validIds: string[] }> {
  const uniqueIds = [...new Set(speakerIds.filter((id) => isValidUuid(id)))];
  if (uniqueIds.length === 0) {
    return { ok: speakerIds.length === 0, validIds: [] };
  }
  const { data, error } = await service
    .from("event_speakers")
    .select("id")
    .eq("event_id", eventId)
    .in("id", uniqueIds);

  if (error) return { ok: false, validIds: [] };
  const found = new Set(((data ?? []) as Array<{ id: string }>).map((r) => r.id));
  const allMatched = uniqueIds.every((id) => found.has(id)) && uniqueIds.length === new Set(speakerIds).size;
  return { ok: allMatched, validIds: [...found] };
}

export async function verifyEventGroupOwnership(
  service: SupabaseClient,
  eventId: string,
  groupId: string,
): Promise<boolean> {
  if (!isValidUuid(groupId)) return false;
  const { data, error } = await service
    .from("event_session_groups")
    .select("id")
    .eq("event_id", eventId)
    .eq("id", groupId)
    .maybeSingle();
  return !error && Boolean(data?.id);
}

export async function ensureUniqueSpeakerSlug(
  service: SupabaseClient,
  eventId: string,
  desiredOrName: string,
  excludeSpeakerId?: string,
): Promise<string> {
  const base = slugifySpeakerName(desiredOrName, "dien-gia");
  const { data } = await service
    .from("event_speakers")
    .select("id, slug")
    .eq("event_id", eventId)
    .like("slug", `${base}%`)
    .limit(50);

  const taken = new Set<string>();
  for (const row of (data ?? []) as Array<{ id: string; slug: string | null }>) {
    if (excludeSpeakerId && row.id === excludeSpeakerId) continue;
    if (row.slug) taken.add(row.slug.toLowerCase());
  }

  if (!taken.has(base)) return base;

  for (let i = 2; i <= 30; i++) {
    const candidate = `${base.slice(0, 114)}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }

  return `${base.slice(0, 110)}-${randomBytes(2).toString("hex")}`;
}

export async function loadEventProgramData(
  service: SupabaseClient,
  eventId: string,
): Promise<{
  speakers: HsccSpeaker[];
  sessionGroups: HsccSessionGroup[];
  sessions: HsccSession[];
  missingTables: boolean;
}> {
  const [speakersRes, groupsRes, sessionsRes] = await Promise.all([
    service
      .from("event_speakers")
      .select("id, event_id, slug, name, title, hospital, avatar_url, bio, show_on_landing, sort_order, created_at, updated_at")
      .eq("event_id", eventId)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true })
      .limit(500),
    service
      .from("event_session_groups")
      .select("id, event_id, name, session_date, hall_name, time, chair_ids, sort_order, created_at, updated_at")
      .eq("event_id", eventId)
      .order("session_date", { ascending: true })
      .order("sort_order", { ascending: true })
      .limit(500),
    service
      .from("event_sessions")
      .select("id, event_id, title, time, session_date, hall_name, speaker_id, group_id, poster_session, report_pdf_url, report_pdf_label, sort_order, created_at, updated_at")
      .eq("event_id", eventId)
      .order("session_date", { ascending: true })
      .order("sort_order", { ascending: true })
      .limit(1000),
  ]);

  let sessionRows = (sessionsRes.data ?? null) as Record<string, unknown>[] | null;
  let sessionError = sessionsRes.error;
  if (
    sessionError
    && ((sessionError.message ?? "").toLowerCase().includes("report_pdf_url")
      || (sessionError.message ?? "").toLowerCase().includes("report_pdf_label"))
  ) {
    const fallbackRes = await service
      .from("event_sessions")
      .select("id, event_id, title, time, session_date, hall_name, speaker_id, group_id, poster_session, sort_order, created_at, updated_at")
      .eq("event_id", eventId)
      .order("session_date", { ascending: true })
      .order("sort_order", { ascending: true })
      .limit(1000);
    sessionRows = (fallbackRes.data ?? null) as Record<string, unknown>[] | null;
    sessionError = fallbackRes.error;
  }

  if (
    isMissingHsccSchemaError(speakersRes.error)
    || isMissingHsccSchemaError(groupsRes.error)
    || isMissingHsccSchemaError(sessionError)
  ) {
    return { speakers: [], sessionGroups: [], sessions: [], missingTables: true };
  }

  const speakers = ((speakersRes.data ?? []) as Record<string, unknown>[]).map(mapSpeakerRow);
  const sessionGroups = ((groupsRes.data ?? []) as Record<string, unknown>[]).map(mapSessionGroupRow);
  const sessions = (sessionRows ?? []).map(mapSessionRow);
  const hydrated = hydrateProgramRelations(speakers, sessionGroups, sessions);

  return { ...hydrated, missingTables: false };
}

export async function seedHsccSampleForEvent(
  service: SupabaseClient,
  event: {
    id: string;
    name: string;
    description?: string | null;
    event_date?: string | null;
    event_end_date?: string | null;
    venue_name?: string | null;
  },
  options?: { force?: boolean },
): Promise<{
  ok: boolean;
  seeded: boolean;
  speakersCount: number;
  groupsCount: number;
  sessionsCount: number;
  error?: string;
}> {
  const [{ count: existingSpeakers, error: spErr }, { count: existingSessions, error: seErr }] =
    await Promise.all([
      service.from("event_speakers").select("id", { count: "exact", head: true }).eq("event_id", event.id),
      service.from("event_sessions").select("id", { count: "exact", head: true }).eq("event_id", event.id),
    ]);

  if (spErr || seErr) {
    const err = spErr || seErr;
    return {
      ok: false,
      seeded: false,
      speakersCount: 0,
      groupsCount: 0,
      sessionsCount: 0,
      error: isMissingHsccSchemaError(err) ? HSCC_MIGRATION_HINT : err?.message,
    };
  }

  if (!options?.force && ((existingSpeakers ?? 0) > 0 || (existingSessions ?? 0) > 0)) {
    return {
      ok: true,
      seeded: false,
      speakersCount: existingSpeakers ?? 0,
      groupsCount: 0,
      sessionsCount: existingSessions ?? 0,
    };
  }

  const sample = buildHsccSampleSeed({
    name: event.name,
    description: event.description ?? null,
    eventDate: event.event_date ?? null,
    eventEndDate: event.event_end_date ?? null,
    venueName: event.venue_name ?? null,
  });

  // 1. Upsert sample speakers scoped by (event_id, slug) for idempotency
  const speakerRowsToUpsert = sample.speakers.map((s) => ({
    event_id: event.id,
    slug: s.slug,
    name: s.name,
    title: s.title,
    hospital: s.hospital,
    avatar_url: s.avatarUrl,
    bio: s.bio,
    show_on_landing: s.showOnLanding,
    sort_order: s.sortOrder,
  }));

  const { data: insertedSpeakers, error: insertSpErr } = await service
    .from("event_speakers")
    .upsert(speakerRowsToUpsert, { onConflict: "event_id,slug" })
    .select("id, slug");

  if (insertSpErr) {
    return {
      ok: false,
      seeded: false,
      speakersCount: 0,
      groupsCount: 0,
      sessionsCount: 0,
      error: insertSpErr.message,
    };
  }

  const speakerIdBySlug = new Map<string, string>();
  for (const row of (insertedSpeakers ?? []) as Array<{ id: string; slug: string }>) {
    speakerIdBySlug.set(row.slug, row.id);
  }

  // 2. Insert session groups with resolved chair_ids
  const groupRowsToInsert = sample.sessionGroups.map((g) => ({
    event_id: event.id,
    name: g.name,
    session_date: g.sessionDate,
    hall_name: g.hallName,
    time: g.time,
    chair_ids: g.chairSlugs
      .map((slug) => speakerIdBySlug.get(slug))
      .filter((id): id is string => Boolean(id)),
    sort_order: g.sortOrder,
  }));

  const { data: insertedGroups, error: insertGrErr } = await service
    .from("event_session_groups")
    .insert(groupRowsToInsert)
    .select("id, name");

  if (insertGrErr) {
    return {
      ok: false,
      seeded: false,
      speakersCount: speakerIdBySlug.size,
      groupsCount: 0,
      sessionsCount: 0,
      error: insertGrErr.message,
    };
  }

  const groupIdByKey = new Map<string, string>();
  const insertedGroupList = (insertedGroups ?? []) as Array<{ id: string; name: string }>;
  sample.sessionGroups.forEach((g, idx) => {
    const matched = insertedGroupList[idx] ?? insertedGroupList.find((row) => row.name === g.name);
    if (matched?.id) groupIdByKey.set(g.key, matched.id);
  });

  // 3. Insert overview & detailed schedule sessions
  const sessionRowsToInsert = sample.sessions.map((s) => ({
    event_id: event.id,
    title: s.title,
    time: s.time,
    session_date: s.sessionDate,
    hall_name: s.hallName,
    speaker_id: s.speakerSlug ? speakerIdBySlug.get(s.speakerSlug) ?? null : null,
    group_id: s.groupKey ? groupIdByKey.get(s.groupKey) ?? null : null,
    poster_session: s.posterSession,
    sort_order: s.sortOrder,
  }));

  const { data: insertedSessions, error: insertSeErr } = await service
    .from("event_sessions")
    .insert(sessionRowsToInsert)
    .select("id");

  if (insertSeErr) {
    return {
      ok: false,
      seeded: false,
      speakersCount: speakerIdBySlug.size,
      groupsCount: groupIdByKey.size,
      sessionsCount: 0,
      error: insertSeErr.message,
    };
  }

  return {
    ok: true,
    seeded: true,
    speakersCount: speakerIdBySlug.size,
    groupsCount: groupIdByKey.size,
    sessionsCount: (insertedSessions ?? []).length,
  };
}

function extractRecentRegistrationRow(
  row: {
    id: string;
    answers: Record<string, unknown> | null;
    email?: string | null;
    submitted_at?: string | null;
    payment_status?: string | null;
    payment_amount?: number | null;
    checked_in?: boolean | null;
    checked_in_at?: string | null;
    session_checkins?: Record<string, string> | null;
  },
  questions: DisplayQuestion[],
  sessionConfig: ReturnType<typeof normalizeSessionConfig>,
): HsccRecentRegistration {
  const answers = (row.answers ?? {}) as Record<string, unknown>;
  const ordered = [...questions].sort((a, b) => attendanceQuestionPriority(a) - attendanceQuestionPriority(b));

  let name = "";
  let role = "";
  let hospital = "";

  for (const q of ordered) {
    const rawVal = answers[q.id];
    if (rawVal === undefined || rawVal === null || rawVal === "") continue;
    const formatted = formatAttendanceAnswer(rawVal, q);
    if (!formatted || formatted === "Chưa có thông tin" || formatted === "Lựa chọn không hợp lệ") continue;

    if (!name && isAttendeeNameQuestion(q)) {
      name = formatted;
      continue;
    }
    const slug = slugifyEmailField(q.text);
    if (!role && /(?:hoc_vi|hoc_ham|chuc_danh|vai_tro|role|title|degree)/.test(slug)) {
      role = formatted;
      continue;
    }
    if (!hospital && /(?:don_vi|benh_vien|co_quan|hospital|organization|workplace|truong)/.test(slug)) {
      hospital = formatted;
    }
  }

  if (!name) {
    name = row.email?.trim() || `Đại biểu #${row.id.slice(0, 6)}`;
  }

  const arrival = arrivalSummary(
    {
      checked_in: Boolean(row.checked_in),
      checked_in_at: row.checked_in_at ?? null,
      session_checkins: row.session_checkins ?? null,
    },
    sessionConfig,
  );

  return {
    id: row.id,
    name,
    role: role || "Đại biểu",
    hospital: hospital || "—",
    email: row.email ?? null,
    submittedAt: row.submitted_at ?? "",
    paymentStatus: row.payment_status ?? null,
    paymentAmount: row.payment_amount ?? null,
    checkedIn: arrival.checked_in,
  };
}

export async function loadEventRegistrationStatsAndRecent(
  service: SupabaseClient,
  surveyId: string | null | undefined,
  recentLimit = 8,
): Promise<{
  totalRegistrations: number;
  totalCheckins: number;
  checkinRate: number;
  paidCount: number;
  pendingPayments: number;
  revenue: number;
  recentRegistrations: HsccRecentRegistration[];
}> {
  const empty = {
    totalRegistrations: 0,
    totalCheckins: 0,
    checkinRate: 0,
    paidCount: 0,
    pendingPayments: 0,
    revenue: 0,
    recentRegistrations: [] as HsccRecentRegistration[],
  };
  if (!surveyId || !isValidUuid(surveyId)) return empty;

  const [{ data: surveyRow }, { data: questionRows }, { data: recentRows }] = await Promise.all([
    service.from("surveys").select("id, checkin_theme").eq("id", surveyId).maybeSingle(),
    service
      .from("survey_questions")
      .select("id, text, type, options, is_hall_selector")
      .eq("survey_id", surveyId)
      .order("position", { ascending: true }),
    service
      .from("survey_responses")
      .select("id, answers, email, submitted_at, payment_status, payment_amount, checked_in, checked_in_at, session_checkins")
      .eq("survey_id", surveyId)
      .order("submitted_at", { ascending: false })
      .limit(recentLimit),
  ]);

  const sessionConfig = normalizeSessionConfig(
    ((surveyRow as { checkin_theme?: CheckinTheme | null } | null)?.checkin_theme)?.sessionConfig,
  );
  const questions = (questionRows ?? []) as DisplayQuestion[];

  let totalRegistrations = 0;
  let totalCheckins = 0;
  let paidCount = 0;
  let pendingPayments = 0;
  let revenue = 0;

  let after: string | undefined;
  let useBasicSelect = false;
  while (true) {
    let rawData: unknown[] | null = null;
    let queryError: { message: string } | null = null;

    if (useBasicSelect) {
      let query = service
        .from("survey_responses")
        .select("id, checked_in, checked_in_at, session_checkins")
        .eq("survey_id", surveyId)
        .order("id", { ascending: true })
        .limit(PAGE_SIZE);
      if (after) query = query.gt("id", after);
      const res = await query;
      rawData = res.data;
      queryError = res.error;
    } else {
      let query = service
        .from("survey_responses")
        .select("id, checked_in, checked_in_at, session_checkins, payment_status, payment_amount")
        .eq("survey_id", surveyId)
        .order("id", { ascending: true })
        .limit(PAGE_SIZE);
      if (after) query = query.gt("id", after);
      const res = await query;
      if (res.error) {
        useBasicSelect = true;
        let retry = service
          .from("survey_responses")
          .select("id, checked_in, checked_in_at, session_checkins")
          .eq("survey_id", surveyId)
          .order("id", { ascending: true })
          .limit(PAGE_SIZE);
        if (after) retry = retry.gt("id", after);
        const retryRes = await retry;
        rawData = retryRes.data;
        queryError = retryRes.error;
      } else {
        rawData = res.data;
        queryError = res.error;
      }
    }
    if (queryError) break;
    const batch = (rawData ?? []) as Array<{
      id: string;
      checked_in?: boolean | null;
      checked_in_at?: string | null;
      session_checkins?: Record<string, string> | null;
      payment_status?: string | null;
      payment_amount?: number | null;
    }>;
    if (batch.length === 0) break;

    for (const row of batch) {
      totalRegistrations += 1;
      const arrival = arrivalSummary(row, sessionConfig);
      if (arrival.checked_in) totalCheckins += 1;
      if (row.payment_status === "paid") {
        paidCount += 1;
        revenue += Number(row.payment_amount) || 0;
      } else if (row.payment_status === "pending") {
        pendingPayments += 1;
      }
    }

    if (batch.length < PAGE_SIZE) break;
    after = batch[batch.length - 1].id;
  }

  const recentRegistrations = ((recentRows ?? []) as Array<{
    id: string;
    answers: Record<string, unknown> | null;
    email?: string | null;
    submitted_at?: string | null;
    payment_status?: string | null;
    payment_amount?: number | null;
    checked_in?: boolean | null;
    checked_in_at?: string | null;
    session_checkins?: Record<string, string> | null;
  }>).map((row) => extractRecentRegistrationRow(row, questions, sessionConfig));

  const checkinRate =
    totalRegistrations > 0 ? Math.round((totalCheckins / totalRegistrations) * 100) : 0;

  return {
    totalRegistrations,
    totalCheckins,
    checkinRate,
    paidCount,
    pendingPayments,
    revenue,
    recentRegistrations,
  };
}

export async function loadPublicHsccPortal(input: {
  slug: string;
  previewToken?: string | null;
}): Promise<HsccPublicPayload | null> {
  const slug = input.slug?.trim().toLowerCase() ?? "";
  if (!isValidSlug(slug)) return null;

  const service = createStrictEventServiceClient();
  if (!service) return null;

  let { data, error } = await service
    .from("events")
    .select(PUBLIC_HSCC_EVENT_SELECT)
    .eq("slug", slug)
    .maybeSingle();

  // Graceful fallback if hscc-portal.sql has not been applied yet (or legacy mocks without portal_mode)
  if (error && isMissingHsccSchemaError(error)) {
    const fallback = await service
      .from("events")
      .select("id, name, description, event_date, event_end_date, venue_name, slug, custom_domain, landing_enabled, landing_status, primary_survey_id, landing_published_at, landing_updated_at")
      .eq("slug", slug)
      .maybeSingle();
    if (fallback.error || !fallback.data) return null;
    data = {
      ...(fallback.data as unknown as Record<string, unknown>),
      portal_mode: "builder",
      hscc_config: {},
      hscc_published_config: null,
    } as never;
    error = null;
  }

  if (error || !data) return null;

  const row = data as unknown as Record<string, unknown>;
  const eventId = String(row.id);
  const isPreview = Boolean(input.previewToken && verifyEventPreviewToken(eventId, input.previewToken));
  const landingEnabled = row.landing_enabled === undefined ? true : Boolean(row.landing_enabled);
  const landingStatus = row.landing_status === "published" ? "published" : "draft";

  if (!isPreview && (!landingEnabled || landingStatus !== "published")) {
    return null;
  }

  // If portal_mode is explicitly "builder" OR omitted (unmigrated mock), signal builder mode
  const portalMode: PortalMode =
    row.portal_mode === "hscc"
      ? "hscc"
      : row.portal_mode === "builder"
        ? "builder"
        : "builder";

  const eventMeta = normalizePortalEventMeta({ ...row, portal_mode: portalMode });
  const seed = hsccSeedFromEventRow({
    name: eventMeta.name,
    description: eventMeta.description,
    event_date: eventMeta.event_date,
    event_end_date: eventMeta.event_end_date,
    venue_name: eventMeta.venue_name,
  });

  const rawConfig = isPreview
    ? row.hscc_config
    : row.hscc_published_config && !isEmptyHsccConfig(row.hscc_published_config)
      ? row.hscc_published_config
      : row.hscc_config;

  const config = isEmptyHsccConfig(rawConfig)
    ? buildDefaultHsccConfig(seed)
    : sanitizeHsccConfig(rawConfig, seed);

  const [program, surveyBundle] = await Promise.all([
    portalMode === "hscc"
      ? loadEventProgramData(service, eventId)
      : Promise.resolve({ speakers: [], sessionGroups: [], sessions: [], missingTables: false }),
    loadPublicSurveyBundle(service, eventMeta.primary_survey_id),
  ]);

  return {
    isPreview,
    portalMode,
    event: eventMeta,
    config,
    speakers: program.speakers,
    sessionGroups: program.sessionGroups,
    sessions: program.sessions,
    primarySurvey: surveyBundle.survey,
    primarySurveyQuestions: surveyBundle.questions,
  };
}

export async function loadPublicHsccSpeaker(input: {
  slug: string;
  speakerIdentifier: string;
  previewToken?: string | null;
}): Promise<{
  portal: HsccPublicPayload;
  speaker: HsccSpeaker;
  assignedSessions: HsccSession[];
  chairedGroups: HsccSessionGroup[];
} | null> {
  const identifier = input.speakerIdentifier?.trim();
  if (!identifier || identifier.length > 120) return null;

  const portal = await loadPublicHsccPortal({
    slug: input.slug,
    previewToken: input.previewToken,
  });
  if (!portal || portal.portalMode !== "hscc") return null;

  const lower = identifier.toLowerCase();
  const speaker = portal.speakers.find(
    (s) => s.slug.toLowerCase() === lower || s.id === identifier,
  );
  if (!speaker) return null;

  const assignedSessions = portal.sessions.filter((s) => s.speakerId === speaker.id);
  const chairedGroups = portal.sessionGroups.filter((g) => g.chairIds.includes(speaker.id));

  return { portal, speaker, assignedSessions, chairedGroups };
}

export function buildAdminPortalPayload(input: {
  request: Request;
  row: Record<string, unknown>;
  draftConfig: HsccSiteConfig;
  publishedConfig: HsccSiteConfig | null;
  speakers: HsccSpeaker[];
  sessionGroups: HsccSessionGroup[];
  sessions: HsccSession[];
  regStats: {
    totalRegistrations: number;
    totalCheckins: number;
    checkinRate: number;
    paidCount: number;
    pendingPayments: number;
    revenue: number;
    recentRegistrations: HsccRecentRegistration[];
  };
  surveys: HsccPortalAdminPayload["surveys"];
  permissions?: HsccPortalPermissions;
  migrationRequired?: boolean;
}): HsccPortalAdminPayload {
  const event = normalizePortalEventMeta(input.row);
  const slug = event.slug || "";
  const previewToken = createEventPreviewToken(event.id);
  const fallbackOrigin = (() => {
    try {
      return new URL(input.request.url).origin;
    } catch {
      return "";
    }
  })();
  const canonicalOrigin = getCanonicalSiteUrl(fallbackOrigin);
  const publicUrl = event.custom_domain
    ? `https://${event.custom_domain}`
    : slug
      ? `${canonicalOrigin}/e/${slug}`
      : canonicalOrigin;
  const previewUrl = slug
    ? `${canonicalOrigin}/e/${slug}?preview=${encodeURIComponent(previewToken)}`
    : "";

  const hasUnpublishedChanges =
    event.landing_status !== "published"
    || !input.publishedConfig
    || JSON.stringify(input.draftConfig) !== JSON.stringify(input.publishedConfig);

  const posterSessionsCount = input.sessions.filter((s) => s.posterSession !== null).length;
  const stats: HsccPortalSummary = {
    totalSpeakers: input.speakers.length,
    landingSpeakers: input.speakers.filter((s) => s.showOnLanding).length,
    totalSessionGroups: input.sessionGroups.length,
    totalSessions: input.sessions.length,
    totalPosters:
      posterSessionsCount > 0 ? posterSessionsCount : input.draftConfig.stats.totalPosters,
    totalRegistrations: input.regStats.totalRegistrations,
    totalCheckins: input.regStats.totalCheckins,
    checkinRate: input.regStats.checkinRate,
    paidCount: input.regStats.paidCount,
    pendingPayments: input.regStats.pendingPayments,
    revenue: input.regStats.revenue,
  };

  const primarySurveySummary = event.primary_survey_id
    ? input.surveys.find((s) => s.id === event.primary_survey_id) ?? null
    : null;

  // Never leak other clients' forms to event-scoped users
  const visibleSurveys =
    input.permissions && !input.permissions.isGlobalAdmin
      ? primarySurveySummary
        ? [primarySurveySummary]
        : []
      : input.surveys;

  return {
    ok: true,
    event,
    draftConfig: input.draftConfig,
    publishedConfig: input.publishedConfig,
    hasUnpublishedChanges,
    previewToken,
    previewUrl,
    publicUrl,
    stats,
    recentRegistrations: input.regStats.recentRegistrations,
    speakers: input.speakers,
    sessionGroups: input.sessionGroups,
    sessions: input.sessions,
    primarySurveySummary,
    surveys: visibleSurveys,
    ...(input.permissions ? { permissions: input.permissions } : {}),
    ...(input.migrationRequired ? { migrationRequired: true } : {}),
  };
}

export async function loadAdminHsccPortal(input: {
  request: Request;
  service: SupabaseClient;
  eventId: string;
  role: "owner" | "admin" | "manager" | "viewer";
  permissions?: HsccPortalPermissions;
}): Promise<
  | { ok: true; payload: HsccPortalAdminPayload }
  | { ok: false; status: number; error: string; migrationRequired?: boolean }
> {
  let migrationRequired = false;
  let { data, error } = await input.service
    .from("events")
    .select(ADMIN_HSCC_EVENT_SELECT)
    .eq("id", input.eventId)
    .maybeSingle();

  if (error && isMissingHsccSchemaError(error)) {
    migrationRequired = true;
    const fallback = await input.service
      .from("events")
      .select("id, name, description, event_date, event_end_date, venue_name, form_ids, primary_survey_id, slug, custom_domain, landing_enabled, landing_status, landing_published_at, landing_updated_at, from_name, from_email")
      .eq("id", input.eventId)
      .maybeSingle();
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error) {
    return { ok: false, status: 500, error: error.message };
  }
  if (!data) {
    return { ok: false, status: 404, error: "Không tìm thấy sự kiện." };
  }

  const row = data as unknown as Record<string, unknown>;
  const seed = hsccSeedFromEventRow({
    name: String(row.name ?? ""),
    description: (row.description as string | null) ?? null,
    event_date: (row.event_date as string | null) ?? null,
    event_end_date: (row.event_end_date as string | null) ?? null,
    venue_name: (row.venue_name as string | null) ?? null,
    from_name: (row.from_name as string | null) ?? null,
    from_email: (row.from_email as string | null) ?? null,
  });

  let slug = (row.slug as string | null) ?? null;
  let needsBackfill = false;
  if (!slug) {
    slug = await ensureUniqueEventSlug(input.service, seed.name, input.eventId);
    needsBackfill = true;
  }

  let draftConfig: HsccSiteConfig;
  if (isEmptyHsccConfig(row.hscc_config)) {
    draftConfig = buildDefaultHsccConfig(seed);
    needsBackfill = true;
  } else {
    draftConfig = sanitizeHsccConfig(row.hscc_config, seed);
  }

  if (needsBackfill && !migrationRequired && input.role !== "viewer") {
    const now = new Date().toISOString();
    const { error: backfillErr } = await input.service
      .from("events")
      .update({
        slug,
        hscc_config: draftConfig,
        landing_updated_at: (row.landing_updated_at as string | null) || now,
      })
      .eq("id", input.eventId);
    if (!backfillErr) {
      row.slug = slug;
      row.hscc_config = draftConfig;
      row.landing_updated_at = (row.landing_updated_at as string | null) || now;
    }
  } else {
    row.slug = slug;
  }

  const publishedConfig =
    row.hscc_published_config && !isEmptyHsccConfig(row.hscc_published_config)
      ? sanitizeHsccConfig(row.hscc_published_config, seed)
      : null;

  const [program, surveys, regStats] = await Promise.all([
    loadEventProgramData(input.service, input.eventId),
    loadAdminEventSurveysSummary(input.service),
    loadEventRegistrationStatsAndRecent(
      input.service,
      (row.primary_survey_id as string | null) ?? null,
      8,
    ),
  ]);

  if (program.missingTables) {
    migrationRequired = true;
  }

  return {
    ok: true,
    payload: buildAdminPortalPayload({
      request: input.request,
      row,
      draftConfig,
      publishedConfig,
      speakers: program.speakers,
      sessionGroups: program.sessionGroups,
      sessions: program.sessions,
      regStats,
      surveys,
      permissions: input.permissions,
      migrationRequired,
    }),
  };
}
