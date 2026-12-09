"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CreditCard, RotateCcw, XCircle } from "lucide-react";
import { SiteLegalFooter } from "@/components/legal/SiteLegalFooter";

type PaymentCancelData = {
  ok: boolean;
  surveyId?: string;
  surveyTitle?: string;
  checkoutUrl?: string | null;
  eventSlug?: string | null;
  eventName?: string | null;
};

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

export default function PaymentCancelPage() {
  return (
    <Suspense fallback={<PaymentCancelShell />}>
      <PaymentCancelContent />
    </Suspense>
  );
}

function PaymentCancelContent() {
  const searchParams = useSearchParams();
  const responseId = searchParams.get("responseId") ?? "";
  const queryEventSlug = searchParams.get("event")?.trim() ?? "";
  const [row, setRow] = useState<PaymentCancelData | null>(null);

  useEffect(() => {
    if (!responseId) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/payos/status?responseId=${encodeURIComponent(responseId)}`, {
            cache: "no-store",
          });
          const data = (await res.json().catch(() => null)) as PaymentCancelData | null;
          if (active && res.ok && data?.ok) {
            setRow(data);
          }
        } catch { /* ignore */ }
      })();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [responseId]);

  const resolvedSlug = (SLUG_RE.test(queryEventSlug) ? queryEventSlug : null) || row?.eventSlug || null;
  const backHref = isCustomDomainBrowser()
    ? "/#dang-ky"
    : resolvedSlug
      ? `/e/${resolvedSlug}#dang-ky`
      : row?.surveyId
        ? `/s/${row.surveyId}`
        : "/";
  const backLabel = resolvedSlug || isCustomDomainBrowser() ? "Quay lại trang sự kiện" : "Quay lại form";

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <section className="w-full rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <XCircle size={32} />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Bạn đã huỷ thanh toán</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Đăng ký của bạn đang ở trạng thái chờ thanh toán. QR check-in chỉ được cấp sau khi thanh toán thành công.
          </p>

          {row?.checkoutUrl && (
            <a
              href={row.checkoutUrl}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-3 text-sm font-semibold text-on-brand hover:bg-cyan-800"
            >
              <CreditCard size={16} /> Thanh toán lại
            </a>
          )}

          <Link
            href={backHref}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw size={16} /> {backLabel}
          </Link>

          <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
            {row?.eventName || row?.surveyTitle || "Form đăng ký"}
          </div>
        </section>
        </div>
      </main>
      <SiteLegalFooter variant="subpage-light" />
    </div>
  );
}

function PaymentCancelShell() {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <section className="w-full rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <div className="mx-auto mb-5 h-16 w-16 animate-pulse rounded-2xl bg-slate-100" />
            <h1 className="text-xl font-bold text-slate-900">Đang mở trạng thái thanh toán...</h1>
          </section>
        </div>
      </main>
      <SiteLegalFooter variant="subpage-light" />
    </div>
  );
}
