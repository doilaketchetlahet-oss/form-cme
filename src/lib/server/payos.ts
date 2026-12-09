import { PayOS } from "@payos/node";
import type { PaymentMethod, PaymentStatus } from "@/lib/surveys";
import { extractVnpayPayerDetails } from "@/lib/server/vnpay";
import {
  formatBankTransferContent,
  formatEarlyBirdDeadlineDate,
  formatVnd,
  getActiveFixedAmount,
  getTierPricingInfo,
  isEarlyBirdActive,
  isPastEarlyBirdDeadline,
  normalizeBankTransferInfo,
  normalizePaymentConfig,
  resolvePaymentCharge,
  type NormalizedBankTransferInfo,
  type NormalizedPaymentConfig,
  type ResolvedPaymentCharge,
  type TierPricingInfo,
} from "@/lib/payment-pricing";

export {
  formatBankTransferContent,
  formatEarlyBirdDeadlineDate,
  formatVnd,
  getActiveFixedAmount,
  getTierPricingInfo,
  isEarlyBirdActive,
  isPastEarlyBirdDeadline,
  normalizeBankTransferInfo,
  normalizePaymentConfig,
  resolvePaymentCharge,
  type NormalizedBankTransferInfo,
  type NormalizedPaymentConfig,
  type ResolvedPaymentCharge,
  type TierPricingInfo,
};

export function createPayOSClient() {
  const clientId = process.env.PAYOS_CLIENT_ID;
  const apiKey = process.env.PAYOS_API_KEY;
  const checksumKey = process.env.PAYOS_CHECKSUM_KEY;

  if (!clientId || !apiKey || !checksumKey) return null;

  return new PayOS({
    clientId,
    apiKey,
    checksumKey,
  });
}

export function isPaymentSettled(status: unknown) {
  return !status || status === "not_required" || status === "paid";
}

export function createOrderCode() {
  const timePart = Date.now().toString().slice(-9);
  const randomPart = Math.floor(Math.random() * 1000).toString().padStart(3, "0");
  return Number(`${timePart}${randomPart}`);
}

export function createPayOSDescription(orderCode: number) {
  return `CME-${orderCode}`.slice(0, 25);
}

export function isPayOSCheckoutExpired(
  paymentRaw: Record<string, unknown> | null | undefined,
  submittedAt: string | null | undefined,
  expiresInMinutes: number,
): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  const rawExpiredAt = Number(paymentRaw?.expiredAt ?? 0);
  if (Number.isFinite(rawExpiredAt) && rawExpiredAt > 0) {
    // 60-second safety margin before actual expiry
    return rawExpiredAt <= nowSec + 60;
  }
  if (!submittedAt) return false;
  const submittedMs = Date.parse(submittedAt);
  if (!Number.isFinite(submittedMs)) return false;
  return submittedMs + expiresInMinutes * 60 * 1000 <= Date.now() + 60_000;
}

export interface PayOSPayerDetails {
  reference: string | null;
  payerName: string | null;
  payerBank: string | null;
  payerAccount: string | null;
  transactionDateTime: string | null;
}

export type PayOSReconcileResult = {
  status: PaymentStatus;
  amountPaid: number;
  amount: number;
  reference: string | null;
  payerName: string | null;
  payerBank: string | null;
  payerAccount: string | null;
  transactionDateTime: string | null;
  description: string | null;
  raw: Record<string, unknown>;
};

