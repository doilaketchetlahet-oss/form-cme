import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import {
  buildDefaultLandingConfig,
  normalizeCustomDomain,
  validateSlug,
  type LandingPresetId,
  type LandingStatus,
} from "@/lib/landing";
import {
  buildDefaultHsccConfig,
  HSCC_THEME_PRESETS,
  type HsccThemePresetId,
  type PortalMode,
} from "@/lib/hscc";
import {
  cleanupEventLandingAssets,
  ensureUniqueEventSlug,
  isMissingLandingColumnError,
} from "@/lib/server/event-landing";
import { isMissingHsccSchemaError, seedHsccSampleForEvent } from "@/lib/server/hscc-portal";
import { invalidateEventDomainCache } from "@/lib/server/event-domain-cache";
import { getPlatformRootHosts } from "@/lib/server/event-origin";
import type { PaymentConfig } from "@/lib/surveys";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type EventRow = {
  id: string;
  name: string;
  description?: string | null;
  event_date: string | null;
  event_end_date?: string | null;
  venue_name?: string | null;
  form_ids: string[];
  primary_survey_id?: string | null;
  slug?: string | null;
  custom_domain?: string | null;
  portal_mode?: PortalMode;
  landing_enabled?: boolean;
  landing_status?: LandingStatus;
  landing_published_at?: string | null;
  landing_updated_at?: string | null;
  from_name?: string | null;
  from_email?: string | null;
  reply_to?: string | null;
  created_at: string | null;
  updated_at: string | null;
};

const FULL_LIST_SELECT = [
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
  "landing_published_at",
  "landing_updated_at",
  "from_name",
  "from_email",
  "reply_to",
  "created_at",
  "updated_at",
].join(", ");

const MISSING_TABLE_HINT =
  "Chưa có bảng events. Hãy chạy file supabase/events.sql trong Supabase SQL editor rồi thử lại.";

function isMissingTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return error.code === "42P01"
    || error.code === "PGRST205"
    || message.includes("does not exist")
    || message.includes("could not find the table")
    || message.includes("schema cache");
}

function normalizeFormIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string" && item.length > 0))];
}

function normalizeEvent(row: EventRow) {
  const slug = row.slug ?? null;
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    event_date: row.event_date ?? null,
    event_end_date: row.event_end_date ?? null,
    venue_name: row.venue_name ?? null,
    form_ids: normalizeFormIds(row.form_ids),
    primary_survey_id: row.primary_survey_id ?? null,
    slug,
    custom_domain: row.custom_domain ?? null,
    portal_mode: (row.portal_mode === "builder" ? "builder" : "hscc") as PortalMode,
    landing_enabled: row.landing_enabled === undefined ? true : Boolean(row.landing_enabled),
    landing_status: (row.landing_status === "published" ? "published" : "draft") as LandingStatus,
    landing_published_at: row.landing_published_at ?? null,
    landing_updated_at: row.landing_updated_at ?? null,
    landing_url: slug ? `/e/${slug}` : null,
    portal_url: `/admin/events/${row.id}/portal`,
    from_name: row.from_name ?? null,
    from_email: row.from_email ?? null,
    reply_to: row.reply_to ?? null,
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
  };
}

