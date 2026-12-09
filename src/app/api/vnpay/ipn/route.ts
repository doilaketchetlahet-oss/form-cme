import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isMissingPaymentPayerColumn } from "@/lib/server/payos";
import {
  extractVnpayPayerDetails,
  getVnpayConfig,
  getVnpayResponseMessage,
  isVnpayPaymentSuccess,
  mapVnpayFailureStatus,
  parseVnpayTxnRefToOrderCode,
  verifyVnpaySignature,
} from "@/lib/server/vnpay";
import { sendCheckinEmail } from "@/lib/server/checkin-email";
import { getCanonicalSiteUrl } from "@/lib/site-url";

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

function ipnResponse(rspCode: string, message: string) {
  // VNPAY requires HTTP 200 with JSON { RspCode, Message } for all IPN outcomes.
  return NextResponse.json(
    { RspCode: rspCode, Message: message },
    { status: 200, headers: NO_STORE },
  );
}

type ExistingIpnRow = {
  id: string;
  survey_id: string;
  email: string | null;
  payment_status: string | null;
  payment_amount: number | null;
  payment_raw?: Record<string, unknown> | null;
};

/**
 * Official VNPAY v2.1.0 IPN (Instant Payment Notification) endpoint.
 * URL to register in VNPAY / VNPAY SIT: `<origin>/api/vnpay/ipn`
 *
 * Strictly validates in VNPAY-required order:
 * 1. HMAC-SHA512 checksum (`vnp_SecureHash`) & `vnp_TmnCode` -> RspCode `97`
 * 2. Order existence (`vnp_TxnRef`) -> RspCode `01`
 * 3. Exact amount (`vnp_Amount === payment_amount * 100`) -> RspCode `04`
 * 4. Idempotency (not already confirmed) -> RspCode `02`
 * 5. Atomic state update (`paid` or `cancelled`/`expired`/`failed`) + QR email -> RspCode `00`
 */
export async function GET(req: NextRequest) {
  try {
    const config = getVnpayConfig();
    const supabase = createStrictServiceClient();
    if (!config || !supabase) {
      return ipnResponse("99", "Server payment config missing");
    }

    const verification = verifyVnpaySignature(req.nextUrl.searchParams, config.hashSecret);
    if (!verification.valid) {
      return ipnResponse("97", "Invalid Checksum");
    }

    const params = verification.params;
    if (params.vnp_TmnCode !== config.tmnCode) {
      return ipnResponse("97", "Invalid Checksum");
    }

    const orderCode = parseVnpayTxnRefToOrderCode(params.vnp_TxnRef);
    if (!orderCode) {
      return ipnResponse("01", "Order not found");
    }

    const { data: existingData, error: lookupError } = await supabase
      .from("survey_responses")
      .select("id, survey_id, email, payment_status, payment_amount, payment_raw")
      .eq("payment_order_code", orderCode)
      .maybeSingle();

    if (lookupError) {
      console.error("VNPAY IPN order lookup error:", lookupError.message);
      return ipnResponse("99", "Unknown error");
    }

    const existing = existingData as ExistingIpnRow | null;
    if (!existing) {
      return ipnResponse("01", "Order not found");
    }

    const rawVnpAmount = Number(params.vnp_Amount);
    const expectedAmountVnd = Number(existing.payment_amount ?? 0);
    const expectedVnpAmount = Math.round(expectedAmountVnd) * 100;
    if (
      !Number.isSafeInteger(rawVnpAmount)
      || rawVnpAmount <= 0
      || !Number.isFinite(expectedAmountVnd)
      || expectedAmountVnd <= 0
      || rawVnpAmount !== expectedVnpAmount
    ) {
      return ipnResponse("04", "Invalid amount");
    }

    // Order already processed (paid, cancelled, failed, expired, or not_required) -> idempotent 02
    if (existing.payment_status !== "pending") {
      return ipnResponse("02", "Order already confirmed");
    }

    const prevRaw =
      existing.payment_raw && typeof existing.payment_raw === "object" && !Array.isArray(existing.payment_raw)
        ? existing.payment_raw
        : {};
    const mergedRaw = {
      ...prevRaw,
      provider: "vnpay",
      ipn: params,
      ipnReceivedAt: new Date().toISOString(),
    };

    const details = extractVnpayPayerDetails(params);
    const paidSuccess = isVnpayPaymentSuccess(
      params.vnp_ResponseCode,
      params.vnp_TransactionStatus,
    );
    const nextStatus = paidSuccess ? "paid" : mapVnpayFailureStatus(params.vnp_ResponseCode);
    const now = new Date().toISOString();

    const baseUpdate = {
      payment_status: nextStatus,
      payment_reference: details.reference,
      payment_raw: mergedRaw,
      paid_at: paidSuccess ? now : null,
      payment_error: paidSuccess ? null : getVnpayResponseMessage(params.vnp_ResponseCode),
    };

    const extendedUpdate = {
      ...baseUpdate,
      payment_payer_bank: details.payerBank,
      payment_payer_account: details.payerAccount,
      payment_transaction_datetime: details.transactionDateTime,
    };

    // Atomic guard `.eq("payment_status", "pending")` ensures only ONE IPN transitions and emails.
    let updateRes = await supabase
      .from("survey_responses")
      .update(extendedUpdate)
      .eq("id", existing.id)
      .eq("payment_status", "pending")
      .select("id, survey_id, email, payment_status")
      .maybeSingle();

    if (updateRes.error && isMissingPaymentPayerColumn(updateRes.error)) {
      updateRes = await supabase
        .from("survey_responses")
        .update(baseUpdate)
        .eq("id", existing.id)
        .eq("payment_status", "pending")
        .select("id, survey_id, email, payment_status")
        .maybeSingle();
    }

    if (updateRes.error) {
      console.error("VNPAY IPN update error:", updateRes.error.message);
      return ipnResponse("99", "Unknown error");
    }

    const updated = updateRes.data as { id?: string; email?: string | null } | null;
    if (!updated?.id) {
      // Another concurrent IPN already confirmed this order
      return ipnResponse("02", "Order already confirmed");
    }

    if (paidSuccess && updated.email) {
      try {
        const origin = getCanonicalSiteUrl(req.nextUrl.origin);
        const emailResult = await sendCheckinEmail({
          responseId: updated.id,
          checkinUrl: `${origin}/checkin/${updated.id}`,
          origin,
        });
        if (!emailResult.ok) {
          console.error("VNPAY IPN checkin email failed:", emailResult.error);
        }
      } catch (err) {
        console.error("VNPAY IPN checkin email exception:", err);
      }
    }

    return ipnResponse("00", "Confirm Success");
  } catch (err) {
    console.error("VNPAY IPN unexpected error:", err);
    return ipnResponse("99", "Unknown error");
  }
}
