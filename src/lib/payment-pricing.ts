import type {
  BankTransferInfo,
  PaymentConfig,
  PaymentMethod,
  TierDisplayStyle,
} from "./surveys";

export interface NormalizedBankTransferInfo {
  bankBin: string;
  bankCode: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  transferTemplate: string;
  note: string;
}

export interface NormalizedPaymentConfig {
  enabled: true;
  paymentMethod: PaymentMethod;
  amount: number;
  afterDeadlineAmount: number | null;
  itemName: string;
  description: string;
  expiresInMinutes: number;
  pricingMode: "fixed" | "by_choice";
  tierDisplayStyle: TierDisplayStyle;
  tierQuestionId: string | null;
  tierAmounts: Record<string, number>;
  tierAfterDeadlineAmounts: Record<string, number>;
  tierNames: Record<string, string>;
  tierDescriptions: Record<string, string[]>;
  tierBadges: Record<string, string>;
  earlyBirdDeadline: string | null;
  earlyBirdLabel: string | null;
  bankInfo: NormalizedBankTransferInfo | null;
}

export type ResolvedPaymentCharge =
  | { ok: true; amount: number; itemName: string; tierIndex: number | null }
  | { ok: false; error: string };

export interface TierPricingInfo {
  optionKey: string;
  name: string;
  activeAmount: number;
  earlyBirdAmount: number;
  afterDeadlineAmount: number;
  hasEarlyBirdDiff: boolean;
  isEarlyBirdActive: boolean;
  benefits: string[];
  badge: string | null;
}

const BIN_RE = /^\d{6}$/;

function sanitizeAmountMap(rawMap: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!rawMap || typeof rawMap !== "object" || Array.isArray(rawMap)) return out;
  for (const [key, raw] of Object.entries(rawMap as Record<string, unknown>)) {
    if (raw === null || raw === undefined || raw === "") continue;
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) {
      out[String(key).trim()] = Math.round(n);
    }
  }
  return out;
}

function sanitizeStringMap(rawMap: unknown, maxLen: number): Record<string, string> {
  const out: Record<string, string> = {};
  if (!rawMap || typeof rawMap !== "object" || Array.isArray(rawMap)) return out;
  for (const [key, raw] of Object.entries(rawMap as Record<string, unknown>)) {
    if (typeof raw === "string" && raw.trim()) {
      out[String(key).trim()] = raw.trim().slice(0, maxLen);
    }
  }
  return out;
}

function sanitizeDescriptionsMap(rawMap: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!rawMap || typeof rawMap !== "object" || Array.isArray(rawMap)) return out;
  for (const [key, raw] of Object.entries(rawMap as Record<string, unknown>)) {
    if (!Array.isArray(raw)) continue;
    const lines = raw
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, 12);
    if (lines.length > 0) {
      out[String(key).trim()] = lines;
    }
  }
  return out;
}

export function normalizeBankTransferInfo(
  value: unknown,
): NormalizedBankTransferInfo | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Partial<BankTransferInfo>;
  const bankBin = typeof raw.bankBin === "string" ? raw.bankBin.replace(/\D/g, "").slice(0, 6) : "";
  const accountNumber = typeof raw.accountNumber === "string"
    ? raw.accountNumber.replace(/\s+/g, "").slice(0, 34)
    : "";
  const accountName = typeof raw.accountName === "string" ? raw.accountName.trim().slice(0, 120) : "";
  const bankName = typeof raw.bankName === "string" ? raw.bankName.trim().slice(0, 160) : "";
  const bankCode = typeof raw.bankCode === "string" ? raw.bankCode.trim().toUpperCase().slice(0, 16) : "";
  const transferTemplate = typeof raw.transferTemplate === "string"
    ? raw.transferTemplate.trim().slice(0, 140)
    : "";
  const note = typeof raw.note === "string" ? raw.note.trim().slice(0, 400) : "";

  if (!BIN_RE.test(bankBin) || !accountNumber || !accountName || !bankName) {
    return null;
  }

  return {
    bankBin,
    bankCode,
    bankName,
    accountName,
    accountNumber,
    transferTemplate,
    note,
  };
}

