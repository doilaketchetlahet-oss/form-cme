import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  createPayOSClient,
  extractPayOSPayerDetails,
  isMissingPaymentPayerColumn,
} from "@/lib/server/payos";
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

function cleanText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

type ExistingWebhookRow = {
  id: string;
  survey_id: string;
  email: string | null;
  payment_status: string | null;
  payment_amount: number | null;
  payment_reference?: string | null;
  payment_payer_name?: string | null;
  payment_payer_bank?: string | null;
  payment_payer_account?: string | null;
  payment_transaction_datetime?: string | null;
  payment_raw?: Record<string, unknown> | null;
};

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
    const payer = extractPayOSPayerDetails({ data });

    // Look up existing order first to validate expected amount and support PayOS webhook verification pings.
    let hasPayerColumns = true;
    let lookupRes = await supabase
      .from("survey_responses")
      .select(
        "id, survey_id, email, payment_status, payment_amount, payment_reference, payment_payer_name, payment_payer_bank, payment_payer_account, payment_transaction_datetime, payment_raw",
      )
      .eq("payment_order_code", data.orderCode)
      .maybeSingle();

    if (lookupRes.error && isMissingPaymentPayerColumn(lookupRes.error)) {
      hasPayerColumns = false;
      lookupRes = await supabase
        .from("survey_responses")
        .select("id, survey_id, email, payment_status, payment_amount, payment_reference, payment_raw")
        .eq("payment_order_code", data.orderCode)
        .maybeSingle();
    }

    if (lookupRes.error) {
      return NextResponse.json({ ok: false, error: lookupRes.error.message }, { status: 500 });
    }

    const existing = lookupRes.data as ExistingWebhookRow | null;
    if (!existing) {
      // PayOS sends synthetic test order codes (e.g. 123) when registering webhook URLs.
      return NextResponse.json({ ok: true, ignored: "order_not_found" });
    }

    if (existing.payment_status === "paid") {
      let backfilled = false;
      if (isPaid) {
        const backfillPatch: Record<string, unknown> = {};
        if (!cleanText(existing.payment_reference) && payer.reference) {
          backfillPatch.payment_reference = payer.reference;
        }
        if (hasPayerColumns) {
          if (!cleanText(existing.payment_payer_name) && payer.payerName) {
            backfillPatch.payment_payer_name = payer.payerName;
          }
          if (!cleanText(existing.payment_payer_bank) && payer.payerBank) {
            backfillPatch.payment_payer_bank = payer.payerBank;
          }
          if (!cleanText(existing.payment_payer_account) && payer.payerAccount) {
            backfillPatch.payment_payer_account = payer.payerAccount;
          }
          if (!cleanText(existing.payment_transaction_datetime) && payer.transactionDateTime) {
            backfillPatch.payment_transaction_datetime = payer.transactionDateTime;
          }
        }

        if (Object.keys(backfillPatch).length > 0) {
          if (!existing.payment_raw) {
            backfillPatch.payment_raw = payload;
          }
          // Backfill ONLY missing bank reconciliation metadata; never touch paid_at or re-send email.
          let backfillRes = await supabase
            .from("survey_responses")
            .update(backfillPatch)
            .eq("id", existing.id)
            .select("id")
            .maybeSingle();

          if (backfillRes.error && isMissingPaymentPayerColumn(backfillRes.error)) {
            const fallbackPatch: Record<string, unknown> = {};
            if (backfillPatch.payment_reference) fallbackPatch.payment_reference = backfillPatch.payment_reference;
            if (backfillPatch.payment_raw) fallbackPatch.payment_raw = backfillPatch.payment_raw;
            if (Object.keys(fallbackPatch).length > 0) {
              backfillRes = await supabase
                .from("survey_responses")
                .update(fallbackPatch)
                .eq("id", existing.id)
                .select("id")
                .maybeSingle();
            }
          }

          if (!backfillRes.error) {
            backfilled = true;
          }
        }
      }

      return NextResponse.json({ ok: true, alreadyPaid: true, backfilled });
    }

    const expectedAmount = Number(existing.payment_amount ?? 0);
    const paidAmount = Number(data.amount ?? 0);
    const amountMismatch = isPaid && expectedAmount > 0 && (!Number.isFinite(paidAmount) || paidAmount < expectedAmount);

    const nextStatus = isPaid && !amountMismatch ? "paid" : "failed";
    const now = new Date().toISOString();
    const baseUpdate = {
      payment_status: nextStatus,
      payment_link_id: data.paymentLinkId,
      payment_reference: payer.reference ?? data.reference ?? null,
      payment_raw: payload,
      paid_at: nextStatus === "paid" ? now : null,
      payment_error: amountMismatch ? `Số tiền nhận (${paidAmount}) thấp hơn mức phí (${expectedAmount}).` : null,
    };

    // Atomic guard `.neq("payment_status", "paid")` guarantees only ONE transition sends the QR email.
    let updateResult = hasPayerColumns
      ? await supabase
        .from("survey_responses")
        .update({
          ...baseUpdate,
          payment_payer_name: payer.payerName,
          payment_payer_bank: payer.payerBank,
          payment_payer_account: payer.payerAccount,
          payment_transaction_datetime: payer.transactionDateTime,
        })
        .eq("id", existing.id)
        .neq("payment_status", "paid")
        .select("id, survey_id, email, payment_status")
        .maybeSingle()
      : await supabase
        .from("survey_responses")
        .update(baseUpdate)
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
