"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock, CreditCard, ExternalLink, RefreshCw, XCircle } from "lucide-react";
import { QRCodeView } from "@/components/ui/QRCodeView";
import { SiteLegalFooter } from "@/components/legal/SiteLegalFooter";
import type { PaymentStatus, QRBranding } from "@/lib/surveys";

type PaymentStatusPayload = {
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

export default function PaymentSuccessPage() {
  return (
    <Suspense fallback={<PaymentShell title="Đang mở kết quả thanh toán..." />}>
      <PaymentSuccessContent />
    </Suspense>
  );
}

function PaymentSuccessContent() {
  const searchParams = useSearchParams();
  const responseId = searchParams.get("responseId") ?? "";
  const queryEventSlug = searchParams.get("event")?.trim() ?? "";
  const [data, setData] = useState<PaymentStatusPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const terminalRef = useRef(false);

  const load = useCallback(async () => {
    if (!responseId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/payos/status?responseId=${encodeURIComponent(responseId)}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as PaymentStatusPayload | null;
      if (!res.ok || !json?.ok) {
        setError(json?.error || "Không kiểm tra được trạng thái thanh toán.");
        if (res.status === 400 || res.status === 404) terminalRef.current = true;
      } else {
        setError(null);
        setData(json);
        if (json.paymentStatus && TERMINAL_STATUSES.has(json.paymentStatus)) {
          terminalRef.current = true;
        }
      }
    } catch {
      setError("Mất kết nối khi kiểm tra thanh toán. Bấm Kiểm tra lại.");
    } finally {
      setLoading(false);
    }
  }, [responseId]);

  useEffect(() => {
    if (!responseId) return;
    terminalRef.current = false;
    const initial = window.setTimeout(() => { void load(); }, 0);
    const interval = window.setInterval(() => {
      if (terminalRef.current) {
        window.clearInterval(interval);
        return;
      }
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void load();
    }, 4000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [load, responseId]);

  const status = data?.paymentStatus;
  const paid = status === "paid" || status === "not_required";
  const failedOrCancelled = status === "cancelled" || status === "expired" || status === "failed";
  const checkinUrl = data?.checkinUrl ?? "";
  const qrStyle = data?.qrStyle ?? null;

  const resolvedSlug = (SLUG_RE.test(queryEventSlug) ? queryEventSlug : null) || data?.eventSlug || null;
  const backHref = isCustomDomainBrowser()
    ? "/"
    : resolvedSlug
      ? `/e/${resolvedSlug}`
      : data?.surveyId
        ? `/s/${data.surveyId}`
        : "/";
  const backLabel = resolvedSlug || isCustomDomainBrowser() ? "Quay lại trang sự kiện" : "Về trang chính";

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <section className="w-full rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <div className={`mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl ${
            paid
              ? "bg-emerald-50 text-emerald-600"
              : failedOrCancelled
                ? "bg-red-50 text-red-600"
                : "bg-cyan-50 text-cyan-700"
          }`}>
            {paid ? <CheckCircle2 size={32} /> : failedOrCancelled ? <XCircle size={32} /> : <Clock size={32} />}
          </div>

          <h1 className="text-xl font-bold text-slate-900">
            {paid
              ? "Thanh toán thành công"
              : failedOrCancelled
                ? "Giao dịch chưa hoàn tất"
                : "Đang xác nhận thanh toán"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {paid
              ? "Đăng ký của bạn đã được xác nhận. Vui lòng lưu QR bên dưới (hoặc kiểm tra email) để check-in tại sự kiện."
              : failedOrCancelled
                ? "Giao dịch đã bị huỷ hoặc hết hạn. Bạn có thể quay lại trang sự kiện để đăng ký và thanh toán lại."
                : "PayOS thường gửi xác nhận trong vài giây. Nếu bạn đã thanh toán, vui lòng chờ hoặc bấm kiểm tra lại."}
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              {error}
            </div>
          )}

          {loading && !paid && (
            <div className="mt-5 flex items-center justify-center gap-2 text-sm text-slate-500">
              <RefreshCw size={15} className="animate-spin" /> Đang kiểm tra...
            </div>
          )}

          {paid && checkinUrl && (
            <div className="mt-6 flex flex-col items-center gap-3">
              <div className="rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
                <QRCodeView value={checkinUrl} size={178} qrStyle={qrStyle} />
              </div>
              <a
                href={`/checkin/${data?.responseId}`}
                className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
              >
                Mở thẻ QR check-in <ExternalLink size={14} />
              </a>
            </div>
          )}

          {!paid && !failedOrCancelled && data?.checkoutUrl && (
            <a
              href={data.checkoutUrl}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-3 text-sm font-semibold text-on-brand hover:bg-cyan-800"
            >
              <CreditCard size={16} /> Mở lại trang thanh toán
            </a>
          )}

          {!paid && !failedOrCancelled && responseId && (
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Kiểm tra lại
            </button>
          )}

          <Link
            href={backHref}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft size={15} /> {backLabel}
          </Link>

          <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
            {data?.eventName || data?.surveyTitle || "Form đăng ký"}
          </div>
        </section>
        </div>
      </main>
      <SiteLegalFooter variant="subpage-light" />
    </div>
  );
}

function PaymentShell({ title }: { title: string }) {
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
