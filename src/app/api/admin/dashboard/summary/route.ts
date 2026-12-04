import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import { arrivalSummary, normalizeSessionConfig, type CheckinSessionConfig } from "@/lib/checkin-sessions";
import type { CheckinTheme, SurveyFormType } from "@/lib/surveys";
import type { RegistrationFormSummary } from "@/lib/forms";

export const runtime = "nodejs";

const PAGE_SIZE = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VN_DATE_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toVnDateKey(input: string | Date | null | undefined): string | null {
  if (!input) return null;
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  return VN_DATE_FMT.format(date);
}

function buildLast7Days() {
  const todayKey = VN_DATE_FMT.format(new Date());
  const anchor = new Date(`${todayKey}T00:00:00Z`);
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(anchor);
    day.setUTCDate(anchor.getUTCDate() - (6 - index));
    const dateKey = day.toISOString().slice(0, 10);
    const [, month, dayNum] = dateKey.split("-");
    return {
      date: dateKey,
      label: `${Number(dayNum)}/${Number(month)}`,
      registrations: 0,
      checkins: 0,
    };
  });
}

function normalizeFormType(value: unknown): SurveyFormType {
  return value === "poster_scoring" || value === "feedback" ? value : "registration";
}

function isMissingColumn(error: { code?: string; message?: string } | null | undefined, column: string) {
  const message = error?.message?.toLowerCase() ?? "";
  return message.includes(column.toLowerCase()) && (
    error?.code === "PGRST204"
    || error?.code === "42703"
    || message.includes("schema cache")
    || message.includes("column")
  );
}

type SurveyRow = {
  id: string;
  quiz_id: string;
  title: string;
  form_type?: unknown;
  created_at: string;
  accent_color: string | null;
  vip_checkin_enabled: boolean | null;
  checkin_pin: string | null;
  checkin_theme: CheckinTheme | null;
};

type ResponseScanRow = {
  id: string;
  survey_id: string;
  submitted_at?: string | null;
  checked_in?: boolean | null;
  checked_in_at?: string | null;
  session_checkins?: Record<string, string> | null;
  email_status?: string | null;
  payment_status?: string | null;
  payment_amount?: number | null;
};

async function fetchAllContainers(service: SupabaseClient) {
  const rows: { id: string; title: string | null }[] = [];
  let after: string | undefined;
  while (true) {
    let query = service
      .from("quizzes")
      .select("id, title")
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    if (after) query = query.gt("id", after);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    rows.push(...(data as { id: string; title: string | null }[]));
    if (data.length < PAGE_SIZE) break;
    after = data[data.length - 1].id;
  }
  return rows;
}

