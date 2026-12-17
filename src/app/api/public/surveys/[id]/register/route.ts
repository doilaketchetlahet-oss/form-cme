import { NextRequest, NextResponse } from "next/server";
import {
  buildDuplicateMessage,
  type DuplicateCheckQuestionLike,
  type DuplicateCheckSurveyLike,
} from "@/lib/duplicate-check";
import { findAttendeeName } from "@/lib/email-template";
import {
  applyUppercaseAnswersNormalization,
  isEmailFieldQuestion,
  isValidEmailAddress,
  validateEmailField,
} from "@/lib/field-validation";
import {
  formatBankTransferContent,
  isEarlyBirdActive,
  normalizePaymentConfig,
  resolvePaymentCharge,
} from "@/lib/payment-pricing";
import { sanitizeVietQRPurpose } from "@/lib/vietqr";
import {
  UUID_RE,
  createStrictServiceClient,
  findDuplicateRegistration,
} from "@/lib/server/duplicate-check";
import { sendCheckinEmail } from "@/lib/server/checkin-email";
import { getCanonicalSiteUrl } from "@/lib/site-url";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type RegisterBody = {
  answers?: Record<string, string | number | number[]>;
  email?: string | null;
  name?: string | null;
  hall?: string | null;
};

type QuestionRow = DuplicateCheckQuestionLike & {
  options?: string[] | null;
  required?: boolean;
  allow_multiple?: boolean;
  is_hall_selector?: boolean;
};

const NO_STORE = { "Cache-Control": "no-store" };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isMissingPaymentColumn(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    (msg.includes("payment_status") || msg.includes("payment_amount") || msg.includes("payment_raw"))
    && (
      error.code === "PGRST204"
      || error.code === "42703"
      || msg.includes("column")
      || msg.includes("schema cache")
    )
  );
}

