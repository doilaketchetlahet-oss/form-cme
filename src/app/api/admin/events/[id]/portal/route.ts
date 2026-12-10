import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { authorizeEventPortalApi } from "@/lib/server/admin-api";
import {
  isEmptyHsccConfig,
  MAX_HSCC_CONFIG_BYTES,
  sanitizeHsccConfig,
  type HsccPortalPatchAction,
  type HsccPortalPatchPayload,
} from "@/lib/hscc";
import { normalizeCustomDomain, validateSlug } from "@/lib/landing/slug";
import { invalidateEventDomainCache } from "@/lib/server/event-domain-cache";
import { ensureUniqueEventSlug, loadAdminEventSurveysSummary } from "@/lib/server/event-landing";
import { getPlatformRootHosts } from "@/lib/server/event-origin";
import {
  ADMIN_HSCC_EVENT_SELECT,
  buildAdminPortalPayload,
  HSCC_MIGRATION_HINT,
  hsccSeedFromEventRow,
  isMissingHsccSchemaError,
  isValidUuid,
  loadAdminHsccPortal,
  loadEventProgramData,
  loadEventRegistrationStatsAndRecent,
} from "@/lib/server/hscc-portal";

export const runtime = "nodejs";

const VALID_ACTIONS = new Set<HsccPortalPatchAction>([
  "save_draft",
  "publish",
  "unpublish",
  "revert_to_published",
  "update_meta",
]);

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

  const permissions = {
    eventRole: auth.eventRole,
    isGlobalAdmin: auth.isGlobalAdmin,
    canWriteContent: auth.canWriteContent,
    canManageFormsPayos: auth.canManageFormsPayos,
    canReconcilePayments: auth.canReconcilePayments,
    canManageMembers: auth.canManageMembers,
  };

  const result = await loadAdminHsccPortal({
    request,
    service: auth.service,
    eventId,
    role: auth.eventRole,
    permissions,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error, ...(result.migrationRequired ? { migrationRequired: true } : {}) },
      { status: result.status },
    );
  }

  return NextResponse.json(result.payload, { headers: { "Cache-Control": "no-store" } });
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

  const rawText = await request.text().catch(() => "");
  if (Buffer.byteLength(rawText, "utf8") > MAX_HSCC_CONFIG_BYTES + 32_768) {
    return NextResponse.json(
      { ok: false, error: "Cấu hình trang vượt quá giới hạn dung lượng (tối đa 256 KB)." },
      { status: 413 },
    );
  }

  let payload: HsccPortalPatchPayload | null = null;
  try {
    payload = JSON.parse(rawText) as HsccPortalPatchPayload;
  } catch {
    return NextResponse.json({ ok: false, error: "Dữ liệu JSON không hợp lệ." }, { status: 400 });
  }

  const action: HsccPortalPatchAction =
    payload?.action && VALID_ACTIONS.has(payload.action) ? payload.action : "save_draft";

  const { data: currentRaw, error: loadErr } = await auth.service
    .from("events")
    .select(ADMIN_HSCC_EVENT_SELECT)
    .eq("id", eventId)
    .maybeSingle();

  if (loadErr) {
    if (isMissingHsccSchemaError(loadErr)) {
      return NextResponse.json(
        { ok: false, migrationRequired: true, error: HSCC_MIGRATION_HINT },
        { status: 503 },
      );
    }
    return NextResponse.json({ ok: false, error: loadErr.message }, { status: 500 });
  }
  if (!currentRaw) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const current = currentRaw as unknown as Record<string, unknown>;

  if (
    payload?.expected_updated_at
    && current.landing_updated_at
    && payload.expected_updated_at !== current.landing_updated_at
  ) {
    return NextResponse.json(
      {
        ok: false,
        code: "STALE_REVISION",
        error: "Cấu hình website vừa được cập nhật ở phiên khác. Vui lòng tải lại để đồng bộ trước khi lưu.",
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
  if (payload?.portal_mode === "hscc" || payload?.portal_mode === "builder") {
    updatePatch.portal_mode = payload.portal_mode;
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
    nextSlug = await ensureUniqueEventSlug(
      auth.service,
      String(updatePatch.name ?? current.name ?? "su-kien"),
      eventId,
    );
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

  // Primary survey validation + form_ids sync (global owners/admins only)
  if (payload?.primary_survey_id !== undefined) {
    if (!auth.canManageFormsPayos) {
      return NextResponse.json(
        { ok: false, error: "Tài khoản quản trị sự kiện tạm thời không được phép thay đổi Biểu mẫu & PayOS." },
        { status: 403 },
      );
    }
    if (payload.primary_survey_id === null || payload.primary_survey_id === "") {
      updatePatch.primary_survey_id = null;
    } else if (!isValidUuid(payload.primary_survey_id)) {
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

  const seed = hsccSeedFromEventRow({
    name: String(updatePatch.name ?? current.name ?? ""),
    description: (updatePatch.description !== undefined ? updatePatch.description : current.description) as string | null,
    event_date: (updatePatch.event_date !== undefined ? updatePatch.event_date : current.event_date) as string | null,
    event_end_date: (updatePatch.event_end_date !== undefined ? updatePatch.event_end_date : current.event_end_date) as string | null,
    venue_name: (updatePatch.venue_name !== undefined ? updatePatch.venue_name : current.venue_name) as string | null,
    from_name: (current.from_name as string | null) ?? null,
    from_email: (current.from_email as string | null) ?? null,
  });

  if (action === "revert_to_published") {
    if (!current.hscc_published_config || isEmptyHsccConfig(current.hscc_published_config)) {
      return NextResponse.json(
        { ok: false, error: "Website chưa có bản xuất bản trước đó để khôi phục." },
        { status: 400 },
      );
    }
    updatePatch.hscc_config = sanitizeHsccConfig(current.hscc_published_config, seed);
  } else {
    const incomingConfig = payload?.config !== undefined ? payload.config : current.hscc_config;
    const sanitized = sanitizeHsccConfig(incomingConfig, seed);
    if (Buffer.byteLength(JSON.stringify(sanitized), "utf8") > MAX_HSCC_CONFIG_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Cấu hình sau chuẩn hóa vượt quá giới hạn 256 KB." },
        { status: 413 },
      );
    }

    if (payload?.config !== undefined || isEmptyHsccConfig(current.hscc_config)) {
      updatePatch.hscc_config = sanitized;
      // Keep event_date / event_end_date / venue_name aligned when edited inside config
      if (payload?.event_date === undefined && sanitized.hero.startDate) {
        updatePatch.event_date = sanitized.hero.startDate;
      }
      if (payload?.event_end_date === undefined && sanitized.hero.endDate) {
        updatePatch.event_end_date = sanitized.hero.endDate;
      }
      if (payload?.venue_name === undefined && sanitized.hero.venueName) {
        updatePatch.venue_name = sanitized.hero.venueName;
      }
    }

    if (action === "publish") {
      updatePatch.hscc_config = sanitized;
      updatePatch.hscc_published_config = sanitized;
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
    .select(ADMIN_HSCC_EVENT_SELECT)
    .single();

  if (saveErr || !updatedRaw) {
    const status = saveErr?.code === "23505" ? 409 : 500;
    return NextResponse.json(
      { ok: false, error: saveErr?.message || "Lưu cấu hình website sự kiện thất bại." },
      { status },
    );
  }

  if (oldDomain) invalidateEventDomainCache(oldDomain);
  if (nextDomain) invalidateEventDomainCache(nextDomain);
  if (oldSlug) {
    revalidatePath(`/e/${oldSlug}`);
    revalidatePath(`/e/${oldSlug}/dang-ky`);
  }
  if (nextSlug && nextSlug !== oldSlug) {
    revalidatePath(`/e/${nextSlug}`);
    revalidatePath(`/e/${nextSlug}/dang-ky`);
  }

  const updated = updatedRaw as unknown as Record<string, unknown>;
  const finalDraft = sanitizeHsccConfig(updated.hscc_config, seed);
  const finalPublished =
    updated.hscc_published_config && !isEmptyHsccConfig(updated.hscc_published_config)
      ? sanitizeHsccConfig(updated.hscc_published_config, seed)
      : null;

  const [program, surveys, regStats] = await Promise.all([
    loadEventProgramData(auth.service, eventId),
    loadAdminEventSurveysSummary(auth.service),
    loadEventRegistrationStatsAndRecent(
      auth.service,
      (updated.primary_survey_id as string | null) ?? null,
      8,
    ),
  ]);

  return NextResponse.json(
    buildAdminPortalPayload({
      request,
      row: updated,
      draftConfig: finalDraft,
      publishedConfig: finalPublished,
      speakers: program.speakers,
      sessionGroups: program.sessionGroups,
      sessions: program.sessions,
      regStats,
      surveys,
      permissions: {
        eventRole: auth.eventRole,
        isGlobalAdmin: auth.isGlobalAdmin,
        canWriteContent: auth.canWriteContent,
        canManageFormsPayos: auth.canManageFormsPayos,
        canReconcilePayments: auth.canReconcilePayments,
        canManageMembers: auth.canManageMembers,
      },
      migrationRequired: program.missingTables,
    }),
  );
}