async function fetchSurveys(service: SupabaseClient, filterIds: string[] | null): Promise<SurveyRow[]> {
  const fetchPage = async (includeFormType: boolean, after?: string) => {
    const cols = includeFormType
      ? "id, quiz_id, title, form_type, created_at, accent_color, vip_checkin_enabled, checkin_pin, checkin_theme"
      : "id, quiz_id, title, created_at, accent_color, vip_checkin_enabled, checkin_pin, checkin_theme";
    let query = service
      .from("surveys")
      .select(cols)
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    if (filterIds) query = query.in("id", filterIds);
    if (after) query = query.gt("id", after);
    return query;
  };

  let includeFormType = true;
  const rows: SurveyRow[] = [];
  let after: string | undefined;

  while (true) {
    let result = await fetchPage(includeFormType, after);
    if (result.error && includeFormType && isMissingColumn(result.error, "form_type")) {
      includeFormType = false;
      result = await fetchPage(false, after);
    }
    if (result.error) throw new Error(result.error.message);
    const batch = (result.data ?? []) as unknown as SurveyRow[];
    if (batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    after = batch[batch.length - 1].id;
  }

  rows.sort((a, b) => Date.parse(b.created_at || "") - Date.parse(a.created_at || ""));
  return rows;
}

async function fetchQuestionCounts(service: SupabaseClient, surveyIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (surveyIds.length === 0) return counts;

  let after: string | undefined;
  while (true) {
    let query = service
      .from("survey_questions")
      .select("id, survey_id")
      .in("survey_id", surveyIds)
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    if (after) query = query.gt("id", after);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as { id: string; survey_id: string }[];
    if (batch.length === 0) break;
    for (const row of batch) {
      counts.set(row.survey_id, (counts.get(row.survey_id) ?? 0) + 1);
    }
    if (batch.length < PAGE_SIZE) break;
    after = batch[batch.length - 1].id;
  }

  return counts;
}

export async function GET(request: Request) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") === "forms" ? "forms" : "full";
  const hasFormIdsParam = url.searchParams.has("formIds");
  const filterIds = hasFormIdsParam
    ? [...new Set(
        (url.searchParams.get("formIds") ?? "")
          .split(",")
          .map((item) => item.trim())
          .filter((item) => UUID_RE.test(item)),
      )]
    : null;

  const series7d = buildLast7Days();
  const todayKey = series7d[series7d.length - 1].date;

  if (hasFormIdsParam && (!filterIds || filterIds.length === 0)) {
    return NextResponse.json(
      {
        ok: true,
        forms: [] as RegistrationFormSummary[],
        totals: {
          formCount: 0,
          totalResponses: 0,
          totalCheckins: 0,
          checkinToday: 0,
          checkinRate: 0,
          vipForms: 0,
          revenue: 0,
          paidCount: 0,
          pendingPayments: 0,
          emailFailed: 0,
        },
        series7d,
        logs: [],
        hasPin: {},
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const [containers, surveys] = await Promise.all([
      fetchAllContainers(auth.service),
      fetchSurveys(auth.service, filterIds),
    ]);

    const containerById = new Map(containers.map((item) => [item.id, item]));
    const activeSurveys = surveys.filter((survey) => containerById.has(survey.quiz_id));

    if (activeSurveys.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          forms: [] as RegistrationFormSummary[],
          totals: {
            formCount: 0,
            totalResponses: 0,
            totalCheckins: 0,
            checkinToday: 0,
            checkinRate: 0,
            vipForms: 0,
            revenue: 0,
            paidCount: 0,
            pendingPayments: 0,
            emailFailed: 0,
          },
          series7d,
          logs: [],
          hasPin: {},
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const surveyIds = activeSurveys.map((survey) => survey.id);
    const sessionConfigBySurvey = new Map<string, CheckinSessionConfig | null>();
    const hasPin: Record<string, boolean> = {};
    let vipForms = 0;

    for (const survey of activeSurveys) {
      sessionConfigBySurvey.set(survey.id, normalizeSessionConfig(survey.checkin_theme?.sessionConfig));
      hasPin[survey.id] = Boolean(survey.checkin_pin && survey.checkin_pin.trim());
      if (survey.vip_checkin_enabled) vipForms += 1;
    }

    const questionCountsPromise = fetchQuestionCounts(auth.service, surveyIds);
    const logsPromise =
      mode === "full"
        ? auth.service
            .from("checkin_logs")
            .select("id, survey_id, action, method, hall, created_at")
            .in("survey_id", surveyIds)
            .order("created_at", { ascending: false })
            .limit(12)
        : Promise.resolve({ data: [], error: null });

    const responseCountBySurvey = new Map<string, number>();
    const checkinCountBySurvey = new Map<string, number>();
    const seriesByDate = new Map(series7d.map((point) => [point.date, point]));

    let totalResponses = 0;
    let totalCheckins = 0;
    let checkinToday = 0;
    let revenue = 0;
    let paidCount = 0;
    let pendingPayments = 0;
    let emailFailed = 0;

    // Paginate survey_responses strictly by id so we never hit PostgREST's 1,000-row cap.
    let useBasicSelect = false;
    let after: string | undefined;
    while (true) {
      let data: unknown[] | null = null;
      let queryError: { message: string } | null = null;

      if (mode === "forms") {
        let q = auth.service
          .from("survey_responses")
          .select("id, survey_id, checked_in, checked_in_at, session_checkins")
          .in("survey_id", surveyIds)
          .order("id", { ascending: true })
          .limit(PAGE_SIZE);
        if (after) q = q.gt("id", after);
        const res = await q;
        data = res.data;
        queryError = res.error;
      } else if (useBasicSelect) {
        let q = auth.service
          .from("survey_responses")
          .select("id, survey_id, submitted_at, checked_in, checked_in_at, session_checkins")
          .in("survey_id", surveyIds)
          .order("id", { ascending: true })
          .limit(PAGE_SIZE);
        if (after) q = q.gt("id", after);
        const res = await q;
        data = res.data;
        queryError = res.error;
      } else {
        let q = auth.service
          .from("survey_responses")
          .select("id, survey_id, submitted_at, checked_in, checked_in_at, session_checkins, email_status, payment_status, payment_amount")
          .in("survey_id", surveyIds)
          .order("id", { ascending: true })
          .limit(PAGE_SIZE);
        if (after) q = q.gt("id", after);
        const res = await q;
        if (res.error) {
          useBasicSelect = true;
          let retry = auth.service
            .from("survey_responses")
            .select("id, survey_id, submitted_at, checked_in, checked_in_at, session_checkins")
            .in("survey_id", surveyIds)
            .order("id", { ascending: true })
            .limit(PAGE_SIZE);
          if (after) retry = retry.gt("id", after);
          const retryRes = await retry;
          data = retryRes.data;
          queryError = retryRes.error;
        } else {
          data = res.data;
          queryError = res.error;
        }
      }

      if (queryError) throw new Error(queryError.message);
      const batch = (data ?? []) as ResponseScanRow[];
      if (batch.length === 0) break;

      for (const row of batch) {
        totalResponses += 1;
        responseCountBySurvey.set(row.survey_id, (responseCountBySurvey.get(row.survey_id) ?? 0) + 1);

        const arrival = arrivalSummary(row, sessionConfigBySurvey.get(row.survey_id) ?? null);
        if (arrival.checked_in) {
          totalCheckins += 1;
          checkinCountBySurvey.set(row.survey_id, (checkinCountBySurvey.get(row.survey_id) ?? 0) + 1);
          const checkinDateKey = toVnDateKey(arrival.checked_in_at);
          if (checkinDateKey === todayKey) checkinToday += 1;
          if (checkinDateKey) {
            const point = seriesByDate.get(checkinDateKey);
            if (point) point.checkins += 1;
          }
        }

        if (mode === "full") {
          const submittedKey = toVnDateKey(row.submitted_at);
          if (submittedKey) {
            const point = seriesByDate.get(submittedKey);
            if (point) point.registrations += 1;
          }
          if (row.payment_status === "paid") {
            paidCount += 1;
            revenue += Number(row.payment_amount) || 0;
          } else if (row.payment_status === "pending") {
            pendingPayments += 1;
          }
          if (row.email_status === "failed") {
            emailFailed += 1;
          }
        }
      }

      if (batch.length < PAGE_SIZE) break;
      after = batch[batch.length - 1].id;
    }

    const [questionCounts, logsResult] = await Promise.all([questionCountsPromise, logsPromise]);

    const forms: RegistrationFormSummary[] = activeSurveys.map((survey) => ({
      id: survey.id,
      containerId: survey.quiz_id,
      title: survey.title || containerById.get(survey.quiz_id)?.title || "Form đăng ký",
      formType: normalizeFormType(survey.form_type),
      createdAt: survey.created_at,
      responseCount: responseCountBySurvey.get(survey.id) ?? 0,
      checkinCount: checkinCountBySurvey.get(survey.id) ?? 0,
      questionCount: questionCounts.get(survey.id) ?? 0,
      vipCheckinEnabled: !!survey.vip_checkin_enabled,
      accentColor: survey.accent_color ?? null,
    }));

    const checkinRate = totalResponses > 0 ? Math.round((totalCheckins / totalResponses) * 100) : 0;

    return NextResponse.json(
      {
        ok: true,
        forms,
        totals: {
          formCount: forms.length,
          totalResponses,
          totalCheckins,
          checkinToday,
          checkinRate,
          vipForms,
          revenue,
          paidCount,
          pendingPayments,
          emailFailed,
        },
        series7d,
        logs: logsResult.data ?? [],
        hasPin,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Không tải được tổng quan hệ thống.",
      },
      { status: 500 },
    );
  }
}