function cleanPayOSText(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parsePayOSTimestampMs(value: unknown): number {
  const text = cleanPayOSText(value);
  if (!text) return Number.NEGATIVE_INFINITY;
  const direct = Date.parse(text);
  if (Number.isFinite(direct)) return direct;
  const normalized = Date.parse(text.replace(" ", "T"));
  return Number.isFinite(normalized) ? normalized : Number.NEGATIVE_INFINITY;
}

function hasPayerOrReferenceInfo(tx: Record<string, unknown>): boolean {
  return Boolean(
    cleanPayOSText(tx.reference)
    || cleanPayOSText(tx.counterAccountName)
    || cleanPayOSText(tx.counterAccountNumber)
    || cleanPayOSText(tx.counterAccountBankName)
    || cleanPayOSText(tx.counterAccountBankId),
  );
}

function hasAnyTransactionInfo(tx: Record<string, unknown>): boolean {
  return Boolean(
    hasPayerOrReferenceInfo(tx)
    || cleanPayOSText(tx.transactionDateTime)
    || cleanPayOSText(tx.description),
  );
}

function pickBestPayOSTransaction(transactions: unknown): Record<string, unknown> | null {
  if (!Array.isArray(transactions) || transactions.length === 0) return null;
  const records = transactions
    .map((item, index) => ({ tx: isPlainRecord(item) ? item : null, index }))
    .filter((entry): entry is { tx: Record<string, unknown>; index: number } => Boolean(entry.tx));

  if (records.length === 0) return null;

  const nonEmpty = records.filter(({ tx }) => hasAnyTransactionInfo(tx));
  const pool = nonEmpty.length > 0 ? nonEmpty : records;

  let best = pool[0];
  let bestHasPayer = hasPayerOrReferenceInfo(best.tx);
  let bestTime = parsePayOSTimestampMs(best.tx.transactionDateTime);

  for (let i = 1; i < pool.length; i++) {
    const candidate = pool[i];
    const candHasPayer = hasPayerOrReferenceInfo(candidate.tx);
    const candTime = parsePayOSTimestampMs(candidate.tx.transactionDateTime);

    const better =
      (candHasPayer && !bestHasPayer)
      || (candHasPayer === bestHasPayer && candTime > bestTime)
      || (candHasPayer === bestHasPayer && candTime === bestTime && candidate.index > best.index);

    if (better) {
      best = candidate;
      bestHasPayer = candHasPayer;
      bestTime = candTime;
    }
  }

  return best.tx;
}

function extractDetailsFromRecord(record: Record<string, unknown>): PayOSPayerDetails {
  return {
    reference: cleanPayOSText(record.reference),
    payerName: cleanPayOSText(record.counterAccountName),
    payerBank: cleanPayOSText(record.counterAccountBankName) ?? cleanPayOSText(record.counterAccountBankId),
    payerAccount: cleanPayOSText(record.counterAccountNumber),
    transactionDateTime: cleanPayOSText(record.transactionDateTime),
  };
}

/**
 * Detects which payment provider owns a `survey_responses` row from stored metadata.
 */
export function detectPaymentProvider(row: {
  payment_raw?: unknown;
  payment_link_id?: string | null;
  payment_checkout_url?: string | null;
  payment_order_code?: number | null;
}): PaymentMethod | null {
  const raw = isPlainRecord(row.payment_raw) ? row.payment_raw : null;
  if (raw) {
    const provider = cleanPayOSText(raw.provider)?.toLowerCase();
    const method = cleanPayOSText(raw.method)?.toLowerCase();
    if (provider === "vnpay" || method === "vnpay" || raw.ipn || raw.querydr || cleanPayOSText(raw.vnp_TxnRef)) {
      return "vnpay";
    }
    if (method === "bank_transfer" || provider === "bank_transfer") {
      return "bank_transfer";
    }
    if (provider === "payos" || method === "payos") {
      return "payos";
    }
  }
  const linkId = cleanPayOSText(row.payment_link_id)?.toLowerCase() ?? "";
  if (linkId.startsWith("vnpay:")) return "vnpay";

  const checkoutUrl = cleanPayOSText(row.payment_checkout_url)?.toLowerCase() ?? "";
  if (checkoutUrl.includes("vnpayment.vn") || checkoutUrl.includes("/vpcpay.html")) {
    return "vnpay";
  }
  if (checkoutUrl.includes("payos.vn")) {
    return "payos";
  }
  if (row.payment_order_code) {
    return "payos";
  }
  return null;
}

/**
 * Safely parses payer & bank reconciliation details from stored `payment_raw` payloads.
 * Supports VNPAY payloads (`raw.provider === "vnpay"`, `raw.ipn`, `raw.querydr`),
 * PayOS webhook envelopes (`raw.data.*`), `paymentRequests.get()` payloads
 * (`raw.transactions[*]`), REST envelopes (`raw.data.transactions[*]`), and flat transaction objects.
 */
export function extractPayOSPayerDetails(raw: unknown): PayOSPayerDetails {
  const empty: PayOSPayerDetails = {
    reference: null,
    payerName: null,
    payerBank: null,
    payerAccount: null,
    transactionDateTime: null,
  };
  if (!isPlainRecord(raw)) return empty;

  if (
    cleanPayOSText(raw.provider)?.toLowerCase() === "vnpay"
    || isPlainRecord(raw.ipn)
    || isPlainRecord(raw.querydr)
    || cleanPayOSText(raw.vnp_TransactionNo)
    || cleanPayOSText(raw.vnp_BankCode)
  ) {
    return extractVnpayPayerDetails(raw);
  }

  const txFromRoot = pickBestPayOSTransaction(raw.transactions);
  if (txFromRoot) {
    return extractDetailsFromRecord(txFromRoot);
  }

  if (isPlainRecord(raw.data)) {
    const txFromData = pickBestPayOSTransaction(raw.data.transactions);
    if (txFromData) {
      return extractDetailsFromRecord(txFromData);
    }
    const fromData = extractDetailsFromRecord(raw.data);
    if (
      fromData.reference
      || fromData.payerName
      || fromData.payerBank
      || fromData.payerAccount
      || fromData.transactionDateTime
    ) {
      return fromData;
    }
  }

  return extractDetailsFromRecord(raw);
}

/**
 * Shared schema-cache / missing-column detector for the 4 PayOS payer bank columns
 * so `webhook`, `status`, `registrations`, and `reconcile` degrade gracefully when
 * `supabase/payos-payments.sql` has not yet added them to an older DB.
 */
export function isMissingPaymentPayerColumn(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const message = error.message?.toLowerCase() ?? "";
  const mentionsPayerCol =
    message.includes("payment_payer_name")
    || message.includes("payment_payer_bank")
    || message.includes("payment_payer_account")
    || message.includes("payment_transaction_datetime");

  if (error.code === "PGRST204") return true;
  if (error.code === "42703" && mentionsPayerCol) return true;
  return (
    mentionsPayerCol
    && (
      message.includes("schema cache")
      || message.includes("does not exist")
      || message.includes("could not find")
      || message.includes("column")
    )
  );
}

export async function reconcilePayOSOrderStatus(
  payos: PayOS,
  orderCode: number,
): Promise<PayOSReconcileResult | null> {
  try {
    const info = await payos.paymentRequests.get(orderCode);
    const rawStatus = String(info?.status || "").toUpperCase();
    let status: PaymentStatus = "pending";
    if (rawStatus === "PAID") status = "paid";
    else if (rawStatus === "CANCELLED") status = "cancelled";
    else if (rawStatus === "EXPIRED") status = "expired";
    else if (rawStatus === "FAILED") status = "failed";

    const rawRecord = (info ?? {}) as unknown as Record<string, unknown>;
    const bestTx = pickBestPayOSTransaction(info?.transactions);
    const details = bestTx ? extractDetailsFromRecord(bestTx) : extractPayOSPayerDetails(rawRecord);

    return {
      status,
      amountPaid: Number(info?.amountPaid ?? 0),
      amount: Number(info?.amount ?? 0),
      reference: details.reference,
      payerName: details.payerName,
      payerBank: details.payerBank,
      payerAccount: details.payerAccount,
      transactionDateTime: details.transactionDateTime,
      description: cleanPayOSText(bestTx?.description) ?? cleanPayOSText(rawRecord.description),
      raw: rawRecord,
    };
  } catch {
    return null;
  }
}
