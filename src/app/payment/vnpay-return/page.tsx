"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { QRCodeView } from "@/components/ui/QRCodeView";
import { SiteLegalFooter } from "@/components/legal/SiteLegalFooter";
import { formatVnd } from "@/lib/payment-pricing";
import type { PaymentStatus, QRBranding } from "@/lib/surveys";

type VnpayReturnPayload = {
  ok: boolean;
  error?: string;
  validSignature?: boolean;
  code?: string;
  message?: string;
  vnpResponseCode?: string;
  vnpTransactionStatus?: string;
  vnpTxnRef?: string;
  vnpTransactionNo?: string | null;
  vnpBankCode?: string | null;
  vnpCardType?: string | null;
  vnpBankTranNo?: string | null;
  vnpOrderInfo?: string | null;
  vnpAmountVnd?: number | null;
  vnpPayDateDisplay?: string | null;
  vnpSuccess?: boolean;
  vnpMessage?: string;
  orderFound?: boolean;
  amountValid?: boolean;
  responseId?: string | null;
  surveyId?: string | null;
  surveyTitle?: string | null;
  paymentStatus?: PaymentStatus | null;
  paymentAmount?: number | null;
  checkoutUrl?: string | null;
  checkinUrl?: string | null;
  qrStyle?: QRBranding | null;
  paidAt?: string | null;
  eventSlug?: string | null;
  eventName?: string | null;
};

type VnpayStatusPayload = {
  ok: boolean;
  error?: string;
  responseId?: string;
  surveyId?: string;
  surveyTitle?: string;
  paymentStatus?: PaymentStatus;
  paymentAmount?: number | null;
  checkoutUrl?: string | null;
  checkinUrl?: string | null;
  qrStyle?: QRBranding | null;
  paidAt?: string | null;
  eventSlug?: string | null;
  eventName?: string | null;
};

const TERMINAL_STATUSES = new Set<PaymentStatus>(["paid", "not_required", "cancelled", "expired", "failed"]);
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isCustomDomainBrowser(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname.toLowerCase();
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || "").trim();
  if (configured) {
    try {
      const configuredHost = new URL(configured).hostname.toLowerCase();
      if (host === configuredHost || host === `www.${configuredHost}`) return false;
    } catch { /* ignore */ }
  }
  if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".vercel.app")) return false;
  return true;
}

export default function VnpayReturnPage() {
  return (
    <Suspense fallback={<VnpayShell title="Đang xác thực kết quả VNPAY..." />}>
      <VnpayReturnContent />
    </Suspense>
  );
}