export async function GET(request: Request) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { data, error } = await auth.service
    .from("events")
    .select(FULL_LIST_SELECT)
    .order("event_date", { ascending: true, nullsFirst: false })
    .order("updated_at", { ascending: false })
    .limit(200);

  if (error) {
    // Graceful pre-migration fallback if hscc-portal.sql not yet run (landing columns present, portal_mode missing)
    if (isMissingHsccSchemaError(error)) {
      const landingWithoutPortal = await auth.service
        .from("events")
        .select(
          "id, name, description, event_date, event_end_date, venue_name, form_ids, primary_survey_id, slug, custom_domain, landing_enabled, landing_status, landing_published_at, landing_updated_at, from_name, from_email, reply_to, created_at, updated_at",
        )
        .order("event_date", { ascending: true, nullsFirst: false })
        .order("updated_at", { ascending: false })
        .limit(200);
      if (!landingWithoutPortal.error) {
        return NextResponse.json({
          ok: true,
          portalMigrationRequired: true,
          events: ((landingWithoutPortal.data ?? []) as unknown as EventRow[]).map(normalizeEvent),
        });
      }
    }
    // Graceful pre-migration fallback if event-landing.sql or event-sender.sql not yet run
    if (isMissingLandingColumnError(error) || (error.message ?? "").toLowerCase().match(/from_name|from_email|reply_to/)) {
      const senderFallback = await auth.service
        .from("events")
        .select("id, name, event_date, form_ids, from_name, from_email, reply_to, created_at, updated_at")
        .order("event_date", { ascending: true, nullsFirst: false })
        .order("updated_at", { ascending: false })
        .limit(200);
      if (!senderFallback.error) {
        return NextResponse.json({
          ok: true,
          landingMigrationRequired: true,
          events: ((senderFallback.data ?? []) as unknown as EventRow[]).map(normalizeEvent),
        });
      }
      const baseFallback = await auth.service
        .from("events")
        .select("id, name, event_date, form_ids, created_at, updated_at")
        .order("event_date", { ascending: true, nullsFirst: false })
        .order("updated_at", { ascending: false })
        .limit(200);
      if (!baseFallback.error) {
        return NextResponse.json({
          ok: true,
          landingMigrationRequired: true,
          events: ((baseFallback.data ?? []) as unknown as EventRow[]).map(normalizeEvent),
        });
      }
    }
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MISSING_TABLE_HINT : error.message },
      { status: 500 },
    );
  }

  const events = ((data ?? []) as unknown as EventRow[]).map(normalizeEvent);
  return NextResponse.json({ ok: true, events });
}

type PostBody = {
  id?: string;
  name?: string;
  description?: string | null;
  event_date?: string | null;
  event_end_date?: string | null;
  venue_name?: string | null;
  form_ids?: unknown;
  primary_survey_id?: string | null;
  slug?: string | null;
  custom_domain?: string | null;
  portal_mode?: PortalMode;
  hscc_theme_preset?: HsccThemePresetId | string;
  seed_hscc_sample?: boolean;
  template_preset?: LandingPresetId | HsccThemePresetId;
  auto_create_form?: boolean;
  enable_payment?: boolean;
  payment_amount?: number;
  publish_immediately?: boolean;
  from_name?: string | null;
  from_email?: string | null;
  reply_to?: string | null;
};

