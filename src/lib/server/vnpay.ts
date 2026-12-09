import crypto from "node:crypto";
import type { PaymentStatus } from "@/lib/surveys";

export const DEFAULT_VNPAY_PAYMENT_URL = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
export const DEFAULT_VNPAY_API_URL = "https://sandbox.vnpayment.vn/merchant_webapi/api/transaction";
export const VNPAY_VERSION = "2.1.0";
export const VNPAY_MIN_AMOUNT_VND = 5_000;
export const VNPAY_MAX_AMOUNT_VND = 999_999_999;

export interface VnpayConfig {
  tmnCode: string;
  hashSecret: string;
  paymentUrl: string;
  apiUrl: string;
  returnUrl: string | null;
}

export function getVnpayConfig(): VnpayConfig | null {
  const tmnCode = (process.env.VNPAY_TMN_CODE || "").trim();
  const hashSecret = (process.env.VNPAY_HASH_SECRET || "").trim();
  if (!tmnCode || !hashSecret) return null;

  const paymentUrl = (process.env.VNPAY_PAYMENT_URL || "").trim() || DEFAULT_VNPAY_PAYMENT_URL;
  const apiUrl = (process.env.VNPAY_API_URL || "").trim() || DEFAULT_VNPAY_API_URL;
  const returnUrl = (process.env.VNPAY_RETURN_URL || "").trim() || null;

  return {
    tmnCode,
    hashSecret,
    paymentUrl,
    apiUrl,
    returnUrl,
  };
}

/**
 * Formats a Date into VNPAY's required `yyyyMMddHHmmss` strictly in Vietnam time (GMT+7),
 * independent of the host OS/container timezone (works identically on UTC Vercel & Windows).
 */