function VnpayReturnContent() {
  const searchParams = useSearchParams();
  const rawQuery = searchParams.toString();
  const hasVnpParams = Array.from(searchParams.keys()).some((key) => key.startsWith("vnp_"));

  const [verifyData, setVerifyData] = useState<VnpayReturnPayload | null>(null);
  const [verifiedQuery, setVerifiedQuery] = useState<string>("");
  const [statusData, setStatusData] = useState<VnpayStatusPayload | null>(null);
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const terminalRef = useRef(false);

  const verifying = hasVnpParams && Boolean(rawQuery) && verifiedQuery !== rawQuery;

  // 1. Verify VNPAY signature server-side (strictly read-only — never races IPN)
  useEffect(() => {
    if (!hasVnpParams || !rawQuery) return;

    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch(`/api/vnpay/return?${rawQuery}`, { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as VnpayReturnPayload | null;
        if (cancelled) return;
        if (!res.ok || !json?.ok) {
          setError(json?.error || "Không xác thực được kết quả từ VNPAY.");
          setVerifyData(null);
        } else {
          setError(null);
          setVerifyData(json);
          if (json.paymentStatus && TERMINAL_STATUSES.has(json.paymentStatus)) {
            terminalRef.current = true;
          }
        }
      } catch {
        if (!cancelled) {
          setError("Mất kết nối khi xác thực kết quả thanh toán VNPAY.");
        }
      } finally {
        if (!cancelled) setVerifiedQuery(rawQuery);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [hasVnpParams, rawQuery]);

  const responseId = verifyData?.responseId ?? "";

  const pollStatus = useCallback(
    async (reconcile = false) => {
      if (!responseId) return;
      setPolling(true);
      try {
        const url = `/api/vnpay/status?responseId=${encodeURIComponent(responseId)}${reconcile ? "&reconcile=1" : ""}`;
        const res = await fetch(url, { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as VnpayStatusPayload | null;
        if (!res.ok || !json?.ok) {
          setError(json?.error || "Không kiểm tra được trạng thái thanh toán.");
        } else {
          setError(null);
          setStatusData(json);
          if (json.paymentStatus && TERMINAL_STATUSES.has(json.paymentStatus)) {
            terminalRef.current = true;
          }
        }
      } catch {
        setError("Mất kết nối khi kiểm tra trạng thái thanh toán. Bấm Kiểm tra lại.");
      } finally {
        setPolling(false);
      }
    },
    [responseId],
  );

  // 2. When VNPAY reported success & DB is still pending (waiting for IPN), poll read-only status every 3s
  useEffect(() => {
    if (!verifyData?.validSignature || !verifyData.vnpSuccess || !responseId) return;
    if (verifyData.paymentStatus && TERMINAL_STATUSES.has(verifyData.paymentStatus)) return;

    terminalRef.current = false;
    const interval = window.setInterval(() => {
      if (terminalRef.current) {
        window.clearInterval(interval);
        return;
      }
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void pollStatus(false);
    }, 3000);

    return () => window.clearInterval(interval);
  }, [pollStatus, responseId, verifyData]);

  const effectiveStatus = statusData?.paymentStatus ?? verifyData?.paymentStatus ?? null;
  const checkinUrl = statusData?.checkinUrl ?? verifyData?.checkinUrl ?? "";
  const qrStyle = statusData?.qrStyle ?? verifyData?.qrStyle ?? null;
  const checkoutUrl = statusData?.checkoutUrl ?? verifyData?.checkoutUrl ?? null;
  const surveyId = statusData?.surveyId ?? verifyData?.surveyId ?? null;
  const surveyTitle = statusData?.surveyTitle ?? verifyData?.surveyTitle ?? "Form đăng ký";
  const eventName = statusData?.eventName ?? verifyData?.eventName ?? null;
  const rawSlug = statusData?.eventSlug ?? verifyData?.eventSlug ?? null;
  const resolvedSlug = rawSlug && SLUG_RE.test(rawSlug) ? rawSlug : null;

  const backHref = isCustomDomainBrowser()
    ? "/"
    : resolvedSlug
      ? `/e/${resolvedSlug}`
      : surveyId
        ? `/s/${surveyId}`
        : "/";
  const backLabel = resolvedSlug || isCustomDomainBrowser() ? "Quay lại trang sự kiện" : "Về trang chính";

  const invalidSignature = verifyData?.validSignature === false;
  const isSettled = effectiveStatus === "paid" || effectiveStatus === "not_required";
  const isVnpSuccess = Boolean(verifyData?.validSignature && verifyData.vnpSuccess);
  const isFailedOrCancelled =
    Boolean(verifyData?.validSignature && !verifyData.vnpSuccess)
    || effectiveStatus === "cancelled"
    || effectiveStatus === "expired"
    || effectiveStatus === "failed";

  const displayAmount = verifyData?.vnpAmountVnd ?? verifyData?.paymentAmount ?? statusData?.paymentAmount ?? null;

  const iconTone = invalidSignature
    ? "bg-red-50 text-red-600"
    : isSettled
      ? "bg-emerald-50 text-emerald-600"
      : isFailedOrCancelled
        ? "bg-red-50 text-red-600"
        : "bg-cyan-50 text-cyan-700";

  const headingText = (() => {
    if (!hasVnpParams) return "Không có dữ liệu giao dịch VNPAY";
    if (verifying) return "Đang xác thực kết quả VNPAY...";
    if (invalidSignature) return "Chữ ký giao dịch không hợp lệ";
    if (isSettled) return "Thanh toán VNPAY thành công";
    if (isFailedOrCancelled) {
      return verifyData?.vnpResponseCode === "24"
        ? "Bạn đã hủy giao dịch VNPAY"
        : "Giao dịch VNPAY chưa hoàn tất";
    }
    if (isVnpSuccess) return "Đã nhận kết quả từ VNPAY";
    return "Kết quả thanh toán VNPAY";
  })();

  const subtext = (() => {
    if (!hasVnpParams) {
      return "Đường dẫn này dùng để tiếp nhận kết quả chuyển hướng từ cổng thanh toán VNPAY-QR.";
    }
    if (verifying) {
      return "Hệ thống đang kiểm tra chữ ký bảo mật (HMAC-SHA512) từ VNPAY.";
    }
    if (invalidSignature) {
      return verifyData?.message || "Chữ ký bảo mật (Checksum - Mã 97) không khớp. Giao dịch bị từ chối để đảm bảo an toàn.";
    }
    if (isSettled) {
      return "Đăng ký của bạn đã được xác nhận thanh toán. Vui lòng lưu mã QR bên dưới (hoặc kiểm tra email) để check-in tại sự kiện.";
    }
    if (isFailedOrCancelled) {
      return verifyData?.vnpMessage || "Giao dịch đã bị hủy hoặc không thành công. Bạn có thể quay lại biểu mẫu để đăng ký và thanh toán lại.";
    }
    if (isVnpSuccess && verifyData?.orderFound === false) {
      return "Chữ ký VNPAY hợp lệ nhưng không tìm thấy mã đơn hàng tương ứng trong hệ thống.";
    }
    if (isVnpSuccess) {
      return "Giao dịch trên VNPAY đã thành công. Hệ thống đang chờ VNPAY gửi xác nhận IPN (thường mất vài giây) để cấp mã QR check-in.";
    }
    return "Vui lòng kiểm tra trạng thái đơn hàng bên dưới.";
  })();

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <section className="w-full rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <div className={`mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl ${iconTone}`}>
              {invalidSignature ? (
                <ShieldAlert size={32} />
              ) : isSettled ? (
                <CheckCircle2 size={32} />
              ) : isFailedOrCancelled ? (
                <XCircle size={32} />
              ) : (
                <Clock size={32} />
              )}
            </div>

            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-600">
              VNPAY-QR
            </div>

            <h1 className="text-xl font-bold text-slate-900">{headingText}</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">{subtext}</p>

            {error && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                {error}
              </div>
            )}

            {(verifying || (polling && !isSettled)) && (
              <div className="mt-5 flex items-center justify-center gap-2 text-sm text-slate-500">
                <RefreshCw size={15} className="animate-spin" />
                {verifying ? "Đang xác thực chữ ký VNPAY..." : "Đang cập nhật trạng thái..."}
              </div>
            )}

            {verifyData?.validSignature && (
              <dl className="mt-5 space-y-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-left text-xs">
                {verifyData.vnpTxnRef && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Mã đơn hàng (TxnRef)</dt>
                    <dd className="font-mono font-semibold text-slate-900">{verifyData.vnpTxnRef}</dd>
                  </div>
                )}
                {verifyData.vnpTransactionNo && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Mã GD VNPAY</dt>
                    <dd className="font-mono font-semibold text-slate-900">{verifyData.vnpTransactionNo}</dd>
                  </div>
                )}
                {displayAmount !== null && displayAmount > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Số tiền</dt>
                    <dd className="font-bold tabular-nums text-slate-900">{formatVnd(displayAmount)}</dd>
                  </div>
                )}
                {verifyData.vnpBankCode && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Ngân hàng / Kênh</dt>
                    <dd className="font-semibold text-slate-900">
                      {verifyData.vnpBankCode}
                      {verifyData.vnpCardType && verifyData.vnpCardType !== verifyData.vnpBankCode
                        ? ` (${verifyData.vnpCardType})`
                        : ""}
                    </dd>
                  </div>
                )}
                {verifyData.vnpPayDateDisplay && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Thời gian GD</dt>
                    <dd className="font-mono font-semibold tabular-nums text-slate-900">
                      {verifyData.vnpPayDateDisplay}
                    </dd>
                  </div>
                )}
                {verifyData.vnpResponseCode && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Mã phản hồi VNPAY</dt>
                    <dd className="font-mono font-semibold text-slate-900">
                      {verifyData.vnpResponseCode}
                      {verifyData.vnpTransactionStatus ? ` / ${verifyData.vnpTransactionStatus}` : ""}
                    </dd>
                  </div>
                )}
              </dl>
            )}

            {isSettled && checkinUrl && responseId && (
              <div className="mt-6 flex flex-col items-center gap-3">
                <div className="rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
                  <QRCodeView value={checkinUrl} size={178} qrStyle={qrStyle} />
                </div>
                <a
                  href={`/checkin/${responseId}`}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  Mở thẻ QR check-in <ExternalLink size={14} />
                </a>
              </div>
            )}

            {!isSettled && !invalidSignature && isVnpSuccess && responseId && (
              <button
                type="button"
                onClick={() => void pollStatus(true)}
                disabled={polling}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-3 text-sm font-semibold text-on-brand hover:bg-cyan-800 disabled:opacity-50"
              >
                <RefreshCw size={16} className={polling ? "animate-spin" : ""} />
                Kiểm tra & đối soát VNPAY
              </button>
            )}

            {!isSettled && !invalidSignature && !isVnpSuccess && checkoutUrl && (
              <a
                href={checkoutUrl}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-3 text-sm font-semibold text-on-brand hover:bg-cyan-800"
              >
                <CreditCard size={16} /> Thanh toán lại qua VNPAY
              </a>
            )}

            <Link
              href={backHref}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft size={15} /> {backLabel}
            </Link>

            <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
              {eventName || surveyTitle}
            </div>
          </section>
        </div>
      </main>
      <SiteLegalFooter variant="subpage-light" />
    </div>
  );
}

function VnpayShell({ title }: { title: string }) {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <section className="w-full rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <div className="mx-auto mb-5 h-16 w-16 animate-pulse rounded-2xl bg-slate-100" />
            <h1 className="text-xl font-bold text-slate-900">{title}</h1>
          </section>
        </div>
      </main>
      <SiteLegalFooter variant="subpage-light" />
    </div>
  );
}
