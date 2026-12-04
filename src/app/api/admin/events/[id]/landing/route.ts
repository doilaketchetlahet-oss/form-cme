import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import {
  buildDefaultLandingConfig,
  isEmptyLandingConfig,
  MAX_LANDING_CONFIG_BYTES,
  normalizeCustomDomain,
  sanitizeLandingConfig,
  validateSlug,
  type LandingAdminPayload,
  type LandingConfig,
  type LandingPatchPayload,
  type LandingSaveAction,
} from "@/lib/landing";
import {
  createEventPreviewToken,
  ensureUniqueEventSlug,
  isMissingLandingColumnError,
  loadAdminEventSurveysSummary,
  normalizeEventMeta,
  seedFromEventRow,
} from "@/lib/server/event-landing";
import { invalidateEventDomainCache } from "@/lib/server/event-domain-cache";
import { getPlatformRootHosts } from "@/lib/server/event-origin";
import { getCanonicalSiteUrl } from "@/lib/site-url";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_ACTIONS = new Set<LandingSaveAction>([
  "save_draft",
  "publish",
  "unpublish",
  "revert_to_published",
]);

type RouteContext = {
  params: Promise<{ id: string }>;
};

const EVENT_LANDING_SELECT = [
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
  "landing_enabled",
  "landing_status",
  "landing_config",
  "landing_published_config",
  "landing_published_at",
  "landing_updated_at",
  "from_name",
  "from_email",
].join(", ");

const MIGRATION_HINT =
  "Database chưa có cột Event Landing Page. Hãy chạy supabase/event-landing.sql hoặc node scripts/setup-event-landing.cjs.";

