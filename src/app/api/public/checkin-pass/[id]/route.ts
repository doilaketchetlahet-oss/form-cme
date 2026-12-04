import { NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/server/supabase-admin";
import { findAttendeeName } from "@/lib/email-template";
import { assignedHallForDisplay, type DisplayQuestion } from "@/lib/attendance-display";
import { arrivalSummary, canAttendSession, normalizeSessionConfig } from "@/lib/checkin-sessions";
import type { CheckinTheme, PaymentStatus, QRBranding } from "@/lib/surveys";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PublicCheckinPassSession {
  id: string;
  name: string;
  venue: string;
  eligible: boolean;
  checkedIn: boolean;
  checkedInAt: string | null;
}

export interface PublicCheckinPassPayload {
  id: string;
  surveyId: string;
  surveyTitle: string;
  submittedAt: string;
  guestName: string | null;
  hasHallSelector: boolean;
  assignedHall: string | null;
  checkedIn: boolean;
  checkedInAt: string | null;
  sessions: PublicCheckinPassSession[];
  qrStyle: QRBranding | null;
  paymentStatus: PaymentStatus;
  paymentAmount: number | null;
  paymentCheckoutUrl: string | null;
  theme: {
    conferenceName: string | null;
    date: string | null;
    venue: string | null;
    organizer: string | null;
    accentColor: string | null;
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json(
      { ok: false, error: "Mã check-in không hợp lệ." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const supabase = createSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Thiếu cấu hình Supabase server." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }

  type ResponseRow = {
    id: string;
    survey_id: string;
    submitted_at: string;
    answers: Record<string, string | number | number[]> | null;
    hall: string | null;
    checked_in: boolean | null;
    checked_in_at: string | null;
    session_checkins: Record<string, string> | null;
    payment_status?: PaymentStatus | null;
    payment_amount?: number | null;
    payment_checkout_url?: string | null;
  };

  let respResult = await supabase
    .from("survey_responses")
    .select(
      "id, survey_id, submitted_at, answers, hall, checked_in, checked_in_at, session_checkins, payment_status, payment_amount, payment_checkout_url",
    )
    .eq("id", id)
    .maybeSingle();

  if (respResult.error) {
    respResult = await supabase
      .from("survey_responses")
      .select("id, survey_id, submitted_at, answers, hall, checked_in, checked_in_at, session_checkins")
      .eq("id", id)
      .maybeSingle();
  }

  const resp = respResult.data as unknown as ResponseRow | null;
  if (respResult.error || !resp) {
    return NextResponse.json(
      { ok: false, error: "Không tìm thấy thông tin check-in." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const [{ data: survey }, { data: questions }] = await Promise.all([
    supabase
      .from("surveys")
      .select("id, title, checkin_theme, accent_color")
      .eq("id", resp.survey_id)
      .maybeSingle(),
    supabase
      .from("survey_questions")
      .select("id, text, type, options, is_hall_selector, position")
      .eq("survey_id", resp.survey_id)
      .order("position", { ascending: true }),
  ]);

  const theme = (survey?.checkin_theme ?? null) as CheckinTheme | null;
  const sessionConfig = normalizeSessionConfig(theme?.sessionConfig);
  const displayQuestions = (questions ?? []) as DisplayQuestion[];
  const answers = resp.answers ?? {};

  const guestName = findAttendeeName(answers, displayQuestions) || null;
  const hasHallSelector = displayQuestions.some((question) => question.is_hall_selector);
  const assignedHall = hasHallSelector
    ? assignedHallForDisplay(displayQuestions, { answers, hall: resp.hall }) || null
    : null;

  const arrival = arrivalSummary(resp, sessionConfig);
  const sessions: PublicCheckinPassSession[] = (sessionConfig?.sessions ?? []).map((session) => {
    const eligible = canAttendSession(sessionConfig, session.id, answers);
    const checkedInAt = resp.session_checkins?.[session.id] ?? null;
    return {
      id: session.id,
      name: session.name,
      venue: session.hall,
      eligible,
      checkedIn: Boolean(checkedInAt),
      checkedInAt,
    };
  });

  const paymentStatus: PaymentStatus = resp.payment_status ?? "not_required";
  const paymentCheckoutUrl =
    paymentStatus === "pending" && typeof resp.payment_checkout_url === "string" && resp.payment_checkout_url
      ? resp.payment_checkout_url
      : null;

  const pass: PublicCheckinPassPayload = {
    id: resp.id,
    surveyId: resp.survey_id,
    surveyTitle: survey?.title ?? "Sự kiện",
    submittedAt: resp.submitted_at,
    guestName,
    hasHallSelector,
    assignedHall,
    checkedIn: arrival.checked_in,
    checkedInAt: arrival.checked_in_at,
    sessions,
    qrStyle: theme?.qr ?? null,
    paymentStatus,
    paymentAmount: typeof resp.payment_amount === "number" ? resp.payment_amount : null,
    paymentCheckoutUrl,
    theme: {
      conferenceName: theme?.conferenceName?.trim() || null,
      date: theme?.date?.trim() || null,
      venue: theme?.venue?.trim() || null,
      organizer: theme?.organizer?.trim() || null,
      accentColor: theme?.accentColor?.trim() || survey?.accent_color || null,
    },
  };

  return NextResponse.json(
    { ok: true, pass },
    { headers: { "Cache-Control": "no-store" } },
  );
}
