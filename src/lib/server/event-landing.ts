import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  buildDefaultLandingConfig,
  isEmptyLandingConfig,
  isValidSlug,
  sanitizeLandingConfig,
  slugifyVietnamese,
  type LandingConfig,
  type LandingEventMeta,
  type LandingSeedInput,
  type LandingStatus,
  type LandingSurveySummary,
  type RegistrationSection,
} from "@/lib/landing";
import { normalizePaymentConfig } from "@/lib/server/payos";
import type { CheckinTheme, PaymentConfig, Survey, SurveyQuestion } from "@/lib/surveys";

const PREVIEW_TOKEN_DOMAIN = "event-landing-preview:v1:";
const DEFAULT_PREVIEW_TTL_SECONDS = 2 * 60 * 60; // 2 hours

/** Strict column allowlist for public event landing reads (never selects owner_email, sender fields, or form_ids). */
const PUBLIC_EVENT_SELECT = [
  "id",
  "name",
  "description",
  "event_date",
  "event_end_date",
  "venue_name",
  "slug",
  "custom_domain",
  "landing_enabled",
  "landing_status",
  "landing_config",
  "landing_published_config",
  "primary_survey_id",
  "landing_published_at",
].join(", ");

/** Safe survey columns for public embedded registration (excludes checkin_pin, smtp_account_id, email_*, pdf_template). */
const PUBLIC_SURVEY_SELECT = [
  "id",
  "quiz_id",
  "prize_campaign_id",
  "form_type",
  "position",
  "title",
  "is_anonymous",
  "thank_you_message",
  "banner_url",
  "accent_color",
  "redirect_url",
  "redirect_delay",
  "payment_config",
  "vip_checkin_enabled",
  "is_closed",
  "close_at",
  "created_at",
  "checkin_theme",
].join(", ");

export function createStrictEventServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey || url.includes("placeholder")) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getPreviewSigningSecret(): string | null {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
}

export function createEventPreviewToken(eventId: string, ttlSeconds = DEFAULT_PREVIEW_TTL_SECONDS): string {
  const secret = getPreviewSigningSecret();
  if (!secret) return "";
  const exp = Math.floor(Date.now() / 1000) + Math.max(60, ttlSeconds);
  const sig = createHmac("sha256", secret)
    .update(`${PREVIEW_TOKEN_DOMAIN}${eventId}:${exp}`)
    .digest("base64url");
  return `${exp}.${sig}`;
}

