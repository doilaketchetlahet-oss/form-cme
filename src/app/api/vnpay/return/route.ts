import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  getVnpayConfig,
  getVnpayResponseMessage,
  isVnpayPaymentSuccess,
  parseVnpayPayDate,
  parseVnpayTxnRefToOrderCode,
  verifyVnpaySignature,
} from "@/lib/server/vnpay";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import type { PaymentStatus, QRBranding } from "@/lib/surveys";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };

function createStrictServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type ReturnLookupRow = {
  id: string;
  survey_id: string;
  payment_status: PaymentStatus | null;
  payment_amount: number | null;
  payment_order_code: number | null;
  payment_checkout_url: string | null;
  payment_raw: Record<string, unknown> | null;
  submitted_at: string | null;
  paid_at: string | null;
  surveys?: {
    title?: string | null;
    checkin_theme?: { qr?: QRBranding | null } | null;
  } | null;
};

/**
 * Strictly READ-ONLY VNPAY Return URL verifier.
 * Verifies HMAC-SHA512 `vnp_SecureHash` and returns transaction receipt + current DB status.
 * NEVER updates `survey_responses` so VNPAY's server-to-server IPN always runs cleanly
 * without race conditions (mandatory for passing VNPAY SIT).
 */
export async function GET(req: NextRequest) {
  const config = getVnpayConfig();
  if (!config) {
    return NextResponse.json(
      { ok: false, error: "Thiếu cấu hình VNPAY trên server." },
      { status: 500, headers: NO_STORE },
    );
  }

  const verification = verifyVnpaySignature(req.nextUrl.searchParams, config.hashSecret);
  if (!verification.valid || verification.params.vnp_TmnCode !== config.tmnCode) {
    return NextResponse.json(
      {
        ok: true,
        validSignature: false,
        code: "97",
        message: getVnpayResponseMessage("97"),
      },
      { headers: NO_STORE },
    );
  }

  const params = verification.params;
  const vnpResponseCode = params.vnp_ResponseCode ?? "";
  const vnpTransactionStatus = params.vnp_TransactionStatus ?? "";
  const vnpTxnRef = params.vnp_TxnRef ?? "";
  const vnpTransactionNo = params.vnp_TransactionNo && params.vnp_TransactionNo !== "0"
    ? params.vnp_TransactionNo
    : null;
  const vnpBankCode = params.vnp_BankCode || null;
  const vnpCardType = params.vnp_CardType || null;
  const vnpBankTranNo = params.vnp_BankTranNo || null;
  const vnpOrderInfo = params.vnp_OrderInfo || null;
  const rawVnpAmount = Number(params.vnp_Amount ?? 0);
  const vnpAmountVnd = Number.isFinite(rawVnpAmount) && rawVnpAmount > 0 ? Math.round(rawVnpAmount / 100) : null;
  const vnpPayDateDisplay = parseVnpayPayDate(params.vnp_PayDate);
  const vnpSuccess = isVnpayPaymentSuccess(vnpResponseCode, vnpTransactionStatus);
  const vnpMessage = getVnpayResponseMessage(vnpResponseCode);

  const orderCode = parseVnpayTxnRefToOrderCode(vnpTxnRef);
  const supabase = createStrictServiceClient();

  let row: ReturnLookupRow | null = null;
  if (supabase && orderCode) {
    const { data } = await supabase
      .from("survey_responses")
      .select("id, survey_id, payment_status, payment_amount, payment_order_code, payment_checkout_url, payment_raw, submitted_at, paid_at, surveys(title, checkin_theme)")
      .eq("payment_order_code", orderCode)
      .maybeSingle();
    row = (data as ReturnLookupRow | null) ?? null;
  }

  const expectedAmount = row?.payment_amount != null ? Number(row.payment_amount) : null;
  const amountValid =
    row !== null
    && expectedAmount !== null
    && Number.isFinite(expectedAmount)
    && expectedAmount > 0
    && Number.isSafeInteger(rawVnpAmount)
    && rawVnpAmount === Math.round(expectedAmount) * 100;

  let eventSlug: string | null =
    row?.payment_raw && typeof row.payment_raw.eventSlug === "string" && row.payment_raw.eventSlug.trim()
      ? row.payment_raw.eventSlug.trim()
      : null;
  let eventName: string | null = null;

  if (supabase && row?.survey_id) {
    const { data: matchedEvent } = await supabase
      .from("events")
      .select("slug, name")
      .or(`primary_survey_id.eq.${row.survey_id},form_ids.cs.${JSON.stringify([row.survey_id])}`)
      .eq("landing_enabled", true)
      .eq("landing_status", "published")
      .limit(1)
      .maybeSingle();
    if (matchedEvent?.slug) {
      eventSlug = String(matchedEvent.slug);
      eventName = matchedEvent.name ? String(matchedEvent.name) : null;
    }
  }

  const paymentStatus: PaymentStatus | null = row ? (row.payment_status ?? "not_required") : null;
  const settled = paymentStatus === "paid" || paymentStatus === "not_required";
  const canonicalOrigin = getCanonicalSiteUrl(req.nextUrl.origin);

  return NextResponse.json(
    {
      ok: true,
      validSignature: true,
      vnpResponseCode,
      vnpTransactionStatus,
      vnpTxnRef,
      vnpTransactionNo,
      vnpBankCode,
      vnpCardType,
      vnpBankTranNo,
      vnpOrderInfo,
      vnpAmountVnd,
      vnpPayDateDisplay,
      vnpSuccess,
      vnpMessage,
      orderFound: Boolean(row),
      amountValid,
      responseId: row?.id ?? null,
      surveyId: row?.survey_id ?? null,
      surveyTitle: row?.surveys?.title || eventName || "Form đăng ký",
      paymentStatus,
      paymentAmount: expectedAmount,
      checkoutUrl: paymentStatus === "pending" ? (row?.payment_checkout_url ?? null) : null,
      checkinUrl: settled && row ? `${canonicalOrigin}/checkin/${row.id}` : null,
      qrStyle: settled ? (row?.surveys?.checkin_theme?.qr ?? null) : null,
      paidAt: row?.paid_at ?? null,
      eventSlug,
      eventName,
    },
    { headers: NO_STORE },
  );
}