export function normalizePaymentConfig(
  value: unknown,
): NormalizedPaymentConfig | null {
  const config = (value ?? {}) as PaymentConfig;
  if (!config || typeof config !== "object" || !config.enabled) return null;

  const paymentMethod: PaymentMethod =
    config.paymentMethod === "bank_transfer"
      ? "bank_transfer"
      : config.paymentMethod === "vnpay"
        ? "vnpay"
        : "payos";

  const rawAmount = Number(config.amount ?? 0);
  const baseAmount = Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount) : 0;

  const rawAfter = config.afterDeadlineAmount;
  const parsedAfter =
    rawAfter !== null && rawAfter !== undefined && rawAfter !== ("" as unknown)
      ? Number(rawAfter)
      : NaN;
  const afterDeadlineAmount =
    Number.isFinite(parsedAfter) && parsedAfter >= 0 ? Math.round(parsedAfter) : null;

  const tierQuestionId =
    typeof config.tierQuestionId === "string" && config.tierQuestionId.trim()
      ? config.tierQuestionId.trim()
      : null;

  const tierAmounts = sanitizeAmountMap(config.tierAmounts);
  const tierAfterDeadlineAmounts = sanitizeAmountMap(config.tierAfterDeadlineAmounts);
  const tierNames = sanitizeStringMap(config.tierNames, 100);
  const tierDescriptions = sanitizeDescriptionsMap(config.tierDescriptions);
  const tierBadges = sanitizeStringMap(config.tierBadges, 40);

  const rawDeadline =
    typeof config.earlyBirdDeadline === "string" ? config.earlyBirdDeadline.trim() : "";
  const earlyBirdDeadline =
    rawDeadline && Number.isFinite(Date.parse(rawDeadline)) ? rawDeadline : null;

  const earlyBirdLabel =
    typeof config.earlyBirdLabel === "string" && config.earlyBirdLabel.trim()
      ? config.earlyBirdLabel.trim().slice(0, 80)
      : null;

  const hasTierKeys =
    Object.keys(tierAmounts).length > 0 || Object.keys(tierAfterDeadlineAmounts).length > 0;
  const hasTiers = config.pricingMode === "by_choice" && !!tierQuestionId && hasTierKeys;
  const tierDisplayStyle: TierDisplayStyle =
    config.tierDisplayStyle === "dropdown" ? "dropdown" : "cards";
  const hasFixedAmount = baseAmount > 0 || (afterDeadlineAmount !== null && afterDeadlineAmount > 0);
  if (!hasTiers && !hasFixedAmount) return null;

  const bankInfo = normalizeBankTransferInfo(config.bankInfo);

  return {
    enabled: true,
    paymentMethod,
    amount: baseAmount,
    afterDeadlineAmount,
    itemName: String(config.itemName || "Vé tham dự").trim().slice(0, 80) || "Vé tham dự",
    description: String(config.description || "Phí đăng ký").trim().slice(0, 120) || "Phí đăng ký",
    expiresInMinutes: Math.max(
      5,
      Math.min(7 * 24 * 60, Number(config.expiresInMinutes ?? 60) || 60),
    ),
    pricingMode: hasTiers ? "by_choice" : "fixed",
    tierDisplayStyle: hasTiers ? tierDisplayStyle : "cards",
    tierQuestionId: hasTiers ? tierQuestionId : null,
    tierAmounts: hasTiers ? tierAmounts : {},
    tierAfterDeadlineAmounts: hasTiers ? tierAfterDeadlineAmounts : {},
    tierNames: hasTiers ? tierNames : {},
    tierDescriptions: hasTiers ? tierDescriptions : {},
    tierBadges: hasTiers ? tierBadges : {},
    earlyBirdDeadline,
    earlyBirdLabel,
    bankInfo,
  };
}

export function isEarlyBirdActive(
  config: Pick<PaymentConfig, "earlyBirdDeadline"> | null | undefined,
  nowMs = Date.now(),
): boolean {
  const deadline = config?.earlyBirdDeadline;
  if (!deadline) return false;
  const deadlineMs = Date.parse(deadline);
  return Number.isFinite(deadlineMs) && nowMs < deadlineMs;
}

export function isPastEarlyBirdDeadline(
  config: Pick<PaymentConfig, "earlyBirdDeadline"> | null | undefined,
  nowMs = Date.now(),
): boolean {
  const deadline = config?.earlyBirdDeadline;
  if (!deadline) return false;
  const deadlineMs = Date.parse(deadline);
  return Number.isFinite(deadlineMs) && nowMs >= deadlineMs;
}

/**
 * Formats an ISO deadline into DD/MM/YYYY in Vietnam time (Asia/Ho_Chi_Minh).
 */
export function formatEarlyBirdDeadlineDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(ms));
  } catch {
    const d = new Date(ms + 7 * 3600 * 1000);
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getUTCFullYear()}`;
  }
}

export function getTierPricingInfo(
  config: NormalizedPaymentConfig,
  optionKey: string,
  nowMs = Date.now(),
  fallbackOptionLabel?: string | null,
): TierPricingInfo | null {
  const key = String(optionKey).trim();
  const hasEarly = Object.prototype.hasOwnProperty.call(config.tierAmounts, key);
  const hasAfter = Object.prototype.hasOwnProperty.call(config.tierAfterDeadlineAmounts, key);
  if (!hasEarly && !hasAfter) return null;

  const earlyBirdAmount = Math.max(
    0,
    Math.round(hasEarly ? config.tierAmounts[key] : config.tierAfterDeadlineAmounts[key]),
  );
  const afterDeadlineAmount = Math.max(
    0,
    Math.round(hasAfter ? config.tierAfterDeadlineAmounts[key] : earlyBirdAmount),
  );
  const pastDeadline = isPastEarlyBirdDeadline(config, nowMs);
  const activeAmount = pastDeadline ? afterDeadlineAmount : earlyBirdAmount;
  const hasEarlyBirdDiff = Boolean(config.earlyBirdDeadline) && earlyBirdAmount !== afterDeadlineAmount;

  return {
    optionKey: key,
    name: config.tierNames[key] || fallbackOptionLabel?.trim() || config.itemName,
    activeAmount,
    earlyBirdAmount,
    afterDeadlineAmount,
    hasEarlyBirdDiff,
    isEarlyBirdActive: hasEarlyBirdDiff && !pastDeadline,
    benefits: config.tierDescriptions[key] ?? [],
    badge: config.tierBadges[key] ?? null,
  };
}

export function getActiveFixedAmount(
  config: NormalizedPaymentConfig,
  nowMs = Date.now(),
): number {
  if (isPastEarlyBirdDeadline(config, nowMs) && config.afterDeadlineAmount !== null) {
    return Math.max(0, Math.round(config.afterDeadlineAmount));
  }
  return Math.max(0, Math.round(config.amount));
}

/**
 * Compute authoritative VND payment charge strictly from `surveys.payment_config`,
 * submitted `answers`, and server wall-clock `nowMs`. Never trusts client amounts.
 * Preserves the exact 4-key return shape `{ ok: true, amount, itemName, tierIndex }`.
 */
export function resolvePaymentCharge(
  config: NormalizedPaymentConfig,
  answers: Record<string, unknown>,
  nowMs = Date.now(),
): ResolvedPaymentCharge {
  if (config.pricingMode === "by_choice" && config.tierQuestionId) {
    const rawAns = answers[config.tierQuestionId];
    const selected = Array.isArray(rawAns) ? rawAns[0] : rawAns;
    if (selected !== undefined && selected !== null && selected !== "") {
      const key = String(selected).trim();
      const tierInfo = getTierPricingInfo(config, key, nowMs);
      if (tierInfo) {
        const tierIndex = Number.isInteger(Number(key)) ? Number(key) : null;
        return {
          ok: true,
          amount: tierInfo.activeAmount,
          itemName: config.tierNames[key] || config.itemName,
          tierIndex,
        };
      }
    }

    const fallbackAmount = getActiveFixedAmount(config, nowMs);
    if (fallbackAmount > 0) {
      return { ok: true, amount: fallbackAmount, itemName: config.itemName, tierIndex: null };
    }
    return { ok: false, error: "Vui lòng chọn hạng vé hợp lệ trước khi thanh toán." };
  }

  return {
    ok: true,
    amount: getActiveFixedAmount(config, nowMs),
    itemName: config.itemName,
    tierIndex: null,
  };
}

/**
 * Computes human-readable bank transfer content from a template like:
 * "{{name}} - Tham gia HNKH Hội TMH Tp.HCM 2027"
 */
export function formatBankTransferContent(
  template: string | null | undefined,
  name?: string | null,
  orderRef?: string | null,
  options?: { tierName?: string | null; phone?: string | null },
): string {
  const cleanName = (name ?? "").trim();
  const cleanRef = (orderRef ?? "").trim();
  const cleanTier = (options?.tierName ?? "").trim();
  const cleanPhone = (options?.phone ?? "").trim();

  const rawTemplate = (template ?? "").trim() || "{{name}} - Dang ky tham du";

  let result = rawTemplate
    .replace(/\{\{\s*name\s*\}\}/gi, () => cleanName || "Ho Ten")
    .replace(/\{\{\s*(?:ref|code|order)\s*\}\}/gi, () => cleanRef)
    .replace(/\{\{\s*tier\s*\}\}/gi, () => cleanTier)
    .replace(/\{\{\s*phone\s*\}\}/gi, () => cleanPhone);

  result = result
    .replace(/\s+/g, " ")
    .replace(/\s*[-–—]\s*[-–—]\s*/g, " - ")
    .replace(/^[-–—\s]+|[-–—\s]+$/g, "")
    .trim();

  return result || "Dang ky tham du";
}

export function formatVnd(amount: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function getMinPositivePaymentAmount(method: PaymentMethod): number {
  if (method === "bank_transfer") return 1000;
  if (method === "vnpay") return 5000;
  return 2000;
}

export function getPaymentMethodLabel(method: PaymentMethod): string {
  if (method === "bank_transfer") return "chuyển khoản VietQR";
  if (method === "vnpay") return "VNPAY-QR";
  return "PayOS";
}
