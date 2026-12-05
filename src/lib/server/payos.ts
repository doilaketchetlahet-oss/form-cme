import { PayOS } from "@payos/node";
import type { PaymentConfig, PaymentStatus } from "@/lib/surveys";

export interface NormalizedPaymentConfig {
  enabled: true;
  amount: number;
  itemName: string;
  description: string;
  expiresInMinutes: number;
  pricingMode: "fixed" | "by_choice";
  tierQuestionId: string | null;
  tierAmounts: Record<string, number>;
  tierNames: Record<string, string>;
}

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

export function normalizePaymentConfig(value: unknown): NormalizedPaymentConfig | null {
  const config = (value ?? {}) as PaymentConfig;
  if (!config.enabled) return null;

  const rawAmount = Number(config.amount ?? 0);
  const baseAmount = Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount) : 0;

  const tierQuestionId = typeof config.tierQuestionId === "string" && config.tierQuestionId.trim()
    ? config.tierQuestionId.trim()
    : null;

  const tierAmounts: Record<string, number> = {};
  if (config.tierAmounts && typeof config.tierAmounts === "object") {
    for (const [key, raw] of Object.entries(config.tierAmounts)) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0) {
        tierAmounts[String(key)] = Math.round(n);
      }
    }
  }

  const tierNames: Record<string, string> = {};
  if (config.tierNames && typeof config.tierNames === "object") {
    for (const [key, raw] of Object.entries(config.tierNames)) {
      if (typeof raw === "string" && raw.trim()) {
        tierNames[String(key)] = raw.trim().slice(0, 80);
      }
    }
  }

  const hasTiers = config.pricingMode === "by_choice" && !!tierQuestionId && Object.keys(tierAmounts).length > 0;
  if (!hasTiers && baseAmount <= 0) return null;

  return {
    enabled: true,
    amount: baseAmount,
    itemName: String(config.itemName || "Vé tham dự").trim().slice(0, 80) || "Vé tham dự",
    description: String(config.description || "Phí đăng ký").trim().slice(0, 120) || "Phí đăng ký",
    expiresInMinutes: Math.max(5, Math.min(7 * 24 * 60, Number(config.expiresInMinutes ?? 60) || 60)),
    pricingMode: hasTiers ? "by_choice" : "fixed",
    tierQuestionId: hasTiers ? tierQuestionId : null,
    tierAmounts: hasTiers ? tierAmounts : {},
    tierNames: hasTiers ? tierNames : {},
  };
}

export type ResolvedPaymentCharge =
  | { ok: true; amount: number; itemName: string; tierIndex: number | null }
  | { ok: false; error: string };

/**
 * Compute authoritative VND payment charge strictly on the server from
 * `surveys.payment_config` and submitted `answers`. Never trusts client-sent amounts.
 */
export function resolvePaymentCharge(
  config: NormalizedPaymentConfig,
  answers: Record<string, unknown>,
): ResolvedPaymentCharge {
  if (config.pricingMode === "by_choice" && config.tierQuestionId) {
    const rawAns = answers[config.tierQuestionId];
    const selected = Array.isArray(rawAns) ? rawAns[0] : rawAns;
    if (selected !== undefined && selected !== null && selected !== "") {
      const key = String(selected).trim();
      if (Object.prototype.hasOwnProperty.call(config.tierAmounts, key)) {
        const tierAmount = config.tierAmounts[key];
        const tierIndex = Number.isInteger(Number(key)) ? Number(key) : null;
        return {
          ok: true,
          amount: Math.max(0, Math.round(tierAmount)),
          itemName: config.tierNames[key] || config.itemName,
          tierIndex,
        };
      }
    }

    if (config.amount > 0) {
      return { ok: true, amount: config.amount, itemName: config.itemName, tierIndex: null };
    }
    return { ok: false, error: "Vui lòng chọn hạng vé hợp lệ trước khi thanh toán." };
  }

  return { ok: true, amount: config.amount, itemName: config.itemName, tierIndex: null };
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

export function formatVnd(amount: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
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
 * Safely parses payer & bank reconciliation details from stored `payment_raw` payloads.
 * Supports PayOS webhook envelopes (`raw.data.*`), `paymentRequests.get()` payloads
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
