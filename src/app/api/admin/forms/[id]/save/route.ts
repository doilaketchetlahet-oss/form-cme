import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import type { RegistrationFormSave } from "@/lib/forms";
import type { SurveyQuestionUpsert } from "@/lib/surveys";
import { normalizeSessionConfig, sessionQuestionChanged, validateSessionConfig } from "@/lib/checkin-sessions";
import type { CheckinTheme, PaymentConfig, SurveyQuestion } from "@/lib/surveys";
import { prizeFormError } from "@/lib/prize-draw";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const supabase = auth.service;
  const { id: surveyId } = await context.params;
  const payload = (await request.json().catch(() => null)) as RegistrationFormSave | null;
  const validationError = validatePayload(payload);
  if (validationError) {
    return NextResponse.json({ ok: false, error: validationError }, { status: 400 });
  }

  const { data: survey, error: loadError } = await supabase
    .from("surveys")
    .select("*")
    .eq("id", surveyId)
    .single();

  if (loadError) {
    return NextResponse.json({ ok: false, error: loadError.message }, { status: 500 });
  }

  if (!survey?.quiz_id) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy form." }, { status: 404 });
  }

  if (survey.prize_campaign_id) {
    if (payload!.form_type !== "feedback" || payload!.payment_config?.enabled || payload!.vip_checkin_enabled) {
      return NextResponse.json({ ok: false, error: "Form đang gắn vòng quay nhận quà: giữ loại khảo sát, không bật thanh toán hoặc khuôn mặt." }, { status: 400 });
    }
    const campaign = await supabase.from("prize_campaigns").select("phone_question_id").eq("id", survey.prize_campaign_id).maybeSingle();
    if (campaign.error || !campaign.data) {
      return NextResponse.json({ ok: false, error: "Không kiểm tra được chương trình quay quà. Vui lòng thử lại." }, { status: 503 });
    }
    const invalid = prizeFormError(payload!.questions as SurveyQuestion[], campaign.data.phone_question_id);
    if (invalid) return NextResponse.json({ ok: false, error: invalid }, { status: 400 });
  }

  const oldConfig = normalizeSessionConfig((survey.checkin_theme as CheckinTheme | null)?.sessionConfig);
  if (oldConfig?.questionId) {
    const { data: oldQuestions, error: questionsError } = await supabase.from("survey_questions").select("*").eq("survey_id", surveyId);
    if (questionsError) return NextResponse.json({ ok: false, error: questionsError.message }, { status: 500 });
    if (sessionQuestionChanged(oldConfig, (oldQuestions ?? []) as SurveyQuestion[], payload!.questions)) {
      const { count, error } = await supabase.from("survey_responses").select("id", { count: "exact", head: true }).eq("survey_id", surveyId);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      if (count) {
        return NextResponse.json({ ok: false, error: "Đã có người đăng ký. Giữ nguyên câu hỏi và thứ tự lựa chọn quyền tham dự để tránh đổi quyền của khách cũ." }, { status: 400 });
      }
    }
  }

  if (normalizeSessionConfig(payload!.checkin_theme?.sessionConfig)?.sessions.some((session) => session.checkHall)) {
    // Probe with an invalid action: proves the overload exists without reading or writing a guest.
    const { data, error } = await supabase.rpc("record_session_checkin", {
      p_survey_id: surveyId, p_response_id: "00000000-0000-0000-0000-000000000000",
      p_session_key: "migration-probe", p_action: "migration-probe", p_method: "qr", p_hall: null,
    });
    if (error || data?.code !== "bad_request") {
      return NextResponse.json({ ok: false, error: "Cần cập nhật database bằng supabase/checkin-sessions.sql trước khi bật kiểm tra hội trường theo buổi. Các buổi hiện tại vẫn dùng cấu hình đã lưu." }, { status: 503 });
    }
  }

  const surveyUpdate = {
    title: payload!.title.trim(),
    form_type: payload!.form_type,
    is_anonymous: true,
    thank_you_message: payload!.thank_you_message,
    banner_url: payload!.banner_url,
    redirect_url: payload!.redirect_url,
    redirect_delay: payload!.redirect_delay,
    checkin_pin: payload!.checkin_pin,
    checkin_theme: payload!.checkin_theme,
    scoring_config: payload!.scoring_config,
    payment_config: payload!.form_type === "registration" ? payload!.payment_config : null,
    vip_checkin_enabled: payload!.vip_checkin_enabled,
    is_closed: payload!.is_closed,
    close_at: payload!.close_at,
  };

  const { error: surveyError } = await supabase
    .from("surveys")
    .update(surveyUpdate)
    .eq("id", surveyId);

  if (surveyError) {
    const missingScoringConfig = isMissingColumn(surveyError, "scoring_config");
    const missingFormType = isMissingColumn(surveyError, "form_type");
    const missingPaymentConfig = isMissingColumn(surveyError, "payment_config");
    const missingClose = isMissingColumn(surveyError, "is_closed") || isMissingColumn(surveyError, "close_at");

    if (missingScoringConfig || missingFormType || missingPaymentConfig || missingClose) {
      if (payload!.scoring_config) {
        return NextResponse.json({
          ok: false,
          error: "Database chưa có cột scoring_config. Hãy chạy file supabase/scoring-config.sql trong Supabase SQL editor trước khi lưu cấu hình chấm điểm.",
        }, { status: 400 });
      }
      if (missingPaymentConfig && payload!.payment_config) {
        return NextResponse.json({
          ok: false,
          error: "Database chưa có cột payment_config. Hãy chạy file supabase/payos-payments.sql trong Supabase SQL editor trước khi bật thanh toán PayOS.",
        }, { status: 400 });
      }
      if (missingFormType && payload!.form_type !== "registration") {
        return NextResponse.json({
          ok: false,
          error: "Database chưa có cột form_type. Hãy chạy file supabase/form-types.sql trong Supabase SQL editor trước khi lưu loại form chấm điểm.",
        }, { status: 400 });
      }

      const fallbackUpdate = {
        title: surveyUpdate.title,
        ...(missingFormType ? {} : { form_type: surveyUpdate.form_type }),
        is_anonymous: surveyUpdate.is_anonymous,
        thank_you_message: surveyUpdate.thank_you_message,
        banner_url: surveyUpdate.banner_url,
        redirect_url: surveyUpdate.redirect_url,
        redirect_delay: surveyUpdate.redirect_delay,
        checkin_pin: surveyUpdate.checkin_pin,
        checkin_theme: surveyUpdate.checkin_theme,
        ...(missingScoringConfig ? {} : { scoring_config: surveyUpdate.scoring_config }),
        ...(missingPaymentConfig ? {} : { payment_config: surveyUpdate.payment_config }),
        vip_checkin_enabled: surveyUpdate.vip_checkin_enabled,
        ...(missingClose ? {} : { is_closed: surveyUpdate.is_closed, close_at: surveyUpdate.close_at }),
      };
      const { error: fallbackError } = await supabase
        .from("surveys")
        .update(fallbackUpdate)
        .eq("id", surveyId);

      if (fallbackError) {
        return NextResponse.json({ ok: false, error: fallbackError.message }, { status: 500 });
      }
    } else {
      return NextResponse.json({ ok: false, error: surveyError.message }, { status: 500 });
    }
  }

  const { error: quizError } = await supabase
    .from("quizzes")
    .update({ title: payload!.title.trim(), updated_at: new Date().toISOString() })
    .eq("id", survey.quiz_id);

  if (quizError) {
    return NextResponse.json({ ok: false, error: quizError.message }, { status: 500 });
  }

  const questionResult = await upsertSurveyQuestionsViaSupabase(supabase, surveyId, payload!.questions);
  if (!questionResult.ok) {
    return NextResponse.json({ ok: false, error: questionResult.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

function isMissingColumn(error: { code?: string; message?: string }, column: string) {
  const message = error.message?.toLowerCase() ?? "";
  return message.includes(column.toLowerCase()) && (
    error.code === "PGRST204"
    || message.includes("schema cache")
    || message.includes("column")
  );
}

function validatePayload(payload: RegistrationFormSave | null) {
  if (!payload) return "Dữ liệu lưu form không hợp lệ.";
  if (!payload.title?.trim()) return "Nhập tiêu đề form trước khi lưu.";
  if (!Array.isArray(payload.questions) || payload.questions.length === 0) return "Cần ít nhất một câu hỏi.";

  const emptyQuestion = payload.questions.findIndex(
    (q) => q.type !== "image_banner" && q.type !== "face_checkin" && !q.text?.trim(),
  );
  if (emptyQuestion >= 0) return `Câu ${emptyQuestion + 1} đang trống.`;

  const sessionError = validateSessionConfig(payload.checkin_theme?.sessionConfig, payload.questions);
  if (sessionError) return sessionError;

  if (payload.form_type === "registration" && payload.payment_config?.enabled) {
    const paymentError = validatePaymentConfigPayload(payload.payment_config);
    if (paymentError) return paymentError;
  }

  return null;
}

function validatePaymentConfigPayload(config: PaymentConfig): string | null {
  const rawDeadline = config.earlyBirdDeadline;
  if (
    rawDeadline !== undefined
    && rawDeadline !== null
    && rawDeadline !== ""
    && (typeof rawDeadline !== "string" || !Number.isFinite(Date.parse(rawDeadline.trim())))
  ) {
    return "Mốc thời gian ưu đãi Early Bird không hợp lệ.";
  }

  if (config.paymentMethod === "bank_transfer") {
    const bank = config.bankInfo;
    const bin = typeof bank?.bankBin === "string" ? bank.bankBin.replace(/\D/g, "") : "";
    const acc = typeof bank?.accountNumber === "string" ? bank.accountNumber.replace(/\s+/g, "") : "";
    const accName = typeof bank?.accountName === "string" ? bank.accountName.trim() : "";
    const bankName = typeof bank?.bankName === "string" ? bank.bankName.trim() : "";
    if (!/^\d{6}$/.test(bin) || !acc || !accName || !bankName) {
      return "Vui lòng nhập đầy đủ Ngân hàng (mã BIN 6 số), Số tài khoản và Tên tài khoản cho phương thức Chuyển khoản VietQR.";
    }
  }

  const baseAmount = Number(config.amount ?? 0);
  const afterAmount = Number(config.afterDeadlineAmount ?? 0);
  const hasFixed = (Number.isFinite(baseAmount) && baseAmount > 0)
    || (Number.isFinite(afterAmount) && afterAmount > 0);
  const tierId = typeof config.tierQuestionId === "string" ? config.tierQuestionId.trim() : "";
  const tierKeys = [
    ...Object.keys(config.tierAmounts ?? {}),
    ...Object.keys(config.tierAfterDeadlineAmounts ?? {}),
  ];
  const hasTiers = config.pricingMode === "by_choice" && !!tierId && tierKeys.length > 0;
  if (!hasFixed && !hasTiers) {
    return "Cấu hình mức phí thanh toán chưa hợp lệ.";
  }

  if (config.paymentMethod === "vnpay") {
    const checkVnpayAmount = (val: unknown, label: string): string | null => {
      if (val === undefined || val === null || val === "") return null;
      const num = Math.round(Number(val));
      if (!Number.isFinite(num) || num < 0) return `${label} không hợp lệ.`;
      if (num > 0 && num < 5000) return `${label} VNPAY-QR phải bằng 0đ hoặc tối thiểu 5.000đ.`;
      if (num >= 1_000_000_000) return `${label} VNPAY-QR phải nhỏ hơn 1 tỷ đồng.`;
      return null;
    };
    if (hasTiers) {
      for (const [key, val] of Object.entries(config.tierAmounts ?? {})) {
        const err = checkVnpayAmount(val, `Mức phí hạng #${Number(key) + 1}`);
        if (err) return err;
      }
      for (const [key, val] of Object.entries(config.tierAfterDeadlineAmounts ?? {})) {
        const err = checkVnpayAmount(val, `Mức phí sau mốc hạng #${Number(key) + 1}`);
        if (err) return err;
      }
    } else {
      const baseErr = checkVnpayAmount(config.amount, "Phí đăng ký");
      if (baseErr) return baseErr;
      const afterErr = checkVnpayAmount(config.afterDeadlineAmount, "Phí sau mốc ưu đãi");
      if (afterErr) return afterErr;
    }
  }

  return null;
}

async function upsertSurveyQuestionsViaSupabase(
  supabase: SupabaseClient,
  surveyId: string,
  questions: SurveyQuestionUpsert[],
): Promise<{ ok: boolean; error?: string }> {
  const { data: existing, error: loadError } = await supabase
    .from("survey_questions")
    .select("id")
    .eq("survey_id", surveyId);

  if (loadError) return { ok: false, error: loadError.message };

  const existingIds = new Set((existing ?? []).map((row) => row.id as string));
  const incomingIds = new Set(questions.filter((q) => q.id).map((q) => q.id as string));
  const toDelete = [...existingIds].filter((id) => !incomingIds.has(id));
  const toUpdate = questions.filter((q) => !!q.id && existingIds.has(q.id));
  const toInsert = questions.filter((q) => !q.id || !existingIds.has(q.id as string));

  // Upsert & insert BEFORE deleting removed questions so a mid-save failure
  // never permanently deletes existing questions.
  if (toUpdate.length > 0) {
    const updatePayload = toUpdate.map((q) => ({
      id: q.id!,
      survey_id: surveyId,
      position: questions.indexOf(q),
      type: q.type,
      text: q.text,
      options: q.options,
      required: q.required,
      allow_multiple: q.allow_multiple,
      show_if: q.show_if ?? null,
      is_hall_selector: q.is_hall_selector ?? false,
    }));
    const { error } = await supabase.from("survey_questions").upsert(updatePayload, { onConflict: "id" });
    if (error) return { ok: false, error: error.message };
  }

  if (toInsert.length > 0) {
    const insertPayload = toInsert.map((q) => ({
      ...(q.id ? { id: q.id } : {}),
      survey_id: surveyId,
      position: questions.indexOf(q),
      type: q.type,
      text: q.text,
      options: q.options,
      required: q.required,
      allow_multiple: q.allow_multiple,
      show_if: q.show_if ?? null,
      is_hall_selector: q.is_hall_selector ?? false,
    }));
    const { error } = await supabase.from("survey_questions").insert(insertPayload);
    if (error) return { ok: false, error: error.message };
  }

  if (toDelete.length > 0) {
    const { error } = await supabase.from("survey_questions").delete().eq("survey_id", surveyId).in("id", toDelete);
    if (error) return { ok: false, error: error.message };
  }

  return { ok: true };
}