export function verifyEventPreviewToken(eventId: string, token: string | null | undefined): boolean {
  if (!token || typeof token !== "string") return false;
  const secret = getPreviewSigningSecret();
  if (!secret) return false;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const expStr = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!/^\d+$/.test(expStr) || !sig) return false;

  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp <= Math.floor(Date.now() / 1000)) return false;

  const expected = createHmac("sha256", secret)
    .update(`${PREVIEW_TOKEN_DOMAIN}${eventId}:${exp}`)
    .digest("base64url");

  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function ensureUniqueEventSlug(
  service: SupabaseClient,
  desiredOrName: string,
  excludeEventId?: string,
): Promise<string> {
  const base = slugifyVietnamese(desiredOrName, "su-kien");
  const { data } = await service
    .from("events")
    .select("id, slug")
    .like("slug", `${base}%`)
    .limit(50);

  const taken = new Set<string>();
  for (const row of (data ?? []) as Array<{ id: string; slug: string | null }>) {
    if (excludeEventId && row.id === excludeEventId) continue;
    if (row.slug) taken.add(row.slug.toLowerCase());
  }

  if (!taken.has(base)) return base;

  for (let i = 2; i <= 25; i++) {
    const candidate = `${base.slice(0, 76)}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }

  return `${base.slice(0, 73)}-${randomBytes(2).toString("hex")}`;
}

export function isMissingLandingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    (error.code === "PGRST204" || error.code === "42703" || msg.includes("column") || msg.includes("schema cache"))
    && (
      msg.includes("landing_config")
      || msg.includes("landing_status")
      || msg.includes("landing_enabled")
      || msg.includes("landing_published_config")
      || msg.includes("custom_domain")
      || msg.includes("primary_survey_id")
      || msg.includes("venue_name")
      || msg.includes("event_end_date")
      || msg.includes("slug")
    )
  );
}

export function seedFromEventRow(row: {
  name: string;
  description?: string | null;
  event_date?: string | null;
  event_end_date?: string | null;
  venue_name?: string | null;
  primary_survey_id?: string | null;
  from_name?: string | null;
  from_email?: string | null;
}): LandingSeedInput {
  return {
    name: row.name,
    description: row.description ?? null,
    eventDate: row.event_date ?? null,
    eventEndDate: row.event_end_date ?? null,
    venueName: row.venue_name ?? null,
    primarySurveyId: row.primary_survey_id ?? null,
    organizerName: row.from_name ?? null,
    contactEmail: row.from_email ?? null,
  };
}

export interface PublicEventLandingPayload {
  isPreview: boolean;
  event: {
    id: string;
    name: string;
    description: string | null;
    event_date: string | null;
    event_end_date: string | null;
    venue_name: string | null;
    slug: string;
    custom_domain: string | null;
    primary_survey_id: string | null;
    landing_published_at: string | null;
  };
  config: LandingConfig;
  primarySurvey: Survey | null;
  primarySurveyQuestions: SurveyQuestion[];
}

function sanitizePublicSurveyRow(raw: Record<string, unknown>): Survey {
  const rawTheme = (raw.checkin_theme ?? null) as CheckinTheme | null;
  const safeTheme: CheckinTheme | null = rawTheme
    ? {
        description: rawTheme.description ?? null,
        qr: rawTheme.qr,
        sessionConfig: rawTheme.sessionConfig ?? null,
        sessionsEnabled: rawTheme.sessionsEnabled,
        duplicateCheck: rawTheme.duplicateCheck ?? null,
        choiceDisplayStyles: rawTheme.choiceDisplayStyles ?? null,
        choiceOtherEnabled: rawTheme.choiceOtherEnabled ?? null,
        addressFieldEnabled: rawTheme.addressFieldEnabled ?? null,
      }
    : null;

  return {
    id: String(raw.id),
    quiz_id: String(raw.quiz_id ?? ""),
    prize_campaign_id: (raw.prize_campaign_id as string | null) ?? null,
    form_type: (raw.form_type === "poster_scoring" || raw.form_type === "feedback" ? raw.form_type : "registration"),
    position: Number(raw.position ?? 0),
    title: String(raw.title ?? "Form đăng ký"),
    is_anonymous: Boolean(raw.is_anonymous ?? true),
    thank_you_message: String(raw.thank_you_message ?? "Cảm ơn bạn đã đăng ký!"),
    banner_url: (raw.banner_url as string | null) ?? null,
    accent_color: (raw.accent_color as string | null) ?? null,
    redirect_url: (raw.redirect_url as string | null) ?? null,
    redirect_delay: Number(raw.redirect_delay ?? 5),
    // Explicitly redacted on public landing preloads:
    email_subject: null,
    email_body: null,
    checkin_pin: null,
    checkin_theme: safeTheme,
    scoring_config: null,
    payment_config: (raw.payment_config as PaymentConfig | null) ?? null,
    vip_checkin_enabled: Boolean(raw.vip_checkin_enabled),
    is_closed: Boolean(raw.is_closed),
    close_at: (raw.close_at as string | null) ?? null,
    created_at: String(raw.created_at ?? ""),
  };
}

export async function loadPublicSurveyBundle(
  service: SupabaseClient,
  surveyId: string | null | undefined,
): Promise<{ survey: Survey | null; questions: SurveyQuestion[] }> {
  if (!surveyId) return { survey: null, questions: [] };
  const [{ data: surveyRow }, { data: questionRows }] = await Promise.all([
    service.from("surveys").select(PUBLIC_SURVEY_SELECT).eq("id", surveyId).maybeSingle(),
    service.from("survey_questions").select("*").eq("survey_id", surveyId).order("position", { ascending: true }),
  ]);

  if (!surveyRow) return { survey: null, questions: [] };
  return {
    survey: sanitizePublicSurveyRow(surveyRow as unknown as Record<string, unknown>),
    questions: (questionRows ?? []) as SurveyQuestion[],
  };
}

export async function loadPublicEventLanding(input: {
  slug: string;
  previewToken?: string | null;
}): Promise<PublicEventLandingPayload | null> {
  const slug = input.slug?.trim().toLowerCase() ?? "";
  if (!isValidSlug(slug)) return null;

  const service = createStrictEventServiceClient();
  if (!service) return null;

  const { data, error } = await service
    .from("events")
    .select(PUBLIC_EVENT_SELECT)
    .eq("slug", slug)
    .maybeSingle();

  if (error || !data) return null;

  const row = data as unknown as {
    id: string;
    name: string;
    description: string | null;
    event_date: string | null;
    event_end_date: string | null;
    venue_name: string | null;
    slug: string;
    custom_domain: string | null;
    landing_enabled: boolean;
    landing_status: LandingStatus;
    landing_config: unknown;
    landing_published_config: unknown;
    primary_survey_id: string | null;
    landing_published_at: string | null;
  };

  const isPreview = Boolean(input.previewToken && verifyEventPreviewToken(row.id, input.previewToken));
  if (!isPreview && (!row.landing_enabled || row.landing_status !== "published")) {
    return null;
  }

  const seed = seedFromEventRow(row);
  const rawConfig = isPreview
    ? row.landing_config
    : (row.landing_published_config && !isEmptyLandingConfig(row.landing_published_config)
        ? row.landing_published_config
        : row.landing_config);

  const config = isEmptyLandingConfig(rawConfig)
    ? buildDefaultLandingConfig(seed)
    : sanitizeLandingConfig(rawConfig, seed);

  const registrationSection = config.sections.find(
    (s): s is RegistrationSection => s.type === "registration" && s.visible,
  );
  const activeSurveyId = registrationSection?.data.surveyId || row.primary_survey_id || null;
  const { survey, questions } = await loadPublicSurveyBundle(service, activeSurveyId);

  return {
    isPreview,
    event: {
      id: row.id,
      name: row.name,
      description: row.description ?? null,
      event_date: row.event_date ?? null,
      event_end_date: row.event_end_date ?? null,
      venue_name: row.venue_name ?? null,
      slug: row.slug,
      custom_domain: row.custom_domain ?? null,
      primary_survey_id: row.primary_survey_id ?? null,
      landing_published_at: row.landing_published_at ?? null,
    },
    config,
    primarySurvey: survey,
    primarySurveyQuestions: questions,
  };
}

export async function loadAdminEventSurveysSummary(service: SupabaseClient): Promise<LandingSurveySummary[]> {
  const { data } = await service
    .from("surveys")
    .select("id, title, form_type, is_closed, close_at, payment_config")
    .order("created_at", { ascending: false })
    .limit(200);

  return ((data ?? []) as Array<{
    id: string;
    title: string | null;
    form_type: string | null;
    is_closed: boolean | null;
    close_at: string | null;
    payment_config: PaymentConfig | null;
  }>).map((row) => {
    const pay = normalizePaymentConfig(row.payment_config);
    return {
      id: row.id,
      title: row.title || "Form đăng ký",
      formType: row.form_type === "poster_scoring" || row.form_type === "feedback" ? row.form_type : "registration",
      isClosed: Boolean(row.is_closed),
      closeAt: row.close_at ?? null,
      paymentEnabled: Boolean(pay?.enabled),
      paymentAmount: pay ? pay.amount : null,
      paymentItemName: pay ? pay.itemName : null,
      pricingMode: pay?.pricingMode,
      tierQuestionId: pay?.tierQuestionId ?? null,
      tierAmounts: pay?.pricingMode === "by_choice" ? pay.tierAmounts : null,
      tierNames: pay?.pricingMode === "by_choice" ? pay.tierNames : null,
    };
  });
}

export function normalizeEventMeta(row: Record<string, unknown>): LandingEventMeta {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    description: (row.description as string | null) ?? null,
    event_date: (row.event_date as string | null) ?? null,
    event_end_date: (row.event_end_date as string | null) ?? null,
    venue_name: (row.venue_name as string | null) ?? null,
    slug: (row.slug as string | null) ?? null,
    custom_domain: (row.custom_domain as string | null) ?? null,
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

export async function cleanupEventLandingAssets(service: SupabaseClient, eventId: string): Promise<void> {
  const slots = ["hero", "avatar", "logo", "gallery", "og", "favicon", "section", "docs"];
  await Promise.allSettled(
    slots.map(async (slot) => {
      const prefix = `events/${eventId}/${slot}`;
      const { data: files } = await service.storage.from("event-landing-assets").list(prefix, { limit: 200 });
      if (files && files.length > 0) {
        await service.storage
          .from("event-landing-assets")
          .remove(files.map((f) => `${prefix}/${f.name}`));
      }
    }),
  );
}
