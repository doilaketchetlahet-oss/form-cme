import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import { sendCheckinEmail } from "@/lib/server/checkin-email";
import { isValidUuid, verifyEventExists } from "@/lib/server/hscc-portal";
import {
  createPayOSClient,
  detectPaymentProvider,
  extractPayOSPayerDetails,
  isMissingPaymentPayerColumn,
  reconcilePayOSOrderStatus,
} from "@/lib/server/payos";
import {
  extractVnpayClientIp,
  getVnpayConfig,
  queryVnpayTransaction,
  resolveVnpayTransactionDate,
} from "@/lib/server/vnpay";
import { getCanonicalSiteUrl } from "@/lib/site-url";

export const runtime = "nodejs";

const PAGE_SIZE = 500;
const MAX_SCAN_ROWS = 5000;
const MAX_RECONCILE_BATCH = 50;
const CONCURRENCY = 5;

const SELECT_FULL = [
  "id",
  "survey_id",
  "email",
  "submitted_at",
  "payment_status",
  "payment_amount",
  "payment_order_code",
  "payment_link_id",
  "payment_checkout_url",
  "payment_reference",
  "payment_payer_name",
  "payment_payer_bank",
  "payment_payer_account",
  "payment_transaction_datetime",
  "payment_raw",
  "paid_at",
].join(", ");

const SELECT_FALLBACK = [
  "id",
  "survey_id",
  "email",
  "submitted_at",
  "payment_status",
  "payment_amount",
  "payment_order_code",
  "payment_link_id",
  "payment_checkout_url",
  "payment_reference",
  "payment_raw",
  "paid_at",
].join(", ");

type RouteContext = {
  params: Promise<{ id: string }>;
};

type ReconcileTargetRow = {
  id: string;
  survey_id: string;
  email?: string | null;
  submitted_at?: string | null;
  payment_status?: string | null;
  payment_amount?: number | null;
  payment_order_code?: number | null;
  payment_link_id?: string | null;
  payment_checkout_url?: string | null;
  payment_reference?: string | null;
  payment_payer_name?: string | null;
  payment_payer_bank?: string | null;
  payment_payer_account?: string | null;
  payment_transaction_datetime?: string | null;
  payment_raw?: Record<string, unknown> | null;
  paid_at?: string | null;
};

