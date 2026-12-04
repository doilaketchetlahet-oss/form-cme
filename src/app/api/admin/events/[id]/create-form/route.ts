import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import type { PaymentConfig } from "@/lib/surveys";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ id: string }>;
};

type CreateFormBody = {
  title?: string;
  enablePayment?: boolean;
  paymentAmount?: number;
  paymentItemName?: string;
  includeTicketTierQuestion?: boolean;
  tierOptions?: Array<{ label: string; amount: number }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { id: eventId } = await context.params;
  if (!UUID_RE.test(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const body = (await request.json().catch(() => ({}))) as CreateFormBody | null;

  const { data: eventRow, error: eventErr } = await auth.service
    .from("events")
    .select("id, name, form_ids")
    .eq("id", eventId)
    .maybeSingle();

  if (eventErr) {
    return NextResponse.json({ ok: false, error: eventErr.message }, { status: 500 });
  }
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const formTitle = body?.title?.trim() || `Đăng ký tham dự — ${eventRow.name}`;
  const ownerId = auth.userId || auth.email;

  // 1. Create container row in quizzes
  const { data: container, error: containerError } = await auth.service
    .from("quizzes")
    .insert({
      owner_id: ownerId,
      title: formTitle,
      description: `Registration form for event ${eventRow.name}`,
    })
    .select("id")
    .single();

  if (containerError || !container?.id) {
    return NextResponse.json(
      { ok: false, error: containerError?.message || "Không tạo được container cho form đăng ký." },
      { status: 500 },
    );
  }

  // 2. Build conference registration questions
  const tierQuestionId = randomUUID();
  const useTiers = !!body?.includeTicketTierQuestion
    || (Array.isArray(body?.tierOptions) && body!.tierOptions.length > 0);
  const resolvedTiers = Array.isArray(body?.tierOptions) && body!.tierOptions.length > 0
    ? body!.tierOptions
        .filter((t) => t && typeof t.label === "string" && t.label.trim())
        .slice(0, 10)
    : [
        { label: "Đại biểu tham dự hội nghị", amount: Math.max(0, Math.round(Number(body?.paymentAmount ?? 500_000) || 500_000)) },
        { label: "Đại biểu Hội nghị + Tiệc Gala", amount: 1_200_000 },
        { label: "Hội viên / Sinh viên Y khoa", amount: 300_000 },
      ];

  const enablePayment = !!body?.enablePayment;
  let paymentConfig: PaymentConfig | null = null;
  if (enablePayment) {
    if (useTiers) {
      const tierAmounts: Record<string, number> = {};
      const tierNames: Record<string, string> = {};
      resolvedTiers.forEach((tier, idx) => {
        tierAmounts[String(idx)] = Math.max(0, Math.round(Number(tier.amount) || 0));
        tierNames[String(idx)] = tier.label.trim().slice(0, 80);
      });
      paymentConfig = {
        enabled: true,
        amount: tierAmounts["0"] ?? 500_000,
        itemName: body?.paymentItemName?.trim() || `Phí tham dự ${eventRow.name}`.slice(0, 80),
        description: `Phí đăng ký ${eventRow.name}`.slice(0, 120),
        expiresInMinutes: 60,
        pricingMode: "by_choice",
        tierQuestionId,
        tierAmounts,
        tierNames,
      };
    } else {
      const amount = Math.max(2000, Math.round(Number(body?.paymentAmount ?? 500_000) || 500_000));
      paymentConfig = {
        enabled: true,
        amount,
        itemName: body?.paymentItemName?.trim() || `Vé tham dự ${eventRow.name}`.slice(0, 80),
        description: `Phí đăng ký ${eventRow.name}`.slice(0, 120),
        expiresInMinutes: 60,
        pricingMode: "fixed",
      };
    }
  }

  // 3. Create survey
  const { data: survey, error: surveyError } = await auth.service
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

  if (surveyError || !survey?.id) {
    await auth.service.from("quizzes").delete().eq("id", container.id);
    return NextResponse.json(
      { ok: false, error: surveyError?.message || "Không tạo được form đăng ký." },
      { status: 500 },
    );
  }

  const questions: Array<{
    id: string;
    survey_id: string;
    position: number;
    type: string;
    text: string;
    options: string[] | null;
    required: boolean;
    allow_multiple: boolean;
    show_if: null;
    is_hall_selector: boolean;
  }> = [
    {
      id: randomUUID(),
      survey_id: survey.id,
      position: 0,
      type: "text",
      text: "Họ và tên",
      options: null,
      required: true,
      allow_multiple: false,
      show_if: null,
      is_hall_selector: false,
    },
    {
      id: randomUUID(),
      survey_id: survey.id,
      position: 1,
      type: "choice",
      text: "Học vị / Chức danh",
      options: ["GS.TS", "PGS.TS", "TS.BS", "ThS.BS", "BS.CKII", "BS.CKI", "BS", "Dược sĩ / Điều dưỡng", "Khác"],
      required: false,
      allow_multiple: false,
      show_if: null,
      is_hall_selector: false,
    },
    {
      id: randomUUID(),
      survey_id: survey.id,
      position: 2,
      type: "text",
      text: "Đơn vị công tác / Bệnh viện",
      options: null,
      required: true,
      allow_multiple: false,
      show_if: null,
      is_hall_selector: false,
    },
    {
      id: randomUUID(),
      survey_id: survey.id,
      position: 3,
      type: "phone",
      text: "Số điện thoại",
      options: null,
      required: true,
      allow_multiple: false,
      show_if: null,
      is_hall_selector: false,
    },
    {
      id: randomUUID(),
      survey_id: survey.id,
      position: 4,
      type: "text",
      text: "Email",
      options: null,
      required: true,
      allow_multiple: false,
      show_if: null,
      is_hall_selector: false,
    },
  ];

  if (useTiers) {
    questions.push({
      id: tierQuestionId,
      survey_id: survey.id,
      position: questions.length,
      type: "choice",
      text: "Hạng vé tham dự",
      options: resolvedTiers.map((t) => t.label.trim()),
      required: true,
      allow_multiple: false,
      show_if: null,
      is_hall_selector: false,
    });
  }

  const { error: qErr } = await auth.service.from("survey_questions").insert(questions);
  if (qErr) {
    await auth.service.from("quizzes").delete().eq("id", container.id);
    return NextResponse.json({ ok: false, error: qErr.message }, { status: 500 });
  }

  // 4. Bind to event.primary_survey_id and event.form_ids
  const existingFormIds = Array.isArray(eventRow.form_ids)
    ? (eventRow.form_ids as unknown[]).filter((x): x is string => typeof x === "string" && x.length > 0)
    : [];
  const nextFormIds = [...new Set([survey.id, ...existingFormIds])];

  const { error: bindErr } = await auth.service
    .from("events")
    .update({
      primary_survey_id: survey.id,
      form_ids: nextFormIds,
      updated_at: new Date().toISOString(),
    })
    .eq("id", eventId);

  if (bindErr) {
    // Graceful fallback if primary_survey_id column not yet migrated
    const msg = (bindErr.message || "").toLowerCase();
    if (msg.includes("primary_survey_id")) {
      await auth.service
        .from("events")
        .update({ form_ids: nextFormIds, updated_at: new Date().toISOString() })
        .eq("id", eventId);
    } else {
      return NextResponse.json({ ok: false, error: bindErr.message }, { status: 500 });
    }
  }

  return NextResponse.json({
    ok: true,
    surveyId: survey.id,
    title: formTitle,
    paymentEnabled: enablePayment,
    tierQuestionId: useTiers ? tierQuestionId : null,
    formIds: nextFormIds,
  });
}
