import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  createPayOSClient,
  detectPaymentProvider,
  isMissingPaymentPayerColumn,
  reconcilePayOSOrderStatus,
} from "@/lib/server/payos";
import { sendCheckinEmail } from "@/lib/server/checkin-email";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import type { PaymentStatus, QRBranding } from "@/lib/surveys";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

type StatusRow = {
  id: string;
  survey_id: string;
  email: string | null;
  payment_status: PaymentStatus | null;
  payment_amount: number | null;
  payment_order_code: number | null;
  payment_link_id?: string | null;
  payment_checkout_url: string | null;
  payment_reference?: string | null;
  payment_payer_name?: string | null;
  payment_payer_bank?: string | null;
  payment_payer_account?: string | null;
  payment_transaction_datetime?: string | null;
  payment_raw?: Record<string, unknown> | null;
  submitted_at: string | null;
  paid_at: string | null;
  surveys?: {
    title?: string | null;
    checkin_theme?: { qr?: QRBranding | null } | null;
  } | null;
};

export async function GET(req: NextRequest) {
  const responseId = req.nextUrl.searchParams.get("responseId")?.trim() ?? "";
  if (!UUID_RE.test(responseId)) {
    return NextResponse.json(
      { ok: false, error: "Mã giao dịch không hợp lệ." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const supabase = createStrictServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Thiếu cấu hình Supabase server." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }

  let hasPayerColumns = true;
  let queryRes = await supabase
    .from("survey_responses")
    .select(
      "id, survey_id, email, payment_status, payment_amount, payment_order_code, payment_link_id, payment_checkout_url, payment_reference, payment_payer_name, payment_payer_bank, payment_payer_account, payment_transaction_datetime, payment_raw, submitted_at, paid_at, surveys(title, checkin_theme)",
    )
    .eq("id", responseId)
    .maybeSingle();

  if (queryRes.error && isMissingPaymentPayerColumn(queryRes.error)) {
    hasPayerColumns = false;
    queryRes = await supabase
      .from("survey_responses")
      .select(
        "id, survey_id, email, payment_status, payment_amount, payment_order_code, payment_link_id, payment_checkout_url, payment_reference, payment_raw, submitted_at, paid_at, surveys(title, checkin_theme)",
      )
      .eq("id", responseId)
      .maybeSingle();
  }

  if (queryRes.error) {
    return NextResponse.json(
      { ok: false, error: "Không kiểm tra được trạng thái thanh toán." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }

  const row = queryRes.data as StatusRow | null;
  if (!row) {
    return NextResponse.json(
      { ok: false, error: "Không tìm thấy đăng ký." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  let status: PaymentStatus = row.payment_status ?? "not_required";
  let paidAt = row.paid_at;
  const provider = detectPaymentProvider(row);

  // Reconcile pending PayOS orders directly against PayOS so returning users confirm immediately
  // even when webhooks are delayed or blocked in dev/preview environments.
  // Skip PayOS reconciliation for VNPAY orders so PayOS API is never called with a VNPAY TxnRef.
  if (provider !== "vnpay" && status === "pending" && row.payment_order_code) {
    const payos = createPayOSClient();
    if (payos) {
      const reconciled = await reconcilePayOSOrderStatus(payos, row.payment_order_code);
      if (reconciled && reconciled.status !== "pending") {
        const expectedAmount = Number(row.payment_amount ?? 0);
        const validPaid = reconciled.status === "paid"
          && (expectedAmount <= 0 || reconciled.amountPaid >= expectedAmount);

        if (validPaid) {
          const now = new Date().toISOString();
          const baseUpdate = {
            payment_status: "paid" as const,
            payment_reference: reconciled.reference,
            payment_raw: reconciled.raw,
            paid_at: now,
            payment_error: null,
          };

          let updateRes = hasPayerColumns
            ? await supabase
              .from("survey_responses")
              .update({
                ...baseUpdate,
                payment_payer_name: reconciled.payerName,
                payment_payer_bank: reconciled.payerBank,
                payment_payer_account: reconciled.payerAccount,
                payment_transaction_datetime: reconciled.transactionDateTime,
              })
              .eq("id", row.id)
              .neq("payment_status", "paid")
              .select("id, email")
              .maybeSingle()
            : await supabase
              .from("survey_responses")
              .update(baseUpdate)
              .eq("id", row.id)
              .neq("payment_status", "paid")
              .select("id, email")
              .maybeSingle();

          if (updateRes.error && isMissingPaymentPayerColumn(updateRes.error)) {
            updateRes = await supabase
              .from("survey_responses")
              .update(baseUpdate)
              .eq("id", row.id)
              .neq("payment_status", "paid")
              .select("id, email")
              .maybeSingle();
          }

          const transitioned = updateRes.data;
          if (!updateRes.error) {
            status = "paid";
            paidAt = now;
          }

          if (transitioned?.id && transitioned.email) {
            const origin = getCanonicalSiteUrl(req.nextUrl.origin);
            void sendCheckinEmail({
              responseId: transitioned.id,
              checkinUrl: `${origin}/checkin/${transitioned.id}`,
              origin,
            }).catch((err) => console.error("PayOS status reconcile email failed:", err));
          }
        } else if (reconciled.status === "cancelled" || reconciled.status === "expired" || reconciled.status === "failed") {
          await supabase
            .from("survey_responses")
            .update({ payment_status: reconciled.status, payment_raw: reconciled.raw })
            .eq("id", row.id)
            .eq("payment_status", "pending");
          status = reconciled.status;
        }
      }
    }
  } else if (
    provider !== "vnpay"
    && status === "paid"
    && row.payment_order_code
    && (!cleanText(row.payment_reference) || (hasPayerColumns && !cleanText(row.payment_payer_name)))
  ) {
    // Best-effort backfill of missing bank reconciliation metadata on already-paid orders.
    // Never modifies paid_at and never re-sends the check-in email.
    const payos = createPayOSClient();
    if (payos) {
      const reconciled = await reconcilePayOSOrderStatus(payos, row.payment_order_code);
      if (reconciled) {
        const backfillPatch: Record<string, unknown> = {};
        if (!cleanText(row.payment_reference) && reconciled.reference) {
          backfillPatch.payment_reference = reconciled.reference;
        }
        if (hasPayerColumns) {
          if (!cleanText(row.payment_payer_name) && reconciled.payerName) {
            backfillPatch.payment_payer_name = reconciled.payerName;
          }
          if (!cleanText(row.payment_payer_bank) && reconciled.payerBank) {
            backfillPatch.payment_payer_bank = reconciled.payerBank;
          }
          if (!cleanText(row.payment_payer_account) && reconciled.payerAccount) {
            backfillPatch.payment_payer_account = reconciled.payerAccount;
          }
          if (!cleanText(row.payment_transaction_datetime) && reconciled.transactionDateTime) {
            backfillPatch.payment_transaction_datetime = reconciled.transactionDateTime;
          }
        }

        if (Object.keys(backfillPatch).length > 0) {
          const backfillRes = await supabase
            .from("survey_responses")
            .update(backfillPatch)
            .eq("id", row.id)
            .select("id")
            .maybeSingle();

          if (backfillRes.error && isMissingPaymentPayerColumn(backfillRes.error) && backfillPatch.payment_reference) {
            await supabase
              .from("survey_responses")
              .update({ payment_reference: backfillPatch.payment_reference })
              .eq("id", row.id)
              .select("id")
              .maybeSingle();
          }
        }
      }
    }
  }

  // Look up associated event slug (best-effort) so cancel/success pages can return to the event landing page.
  let eventSlug: string | null = null;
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
      paymentStatus: status,
      paymentAmount: row.payment_amount ?? null,
      checkoutUrl: status === "pending" ? row.payment_checkout_url : null,
      checkinUrl: settled ? `${canonicalOrigin}/checkin/${row.id}` : null,
      qrStyle: settled ? (row.surveys?.checkin_theme?.qr ?? null) : null,
      submittedAt: row.submitted_at,
      paidAt,
      eventSlug,
      eventName,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