function cleanText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { id: eventId } = await context.params;
  if (!isValidUuid(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  let body: { responseId?: unknown } = {};
  try {
    const rawBody = await request.text();
    if (rawBody.trim()) {
      const parsed = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json({ ok: false, error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
      }
      body = parsed as { responseId?: unknown };
    }
  } catch {
    return NextResponse.json({ ok: false, error: "JSON yêu cầu không hợp lệ." }, { status: 400 });
  }

  const rawResponseId = body.responseId;
  let targetResponseId: string | null = null;
  if (rawResponseId !== undefined && rawResponseId !== null && rawResponseId !== "") {
    if (!isValidUuid(rawResponseId)) {
      return NextResponse.json({ ok: false, error: "Mã đăng ký không hợp lệ." }, { status: 400 });
    }
    targetResponseId = rawResponseId.trim();
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const surveyId = eventRow.primary_survey_id;
  if (!surveyId || !isValidUuid(surveyId)) {
    return NextResponse.json(
      { ok: false, error: "Sự kiện chưa gắn form đăng ký để đối soát thanh toán." },
      { status: 400 },
    );
  }

  const payos = createPayOSClient();
  const vnpay = getVnpayConfig();
  if (!payos && !vnpay) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Thiếu cấu hình cổng thanh toán trên server (PayOS hoặc VNPAY_TMN_CODE & VNPAY_HASH_SECRET).",
      },
      { status: 500 },
    );
  }

  let hasPayerColumns = true;
  let targets: ReconcileTargetRow[] = [];

  if (targetResponseId) {
    let singleRes = await auth.service
      .from("survey_responses")
      .select(SELECT_FULL)
      .eq("id", targetResponseId)
      .eq("survey_id", surveyId)
      .maybeSingle();

    if (singleRes.error && isMissingPaymentPayerColumn(singleRes.error)) {
      hasPayerColumns = false;
      singleRes = await auth.service
        .from("survey_responses")
        .select(SELECT_FALLBACK)
        .eq("id", targetResponseId)
        .eq("survey_id", surveyId)
        .maybeSingle();
    }

    if (singleRes.error) {
      return NextResponse.json({ ok: false, error: singleRes.error.message }, { status: 500 });
    }

    const row = singleRes.data as ReconcileTargetRow | null;
    if (!row) {
      return NextResponse.json(
        { ok: false, error: "Không tìm thấy đăng ký thuộc sự kiện này." },
        { status: 404 },
      );
    }

    if (!row.payment_order_code) {
      return NextResponse.json(
        {
          ok: true,
          scanned: 0,
          transitionedToPaid: 0,
          backfilledPayerInfo: 0,
          updatedStatus: 0,
          unchanged: 1,
          failedCount: 0,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    targets = [row];
  } else {
    const candidates: ReconcileTargetRow[] = [];
    let after: string | undefined;
    let scannedRows = 0;

    while (scannedRows < MAX_SCAN_ROWS) {
      let query = auth.service
        .from("survey_responses")
        .select(hasPayerColumns ? SELECT_FULL : SELECT_FALLBACK)
        .eq("survey_id", surveyId)
        .in("payment_status", ["pending", "paid"])
        .order("id", { ascending: true })
        .limit(PAGE_SIZE);
      if (after) query = query.gt("id", after);

      let res = await query;
      if (res.error && hasPayerColumns && isMissingPaymentPayerColumn(res.error)) {
        hasPayerColumns = false;
        let retry = auth.service
          .from("survey_responses")
          .select(SELECT_FALLBACK)
          .eq("survey_id", surveyId)
          .in("payment_status", ["pending", "paid"])
          .order("id", { ascending: true })
          .limit(PAGE_SIZE);
        if (after) retry = retry.gt("id", after);
        res = await retry;
      }

      if (res.error) {
        return NextResponse.json({ ok: false, error: res.error.message }, { status: 500 });
      }

      const batch = (res.data ?? []) as unknown as ReconcileTargetRow[];
      if (batch.length === 0) break;
      scannedRows += batch.length;

      for (const row of batch) {
        if (!row.payment_order_code) continue;
        const provider = detectPaymentProvider(row);
        const isPending = row.payment_status === "pending";
        const isPaidMissingInfo =
          row.payment_status === "paid"
          && (
            provider === "vnpay"
              ? !cleanText(row.payment_reference)
              : (!cleanText(row.payment_reference) || (hasPayerColumns && !cleanText(row.payment_payer_name)))
          );
        if (isPending || isPaidMissingInfo) {
          candidates.push(row);
        }
      }

      if (batch.length < PAGE_SIZE) break;
      after = batch[batch.length - 1].id;
    }

    // Prioritize pending orders first (newest first), then paid rows missing payer/reference metadata.
    candidates.sort((a, b) => {
      const aPending = a.payment_status === "pending" ? 0 : 1;
      const bPending = b.payment_status === "pending" ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return Date.parse(b.submitted_at || "") - Date.parse(a.submitted_at || "");
    });

    targets = candidates.slice(0, MAX_RECONCILE_BATCH);
  }

  const origin = getCanonicalSiteUrl(new URL(request.url).origin);
  const requestIp = extractVnpayClientIp(request);

  let scanned = 0;
  let transitionedToPaid = 0;
  let backfilledPayerInfo = 0;
  let updatedStatus = 0;
  let unchanged = 0;
  let failedCount = 0;

  const processTarget = async (row: ReconcileTargetRow) => {
    const orderCode = Number(row.payment_order_code);
    if (!Number.isFinite(orderCode) || orderCode <= 0) {
      unchanged += 1;
      return;
    }

    const provider = detectPaymentProvider(row) ?? "payos";
    scanned += 1;

    let reconciled: {
      status: string;
      amountPaid: number;
      reference: string | null;
      payerName: string | null;
      payerBank: string | null;
      payerAccount: string | null;
      transactionDateTime: string | null;
      raw: Record<string, unknown>;
    } | null = null;

    if (provider === "vnpay") {
      const txDate = resolveVnpayTransactionDate(row.payment_raw, row.payment_link_id, row.submitted_at);
      if (!vnpay || !txDate) {
        failedCount += 1;
        return;
      }
      const vnpRes = await queryVnpayTransaction(vnpay, {
        orderCode,
        transactionDate: txDate,
        ipAddr: requestIp,
      });
      if (!vnpRes) {
        failedCount += 1;
        return;
      }
      const prevRaw =
        row.payment_raw && typeof row.payment_raw === "object" && !Array.isArray(row.payment_raw)
          ? row.payment_raw
          : {};
      reconciled = {
        status: vnpRes.status,
        amountPaid: vnpRes.amountPaid,
        reference: vnpRes.reference,
        payerName: vnpRes.payerName,
        payerBank: vnpRes.payerBank,
        payerAccount: vnpRes.payerAccount,
        transactionDateTime: vnpRes.transactionDateTime,
        raw: {
          ...prevRaw,
          provider: "vnpay",
          querydr: vnpRes.raw,
          querydrAt: new Date().toISOString(),
        },
      };
    } else {
      if (!payos) {
        failedCount += 1;
        return;
      }
      const payosRes = await reconcilePayOSOrderStatus(payos, orderCode);
      if (!payosRes) {
        failedCount += 1;
        return;
      }
      reconciled = payosRes;
    }

    if (row.payment_status !== "paid") {
      if (reconciled.status === "paid") {
        const expectedAmount = Number(row.payment_amount ?? 0);
        const validPaid =
          provider === "vnpay"
            ? expectedAmount > 0 && reconciled.amountPaid === Math.round(expectedAmount)
            : expectedAmount <= 0 || reconciled.amountPaid >= expectedAmount;
        if (!validPaid) {
          unchanged += 1;
          return;
        }

        const now = new Date().toISOString();
        const baseUpdate = {
          payment_status: "paid" as const,
          payment_reference: reconciled.reference,
          payment_raw: reconciled.raw,
          paid_at: now,
          payment_error: null,
        };

        let updateRes = hasPayerColumns
          ? await auth.service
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
          : await auth.service
            .from("survey_responses")
            .update(baseUpdate)
            .eq("id", row.id)
            .neq("payment_status", "paid")
            .select("id, email")
            .maybeSingle();

        if (updateRes.error && isMissingPaymentPayerColumn(updateRes.error)) {
          hasPayerColumns = false;
          updateRes = await auth.service
            .from("survey_responses")
            .update(baseUpdate)
            .eq("id", row.id)
            .neq("payment_status", "paid")
            .select("id, email")
            .maybeSingle();
        }

        if (updateRes.error) {
          failedCount += 1;
          return;
        }

        const transitioned = updateRes.data as { id?: string; email?: string | null } | null;
        if (transitioned?.id) {
          transitionedToPaid += 1;
          if (transitioned.email) {
            try {
              const emailRes = await sendCheckinEmail({
                responseId: transitioned.id,
                checkinUrl: `${origin}/checkin/${transitioned.id}`,
                origin,
              });
              if (!emailRes.ok) {
                console.error("Admin reconcile checkin email failed:", emailRes.error);
              }
            } catch (err) {
              console.error("Admin reconcile checkin email error:", err);
            }
          }
        } else {
          unchanged += 1;
        }
        return;
      }

      if (
        reconciled.status === "cancelled"
        || reconciled.status === "expired"
        || reconciled.status === "failed"
      ) {
        if (row.payment_status === reconciled.status) {
          unchanged += 1;
          return;
        }
        const statusRes = await auth.service
          .from("survey_responses")
          .update({
            payment_status: reconciled.status,
            payment_raw: reconciled.raw,
          })
          .eq("id", row.id)
          .neq("payment_status", "paid")
          .select("id")
          .maybeSingle();

        if (statusRes.error) {
          failedCount += 1;
        } else if (statusRes.data) {
          updatedStatus += 1;
        } else {
          unchanged += 1;
        }
        return;
      }

      unchanged += 1;
      return;
    }

    // Already paid: backfill ONLY missing reconciliation fields.
    // Never touch paid_at and never re-send the check-in email.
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

    if (Object.keys(backfillPatch).length === 0) {
      unchanged += 1;
      return;
    }

    const existingRawDetails = extractPayOSPayerDetails(row.payment_raw);
    if (!row.payment_raw || (!existingRawDetails.payerName && !existingRawDetails.reference)) {
      backfillPatch.payment_raw = reconciled.raw;
    }

    let backfillRes = await auth.service
      .from("survey_responses")
      .update(backfillPatch)
      .eq("id", row.id)
      .select("id")
      .maybeSingle();

    if (backfillRes.error && isMissingPaymentPayerColumn(backfillRes.error)) {
      hasPayerColumns = false;
      const fallbackPatch: Record<string, unknown> = {};
      if (backfillPatch.payment_reference) fallbackPatch.payment_reference = backfillPatch.payment_reference;
      if (backfillPatch.payment_raw) fallbackPatch.payment_raw = backfillPatch.payment_raw;
      if (Object.keys(fallbackPatch).length === 0) {
        unchanged += 1;
        return;
      }
      backfillRes = await auth.service
        .from("survey_responses")
        .update(fallbackPatch)
        .eq("id", row.id)
        .select("id")
        .maybeSingle();
    }

    if (backfillRes.error) {
      failedCount += 1;
    } else {
      backfilledPayerInfo += 1;
    }
  };

  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    const chunk = targets.slice(i, i + CONCURRENCY);
    await Promise.all(chunk.map((row) => processTarget(row)));
  }

  return NextResponse.json(
    {
      ok: true,
      scanned,
      transitionedToPaid,
      backfilledPayerInfo,
      updatedStatus,
      unchanged,
      failedCount,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
