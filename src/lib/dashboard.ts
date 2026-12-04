import { supabase } from "./supabase";
import { arrivalSummary, normalizeSessionConfig } from "./checkin-sessions";
import { listRegistrationForms, type RegistrationFormSummary } from "./forms";

export type DashboardResponseRow = {
  id?: string;
  survey_id: string;
  submitted_at: string;
  checked_in: boolean | null;
  checked_in_at: string | null;
  session_checkins?: Record<string, string> | null;
  email_status: string | null;
  payment_status: string | null;
  payment_amount: number | null;
};

export type DashboardLogRow = {
  id: string;
  survey_id: string;
  action: string;
  method: string;
  hall: string | null;
  created_at: string;
};

export type DashboardTotals = {
  formCount: number;
  totalResponses: number;
  totalCheckins: number;
  checkinToday: number;
  checkinRate: number;
  vipForms: number;
  revenue: number;
  paidCount: number;
  pendingPayments: number;
  emailFailed: number;
};

export type DashboardSeriesPoint = {
  date: string;
  label: string;
  registrations: number;
  checkins: number;
};

export type DashboardData = {
  forms: RegistrationFormSummary[];
  responses: DashboardResponseRow[];
  logs: DashboardLogRow[];
  pins: Record<string, string | null>;
  totals: DashboardTotals;
  series7d: DashboardSeriesPoint[];
  hasPin: Record<string, boolean>;
};

const EMPTY_TOTALS: DashboardTotals = {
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
};

function createEmptySeries(): DashboardSeriesPoint[] {
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - (6 - index));
    return day;
  });
  return days.map((day) => ({
    date: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`,
    label: `${day.getDate()}/${day.getMonth() + 1}`,
    registrations: 0,
    checkins: 0,
  }));
}

export function createEmptyDashboardData(): DashboardData {
  return {
    forms: [],
    responses: [],
    logs: [],
    pins: {},
    totals: { ...EMPTY_TOTALS },
    series7d: createEmptySeries(),
    hasPin: {},
  };
}

function isSameLocalDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

type SummaryApiPayload = {
  ok?: boolean;
  forms?: RegistrationFormSummary[];
  totals?: DashboardTotals;
  series7d?: DashboardSeriesPoint[];
  logs?: DashboardLogRow[];
  hasPin?: Record<string, boolean>;
};

async function fetchDashboardSummaryFromApi(formIds?: string[]): Promise<DashboardData | null> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return null;

    const params = new URLSearchParams();
    if (Array.isArray(formIds)) {
      params.set("formIds", formIds.join(","));
    }
    const query = params.toString();
    const response = await fetch(`/api/admin/dashboard/summary${query ? `?${query}` : ""}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => null)) as SummaryApiPayload | null;
    if (!response.ok || !payload?.ok) return null;

    const hasPin = payload.hasPin ?? {};
    const pins: Record<string, string | null> = {};
    for (const [id, configured] of Object.entries(hasPin)) {
      pins[id] = configured ? "configured" : null;
    }

    return {
      forms: payload.forms ?? [],
      responses: [],
      logs: payload.logs ?? [],
      pins,
      hasPin,
      totals: payload.totals ?? { ...EMPTY_TOTALS },
      series7d: payload.series7d ?? createEmptySeries(),
    };
  } catch {
    return null;
  }
}

