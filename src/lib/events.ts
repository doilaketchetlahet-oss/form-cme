import { supabase } from "./supabase";

export type EventLandingStatus = "draft" | "published";
export type EventPortalMode = "hscc" | "builder";

export type EventRecord = {
  id: string;
  name: string;
  description?: string | null;
  event_date: string | null;
  event_end_date?: string | null;
  venue_name?: string | null;
  form_ids: string[];
  from_name: string | null;
  from_email: string | null;
  reply_to: string | null;
  slug?: string | null;
  custom_domain?: string | null;
  portal_mode?: EventPortalMode;
  landing_enabled?: boolean;
  landing_status?: EventLandingStatus;
  primary_survey_id?: string | null;
  landing_published_at?: string | null;
  landing_updated_at?: string | null;
  landing_url?: string | null;
  portal_url?: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type ListEventsResult = {
  ok: boolean;
  events: EventRecord[];
  error?: string;
};

function normalizeEventRecord(raw: Partial<EventRecord> & { id: string; name: string }): EventRecord {
  const slug = typeof raw.slug === "string" && raw.slug.trim() ? raw.slug.trim() : null;
  const landingStatus: EventLandingStatus = raw.landing_status === "published" ? "published" : "draft";
  const portalMode: EventPortalMode = raw.portal_mode === "builder" ? "builder" : "hscc";
  const landingUrl =
    typeof raw.landing_url === "string" && raw.landing_url.trim()
      ? raw.landing_url.trim()
      : slug
        ? `/e/${slug}`
        : null;
  const portalUrl =
    typeof raw.portal_url === "string" && raw.portal_url.trim()
      ? raw.portal_url.trim()
      : `/admin/events/${raw.id}/portal`;

  return {
    id: raw.id,
    name: raw.name,
    description: raw.description ?? null,
    event_date: raw.event_date ?? null,
    event_end_date: raw.event_end_date ?? null,
    venue_name: raw.venue_name ?? null,
    form_ids: Array.isArray(raw.form_ids) ? raw.form_ids : [],
    from_name: raw.from_name ?? null,
    from_email: raw.from_email ?? null,
    reply_to: raw.reply_to ?? null,
    slug,
    custom_domain: raw.custom_domain ?? null,
    portal_mode: portalMode,
    landing_enabled: raw.landing_enabled !== false,
    landing_status: landingStatus,
    primary_survey_id: raw.primary_survey_id ?? null,
    landing_published_at: raw.landing_published_at ?? null,
    landing_updated_at: raw.landing_updated_at ?? null,
    landing_url: landingUrl,
    portal_url: portalUrl,
    created_at: raw.created_at ?? null,
    updated_at: raw.updated_at ?? null,
  };
}

export async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function listEventsResult(): Promise<ListEventsResult> {
  const token = await getAccessToken();
  if (!token) {
    return { ok: false, events: [], error: "Phiên đăng nhập đã hết hạn." };
  }
  try {
    const response = await fetch("/api/admin/events", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const result = (await response.json().catch(() => null)) as {
      ok?: boolean;
      events?: (Partial<EventRecord> & { id: string; name: string })[];
      error?: string;
    } | null;
    if (!response.ok || !result?.ok) {
      return {
        ok: false,
        events: [],
        error: result?.error ?? `Không tải được danh sách sự kiện (${response.status}).`,
      };
    }
    const events = (result.events ?? []).map(normalizeEventRecord);
    return { ok: true, events };
  } catch (error) {
    return {
      ok: false,
      events: [],
      error: error instanceof Error ? error.message : "Không kết nối được tới máy chủ sự kiện.",
    };
  }
}

export async function listEvents(): Promise<EventRecord[]> {
  const result = await listEventsResult();
  if (!result.ok && result.error) {
    console.warn("listEvents failed:", result.error);
  }
  return result.events;
}

export type SaveEventPayload = {
  id?: string;
  name: string;
  description?: string | null;
  event_date?: string | null;
  event_end_date?: string | null;
  venue_name?: string | null;
  form_ids?: string[];
  from_name?: string | null;
  from_email?: string | null;
  reply_to?: string | null;
  primary_survey_id?: string | null;
  slug?: string | null;
  custom_domain?: string | null;
  portal_mode?: EventPortalMode;
  hscc_theme_preset?: string;
  seed_hscc_sample?: boolean;
  template_preset?: string;
  /** Legacy alias for template_preset; forwarded as template_preset when template_preset is unset. */
  preset_id?: string;
  auto_create_form?: boolean;
  enable_payment?: boolean;
  payment_amount?: number;
  /** Convenience alias: positive fee enables PayOS with this VND amount on auto-created form. */
  auto_form_fee?: number;
  publish_immediately?: boolean;
};

export async function saveEvent(payload: SaveEventPayload): Promise<{
  ok: boolean;
  id?: string;
  slug?: string | null;
  primary_survey_id?: string | null;
  portal_mode?: EventPortalMode;
  landing_status?: EventLandingStatus;
  landing_url?: string | null;
  portal_url?: string | null;
  error?: string;
}> {
  const token = await getAccessToken();
  if (!token) return { ok: false, error: "Phiên đăng nhập đã hết hạn." };
  const templatePreset = payload.template_preset ?? payload.preset_id;
  const normalizedFee =
    typeof payload.payment_amount === "number"
      ? payload.payment_amount
      : typeof payload.auto_form_fee === "number"
        ? payload.auto_form_fee
        : undefined;
  const enablePayment =
    payload.enable_payment !== undefined
      ? payload.enable_payment
      : typeof normalizedFee === "number" && normalizedFee > 0
        ? true
        : undefined;
  const requestBody: Record<string, unknown> = {
    ...payload,
    ...(templatePreset ? { template_preset: templatePreset } : {}),
    ...(enablePayment !== undefined ? { enable_payment: enablePayment } : {}),
    ...(normalizedFee !== undefined ? { payment_amount: normalizedFee } : {}),
  };
  try {
    const response = await fetch("/api/admin/events", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
    });
    const result = (await response.json().catch(() => null)) as {
      ok?: boolean;
      id?: string;
      slug?: string | null;
      primary_survey_id?: string | null;
      portal_mode?: EventPortalMode;
      landing_status?: EventLandingStatus;
      landing_url?: string | null;
      portal_url?: string | null;
      error?: string;
    } | null;
    if (!response.ok || !result?.ok) {
      return { ok: false, error: result?.error ?? "Lưu sự kiện thất bại." };
    }
    return {
      ok: true,
      id: result.id,
      slug: result.slug ?? null,
      primary_survey_id: result.primary_survey_id ?? null,
      portal_mode: result.portal_mode === "builder" ? "builder" : "hscc",
      landing_status: result.landing_status,
      landing_url: result.landing_url ?? null,
      portal_url: result.portal_url ?? (result.id ? `/admin/events/${result.id}/portal` : null),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Lưu sự kiện thất bại.",
    };
  }
}

export async function deleteEvent(id: string): Promise<{ ok: boolean; error?: string }> {
  const token = await getAccessToken();
  if (!token) return { ok: false, error: "Phiên đăng nhập đã hết hạn." };
  try {
    const response = await fetch(`/api/admin/events?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!response.ok || !result?.ok) {
      return { ok: false, error: result?.error ?? "Xóa sự kiện thất bại." };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Xóa sự kiện thất bại.",
    };
  }
}