export async function POST(req: NextRequest, context: RouteContext) {
  const { id: rawSurveyId } = await context.params;
  const surveyId = rawSurveyId?.trim() ?? "";
  if (!UUID_RE.test(surveyId)) {
    return NextResponse.json(
      { ok: false, error: "ID biểu mẫu không hợp lệ." },
      { status: 400, headers: NO_STORE },
    );
  }

  const body = (await req.json().catch(() => null)) as RegisterBody | null;
  const rawAnswers = body?.answers;
  if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) {
    return NextResponse.json(
      { ok: false, error: "Dữ liệu đăng ký không hợp lệ." },
      { status: 400, headers: NO_STORE },
    );
  }

  const supabase = createStrictServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Thiếu cấu hình Supabase server." },
      { status: 503, headers: NO_STORE },
    );
  }

  const [{ data: survey, error: surveyError }, { data: questionRows, error: qError }] =
    await Promise.all([
      supabase
        .from("surveys")
        .select("id, title, form_type, checkin_theme, payment_config, is_closed, close_at")
        .eq("id", surveyId)
        .maybeSingle(),
      supabase
        .from("survey_questions")
        .select("id, type, text, options, required, allow_multiple, is_hall_selector")
        .eq("survey_id", surveyId)
        .order("position", { ascending: true }),
    ]);

  if (surveyError || qError) {
    return NextResponse.json(
      { ok: false, error: "Không tải được thông tin biểu mẫu." },
      { status: 500, headers: NO_STORE },
    );
  }

  if (!survey) {
    return NextResponse.json(
      { ok: false, error: "Không tìm thấy biểu mẫu." },
      { status: 404, headers: NO_STORE },
    );
  }

  if (survey.form_type && survey.form_type !== "registration") {
    return NextResponse.json(
      { ok: false, error: "Biểu mẫu này không hỗ trợ đăng ký check-in." },
      { status: 400, headers: NO_STORE },
    );
  }

  const closedNow =
    !!survey.is_closed
    || (!!survey.close_at && Date.parse(String(survey.close_at)) <= Date.now());
  if (closedNow) {
    return NextResponse.json(
      { ok: false, error: "Form đã đóng, không nhận thêm đăng ký mới." },
      { status: 403, headers: NO_STORE },
    );
  }

  const paymentConfig = normalizePaymentConfig(survey.payment_config);
  if (paymentConfig && paymentConfig.paymentMethod === "payos") {
    return NextResponse.json(
      { ok: false, error: "Form này sử dụng thanh toán PayOS. Vui lòng thanh toán qua PayOS." },
      { status: 400, headers: NO_STORE },
    );
  }
  if (paymentConfig && paymentConfig.paymentMethod === "vnpay") {
    return NextResponse.json(
      { ok: false, error: "Form này sử dụng cổng thanh toán VNPAY-QR. Vui lòng thanh toán qua VNPAY." },
      { status: 400, headers: NO_STORE },
    );
  }

  const questions = (questionRows ?? []) as QuestionRow[];
  const answers = applyUppercaseAnswersNormalization(rawAnswers, questions);

  // Server-side validation for email fields so malformed emails cannot bypass client checks
  for (const q of questions) {
    if (!isEmailFieldQuestion(q)) continue;
    const rawEmailAns = answers[q.id];
    const emailErr = validateEmailField(rawEmailAns, Boolean(q.required));
    if (emailErr) {
      return NextResponse.json({ ok: false, error: emailErr }, { status: 400, headers: NO_STORE });
    }
  }
  if (typeof body?.email === "string" && body.email.trim() && !isValidEmailAddress(body.email)) {
    return NextResponse.json(
      { ok: false, error: "Email chưa đúng định dạng (VD: ten@gmail.com)." },
      { status: 400, headers: NO_STORE },
    );
  }

  // Derive authoritative email, name, phone, hall
  let email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email)) {
    email = "";
    for (const val of Object.values(answers)) {
      if (typeof val === "string" && EMAIL_RE.test(val.trim().toLowerCase())) {
        email = val.trim().toLowerCase();
        break;
      }
    }
  }
  const normEmail = email || null;

  const derivedName =
    findAttendeeName(answers as Record<string, unknown>, questions)
    || (typeof body?.name === "string" ? body.name.trim() : "");

  let phoneAnswer = "";
  const phoneQ = questions.find((q) => q.type === "phone");
  if (phoneQ && typeof answers[phoneQ.id] === "string") {
    phoneAnswer = String(answers[phoneQ.id]).trim();
  }

  let hallValue = typeof body?.hall === "string" && body.hall.trim() ? body.hall.trim() : null;
  if (!hallValue) {
    const hallQ = questions.find((q) => q.is_hall_selector && q.type === "choice");
    if (hallQ) {
      const rawHall = answers[hallQ.id];
      const idx = Array.isArray(rawHall) ? rawHall[0] : rawHall;
      if (typeof idx === "number" && hallQ.options?.[idx]) {
        hallValue = hallQ.options[idx];
      }
    }
  }

  // Enforce server-side duplicate check across ALL enabled fields (email, phone, CCCD, custom).
  // NEVER return matchedResponseId or QR credentials on duplicate!
  const dup = await findDuplicateRegistration(supabase, {
    surveyId,
    survey: survey as unknown as DuplicateCheckSurveyLike,
    questions,
    valuesByQuestionId: answers as Record<string, unknown>,
    email: normEmail,
  });

  if (dup.duplicate && dup.status) {
    return NextResponse.json(
      {
        ok: true,
        duplicate: true,
        status: dup.status,
        fieldKind: dup.fieldKind,
        message: dup.message,
        alreadyPaid: dup.status === "paid",
        alreadyRegisteredFree: dup.status === "registered",
      },
      { headers: NO_STORE },
    );
  }

  const nowMs = Date.now();
  let paymentStatus: "not_required" | "pending" = "not_required";
  let paymentAmount: number | null = null;
  let itemName: string | null = null;
  let transferContent: string | null = null;
  let paymentRaw: Record<string, unknown> | null = null;
  let earlyBird = false;

  if (paymentConfig && paymentConfig.paymentMethod === "bank_transfer") {
    const charge = resolvePaymentCharge(
      paymentConfig,
      answers as Record<string, unknown>,
      nowMs,
    );
    if (!charge.ok) {
      return NextResponse.json(
        { ok: false, error: charge.error },
        { status: 400, headers: NO_STORE },
      );
    }

    paymentAmount = charge.amount;
    itemName = charge.itemName;
    earlyBird = isEarlyBirdActive(paymentConfig, nowMs);

    if (charge.amount > 0) {
      paymentStatus = "pending";
      transferContent = formatBankTransferContent(
        paymentConfig.bankInfo?.transferTemplate,
        derivedName,
        null,
        { tierName: charge.itemName, phone: phoneAnswer },
      );
      paymentRaw = {
        method: "bank_transfer",
        transferContent,
        vietQrPurpose: sanitizeVietQRPurpose(transferContent),
        bankBin: paymentConfig.bankInfo?.bankBin ?? null,
        bankCode: paymentConfig.bankInfo?.bankCode ?? null,
        bankName: paymentConfig.bankInfo?.bankName ?? null,
        accountName: paymentConfig.bankInfo?.accountName ?? null,
        accountNumber: paymentConfig.bankInfo?.accountNumber ?? null,
        tierName: charge.itemName,
        tierIndex: charge.tierIndex,
        isEarlyBird: earlyBird,
        computedAt: new Date(nowMs).toISOString(),
      };
    } else {
      paymentStatus = "not_required";
    }
  }

  const insertPayload: Record<string, unknown> = {
    survey_id: surveyId,
    answers,
    ...(normEmail ? { email: normEmail, email_status: "pending" } : {}),
    ...(hallValue ? { hall: hallValue } : {}),
    ...(paymentConfig
      ? {
          payment_status: paymentStatus,
          payment_amount: paymentAmount,
          ...(paymentRaw ? { payment_raw: paymentRaw } : {}),
        }
      : {}),
  };

  let insertRes = await supabase
    .from("survey_responses")
    .insert(insertPayload)
    .select("id")
    .single();

  if (insertRes.error && !paymentConfig && isMissingPaymentColumn(insertRes.error)) {
    const basicPayload: Record<string, unknown> = {
      survey_id: surveyId,
      answers,
      ...(normEmail ? { email: normEmail, email_status: "pending" } : {}),
      ...(hallValue ? { hall: hallValue } : {}),
    };
    insertRes = await supabase
      .from("survey_responses")
      .insert(basicPayload)
      .select("id")
      .single();
  }

  if (insertRes.error) {
    if (insertRes.error.code === "23505") {
      const raceStatus = paymentStatus === "pending" ? "pending" : "registered";
      return NextResponse.json(
        {
          ok: true,
          duplicate: true,
          status: raceStatus,
          fieldKind: "email",
          message: buildDuplicateMessage(raceStatus, "email", "Email"),
          alreadyRegisteredFree: raceStatus === "registered",
        },
        { headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { ok: false, error: insertRes.error.message || "Không tạo được đăng ký." },
      { status: 500, headers: NO_STORE },
    );
  }

  const responseId = insertRes.data?.id as string | undefined;
  if (!responseId) {
    return NextResponse.json(
      { ok: false, error: "Không tạo được mã đăng ký." },
      { status: 500, headers: NO_STORE },
    );
  }

  // Only send QR check-in email immediately when payment is NOT required (free / 0 VND tier).
  // Bank-transfer pending registrations receive their QR check-in email after admin confirmation.
  if (paymentStatus === "not_required" && normEmail) {
    const canonicalOrigin = getCanonicalSiteUrl(req.nextUrl.origin);
    void sendCheckinEmail({
      responseId,
      checkinUrl: `${canonicalOrigin}/checkin/${responseId}`,
      origin: canonicalOrigin,
    }).catch((err) => console.error("Registration checkin email failed:", err));
  }

  return NextResponse.json(
    {
      ok: true,
      duplicate: false,
      responseId,
      paymentMethod: paymentConfig ? paymentConfig.paymentMethod : null,
      paymentRequired: paymentStatus === "pending",
      paymentStatus,
      paymentAmount,
      itemName,
      transferContent,
      bankInfo: paymentStatus === "pending" ? paymentConfig?.bankInfo ?? null : null,
      isEarlyBird: earlyBird,
    },
    { headers: NO_STORE },
  );
}
