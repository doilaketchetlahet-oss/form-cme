import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createPayOSClient } from "@/lib/server/payos";
import { sendCheckinEmail } from "@/lib/server/checkin-email";
import { getCanonicalSiteUrl } from "@/lib/site-url";

export const runtime = "nodejs";

function createStrictServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET() {
  return NextResponse.json({ ok: true, endpoint: "payos-webhook" });
}

export async function POST(req: NextRequest) {
  const payload = await req.json().catch(() => null);
  const payos = createPayOSClient();
  const supabase = createStrictServiceClient();

  if (!payos || !supabase) {
    return NextResponse.json({ ok: false, error: "Server payment config missing" }, { status: 500 });
  }

  try {
    const data = await payos.webhooks.verify(payload);
    const isPaid = payload?.success === true && data.code === "00";

    // Look up existing order first to validate expected amount and support PayOS webhook verification pings.
    const { data: existing, error: lookupError } = await supabase
      .from("survey_responses")
      .select("id, survey_id, email, payment_status, payment_amount")
      .eq("payment_order_code", data.orderCode)
      .maybeSingle();

    if (lookupError) {
      return NextResponse.json({ ok: false, error: lookupError.message }, { status: 500 });
    }
    if (!existing) {
      // PayOS sends synthetic test order codes (e.g. 123) when registering webhook URLs.
      return NextResponse.json({ ok: true, ignored: "order_not_found" });
    }

    if (existing.payment_status === "paid") {
      return NextResponse.json({ ok: true, alreadyPaid: true });
    }

    const expectedAmount = Number(existing.payment_amount ?? 0);
    const paidAmount = Number(data.amount ?? 0);
    const amountMismatch = isPaid && expectedAmount > 0 && (!Number.isFinite(paidAmount) || paidAmount < expectedAmount);

    const nextStatus = isPaid && !amountMismatch ? "paid" : "failed";
    const now = new Date().toISOString();
    const baseUpdate = {
      payment_status: nextStatus,
      payment_link_id: data.paymentLinkId,
      payment_reference: data.reference,
      payment_raw: payload,
      paid_at: nextStatus === "paid" ? now : null,
      payment_error: amountMismatch ? `Số tiền nhận (${paidAmount}) thấp hơn mức phí (${expectedAmount}).` : null,
    };

    // Atomic guard `.neq("payment_status", "paid")` guarantees only ONE transition sends the QR email.
    let updateResult = await supabase
      .from("survey_responses")
      .update({
        ...baseUpdate,
        payment_payer_name: data.counterAccountName ?? null,
        payment_payer_bank: data.counterAccountBankName ?? data.counterAccountBankId ?? null,
        payment_payer_account: data.counterAccountNumber ?? null,
        payment_transaction_datetime: data.transactionDateTime ?? null,
      })
      .eq("id", existing.id)
      .neq("payment_status", "paid")
      .select("id, survey_id, email, payment_status")
      .maybeSingle();

    if (updateResult.error && isMissingPaymentPayerColumn(updateResult.error)) {
      updateResult = await supabase
        .from("survey_responses")
        .update(baseUpdate)
        .eq("id", existing.id)
        .neq("payment_status", "paid")
        .select("id, survey_id, email, payment_status")
        .maybeSingle();
    }

    const { data: updated, error } = updateResult;
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    // Call sendCheckinEmail directly in-process: avoids 15-min anon expiry, avoids
    // custom-domain/deployment-protection self-HTTP failures, and uses authoritative
    // DB name, event sender, QR branding, and PDF invitation attachments.
    if (nextStatus === "paid" && updated?.id && updated.email) {
      const origin = getCanonicalSiteUrl(req.nextUrl.origin);
      const emailResult = await sendCheckinEmail({
        responseId: updated.id,
        checkinUrl: `${origin}/checkin/${updated.id}`,
        origin,
      });
      if (!emailResult.ok) {
        console.error("PayOS webhook email send failed:", emailResult.error);
      }
    }

    return NextResponse.json({ ok: true, status: nextStatus });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "Invalid PayOS webhook",
    }, { status: 400 });
  }
}

function isMissingPaymentPayerColumn(error: { code?: string; message?: string }) {
  const message = error.message?.toLowerCase() ?? "";
  return error.code === "PGRST204" || (
    message.includes("schema cache")
    && (
      message.includes("payment_payer_name")
      || message.includes("payment_payer_bank")
      || message.includes("payment_payer_account")
      || message.includes("payment_transaction_datetime")
    )
  );
}
