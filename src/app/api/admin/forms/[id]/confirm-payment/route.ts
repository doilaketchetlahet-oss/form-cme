import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import { isMissingPaymentPayerColumn } from "@/lib/server/payos";
import { UUID_RE } from "@/lib/server/duplicate-check";
import { sendCheckinEmail } from "@/lib/server/checkin-email";
import { getCanonicalSiteUrl } from "@/lib/site-url";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type ConfirmPaymentBody = {
  responseId?: string;
  reference?: string | null;
  paymentReference?: string | null;
  payerName?: string | null;
  paymentPayerName?: string | null;
  payerBank?: string | null;
  paymentPayerBank?: string | null;
  note?: string | null;
  sendEmail?: boolean;
};

type ExistingResponseRow = {
  id: string;
  survey_id: string;
  email: string | null;
  payment_status: string | null;
  payment_amount: number | null;
  payment_reference?: string | null;
  payment_raw?: Record<string, unknown> | null;
  paid_at?: string | null;
};

const NO_STORE = { "Cache-Control": "no-store" };

function cleanOptionalText(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

export async function POST(req: NextRequest, context: RouteContext) {
  const auth = await authorizeAdminApi(req, true);
  if ("error" in auth) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status, headers: NO_STORE },
    );
  }

  const { id: rawSurveyId } = await context.params;
  const surveyId = rawSurveyId?.trim() ?? "";
  if (!UUID_RE.test(surveyId)) {
    return NextResponse.json(
      { ok: false, error: "ID biểu mẫu không hợp lệ." },
      { status: 400, headers: NO_STORE },
    );
  }

  const body = (await req.json().catch(() => null)) as ConfirmPaymentBody | null;
  const responseId = typeof body?.responseId === "string" ? body.responseId.trim() : "";
  if (!UUID_RE.test(responseId)) {
    return NextResponse.json(
      { ok: false, error: "ID đăng ký không hợp lệ." },
      { status: 400, headers: NO_STORE },
    );
  }

  const supabase = auth.service;

  const { data: existingData, error: loadError } = await supabase
    .from("survey_responses")
    .select("id, survey_id, email, payment_status, payment_amount, payment_reference, payment_raw, paid_at")
    .eq("id", responseId)
    .eq("survey_id", surveyId)
    .maybeSingle();

  if (loadError) {
    return NextResponse.json(
      { ok: false, error: loadError.message },
      { status: 500, headers: NO_STORE },
    );
  }

  const existing = existingData as ExistingResponseRow | null;
  if (!existing) {
    return NextResponse.json(
      { ok: false, error: "Không tìm thấy đăng ký thuộc biểu mẫu này." },
      { status: 404, headers: NO_STORE },
    );
  }

  // Strictly idempotent: already paid rows never overwrite paid_at or re-send email.
  if (existing.payment_status === "paid") {
    return NextResponse.json(
      {
        ok: true,
        alreadyPaid: true,
        responseId: existing.id,
        paymentStatus: "paid",
        paidAt: existing.paid_at ?? null,
        emailSent: false,
      },
      { headers: NO_STORE },
    );
  }

  const now = new Date().toISOString();
  const reference =
    cleanOptionalText(body?.reference ?? body?.paymentReference, 120)
    ?? existing.payment_reference
    ?? null;
  const payerName = cleanOptionalText(body?.payerName ?? body?.paymentPayerName, 140);
  const payerBank = cleanOptionalText(body?.payerBank ?? body?.paymentPayerBank, 120);
  const note = cleanOptionalText(body?.note, 300);

  const prevRaw =
    existing.payment_raw && typeof existing.payment_raw === "object" && !Array.isArray(existing.payment_raw)
      ? existing.payment_raw
      : {};
  const nextRaw = {
    ...prevRaw,
    manualConfirm: {
      confirmedBy: auth.email,
      confirmedAt: now,
      ...(note ? { note } : {}),
    },
  };

  const basePatch = {
    payment_status: "paid" as const,
    paid_at: now,
    payment_reference: reference,
    payment_raw: nextRaw,
    payment_error: null,
  };

  const extendedPatch = {
    ...basePatch,
    ...(payerName ? { payment_payer_name: payerName } : {}),
    ...(payerBank ? { payment_payer_bank: payerBank } : {}),
    payment_transaction_datetime: now,
  };

  // Atomic `.neq("payment_status", "paid")` guarantees only ONE confirmation transitions and sends QR email.
  let updateRes = await supabase
    .from("survey_responses")
    .update(extendedPatch)
    .eq("id", responseId)
    .eq("survey_id", surveyId)
    .neq("payment_status", "paid")
    .select("id, email, payment_status, paid_at")
    .maybeSingle();

  if (updateRes.error && isMissingPaymentPayerColumn(updateRes.error)) {
    updateRes = await supabase
      .from("survey_responses")
      .update(basePatch)
      .eq("id", responseId)
      .eq("survey_id", surveyId)
      .neq("payment_status", "paid")
      .select("id, email, payment_status, paid_at")
      .maybeSingle();
  }

  if (updateRes.error) {
    return NextResponse.json(
      { ok: false, error: updateRes.error.message },
      { status: 500, headers: NO_STORE },
    );
  }

  const transitioned = updateRes.data as
    | { id: string; email: string | null; payment_status: string; paid_at: string | null }
    | null;

  if (!transitioned) {
    // Concurrent request already marked paid
    return NextResponse.json(
      {
        ok: true,
        alreadyPaid: true,
        responseId,
        paymentStatus: "paid",
        emailSent: false,
      },
      { headers: NO_STORE },
    );
  }

  let emailSent = false;
  let emailError: string | null = null;
  const shouldSendEmail = body?.sendEmail !== false;

  if (shouldSendEmail && transitioned.email) {
    const origin = getCanonicalSiteUrl(req.nextUrl.origin);
    const emailResult = await sendCheckinEmail({
      responseId: transitioned.id,
      checkinUrl: `${origin}/checkin/${transitioned.id}`,
      origin,
    });
    emailSent = emailResult.ok;
    if (!emailResult.ok) {
      emailError = emailResult.error || "Không gửi được email xác nhận QR.";
    }
  }

  return NextResponse.json(
    {
      ok: true,
      alreadyPaid: false,
      responseId: transitioned.id,
      paymentStatus: "paid",
      paidAt: transitioned.paid_at ?? now,
      emailSent,
      emailError,
    },
    { headers: NO_STORE },
  );
}