function buildAdminPayload(
  request: Request,
  row: Record<string, unknown>,
  draftConfig: LandingConfig,
  publishedConfig: LandingConfig | null,
  surveys: LandingAdminPayload["surveys"],
): LandingAdminPayload {
  const event = normalizeEventMeta(row);
  const slug = event.slug || "";
  const previewToken = createEventPreviewToken(event.id);
  const fallbackOrigin = (() => {
    try {
      return new URL(request.url).origin;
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
    || !publishedConfig
    || JSON.stringify(draftConfig) !== JSON.stringify(publishedConfig);

  return {
    ok: true,
    event,
    draftConfig,
    publishedConfig,
    hasUnpublishedChanges,
    previewToken,
    previewUrl,
    publicUrl,
    surveys,
  };
}

export async function GET(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { id: eventId } = await context.params;
  if (!UUID_RE.test(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const [{ data, error }, surveys] = await Promise.all([
    auth.service.from("events").select(EVENT_LANDING_SELECT).eq("id", eventId).maybeSingle(),
    loadAdminEventSurveysSummary(auth.service),
  ]);

  if (error) {
    if (isMissingLandingColumnError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const row = data as unknown as Record<string, unknown>;
  const seed = seedFromEventRow({
    name: String(row.name ?? ""),
    description: (row.description as string | null) ?? null,
    event_date: (row.event_date as string | null) ?? null,
    event_end_date: (row.event_end_date as string | null) ?? null,
    venue_name: (row.venue_name as string | null) ?? null,
    primary_survey_id: (row.primary_survey_id as string | null) ?? null,
    from_name: (row.from_name as string | null) ?? null,
    from_email: (row.from_email as string | null) ?? null,
  });

  // Lazy backfill slug and default landing_config for legacy events opened in Builder
  let slug = (row.slug as string | null) ?? null;
  let needsBackfill = false;
  if (!slug) {
    slug = await ensureUniqueEventSlug(auth.service, seed.name, eventId);
    needsBackfill = true;
  }

  let draftConfig: LandingConfig;
  if (isEmptyLandingConfig(row.landing_config)) {
    draftConfig = buildDefaultLandingConfig(seed);
    needsBackfill = true;
  } else {
    draftConfig = sanitizeLandingConfig(row.landing_config, seed);
  }

  if (needsBackfill && auth.role !== "viewer") {
    const now = new Date().toISOString();
    const { error: backfillErr } = await auth.service
      .from("events")
      .update({
        slug,
        landing_config: draftConfig,
        landing_updated_at: (row.landing_updated_at as string | null) || now,
      })
      .eq("id", eventId);
    if (!backfillErr) {
      row.slug = slug;
      row.landing_config = draftConfig;
      row.landing_updated_at = (row.landing_updated_at as string | null) || now;
    }
  } else {
    row.slug = slug;
  }

  const publishedConfig = row.landing_published_config && !isEmptyLandingConfig(row.landing_published_config)
    ? sanitizeLandingConfig(row.landing_published_config, seed)
    : null;

  return NextResponse.json(buildAdminPayload(request, row, draftConfig, publishedConfig, surveys));
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { id: eventId } = await context.params;
  if (!UUID_RE.test(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const rawText = await request.text().catch(() => "");
  if (Buffer.byteLength(rawText, "utf8") > MAX_LANDING_CONFIG_BYTES + 32_768) {
    return NextResponse.json(
      { ok: false, error: "Cấu hình trang vượt quá giới hạn dung lượng (tối đa 512 KB)." },
      { status: 413 },
    );
  }

  let payload: LandingPatchPayload | null = null;
  try {
    payload = JSON.parse(rawText) as LandingPatchPayload;
  } catch {
    return NextResponse.json({ ok: false, error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
  }

  const action: LandingSaveAction = payload?.action && VALID_ACTIONS.has(payload.action)
    ? payload.action
    : "save_draft";

  const { data: currentRaw, error: loadErr } = await auth.service
    .from("events")
    .select(EVENT_LANDING_SELECT)
    .eq("id", eventId)
    .maybeSingle();

  if (loadErr) {
    if (isMissingLandingColumnError(loadErr)) {
      return NextResponse.json({ ok: false, migrationRequired: true, error: MIGRATION_HINT }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: loadErr.message }, { status: 500 });
  }
  if (!currentRaw) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const current = currentRaw as unknown as Record<string, unknown>;

  // Optimistic concurrency guard: prevents two open studio tabs silently overwriting each other.
  if (
    payload?.expected_updated_at
    && current.landing_updated_at
    && payload.expected_updated_at !== current.landing_updated_at
  ) {
    return NextResponse.json(
      {
        ok: false,
        code: "STALE_REVISION",
        error: "Trang sự kiện vừa được cập nhật ở phiên khác. Vui lòng tải lại để đồng bộ trước khi lưu.",
        current_updated_at: current.landing_updated_at,
      },
      { status: 409 },
    );
  }

  const now = new Date().toISOString();
  const updatePatch: Record<string, unknown> = {
    updated_at: now,
    landing_updated_at: now,
  };

  // Optional event metadata updates
  if (typeof payload?.name === "string" && payload.name.trim()) {
    updatePatch.name = payload.name.trim();
  }
  if (payload?.description !== undefined) {
    updatePatch.description = payload.description?.trim() || null;
  }
  if (payload?.event_date !== undefined) {
    updatePatch.event_date = payload.event_date?.trim() || null;
  }
  if (payload?.event_end_date !== undefined) {
    updatePatch.event_end_date = payload.event_end_date?.trim() || null;
  }
  if (payload?.venue_name !== undefined) {
    updatePatch.venue_name = payload.venue_name?.trim() || null;
  }
  if (typeof payload?.landing_enabled === "boolean") {
    updatePatch.landing_enabled = payload.landing_enabled;
  }

  // Slug validation & uniqueness
  const oldSlug = (current.slug as string | null) ?? null;
  let nextSlug = oldSlug;
  if (payload?.slug !== undefined) {
    const slugCheck = validateSlug(payload.slug);
    if (!slugCheck.ok) {
      return NextResponse.json({ ok: false, error: slugCheck.error }, { status: 400 });
    }
    const { data: slugConflict } = await auth.service
      .from("events")
      .select("id")
      .eq("slug", slugCheck.slug)
      .neq("id", eventId)
      .maybeSingle();
    if (slugConflict) {
      return NextResponse.json(
        { ok: false, error: `Đường dẫn "/e/${slugCheck.slug}" đã thuộc về sự kiện khác.` },
        { status: 409 },
      );
    }
    updatePatch.slug = slugCheck.slug;
    nextSlug = slugCheck.slug;
  } else if (!nextSlug) {
    nextSlug = await ensureUniqueEventSlug(auth.service, String(updatePatch.name ?? current.name ?? "su-kien"), eventId);
    updatePatch.slug = nextSlug;
  }

  // Custom domain validation & uniqueness
  const oldDomain = (current.custom_domain as string | null) ?? null;
  let nextDomain = oldDomain;
  if (payload?.custom_domain !== undefined) {
    const domainCheck = normalizeCustomDomain(payload.custom_domain, {
      platformHosts: [...getPlatformRootHosts()],
      allowLocalhostSubdomain: process.env.NODE_ENV !== "production",
    });
    if (!domainCheck.ok) {
      return NextResponse.json({ ok: false, error: domainCheck.error }, { status: 400 });
    }
    if (domainCheck.domain) {
      const { data: domainConflict } = await auth.service
        .from("events")
        .select("id")
        .eq("custom_domain", domainCheck.domain)
        .neq("id", eventId)
        .maybeSingle();
      if (domainConflict) {
        return NextResponse.json(
          { ok: false, error: `Tên miền "${domainCheck.domain}" đang được gắn cho sự kiện khác.` },
          { status: 409 },
        );
      }
    }
    updatePatch.custom_domain = domainCheck.domain;
    nextDomain = domainCheck.domain;
  }

  // Primary survey validation + form_ids sync
  if (payload?.primary_survey_id !== undefined) {
    if (payload.primary_survey_id === null || payload.primary_survey_id === "") {
      updatePatch.primary_survey_id = null;
    } else if (!UUID_RE.test(payload.primary_survey_id)) {
      return NextResponse.json({ ok: false, error: "ID form đăng ký không hợp lệ." }, { status: 400 });
    } else {
      const { data: surveyExists } = await auth.service
        .from("surveys")
        .select("id")
        .eq("id", payload.primary_survey_id)
        .maybeSingle();
      if (!surveyExists) {
        return NextResponse.json({ ok: false, error: "Không tìm thấy form đăng ký đã chọn." }, { status: 404 });
      }
      updatePatch.primary_survey_id = payload.primary_survey_id;
      const existingForms = Array.isArray(current.form_ids)
        ? (current.form_ids as unknown[]).filter((x): x is string => typeof x === "string" && x.length > 0)
        : [];
      updatePatch.form_ids = [...new Set([payload.primary_survey_id, ...existingForms])];
    }
  }

  const seed = seedFromEventRow({
    name: String(updatePatch.name ?? current.name ?? ""),
    description: (updatePatch.description !== undefined ? updatePatch.description : current.description) as string | null,
    event_date: (updatePatch.event_date !== undefined ? updatePatch.event_date : current.event_date) as string | null,
    event_end_date: (updatePatch.event_end_date !== undefined ? updatePatch.event_end_date : current.event_end_date) as string | null,
    venue_name: (updatePatch.venue_name !== undefined ? updatePatch.venue_name : current.venue_name) as string | null,
    primary_survey_id: (updatePatch.primary_survey_id !== undefined ? updatePatch.primary_survey_id : current.primary_survey_id) as string | null,
    from_name: (current.from_name as string | null) ?? null,
    from_email: (current.from_email as string | null) ?? null,
  });

  if (action === "revert_to_published") {
    if (!current.landing_published_config || isEmptyLandingConfig(current.landing_published_config)) {
      return NextResponse.json(
        { ok: false, error: "Sự kiện chưa có bản xuất bản trước đó để khôi phục." },
        { status: 400 },
      );
    }
    const restored = sanitizeLandingConfig(current.landing_published_config, seed);
    updatePatch.landing_config = restored;
  } else {
    const incomingConfig = payload?.config !== undefined ? payload.config : current.landing_config;
    const sanitized = sanitizeLandingConfig(incomingConfig, seed);
    const serializedSize = Buffer.byteLength(JSON.stringify(sanitized), "utf8");
    if (serializedSize > MAX_LANDING_CONFIG_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Cấu hình sau chuẩn hóa vượt quá giới hạn 512 KB." },
        { status: 413 },
      );
    }

    if (payload?.config !== undefined || isEmptyLandingConfig(current.landing_config)) {
      updatePatch.landing_config = sanitized;
    }

    if (action === "publish") {
      updatePatch.landing_config = sanitized;
      updatePatch.landing_published_config = sanitized;
      updatePatch.landing_status = "published";
      updatePatch.landing_enabled = true;
      updatePatch.landing_published_at = now;
    } else if (action === "unpublish") {
      updatePatch.landing_status = "draft";
    }
  }

  const { data: updatedRaw, error: saveErr } = await auth.service
    .from("events")
    .update(updatePatch)
    .eq("id", eventId)
    .select(EVENT_LANDING_SELECT)
    .single();

  if (saveErr || !updatedRaw) {
    const status = saveErr?.code === "23505" ? 409 : 500;
    return NextResponse.json(
      { ok: false, error: saveErr?.message || "Lưu cấu hình trang sự kiện thất bại." },
      { status },
    );
  }

  // Invalidate proxy custom-domain cache & Next.js route cache
  if (oldDomain) invalidateEventDomainCache(oldDomain);
  if (nextDomain) invalidateEventDomainCache(nextDomain);
  if (oldSlug) revalidatePath(`/e/${oldSlug}`);
  if (nextSlug && nextSlug !== oldSlug) revalidatePath(`/e/${nextSlug}`);

  const updated = updatedRaw as unknown as Record<string, unknown>;
  const finalDraft = sanitizeLandingConfig(updated.landing_config, seed);
  const finalPublished = updated.landing_published_config && !isEmptyLandingConfig(updated.landing_published_config)
    ? sanitizeLandingConfig(updated.landing_published_config, seed)
    : null;
  const surveys = await loadAdminEventSurveysSummary(auth.service);

  return NextResponse.json(buildAdminPayload(request, updated, finalDraft, finalPublished, surveys));
}
