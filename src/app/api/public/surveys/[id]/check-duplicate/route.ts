import { NextRequest, NextResponse } from "next/server";
import {
  normalizeDuplicateValue,
  resolveDuplicateCheckQuestionIds,
  type DuplicateCheckQuestionLike,
  type DuplicateCheckSurveyLike,
} from "@/lib/duplicate-check";
import {
  UUID_RE,
  checkDuplicateRateLimit,
  createStrictServiceClient,
  extractClientIp,
  findDuplicateRegistration,
  toPublicDuplicateResponse,
} from "@/lib/server/duplicate-check";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type CheckDuplicateBody = {
  questionId?: string;
  value?: string;
};

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(req: NextRequest, context: RouteContext) {
  const { id: rawSurveyId } = await context.params;
  const surveyId = rawSurveyId?.trim() ?? "";
  if (!UUID_RE.test(surveyId)) {
    return NextResponse.json(
      { ok: false, error: "ID biểu mẫu không hợp lệ." },
      { status: 400, headers: NO_STORE },
    );
  }

  const clientIp = extractClientIp(req.headers);
  const rate = checkDuplicateRateLimit(clientIp, surveyId);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Bạn thao tác quá nhanh. Vui lòng đợi vài giây rồi thử lại." },
      {
        status: 429,
        headers: {
          ...NO_STORE,
          "Retry-After": String(rate.retryAfterSec),
        },
      },
    );
  }

  const body = (await req.json().catch(() => null)) as CheckDuplicateBody | null;
  const questionId = typeof body?.questionId === "string" ? body.questionId.trim() : "";
  const rawValue = typeof body?.value === "string" ? body.value.slice(0, 200) : "";

  if (!UUID_RE.test(questionId)) {
    return NextResponse.json(
      { ok: false, error: "ID câu hỏi không hợp lệ." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!rawValue.trim()) {
    return NextResponse.json({ ok: true, duplicate: false }, { headers: NO_STORE });
  }

  const supabase = createStrictServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Dịch vụ kiểm tra trùng lặp tạm thời chưa sẵn sàng." },
      { status: 503, headers: NO_STORE },
    );
  }

  const [{ data: survey, error: surveyError }, { data: questionRows, error: qError }] =
    await Promise.all([
      supabase
        .from("surveys")
        .select("id, form_type, checkin_theme, is_closed, close_at")
        .eq("id", surveyId)
        .maybeSingle(),
      supabase
        .from("survey_questions")
        .select("id, type, text")
        .eq("survey_id", surveyId),
    ]);

  if (surveyError || qError) {
    return NextResponse.json(
      { ok: false, error: "Không thể kiểm tra trùng lặp lúc này." },
      { status: 500, headers: NO_STORE },
    );
  }

  if (!survey) {
    return NextResponse.json(
      { ok: false, error: "Không tìm thấy biểu mẫu." },
      { status: 404, headers: NO_STORE },
    );
  }

  const surveyLike = survey as unknown as DuplicateCheckSurveyLike;
  const questions = (questionRows ?? []) as DuplicateCheckQuestionLike[];
  const activeMap = resolveDuplicateCheckQuestionIds(surveyLike, questions);

  // Anti-enumeration allowlist: refuse to probe questions that are not enabled for duplicate checks.
  const fieldKind = activeMap.get(questionId);
  if (!fieldKind) {
    return NextResponse.json({ ok: true, duplicate: false }, { headers: NO_STORE });
  }

  // Short-circuit incomplete input while typing without touching survey_responses.
  const normalized = normalizeDuplicateValue(rawValue, fieldKind);
  if (!normalized) {
    return NextResponse.json({ ok: true, duplicate: false }, { headers: NO_STORE });
  }

  const match = await findDuplicateRegistration(supabase, {
    surveyId,
    survey: surveyLike,
    questions,
    valuesByQuestionId: { [questionId]: rawValue },
    onlyQuestionId: questionId,
  });

  return NextResponse.json(toPublicDuplicateResponse(match), { headers: NO_STORE });
}