export async function POST(request: Request) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const payload = (await request.json().catch(() => null)) as PostBody | null;
  const name = payload?.name?.trim();
  if (!name) {
    return NextResponse.json({ ok: false, error: "Cần tên sự kiện." }, { status: 400 });
  }

  const now = new Date().toISOString();
  const description = payload?.description?.trim() || null;
  const eventDate = payload?.event_date?.trim() || null;
  const eventEndDate = payload?.event_end_date?.trim() || null;
  const venueName = payload?.venue_name?.trim() || null;
  let formIds = normalizeFormIds(payload?.form_ids);
  let primarySurveyId: string | null =
    payload?.primary_survey_id && UUID_RE.test(payload.primary_survey_id)
      ? payload.primary_survey_id
      : null;

  if (primarySurveyId && !formIds.includes(primarySurveyId)) {
    formIds = [primarySurveyId, ...formIds];
  }

  const sender = {
    from_name: payload?.from_name?.trim() || null,
    from_email: payload?.from_email?.trim().toLowerCase() || null,
    reply_to: payload?.reply_to?.trim().toLowerCase() || null,
  };

  // Validate explicit slug if provided
  let explicitSlug: string | undefined;
  if (payload?.slug !== undefined && payload.slug !== null && payload.slug.trim() !== "") {
    const validated = validateSlug(payload.slug);
    if (!validated.ok) {
      return NextResponse.json({ ok: false, error: validated.error }, { status: 400 });
    }
    explicitSlug = validated.slug;
  }

  // Validate custom_domain if explicitly provided
  let validatedDomain: string | null | undefined;
  if (payload?.custom_domain !== undefined) {
    const domainRes = normalizeCustomDomain(payload.custom_domain, {
      platformHosts: [...getPlatformRootHosts()],
      allowLocalhostSubdomain: process.env.NODE_ENV !== "production",
    });
    if (!domainRes.ok) {
      return NextResponse.json({ ok: false, error: domainRes.error }, { status: 400 });
    }
    validatedDomain = domainRes.domain;
  }

  // ── UPDATE EXISTING EVENT ───────────────────────────────────────────────────
  if (payload?.id) {
    if (!UUID_RE.test(payload.id)) {
      return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
    }

    const { data: existing } = await auth.service
      .from("events")
      .select("id, slug, custom_domain, primary_survey_id")
      .eq("id", payload.id)
      .maybeSingle();

    const updatePatch: Record<string, unknown> = {
      name,
      event_date: eventDate,
      form_ids: formIds,
      ...sender,
      updated_at: now,
    };

    if (payload.description !== undefined) updatePatch.description = description;
    if (payload.event_end_date !== undefined) updatePatch.event_end_date = eventEndDate;
    if (payload.venue_name !== undefined) updatePatch.venue_name = venueName;
    if (payload.primary_survey_id !== undefined) updatePatch.primary_survey_id = primarySurveyId;

    if (explicitSlug) {
      const { data: slugConflict } = await auth.service
        .from("events")
        .select("id")
        .eq("slug", explicitSlug)
        .neq("id", payload.id)
        .maybeSingle();
      if (slugConflict) {
        return NextResponse.json({ ok: false, error: `Đường dẫn "/e/${explicitSlug}" đã được sự kiện khác sử dụng.` }, { status: 409 });
      }
      updatePatch.slug = explicitSlug;
    } else if (existing && !existing.slug) {
      updatePatch.slug = await ensureUniqueEventSlug(auth.service, name, payload.id);
    }

    if (validatedDomain !== undefined) {
      if (validatedDomain) {
        const { data: domainConflict } = await auth.service
          .from("events")
          .select("id")
          .eq("custom_domain", validatedDomain)
          .neq("id", payload.id)
          .maybeSingle();
        if (domainConflict) {
          return NextResponse.json({ ok: false, error: `Tên miền "${validatedDomain}" đang gắn với sự kiện khác.` }, { status: 409 });
        }
      }
      updatePatch.custom_domain = validatedDomain;
    }

    let { error } = await auth.service.from("events").update(updatePatch).eq("id", payload.id).select("id").maybeSingle();
    if (error && (isMissingLandingColumnError(error) || (error.message ?? "").toLowerCase().match(/from_name|from_email|reply_to/))) {
      const fallbackPatch = {
        name,
        event_date: eventDate,
        form_ids: formIds,
        updated_at: now,
      };
      ({ error } = await auth.service.from("events").update(fallbackPatch).eq("id", payload.id).select("id").maybeSingle());
    }
    if (error) {
      return NextResponse.json(
        { ok: false, error: isMissingTable(error) ? MISSING_TABLE_HINT : error.message },
        { status: 500 },
      );
    }

    if (existing?.custom_domain) invalidateEventDomainCache(String(existing.custom_domain));
    if (validatedDomain) invalidateEventDomainCache(validatedDomain);

    const finalSlug = (updatePatch.slug as string | undefined) ?? (existing?.slug as string | null) ?? null;
    return NextResponse.json({
      ok: true,
      id: payload.id,
      slug: finalSlug,
      landing_url: finalSlug ? `/e/${finalSlug}` : null,
    });
  }

  // ── CREATE NEW EVENT (+ AUTO-GENERATED LANDING PAGE) ────────────────────────
  if (explicitSlug) {
    const { data: slugConflict } = await auth.service
      .from("events")
      .select("id")
      .eq("slug", explicitSlug)
      .maybeSingle();
    if (slugConflict) {
      return NextResponse.json({ ok: false, error: `Đường dẫn "/e/${explicitSlug}" đã được sử dụng.` }, { status: 409 });
    }
  }
  if (validatedDomain) {
    const { data: domainConflict } = await auth.service
      .from("events")
      .select("id")
      .eq("custom_domain", validatedDomain)
      .maybeSingle();
    if (domainConflict) {
      return NextResponse.json({ ok: false, error: `Tên miền "${validatedDomain}" đang gắn với sự kiện khác.` }, { status: 409 });
    }
  }

  // Optional one-click registration form creation on event creation
  if (payload?.auto_create_form && !primarySurveyId) {
    const createdSurveyId = await autoCreateEventRegistrationForm(auth.service, {
      ownerId: auth.userId || auth.email,
      eventName: name,
      enablePayment: Boolean(payload.enable_payment),
      paymentAmount: payload.payment_amount,
    });
    if (createdSurveyId) {
      primarySurveyId = createdSurveyId;
      formIds = [...new Set([createdSurveyId, ...formIds])];
    }
  }

  let slug = explicitSlug ?? (await ensureUniqueEventSlug(auth.service, name));
  const portalMode: PortalMode = payload?.portal_mode === "builder" ? "builder" : "hscc";
  const requestedHsccPreset =
    typeof payload?.hscc_theme_preset === "string" && payload.hscc_theme_preset in HSCC_THEME_PRESETS
      ? (payload.hscc_theme_preset as HsccThemePresetId)
      : typeof payload?.template_preset === "string" && payload.template_preset in HSCC_THEME_PRESETS
        ? (payload.template_preset as HsccThemePresetId)
        : "botanical-green";
  const requestedLandingPreset: LandingPresetId =
    payload?.template_preset && !(payload.template_preset in HSCC_THEME_PRESETS)
      ? (payload.template_preset as LandingPresetId)
      : "medical-cme";
  const landingConfig = buildDefaultLandingConfig({
    name,
    description,
    eventDate,
    eventEndDate,
    venueName,
    primarySurveyId,
    presetId: requestedLandingPreset,
    organizerName: sender.from_name,
    contactEmail: sender.from_email,
  });
  const hsccConfig = buildDefaultHsccConfig({
    name,
    description,
    eventDate,
    eventEndDate,
    venueName,
    organizerName: sender.from_name,
    contactEmail: sender.from_email,
    themePreset: requestedHsccPreset,
  });

  const publishNow = Boolean(payload?.publish_immediately);
  const landingStatus: LandingStatus = publishNow ? "published" : "draft";

  const fullInsert = {
    name,
    description,
    event_date: eventDate,
    event_end_date: eventEndDate,
    venue_name: venueName,
    form_ids: formIds,
    primary_survey_id: primarySurveyId,
    slug,
    custom_domain: validatedDomain ?? null,
    portal_mode: portalMode,
    landing_enabled: true,
    landing_status: landingStatus,
    landing_config: landingConfig,
    landing_published_config: publishNow ? landingConfig : null,
    hscc_config: hsccConfig,
    hscc_published_config: publishNow ? hsccConfig : null,
    landing_published_at: publishNow ? now : null,
    landing_updated_at: now,
    ...sender,
    owner_email: auth.email,
    updated_at: now,
  };

  let { data, error } = await auth.service.from("events").insert(fullInsert).select("id, slug").single();

  // Retry once with random suffix on concurrent slug unique violation (23505)
  if (error?.code === "23505" && (error.message ?? "").toLowerCase().includes("slug") && !explicitSlug) {
    slug = `${slug.slice(0, 73)}-${randomBytes(2).toString("hex")}`;
    ({ data, error } = await auth.service
      .from("events")
      .insert({ ...fullInsert, slug })
      .select("id, slug")
      .single());
  }

  // Graceful fallback if hscc-portal.sql not yet run (landing columns exist, portal_mode/hscc_config missing)
  if (error && isMissingHsccSchemaError(error)) {
    const {
      portal_mode: _pm,
      hscc_config: _hc,
      hscc_published_config: _hpc,
      ...withoutHscc
    } = fullInsert;
    void _pm;
    void _hc;
    void _hpc;
    ({ data, error } = await auth.service
      .from("events")
      .insert({ ...withoutHscc, slug })
      .select("id, slug")
      .single());
  }

  // Graceful fallback if event-landing.sql not yet run
  if (error && (isMissingLandingColumnError(error) || (error.message ?? "").toLowerCase().match(/from_name|from_email|reply_to/))) {
    const legacyInsert = {
      name,
      event_date: eventDate,
      form_ids: formIds,
      owner_email: auth.email,
      updated_at: now,
    };
    const fallback = await auth.service.from("events").insert(legacyInsert).select("id").single();
    if (fallback.error || !fallback.data) {
      return NextResponse.json(
        { ok: false, error: isMissingTable(fallback.error) ? MISSING_TABLE_HINT : (fallback.error?.message ?? "Không tạo được sự kiện.") },
        { status: 500 },
      );
    }
    return NextResponse.json({
      ok: true,
      id: fallback.data.id,
      landingMigrationRequired: true,
      primary_survey_id: primarySurveyId,
    });
  }

  if (error || !data) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MISSING_TABLE_HINT : (error?.message ?? "Không tạo được sự kiện.") },
      { status: error?.code === "23505" ? 409 : 500 },
    );
  }

  if (validatedDomain) invalidateEventDomainCache(validatedDomain);

  // Optional starter HSCC program seeding (explicitly requested by UI; keeps minimal API tests zero-side-effect)
  if (portalMode === "hscc" && payload?.seed_hscc_sample === true) {
    await seedHsccSampleForEvent(auth.service, {
      id: data.id,
      name,
      description,
      event_date: eventDate,
      event_end_date: eventEndDate,
      venue_name: venueName,
    }).catch(() => {});
  }

  return NextResponse.json({
    ok: true,
    id: data.id,
    slug: data.slug ?? slug,
    primary_survey_id: primarySurveyId,
    portal_mode: portalMode,
    landing_status: landingStatus,
    landing_url: `/e/${data.slug ?? slug}`,
    portal_url: `/admin/events/${data.id}/portal`,
  });
}