export function formatVnpayDate(date: Date = new Date()): string {
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const yyyy = vn.getUTCFullYear();
  const mm = String(vn.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(vn.getUTCDate()).padStart(2, "0");
  const hh = String(vn.getUTCHours()).padStart(2, "0");
  const mi = String(vn.getUTCMinutes()).padStart(2, "0");
  const ss = String(vn.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}${mm}${dd}${hh}${mi}${ss}`;
}

/**
 * Converts VNPAY `yyyyMMddHHmmss` (GMT+7) into `"YYYY-MM-DD HH:mm:ss"` for display/export.
 */
export function parseVnpayPayDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim();
  if (!/^\d{14}$/.test(cleaned)) return null;
  return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 6)}-${cleaned.slice(6, 8)} ${cleaned.slice(8, 10)}:${cleaned.slice(10, 12)}:${cleaned.slice(12, 14)}`;
}

const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;

/**
 * Extracts a clean IPv4 address for VNPAY (`vnp_IpAddr`).
 * VNPAY gateways reject comma-separated proxy chains or IPv6 loopback (`::1`),
 * so we normalize `::ffff:x.x.x.x` and fall back to `127.0.0.1`.
 */
export function extractVnpayClientIp(req: Request): string {
  const candidates = [
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
    req.headers.get("x-real-ip")?.trim(),
    req.headers.get("cf-connecting-ip")?.trim(),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const stripped = raw.replace(/^::ffff:/i, "");
    if (IPV4_RE.test(stripped)) {
      const octets = stripped.split(".").map(Number);
      if (octets.every((n) => n >= 0 && n <= 255)) {
        return stripped;
      }
    }
  }
  return "127.0.0.1";
}

/**
 * Produces an ASCII-only `vnp_OrderInfo` string safe for VNPAY v2.1.0 signing & gateway rules
 * (no Vietnamese diacritics, no special characters outside `[A-Za-z0-9 :._-]`, max 255 chars).
 */
export function sanitizeVnpayOrderInfo(input: string | null | undefined, orderCode: number): string {
  const ascii = String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, (c) => (c === "đ" ? "d" : "D"))
    .replace(/[^A-Za-z0-9 :._-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const base = ascii ? `${ascii} CME-${orderCode}` : `Thanh toan don hang CME-${orderCode}`;
  return base.slice(0, 255);
}

/**
 * Official VNPAY v2.1.0 query-parameter encoding:
 * `encodeURIComponent(value).replace(/%20/g, "+")` (matches PHP `urlencode` & `vnpay_nodejs`).
 */
export function encodeVnpayValue(value: string): string {
  return encodeURIComponent(value).replace(/%20/g, "+");
}

function hmacSha512Hex(secret: string, data: string): string {
  return crypto
    .createHmac("sha512", secret)
    .update(Buffer.from(data, "utf-8"))
    .digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (!left || left.length !== right.length) return false;
  const bufA = Buffer.from(left, "utf-8");
  const bufB = Buffer.from(right, "utf-8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Sorts non-empty parameters alphabetically (ASCII), encodes keys/values per VNPAY v2.1.0,
 * and computes HMAC-SHA512 `vnp_SecureHash`.
 */
export function signVnpayParams(
  rawParams: Record<string, string | number | null | undefined>,
  hashSecret: string,
): { signData: string; secureHash: string; queryString: string } {
  const keys = Object.keys(rawParams)
    .filter((key) => {
      if (key === "vnp_SecureHash" || key === "vnp_SecureHashType") return false;
      const val = rawParams[key];
      return val !== undefined && val !== null && String(val) !== "";
    })
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const pairs = keys.map((key) => {
    const encodedKey = encodeVnpayValue(key);
    const encodedVal = encodeVnpayValue(String(rawParams[key]));
    return `${encodedKey}=${encodedVal}`;
  });

  const signData = pairs.join("&");
  const secureHash = hmacSha512Hex(hashSecret, signData);
  const queryString = `${signData}&vnp_SecureHash=${secureHash}`;

  return { signData, secureHash, queryString };
}

export interface VnpayVerificationResult {
  valid: boolean;
  params: Record<string, string>;
  receivedHash: string;
  expectedHash: string;
}

/**
 * Verifies incoming VNPAY IPN or Return URL parameters using HMAC-SHA512 and timing-safe equality.
 * Strictly extracts `vnp_*` keys only so unrelated query parameters cannot forge or break signatures.
 */
export function verifyVnpaySignature(
  input: URLSearchParams | Record<string, string | string[] | null | undefined>,
  hashSecret: string,
): VnpayVerificationResult {
  const params: Record<string, string> = {};
  let receivedHash = "";

  if (input instanceof URLSearchParams) {
    for (const [key, value] of input.entries()) {
      if (key === "vnp_SecureHash") {
        receivedHash = value.trim();
        continue;
      }
      if (key === "vnp_SecureHashType") continue;
      if (key.startsWith("vnp_") && value !== "") {
        params[key] = value;
      }
    }
  } else {
    for (const [key, rawVal] of Object.entries(input)) {
      const value = Array.isArray(rawVal) ? rawVal[0] : rawVal;
      if (value === undefined || value === null) continue;
      if (key === "vnp_SecureHash") {
        receivedHash = String(value).trim();
        continue;
      }
      if (key === "vnp_SecureHashType") continue;
      if (key.startsWith("vnp_") && String(value) !== "") {
        params[key] = String(value);
      }
    }
  }

  if (!receivedHash || !/^[0-9a-f]{128}$/i.test(receivedHash) || Object.keys(params).length === 0) {
    return { valid: false, params, receivedHash, expectedHash: "" };
  }

  const { secureHash: expectedHash } = signVnpayParams(params, hashSecret);
  const valid = timingSafeHexEqual(receivedHash, expectedHash);
  return { valid, params, receivedHash, expectedHash };
}

export interface BuildVnpayPaymentInput {
  orderCode: number;
  amountVnd: number;
  orderInfo: string;
  returnUrl: string;
  ipAddr: string;
  expiresInMinutes: number;
  locale?: "vn" | "en";
  bankCode?: string | null;
  now?: Date;
}

export interface BuiltVnpayPayment {
  checkoutUrl: string;
  txnRef: string;
  tmnCode: string;
  amountVnd: number;
  vnpAmount: number;
  orderInfo: string;
  createDate: string;
  expireDate: string;
  expiredAt: number;
  returnUrl: string;
  ipAddr: string;
}

export function buildVnpayPaymentUrl(
  config: VnpayConfig,
  input: BuildVnpayPaymentInput,
): BuiltVnpayPayment {
  const now = input.now ?? new Date();
  const safeMinutes = Math.max(5, Math.min(24 * 60, Math.round(input.expiresInMinutes || 15)));
  const expireAtDate = new Date(now.getTime() + safeMinutes * 60 * 1000);
  const createDate = formatVnpayDate(now);
  const expireDate = formatVnpayDate(expireAtDate);
  const expiredAt = Math.floor(expireAtDate.getTime() / 1000);

  const amountVnd = Math.round(input.amountVnd);
  const vnpAmount = amountVnd * 100;
  const txnRef = String(input.orderCode);
  const orderInfo = sanitizeVnpayOrderInfo(input.orderInfo, input.orderCode);
  const returnUrl = config.returnUrl || input.returnUrl;

  const params: Record<string, string | number> = {
    vnp_Version: VNPAY_VERSION,
    vnp_Command: "pay",
    vnp_TmnCode: config.tmnCode,
    vnp_Locale: input.locale === "en" ? "en" : "vn",
    vnp_CurrCode: "VND",
    vnp_TxnRef: txnRef,
    vnp_OrderInfo: orderInfo,
    vnp_OrderType: "other",
    vnp_Amount: vnpAmount,
    vnp_ReturnUrl: returnUrl,
    vnp_IpAddr: input.ipAddr || "127.0.0.1",
    vnp_CreateDate: createDate,
    vnp_ExpireDate: expireDate,
  };

  if (input.bankCode && input.bankCode.trim()) {
    params.vnp_BankCode = input.bankCode.trim();
  }

  const { queryString } = signVnpayParams(params, config.hashSecret);
  const separator = config.paymentUrl.includes("?") ? "&" : "?";
  const checkoutUrl = `${config.paymentUrl}${separator}${queryString}`;

  return {
    checkoutUrl,
    txnRef,
    tmnCode: config.tmnCode,
    amountVnd,
    vnpAmount,
    orderInfo,
    createDate,
    expireDate,
    expiredAt,
    returnUrl,
    ipAddr: input.ipAddr || "127.0.0.1",
  };
}

/**
 * Safely parses `vnp_TxnRef` into our positive integer `payment_order_code`.
 * Returns `null` for non-numeric or out-of-range refs (preventing Postgres bigint cast errors).
 */
export function parseVnpayTxnRefToOrderCode(txnRef: string | null | undefined): number | null {
  if (typeof txnRef !== "string") return null;
  const trimmed = txnRef.trim();
  if (!/^\d{1,15}$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export function isVnpayPaymentSuccess(
  responseCode: string | null | undefined,
  transactionStatus: string | null | undefined,
): boolean {
  return (responseCode ?? "").trim() === "00" && (transactionStatus ?? "").trim() === "00";
}

export function mapVnpayFailureStatus(
  responseCode: string | null | undefined,
): "cancelled" | "expired" | "failed" {
  const code = (responseCode ?? "").trim();
  if (code === "24") return "cancelled";
  if (code === "11") return "expired";
  return "failed";
}

const VNPAY_RESPONSE_MESSAGES: Record<string, string> = {
  "00": "Giao dịch thành công.",
  "07": "Trừ tiền thành công nhưng giao dịch bị nghi ngờ (liên quan tới lừa đảo / giao dịch bất thường).",
  "09": "Thẻ/Tài khoản chưa đăng ký dịch vụ InternetBanking tại ngân hàng.",
  "10": "Xác thực thông tin thẻ/tài khoản không đúng quá 3 lần.",
  "11": "Đã hết hạn chờ thanh toán. Vui lòng thực hiện lại giao dịch.",
  "12": "Thẻ/Tài khoản của khách hàng bị khóa.",
  "13": "Nhập sai mật khẩu xác thực giao dịch (OTP).",
  "24": "Khách hàng đã hủy giao dịch.",
  "51": "Tài khoản không đủ số dư để thực hiện giao dịch.",
  "65": "Tài khoản đã vượt quá hạn mức giao dịch trong ngày.",
  "75": "Ngân hàng thanh toán đang bảo trì.",
  "79": "Nhập sai mật khẩu thanh toán quá số lần quy định.",
  "97": "Chữ ký bảo mật (Checksum) không hợp lệ.",
  "99": "Giao dịch không thành công hoặc có lỗi phát sinh từ cổng thanh toán.",
};

export function getVnpayResponseMessage(responseCode: string | null | undefined): string {
  const code = (responseCode ?? "").trim();
  return VNPAY_RESPONSE_MESSAGES[code] ?? `Giao dịch không thành công (Mã lỗi VNPAY: ${code || "không xác định"}).`;
}

export function isVnpayCheckoutExpired(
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

function cleanText(value: unknown): string | null {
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

export interface VnpayPayerDetails {
  reference: string | null;
  payerName: string | null;
  payerBank: string | null;
  payerAccount: string | null;
  transactionDateTime: string | null;
}

function extractFlatVnpayDetails(src: Record<string, unknown>): VnpayPayerDetails {
  const txNo = cleanText(src.vnp_TransactionNo);
  const bankCode = cleanText(src.vnp_BankCode);
  const cardType = cleanText(src.vnp_CardType);
  const bankTranNo = cleanText(src.vnp_BankTranNo);
  const payDate = parseVnpayPayDate(src.vnp_PayDate) ?? cleanText(src.vnp_PayDate);

  const payerBank = bankCode && cardType && bankCode !== cardType
    ? `${bankCode} (${cardType})`
    : bankCode ?? cardType;

  return {
    reference: txNo && txNo !== "0" ? txNo : null,
    payerName: null,
    payerBank,
    payerAccount: bankTranNo,
    transactionDateTime: payDate,
  };
}

/**
 * Extracts reconciliation metadata from VNPAY `payment_raw` objects
 * (`raw.ipn`, `raw.querydr`, or flat `vnp_*` payloads).
 */
export function extractVnpayPayerDetails(raw: unknown): VnpayPayerDetails {
  const empty: VnpayPayerDetails = {
    reference: null,
    payerName: null,
    payerBank: null,
    payerAccount: null,
    transactionDateTime: null,
  };
  if (!isPlainRecord(raw)) return empty;

  if (isPlainRecord(raw.ipn)) {
    const fromIpn = extractFlatVnpayDetails(raw.ipn);
    if (fromIpn.reference || fromIpn.payerBank || fromIpn.transactionDateTime) {
      return fromIpn;
    }
  }
  if (isPlainRecord(raw.querydr)) {
    const fromQuery = extractFlatVnpayDetails(raw.querydr);
    if (fromQuery.reference || fromQuery.payerBank || fromQuery.transactionDateTime) {
      return fromQuery;
    }
  }
  return extractFlatVnpayDetails(raw);
}

/**
 * Resolves the original `vnp_TransactionDate` (`yyyyMMddHHmmss`, GMT+7) needed by VNPAY `querydr`.
 */
export function resolveVnpayTransactionDate(
  paymentRaw: Record<string, unknown> | null | undefined,
  paymentLinkId: string | null | undefined,
  submittedAt: string | null | undefined,
): string | null {
  const rawCreateDate = cleanText(paymentRaw?.createDate);
  if (rawCreateDate && /^\d{14}$/.test(rawCreateDate)) {
    return rawCreateDate;
  }
  if (typeof paymentLinkId === "string" && paymentLinkId.startsWith("vnpay:")) {
    const candidate = paymentLinkId.slice("vnpay:".length).trim();
    if (/^\d{14}$/.test(candidate)) return candidate;
  }
  if (submittedAt) {
    const ms = Date.parse(submittedAt);
    if (Number.isFinite(ms)) {
      return formatVnpayDate(new Date(ms));
    }
  }
  return null;
}

export interface VnpayReconcileResult {
  status: PaymentStatus;
  amountPaid: number;
  amount: number;
  reference: string | null;
  payerName: string | null;
  payerBank: string | null;
  payerAccount: string | null;
  transactionDateTime: string | null;
  responseCode: string | null;
  transactionStatus: string | null;
  message: string | null;
  raw: Record<string, unknown>;
}

/**
 * Verifies the pipe-delimited HMAC-SHA512 `vnp_SecureHash` returned by VNPAY `querydr`.
 * Supports both the full 15-field form (with promotion fields) and the 13-field form
 * when VNPAY omits optional promotion properties from the JSON response.
 */
export function verifyVnpayQueryDrResponseHash(
  payload: Record<string, unknown>,
  hashSecret: string,
): boolean {
  const receivedHash = cleanText(payload.vnp_SecureHash);
  if (!receivedHash || !/^[0-9a-f]{128}$/i.test(receivedHash)) return false;

  const field = (key: string) => {
    const val = payload[key];
    return val === undefined || val === null ? "" : String(val);
  };

  const base13 = [
    field("vnp_ResponseId"),
    field("vnp_Command"),
    field("vnp_ResponseCode"),
    field("vnp_Message"),
    field("vnp_TmnCode"),
    field("vnp_TxnRef"),
    field("vnp_Amount"),
    field("vnp_BankCode"),
    field("vnp_PayDate"),
    field("vnp_TransactionNo"),
    field("vnp_TransactionType"),
    field("vnp_TransactionStatus"),
    field("vnp_OrderInfo"),
  ];

  const withPromo15 = [
    ...base13,
    field("vnp_PromotionCode"),
    field("vnp_PromotionAmount"),
  ].join("|");

  if (timingSafeHexEqual(receivedHash, hmacSha512Hex(hashSecret, withPromo15))) {
    return true;
  }

  const hasPromoFields =
    Object.prototype.hasOwnProperty.call(payload, "vnp_PromotionCode")
    || Object.prototype.hasOwnProperty.call(payload, "vnp_PromotionAmount");

  if (!hasPromoFields) {
    const withoutPromo13 = base13.join("|");
    if (timingSafeHexEqual(receivedHash, hmacSha512Hex(hashSecret, withoutPromo13))) {
      return true;
    }
  }

  return false;
}

export interface QueryVnpayTransactionInput {
  orderCode: number;
  transactionDate: string;
  ipAddr?: string;
  now?: Date;
}

/**
 * Queries VNPAY Merchant WebAPI (`vnp_Command = "querydr"`) to reconcile a transaction's live status.
 */
export async function queryVnpayTransaction(
  config: VnpayConfig,
  input: QueryVnpayTransactionInput,
  fetchImpl: typeof fetch = fetch,
): Promise<VnpayReconcileResult | null> {
  const now = input.now ?? new Date();
  const requestId = `${Date.now()}${Math.floor(Math.random() * 10000).toString().padStart(4, "0")}`;
  const txnRef = String(input.orderCode);
  const createDate = formatVnpayDate(now);
  const ipAddr = input.ipAddr || "127.0.0.1";
  const orderInfo = `Truy van giao dich CME-${input.orderCode}`;

  const signData = [
    requestId,
    VNPAY_VERSION,
    "querydr",
    config.tmnCode,
    txnRef,
    input.transactionDate,
    createDate,
    ipAddr,
    orderInfo,
  ].join("|");

  const secureHash = hmacSha512Hex(config.hashSecret, signData);

  const body = {
    vnp_RequestId: requestId,
    vnp_Version: VNPAY_VERSION,
    vnp_Command: "querydr",
    vnp_TmnCode: config.tmnCode,
    vnp_TxnRef: txnRef,
    vnp_OrderInfo: orderInfo,
    vnp_TransactionDate: input.transactionDate,
    vnp_CreateDate: createDate,
    vnp_IpAddr: ipAddr,
    vnp_SecureHash: secureHash,
  };

  try {
    const res = await fetchImpl(config.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });

    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!json || typeof json !== "object" || Array.isArray(json)) return null;

    const responseCode = cleanText(json.vnp_ResponseCode);
    const transactionStatus = cleanText(json.vnp_TransactionStatus);
    const message = cleanText(json.vnp_Message);

    // If VNPAY returned a query error (e.g., 91 = transaction not found on gateway yet),
    // treat as still pending rather than failing reconciliation.
    if (responseCode !== "00") {
      return {
        status: "pending",
        amountPaid: 0,
        amount: 0,
        reference: null,
        payerName: null,
        payerBank: null,
        payerAccount: null,
        transactionDateTime: null,
        responseCode,
        transactionStatus,
        message,
        raw: json,
      };
    }

    // Strictly verify response checksum before trusting any settled result.
    if (!verifyVnpayQueryDrResponseHash(json, config.hashSecret)) {
      return null;
    }

    const rawAmount = Number(json.vnp_Amount ?? 0);
    const amountVnd = Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount / 100) : 0;
    const details = extractFlatVnpayDetails(json);

    let status: PaymentStatus = "pending";
    if (transactionStatus === "00") {
      status = "paid";
    } else if (transactionStatus === "01") {
      status = "pending";
    } else if (transactionStatus === "02" || transactionStatus === "04" || transactionStatus === "05" || transactionStatus === "06" || transactionStatus === "07" || transactionStatus === "09") {
      status = "failed";
    }

    return {
      status,
      amountPaid: status === "paid" ? amountVnd : 0,
      amount: amountVnd,
      reference: details.reference,
      payerName: details.payerName,
      payerBank: details.payerBank,
      payerAccount: details.payerAccount,
      transactionDateTime: details.transactionDateTime,
      responseCode,
      transactionStatus,
      message,
      raw: json,
    };
  } catch {
    return null;
  }
}
