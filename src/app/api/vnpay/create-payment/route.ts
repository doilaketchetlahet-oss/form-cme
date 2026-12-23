import { NextRequest, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  createOrderCode,
  detectPaymentProvider,
  normalizePaymentConfig,
  resolvePaymentCharge,
} from "@/lib/server/payos";
import {
  VNPAY_MAX_AMOUNT_VND,
  VNPAY_MIN_AMOUNT_VND,
  buildVnpayPaymentUrl,
  extractVnpayClientIp,
  getVnpayConfig,
  isVnpayCheckoutExpired,
} from "@/lib/server/vnpay";
import { resolveSafeRequestOrigin } from "@/lib/server/event-origin";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import { sendCheckinEmail } from "@/lib/server/checkin-email";
import { findDuplicateRegistration } from "@/lib/server/duplicate-check";
import { applyUppercaseAnswersNormalization, isValidEmailAddress } from "@/lib/field-validation";
import type { DuplicateCheckQuestionLike, DuplicateCheckSurveyLike } from "@/lib/duplicate-check";
import {
  isTmh2027Survey,
  patchTmh2027InvoiceAnswer,
  resolveTmh2027PaymentMethod,
} from "@/lib/tmh2027-invoice";

export const runtime = "nodejs";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BANK_CODE_RE = /^[A-Za-z0-9]{2,20}$/;

type Body = {
  surveyId?: string;
  answers?: Record<string, string | number | number[]>;
  email?: string | null;
  name?: string | null;
  hall?: string | null;
  eventSlug?: string | null;
  bankCode?: string | null;
  locale?: "vn" | "en";
};

function createStrictServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Body | null;
  const surveyId = body?.surveyId?.trim();
  const rawAnswers = body?.answers;
  const email = body?.email?.trim().toLowerCase() || null;
  const hall = body?.hall?.trim() || null;
  const requestedEventSlug =
    typeof body?.eventSlug === "string" && SLUG_RE.test(body.eventSlug.trim())
      ? body.eventSlug.trim()
      : null;
  const requestedBankCode =
    typeof body?.bankCode === "string" && BANK_CODE_RE.test(body.bankCode.trim())
      ? body.bankCode.trim().toUpperCase()
      : null;
  const locale = body?.locale === "en" ? "en" : "vn";

  if (!surveyId || !rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) {
    return NextResponse.json({ ok: false, error: "Dữ liệu thanh toán không hợp lệ." }, { status: 400 });
  }
  let answers = rawAnswers;
  if (email && !isValidEmailAddress(email)) {
    return NextResponse.json(
      { ok: false, error: "Email chưa đúng định dạng (VD: ten@gmail.com)." },
      { status: 400 },
    );
  }

  const supabase = createStrictServiceClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Thiếu cấu hình Supabase server." }, { status: 500 });
  }

  const { data: survey, error: surveyError } = await supabase
    .from("surveys")
    .select("id, title, form_type, checkin_theme, payment_config, is_closed, close_at")
    .eq("id", surveyId)
    .single();

  if (surveyError || !survey) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy form." }, { status: 404 });
  }

  if (survey.form_type && survey.form_type !== "registration") {
    return NextResponse.json({ ok: false, error: "Form này không hỗ trợ thanh toán check-in." }, { status: 400 });
  }

  const closedNow =
    !!survey.is_closed
    || (!!survey.close_at && Date.parse(String(survey.close_at)) <= Date.now());
  if (closedNow) {
    return NextResponse.json({ ok: false, error: "Form đã đóng, không nhận thêm đăng ký mới." }, { status: 403 });
  }

  const paymentConfig = normalizePaymentConfig(survey.payment_config);
  if (!paymentConfig) {
    return NextResponse.json({ ok: false, error: "Form chưa bật thanh toán." }, { status: 400 });
  }
  if (paymentConfig.paymentMethod !== "vnpay") {
    return NextResponse.json(
      {
        ok: false,
        error:
          paymentConfig.paymentMethod === "bank_transfer"
            ? "Form này sử dụng chuyển khoản ngân hàng (VietQR), không dùng VNPAY."
            : "Form này đang cấu hình thanh toán qua PayOS, không dùng VNPAY.",
      },
      { status: 400 },
    );
  }

  // TMH 2027 only: guests who ask for an invoice must pay through PayOS, not VNPAY.
  let invoiceQuestions: { id: string; text: string | null; options: unknown }[] = [];
  if (isTmh2027Survey(surveyId)) {
    const { data: qs } = await supabase
      .from("survey_questions")
      .select("id, text, options")
      .eq("survey_id", surveyId);
    invoiceQuestions = (qs ?? []) as typeof invoiceQuestions;
    if (resolveTmh2027PaymentMethod(surveyId, paymentConfig.paymentMethod, invoiceQuestions, answers) !== "vnpay") {
      return NextResponse.json(
        { ok: false, error: "Bạn đã chọn xuất hóa đơn nên lệ phí được thanh toán qua mã QR PayOS, không dùng VNPAY." },
        { status: 400 },
      );
    }
  }

  const charge = resolvePaymentCharge(paymentConfig, answers);
  if (!charge.ok) {
    return NextResponse.json({ ok: false, error: charge.error }, { status: 400 });
  }

  type ExistingPaymentRow = {
    id: string;
    answers: Record<string, unknown> | null;
    payment_status: string | null;
    payment_amount: number | null;
    payment_link_id: string | null;
    payment_checkout_url: string | null;
    payment_raw: Record<string, unknown> | null;
    submitted_at: string | null;
  };

  let responseId: string | null = null;
  let existingRow: ExistingPaymentRow | null = null;

  if (email) {
    const { data: existing } = await supabase
      .from("survey_responses")
      .select("id, answers, payment_status, payment_amount, payment_link_id, payment_checkout_url, payment_raw, submitted_at")
      .eq("survey_id", surveyId)
      .ilike("email", email)
      .order("submitted_at", { ascending: true })
      .limit(1);

    const row = (existing?.[0] ?? null) as ExistingPaymentRow | null;
    if (row) {
      // Never expose an existing registration's responseId/QR on duplicate email.
      if (row.payment_status === "paid") {
        return NextResponse.json({ ok: true, duplicate: true, alreadyPaid: true });
      }
      if (row.payment_status === "not_required") {
        return NextResponse.json({
          ok: true,
          duplicate: true,
          alreadyPaid: true,
          alreadyRegisteredFree: true,
        });
      }

      // Compute charge from ORIGINAL stored answers so unauthenticated callers
      // cannot overwrite answers or downgrade ticket tier.
      const existingCharge = resolvePaymentCharge(
        paymentConfig,
        (row.answers ?? {}) as Record<string, unknown>,
      );
      const effectiveAmount = existingCharge.ok ? existingCharge.amount : (row.payment_amount ?? charge.amount);
      const isExistingVnpay = detectPaymentProvider(row) === "vnpay";
      const expired = isVnpayCheckoutExpired(row.payment_raw, row.submitted_at, paymentConfig.expiresInMinutes);
      const amountMatches = row.payment_amount === effectiveAmount;

      if (
        row.payment_status === "pending"
        && isExistingVnpay
        && row.payment_checkout_url
        && !expired
        && amountMatches
      ) {
        return NextResponse.json({
          ok: true,
          duplicate: true,
          paymentRequired: true,
          checkoutUrl: row.payment_checkout_url,
        });
      }

      existingRow = row;
      responseId = row.id;
    }
  }

  // Enforce non-email duplicate checks (phone, CCCD/CMND, custom fields) BEFORE inserting.
  if (!existingRow) {
    let surveyQuestions: DuplicateCheckQuestionLike[] = [];
    try {
      const qQuery = supabase.from("survey_questions");
      if (qQuery) {
        const qRes = await qQuery
          .select("id, type, text")
          .eq("survey_id", surveyId);
        if (!qRes?.error && Array.isArray(qRes?.data)) {
          surveyQuestions = qRes.data as DuplicateCheckQuestionLike[];
        }
      }
    } catch {
      // Minimal test mocks without survey_questions table fall through safely
    }

    if (surveyQuestions.length > 0) {
      answers = applyUppercaseAnswersNormalization(answers, surveyQuestions);
      const nonEmailDup = await findDuplicateRegistration(supabase, {
        surveyId,
        survey: survey as unknown as DuplicateCheckSurveyLike,
        questions: surveyQuestions,
        valuesByQuestionId: answers as Record<string, unknown>,
        excludeKinds: ["email"],
      });
      if (nonEmailDup.duplicate && nonEmailDup.status) {
        return NextResponse.json(
          {
            ok: false,
            duplicate: true,
            status: nonEmailDup.status,
            fieldKind: nonEmailDup.fieldKind,
            error: nonEmailDup.message || "Thông tin đăng ký đã tồn tại trước đó.",
          },
          { status: 409 },
        );
      }
    }
  }

  // Handle 0 VND complimentary tier on tiered-pricing forms
  if (!existingRow && charge.amount === 0) {
    const { data, error } = await supabase
      .from("survey_responses")
      .insert({
        survey_id: surveyId,
        answers,
        ...(email ? { email, email_status: "pending" } : {}),
        ...(hall ? { hall } : {}),
        payment_status: "not_required",
        payment_amount: 0,
      })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json({ ok: true, duplicate: true, alreadyPaid: true });
      }
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    if (!data?.id) {
      return NextResponse.json({ ok: false, error: "Không tạo được đăng ký." }, { status: 500 });
    }

    if (email) {
      const canonicalOrigin = getCanonicalSiteUrl(req.nextUrl.origin);
      void sendCheckinEmail({
        responseId: data.id,
        checkinUrl: `${canonicalOrigin}/checkin/${data.id}`,
        origin: canonicalOrigin,
      }).catch((err) => console.error("Free-tier checkin email failed:", err));
    }

    return NextResponse.json({
      ok: true,
      paymentRequired: false,
      responseId: data.id,
    });
  }

  const vnpayConfig = getVnpayConfig();
  if (!vnpayConfig) {
    return NextResponse.json(
      {
        ok: false,
        error: "Thiếu cấu hình VNPAY trên server. Vui lòng thêm VNPAY_TMN_CODE và VNPAY_HASH_SECRET.",
      },
      { status: 500 },
    );
  }

  // Compute final charge (using original answers when regenerating for an existing unpaid row)
  const finalCharge = existingRow
    ? resolvePaymentCharge(paymentConfig, (existingRow.answers ?? {}) as Record<string, unknown>)
    : charge;
  if (!finalCharge.ok || finalCharge.amount <= 0) {
    return NextResponse.json(
      {
        ok: false,
        error: finalCharge.ok ? "Số tiền thanh toán không hợp lệ." : finalCharge.error,
      },
      { status: 400 },
    );
  }

  if (finalCharge.amount < VNPAY_MIN_AMOUNT_VND || finalCharge.amount > VNPAY_MAX_AMOUNT_VND) {
    return NextResponse.json(
      {
        ok: false,
        error: `Số tiền thanh toán VNPAY phải từ ${VNPAY_MIN_AMOUNT_VND.toLocaleString("vi-VN")}đ đến dưới 1 tỷ đồng.`,
      },
      { status: 400 },
    );
  }

  if (existingRow && responseId) {
    // Regenerating an expired/cancelled/failed payment link: NEVER clobber existing answers/email/hall.
    // (TMH 2027 only: the invoice choice itself is updated, since it decides the gateway.)
    const invoicePatch = patchTmh2027InvoiceAnswer(
      surveyId,
      invoiceQuestions,
      existingRow.answers as Record<string, unknown> | null,
      answers as Record<string, unknown>,
    );
    const { error } = await supabase
      .from("survey_responses")
      .update({
        payment_status: "pending",
        payment_amount: finalCharge.amount,
        payment_error: null,
        ...(invoicePatch ? { answers: invoicePatch } : {}),
      })
      .eq("id", responseId)
      .neq("payment_status", "paid");
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  } else {
    const { data, error } = await supabase
      .from("survey_responses")
      .insert({
        survey_id: surveyId,
        answers,
        ...(email ? { email, email_status: "pending" } : {}),
        ...(hall ? { hall } : {}),
        payment_status: "pending",
        payment_amount: finalCharge.amount,
      })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          {
            ok: false,
            error: "Email này đang có một đăng ký chờ thanh toán. Vui lòng thử lại sau giây lát.",
          },
          { status: 409 },
        );
      }
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    if (!data?.id) {
      return NextResponse.json({ ok: false, error: "Không tạo được đăng ký thanh toán." }, { status: 500 });
    }
    responseId = data.id;
  }

  if (!responseId) {
    return NextResponse.json({ ok: false, error: "Không tạo được mã đăng ký thanh toán." }, { status: 500 });
  }

  const orderCode = await createUniqueOrderCode(supabase);
  const safeOrigin = await resolveSafeRequestOrigin(req, req.nextUrl.origin, supabase);
  const effectiveEventSlug = safeOrigin.eventSlug || requestedEventSlug;
  // Keep vnp_ReturnUrl clean without custom query params so VNPAY Return URL verification & SIT work cleanly.
  const returnUrl = `${safeOrigin.origin}/payment/vnpay-return`;
  const ipAddr = extractVnpayClientIp(req);

  const built = buildVnpayPaymentUrl(vnpayConfig, {
    orderCode,
    amountVnd: finalCharge.amount,
    orderInfo: paymentConfig.description || finalCharge.itemName || survey.title || "Thanh toan dang ky",
    returnUrl,
    ipAddr,
    expiresInMinutes: paymentConfig.expiresInMinutes,
    locale,
    bankCode: requestedBankCode,
  });

  const paymentRaw = {
    provider: "vnpay",
    tmnCode: built.tmnCode,
    txnRef: built.txnRef,
    createDate: built.createDate,
    expireDate: built.expireDate,
    expiredAt: built.expiredAt,
    orderInfo: built.orderInfo,
    amount: built.amountVnd,
    vnpAmount: built.vnpAmount,
    returnUrl: built.returnUrl,
    ...(effectiveEventSlug ? { eventSlug: effectiveEventSlug } : {}),
    ...(requestedBankCode ? { bankCode: requestedBankCode } : {}),
  };

  const { error: saveErr } = await supabase
    .from("survey_responses")
    .update({
      payment_status: "pending",
      payment_amount: built.amountVnd,
      payment_order_code: orderCode,
      payment_link_id: `vnpay:${built.createDate}`,
      payment_checkout_url: built.checkoutUrl,
      payment_raw: paymentRaw,
      payment_error: null,
      paid_at: null,
    })
    .eq("id", responseId)
    .neq("payment_status", "paid");

  if (saveErr) {
    return NextResponse.json(
      { ok: false, error: saveErr.message || "Không lưu được giao dịch VNPAY." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    duplicate: !!existingRow,
    paymentRequired: true,
    ...(existingRow ? {} : { responseId }),
    orderCode,
    checkoutUrl: built.checkoutUrl,
    expiredAt: built.expiredAt,
  });
}

async function createUniqueOrderCode(supabase: SupabaseClient) {
  for (let i = 0; i < 5; i++) {
    const orderCode = createOrderCode();
    const { data } = await supabase
      .from("survey_responses")
      .select("id")
      .eq("payment_order_code", orderCode)
      .maybeSingle();
    if (!data) return orderCode;
  }
  return createOrderCode();
}