export async function DELETE(request: Request) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: "Thiếu hoặc sai id sự kiện." }, { status: 400 });
  }

  const { data: existing } = await auth.service
    .from("events")
    .select("custom_domain")
    .eq("id", id)
    .maybeSingle();

  const { error } = await auth.service.from("events").delete().eq("id", id);
  if (error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MISSING_TABLE_HINT : error.message },
      { status: 500 },
    );
  }

  if (existing?.custom_domain) {
    invalidateEventDomainCache(String(existing.custom_domain));
  }
  void cleanupEventLandingAssets(auth.service, id).catch(() => {});

  return NextResponse.json({ ok: true });
}

async function autoCreateEventRegistrationForm(
  service: Parameters<typeof ensureUniqueEventSlug>[0],
  input: {
    ownerId: string;
    eventName: string;
    enablePayment: boolean;
    paymentAmount?: number;
  },
): Promise<string | null> {
  const formTitle = `Đăng ký tham dự — ${input.eventName}`;
  const { data: container, error: cErr } = await service
    .from("quizzes")
    .insert({
      owner_id: input.ownerId,
      title: formTitle,
      description: `Registration form for event ${input.eventName}`,
    })
    .select("id")
    .single();
  if (cErr || !container?.id) return null;

  const paymentConfig: PaymentConfig | null = input.enablePayment
    ? {
        enabled: true,
        amount: Math.max(2000, Math.round(Number(input.paymentAmount ?? 500_000) || 500_000)),
        itemName: `Vé tham dự ${input.eventName}`.slice(0, 80),
        description: `Phí đăng ký ${input.eventName}`.slice(0, 120),
        expiresInMinutes: 60,
        pricingMode: "fixed",
      }
    : null;

  const { data: survey, error: sErr } = await service
    .from("surveys")
    .insert({
      quiz_id: container.id,
      form_type: "registration",
      position: 0,
      title: formTitle,
      is_anonymous: true,
      thank_you_message: "Cảm ơn bạn đã đăng ký tham dự! Mã QR check-in đã được gửi tới email của bạn.",
      payment_config: paymentConfig,
    })
    .select("id")
    .single();

  if (sErr || !survey?.id) {
    await service.from("quizzes").delete().eq("id", container.id);
    return null;
  }

  const questions = [
    { id: randomUUID(), survey_id: survey.id, position: 0, type: "text", text: "Họ và tên", options: null, required: true, allow_multiple: false, show_if: null, is_hall_selector: false },
    { id: randomUUID(), survey_id: survey.id, position: 1, type: "choice", text: "Học vị / Chức danh", options: ["GS.TS", "PGS.TS", "TS.BS", "ThS.BS", "BS.CKII", "BS.CKI", "BS", "Dược sĩ / Điều dưỡng", "Khác"], required: false, allow_multiple: false, show_if: null, is_hall_selector: false },
    { id: randomUUID(), survey_id: survey.id, position: 2, type: "text", text: "Đơn vị công tác / Bệnh viện", options: null, required: true, allow_multiple: false, show_if: null, is_hall_selector: false },
    { id: randomUUID(), survey_id: survey.id, position: 3, type: "phone", text: "Số điện thoại", options: null, required: true, allow_multiple: false, show_if: null, is_hall_selector: false },
    { id: randomUUID(), survey_id: survey.id, position: 4, type: "text", text: "Email", options: null, required: true, allow_multiple: false, show_if: null, is_hall_selector: false },
  ];

  const { error: qErr } = await service.from("survey_questions").insert(questions);
  if (qErr) {
    await service.from("quizzes").delete().eq("id", container.id);
    return null;
  }

  return survey.id;
}