export async function loadDashboardData(formIds?: string[]): Promise<DashboardData> {
  const fromApi = await fetchDashboardSummaryFromApi(formIds);
  if (fromApi) return fromApi;

  // Paginated client fallback when the server summary API is unavailable (e.g. missing service key locally).
  let forms = await listRegistrationForms();
  if (Array.isArray(formIds)) {
    const allowed = new Set(formIds);
    forms = forms.filter((form) => allowed.has(form.id));
  }
  if (forms.length === 0) return createEmptyDashboardData();

  const surveyIds = forms.map((form) => form.id);

  const [logsResult, surveysResult] = await Promise.all([
    supabase
      .from("checkin_logs")
      .select("id, survey_id, action, method, hall, created_at")
      .in("survey_id", surveyIds)
      .order("created_at", { ascending: false })
      .limit(12),
    supabase.from("surveys").select("id, checkin_pin, checkin_theme").in("id", surveyIds),
  ]);

  const pins: Record<string, string | null> = {};
  const hasPin: Record<string, boolean> = {};
  (surveysResult.data ?? []).forEach((row: { id: string; checkin_pin: string | null }) => {
    const configured = Boolean(row.checkin_pin && row.checkin_pin.trim());
    pins[row.id] = configured ? "configured" : null;
    hasPin[row.id] = configured;
  });
  const configs = new Map(
    (surveysResult.data ?? []).map((row) => [
      row.id,
      normalizeSessionConfig(row.checkin_theme?.sessionConfig),
    ]),
  );

  const responses: DashboardResponseRow[] = [];
  let useBasic = false;
  let after: string | undefined;
  while (true) {
    let data: unknown[] | null = null;
    let queryError: { message: string } | null = null;

    if (useBasic) {
      let query = supabase
        .from("survey_responses")
        .select("id, survey_id, submitted_at, checked_in, checked_in_at, session_checkins")
        .in("survey_id", surveyIds)
        .order("id", { ascending: true })
        .limit(500);
      if (after) query = query.gt("id", after);
      const res = await query;
      data = res.data;
      queryError = res.error;
    } else {
      let query = supabase
        .from("survey_responses")
        .select("id, survey_id, submitted_at, checked_in, checked_in_at, session_checkins, email_status, payment_status, payment_amount")
        .in("survey_id", surveyIds)
        .order("id", { ascending: true })
        .limit(500);
      if (after) query = query.gt("id", after);
      const res = await query;
      if (res.error) {
        useBasic = true;
        let retry = supabase
          .from("survey_responses")
          .select("id, survey_id, submitted_at, checked_in, checked_in_at, session_checkins")
          .in("survey_id", surveyIds)
          .order("id", { ascending: true })
          .limit(500);
        if (after) retry = retry.gt("id", after);
        const retryRes = await retry;
        data = retryRes.data;
        queryError = retryRes.error;
      } else {
        data = res.data;
        queryError = res.error;
      }
    }

    if (queryError || !data || data.length === 0) break;
    const batch = (data as DashboardResponseRow[]).map((row) => ({
      ...row,
      email_status: row.email_status ?? null,
      payment_status: row.payment_status ?? null,
      payment_amount: row.payment_amount ?? null,
      ...arrivalSummary(row, configs.get(row.survey_id) ?? null),
    }));
    responses.push(...batch);
    if (batch.length < 500) break;
    after = batch[batch.length - 1].id;
  }

  const today = new Date();
  const seriesDays = Array.from({ length: 7 }, (_, index) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - (6 - index));
    return day;
  });
  const series7d: DashboardSeriesPoint[] = seriesDays.map((day) => ({
    date: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`,
    label: `${day.getDate()}/${day.getMonth() + 1}`,
    registrations: 0,
    checkins: 0,
  }));

  let totalCheckins = 0;
  let checkinToday = 0;
  let revenue = 0;
  let paidCount = 0;
  let pendingPayments = 0;
  let emailFailed = 0;

  for (const row of responses) {
    if (row.checked_in) {
      totalCheckins += 1;
      if (row.checked_in_at) {
        const checkedAt = new Date(row.checked_in_at);
        if (isSameLocalDay(checkedAt, today)) checkinToday += 1;
        seriesDays.forEach((day, idx) => {
          if (isSameLocalDay(checkedAt, day)) series7d[idx].checkins += 1;
        });
      }
    }
    if (row.submitted_at) {
      const submittedAt = new Date(row.submitted_at);
      seriesDays.forEach((day, idx) => {
        if (isSameLocalDay(submittedAt, day)) series7d[idx].registrations += 1;
      });
    }
    if (row.payment_status === "paid") {
      paidCount += 1;
      revenue += Number(row.payment_amount) || 0;
    } else if (row.payment_status === "pending") {
      pendingPayments += 1;
    }
    if (row.email_status === "failed") emailFailed += 1;
  }

  const totalResponses = responses.length;
  const totals: DashboardTotals = {
    formCount: forms.length,
    totalResponses,
    totalCheckins,
    checkinToday,
    checkinRate: totalResponses > 0 ? Math.round((totalCheckins / totalResponses) * 100) : 0,
    vipForms: forms.filter((form) => form.vipCheckinEnabled).length,
    revenue,
    paidCount,
    pendingPayments,
    emailFailed,
  };

  return {
    forms,
    responses,
    logs: (logsResult.data ?? []) as DashboardLogRow[],
    pins,
    hasPin,
    totals,
    series7d,
  };
}
