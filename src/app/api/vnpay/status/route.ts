import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { detectPaymentProvider, isMissingPaymentPayerColumn } from "@/lib/server/payos";
import {
  extractVnpayClientIp,
  getVnpayConfig,
  queryVnpayTransaction,
  resolveVnpayTransactionDate,
} from "@/lib/server/vnpay";
import { sendCheckinEmail } from "@/lib/server/checkin-email";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import type { PaymentStatus, QRBranding } from "@/lib/surveys";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };

function createStrictServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type VnpayStatusRow = {
  id: string;
  survey_id: string;
  email: string | null;
  payment_status: PaymentStatus | null;
  payment_amount: number | null;
  payment_order_code: number | null;
  payment_link_id: string | null;
  payment_checkout_url: string | null;
  payment_reference?: string | null;
  payment_raw?: Record<string, unknown> | null;
  submitted_at: string | null;
  paid_at: string | null;
  surveys?: {
    title?: string | null;
    checkin_theme?: { qr?: QRBranding | null } | null;
  } | null;
};

/**
 * Checks VNPAY registration payment status by `responseId`.
 * Read-only by default (so automatic polling never collides with VNPAY IPN).
 * Pass `?reconcile=1` to actively query VNPAY `querydr` API (for explicit user retry or localhost testing).
 */
export async function GET(req: NextRequest) {
  const responseId = req.nextUrl.searchParams.get("responseId")?.trim() ?? "";
  const shouldReconcile = req.nextUrl.searchParams.get("reconcile") === "1";

  if (!UUID_RE.test(responseId)) {
    return NextResponse.json(
      { ok: false, error: "Mã giao dịch không hợp lệ." },
      { status: 400, headers: NO_STORE },
    );
  }

  const supabase = createStrictServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Thiếu cấu hình Supabase server." },
      { status: 500, headers: NO_STORE },
    );
  }

  const { data, error } = await supabase
    .from("survey_responses")
    .select(
      "id, survey_id, email, payment_status, payment_amount, payment_order_code, payment_link_id, payment_checkout_url, payment_reference, payment_raw, submitted_at, paid_at, surveys(title, checkin_theme)",
    )
    .eq("id", responseId)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { ok: false, error: "Không kiểm tra được trạng thái thanh toán." },
      { status: 500, headers: NO_STORE },
    );
  }

  const row = data as VnpayStatusRow | null;
  if (!row) {
    return NextResponse.json(
      { ok: false, error: "Không tìm thấy đăng ký." },
      { status: 404, headers: NO_STORE },
    );
  }

  let status: PaymentStatus = row.payment_status ?? "not_required";
  let paidAt = row.paid_at;
  let reconciledViaQueryDr = false;

  if (
    shouldReconcile
    && status === "pending"
    && row.payment_order_code
    && detectPaymentProvider(row) === "vnpay"
  ) {
    const config = getVnpayConfig();
    const txDate = resolveVnpayTransactionDate(row.payment_raw, row.payment_link_id, row.submitted_at);
    if (config && txDate) {
      const result = await queryVnpayTransaction(config, {
        orderCode: row.payment_order_code,
        transactionDate: txDate,
        ipAddr: extractVnpayClientIp(req),
      });

      if (result && result.status !== "pending") {
        reconciledViaQueryDr = true;
        const prevRaw =
          row.payment_raw && typeof row.payment_raw === "object" && !Array.isArray(row.payment_raw)
            ? row.payment_raw
            : {};
        const mergedRaw = {
          ...prevRaw,
          provider: "vnpay",
          querydr: result.raw,
          querydrAt: new Date().toISOString(),
        };

        const expectedAmount = Number(row.payment_amount ?? 0);
        const validPaid =
          result.status === "paid"
          && expectedAmount > 0
          && result.amountPaid === Math.round(expectedAmount);

        if (validPaid) {
          const now = new Date().toISOString();
          const baseUpdate = {
            payment_status: "paid" as const,
            payment_reference: result.reference,
            payment_raw: mergedRaw,
            paid_at: now,
            payment_error: null,
          };

          let updateRes = await supabase
            .from("survey_responses")
            .update({
              ...baseUpdate,
              payment_payer_bank: result.payerBank,
              payment_payer_account: result.payerAccount,
              payment_transaction_datetime: result.transactionDateTime,
            })
            .eq("id", row.id)
            .eq("payment_status", "pending")
            .select("id, email")
            .maybeSingle();

          if (updateRes.error && isMissingPaymentPayerColumn(updateRes.error)) {
            updateRes = await supabase
              .from("survey_responses")
              .update(baseUpdate)
              .eq("id", row.id)
              .eq("payment_status", "pending")
              .select("id, email")
              .maybeSingle();
          }

          if (!updateRes.error) {
            status = "paid";
            paidAt = now;
          }

          const transitioned = updateRes.data as { id?: string; email?: string | null } | null;
          if (transitioned?.id && transitioned.email) {
            const origin = getCanonicalSiteUrl(req.nextUrl.origin);
            void sendCheckinEmail({
              responseId: transitioned.id,
              checkinUrl: `${origin}/checkin/${transitioned.id}`,
              origin,
            }).catch((err) => console.error("VNPAY querydr checkin email failed:", err));
          }
        } else if (
          result.status === "cancelled"
          || result.status === "expired"
          || result.status === "failed"
        ) {
          await supabase
            .from("survey_responses")
            .update({
              payment_status: result.status,
              payment_raw: mergedRaw,
              payment_error: result.message || "Giao dịch VNPAY không thành công.",
            })
            .eq("id", row.id)
            .eq("payment_status", "pending");
          status = result.status;
        }
      }
    }
  }

  let eventSlug: string | null =
    row.payment_raw && typeof row.payment_raw.eventSlug === "string" && row.payment_raw.eventSlug.trim()
      ? row.payment_raw.eventSlug.trim()
      : null;
  let eventName: string | null = null;
  if (row.survey_id) {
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

  const settled = status === "paid" || status === "not_required";
  const canonicalOrigin = getCanonicalSiteUrl(req.nextUrl.origin);

  return NextResponse.json(
    {
      ok: true,
      responseId: row.id,
      surveyId: row.survey_id,
      surveyTitle: row.surveys?.title || eventName || "Form đăng ký",
      paymentProvider: detectPaymentProvider(row) ?? "vnpay",
      paymentStatus: status,
      paymentAmount: row.payment_amount ?? null,
      checkoutUrl: status === "pending" ? row.payment_checkout_url : null,
      checkinUrl: settled ? `${canonicalOrigin}/checkin/${row.id}` : null,
      qrStyle: settled ? (row.surveys?.checkin_theme?.qr ?? null) : null,
      submittedAt: row.submitted_at,
      paidAt,
      eventSlug,
      eventName,
      reconciledViaQueryDr,
    },
    { headers: NO_STORE },
  );
}
