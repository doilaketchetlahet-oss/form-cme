"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  MapPin,
  QrCode,
  RefreshCw,
  User,
  XCircle,
} from "lucide-react";
import { QRCodeView } from "@/components/ui/QRCodeView";
import { SiteLegalFooter } from "@/components/legal/SiteLegalFooter";
import { buildPublicUrl } from "@/lib/site-url";
import type { PublicCheckinPassPayload } from "@/app/api/public/checkin-pass/[id]/route";

function formatVnd(amount: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("vi-VN", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatShortTime(iso: string) {
  return new Date(iso).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CheckinPage({ params }: { params: Promise<{ id: string }> }) {
  const [data, setData] = useState<PublicCheckinPassPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [passId, setPassId] = useState("");

  useEffect(() => {
    let active = true;
    params.then(({ id }) => {
      if (active) setPassId(id);
    });
    return () => {
      active = false;
    };
  }, [params]);

  const loadPass = useCallback(async (id: string) => {
    try {
      const response = await fetch(`/api/public/checkin-pass/${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        pass?: PublicCheckinPassPayload;
      } | null;
      if (!response.ok || !payload?.ok || !payload.pass) {
        return null;
      }
      return payload.pass;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!passId) return;
    let active = true;
    void loadPass(passId).then((pass) => {
      if (!active) return;
      if (!pass) {
        setNotFound(true);
        setData(null);
      } else {
        setNotFound(false);
        setData(pass);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [passId, loadPass]);

  const handleRefresh = async () => {
    if (!data?.id || refreshing) return;
    setRefreshing(true);
    const pass = await loadPass(data.id);
    if (pass) {
      setNotFound(false);
      setData(pass);
    }
    setRefreshing(false);
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center px-4">
        <div className="animate-pulse w-full max-w-sm h-96 bg-white rounded-3xl border border-slate-100 shadow-sm" />
      </div>
    );
  }

  if (notFound || !data) {
    return (
      <div className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center px-4 text-center">
        <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center text-red-500 mb-4">
          <XCircle size={32} />
        </div>
        <h1 className="text-xl font-bold text-slate-800 mb-2">Mã check-in không hợp lệ</h1>
        <p className="text-slate-600 text-sm">Không tìm thấy thông tin đăng ký với mã này.</p>
      </div>
    );
  }

  // Canonical QR URL — immune to ?fbclid= / ?utm_source= / trailing tracking params.
  const canonicalCheckinUrl =
    typeof window !== "undefined" ? buildPublicUrl(`/checkin/${data.id}`) : "";
  const accent = data.theme.accentColor || "#0ea5e9";
  const waitingPayment =
    data.paymentStatus && data.paymentStatus !== "paid" && data.paymentStatus !== "not_required";

  if (waitingPayment) {
    return (
      <div className="min-h-dvh bg-gradient-to-b from-sky-50 to-white flex flex-col">
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
          <div className="bg-white rounded-3xl shadow-lg border border-slate-100 p-6 sm:p-8 w-full max-w-sm animate-in fade-in zoom-in-95 duration-200">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mx-auto mb-4">
            <CreditCard size={30} />
          </div>
          <h1 className="text-xl font-bold text-slate-800 mb-2">
            Đăng ký chưa hoàn tất thanh toán
          </h1>
          <p className="text-slate-600 text-sm leading-relaxed mb-4">
            QR check-in sẽ được mở ngay sau khi PayOS xác nhận thanh toán thành công.
          </p>

          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 text-left text-xs space-y-1.5 mb-5">
            {data.guestName && (
              <div className="flex items-center justify-between gap-3">
                <span className="shrink-0 whitespace-nowrap text-slate-500">Khách tham dự</span>
                <span className="min-w-0 truncate text-right font-semibold text-slate-800">{data.guestName}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="shrink-0 whitespace-nowrap text-slate-500">Sự kiện</span>
              <span className="min-w-0 truncate text-right font-medium text-slate-700">{data.surveyTitle}</span>
            </div>
            {typeof data.paymentAmount === "number" && data.paymentAmount > 0 && (
              <div className="flex items-center justify-between gap-3">
                <span className="shrink-0 whitespace-nowrap text-slate-500">Số tiền</span>
                <span className="shrink-0 whitespace-nowrap font-bold text-sky-700 tabular-nums">
                  {formatVnd(data.paymentAmount)}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2.5">
            {data.paymentCheckoutUrl ? (
              <a
                href={data.paymentCheckoutUrl}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold shadow-sm transition-opacity hover:opacity-95"
                style={{ backgroundColor: accent, color: "#ffffff" }}
              >
                Tiếp tục thanh toán PayOS <ExternalLink size={15} />
              </a>
            ) : (
              <Link
                href={`/s/${data.surveyId}`}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold shadow-sm"
                style={{ backgroundColor: accent, color: "#ffffff" }}
              >
                Mở lại trang đăng ký
              </Link>
            )}
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
              {refreshing ? "Đang kiểm tra..." : "Kiểm tra lại trạng thái"}
            </button>
          </div>
          </div>
        </div>
        <SiteLegalFooter variant="subpage-light" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-gradient-to-b from-sky-50 to-white flex flex-col">
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
        <div className="bg-white rounded-3xl shadow-lg border border-slate-100 p-6 sm:p-8 w-full max-w-sm text-center animate-in fade-in zoom-in-95 duration-200">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4"
          style={{ backgroundColor: `${accent}18`, color: accent }}
        >
          <QrCode size={28} />
        </div>

        <h1 className="text-xl font-bold text-slate-900 mb-1">
          {data.guestName || "Mã check-in của bạn"}
        </h1>
        <p className="text-xs text-slate-500 mb-5">
          {data.guestName
            ? "Xuất trình mã QR bên dưới cho ban tổ chức để check-in"
            : "Xuất trình mã QR bên dưới cho ban tổ chức để check-in"}
        </p>

        {/* Canonical QR */}
        {canonicalCheckinUrl && (
          <div className="flex flex-col items-center gap-2 mb-5">
            <div className="bg-white rounded-2xl p-3 border border-slate-100 shadow-xs">
              <QRCodeView value={canonicalCheckinUrl} size={172} qrStyle={data.qrStyle} />
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-mono font-semibold text-slate-600">
              Mã thẻ: {data.id.slice(0, 8).toUpperCase()}
            </span>
          </div>
        )}

        {/* Guest & Event Metadata */}
        <div className="flex flex-col gap-2 mb-4 text-left">
          <div className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-slate-50">
            <FileText size={14} className="text-slate-500 mt-0.5 flex-shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-800">
                {data.theme.conferenceName || data.surveyTitle}
              </div>
              {data.theme.conferenceName && data.theme.conferenceName !== data.surveyTitle && (
                <div className="text-[11px] text-slate-500">{data.surveyTitle}</div>
              )}
            </div>
          </div>

          {data.hasHallSelector && (
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-sky-50 border border-sky-100">
              <Building2 size={14} className="text-sky-600 flex-shrink-0" />
              <div className="text-xs text-sky-900 flex-1">
                <span className="text-sky-700">Hội trường: </span>
                <span className="font-semibold">
                  {data.assignedHall || "Chưa phân hội trường"}
                </span>
              </div>
            </div>
          )}

          {data.theme.date && (
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50">
              <Calendar size={14} className="text-slate-500 flex-shrink-0" />
              <span className="text-xs text-slate-700 flex-1">{data.theme.date}</span>
            </div>
          )}

          {data.theme.venue && (
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50">
              <MapPin size={14} className="text-slate-500 flex-shrink-0" />
              <span className="text-xs text-slate-700 flex-1">{data.theme.venue}</span>
            </div>
          )}

          <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50">
            <Clock size={14} className="text-slate-500 flex-shrink-0" />
            <span className="text-xs text-slate-700 flex-1">
              Đăng ký: {formatDateTime(data.submittedAt)}
            </span>
          </div>

          {!data.guestName && (
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50">
              <User size={14} className="text-slate-500 flex-shrink-0" />
              <span className="text-xs text-slate-700 flex-1 font-mono">
                {data.id.slice(0, 8).toUpperCase()}
              </span>
            </div>
          )}
        </div>

        {/* Session Check-in Statuses or General Check-in Status */}
        {data.sessions.length > 0 ? (
          <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-left">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Trạng thái theo buổi
            </div>
            <div className="space-y-2">
              {data.sessions.map((session) => (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 border border-slate-100"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 truncate">
                      {session.name}
                    </div>
                    {session.venue && (
                      <div className="text-[11px] text-slate-500 truncate">{session.venue}</div>
                    )}
                  </div>
                  {session.checkedIn ? (
                    <span className="inline-flex items-center gap-1 shrink-0 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 size={12} />
                      {session.checkedInAt ? formatShortTime(session.checkedInAt) : "Đã check-in"}
                    </span>
                  ) : session.eligible ? (
                    <span className="shrink-0 rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                      Có đăng ký
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                      Chưa đăng ký
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div
            className={`rounded-xl px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 ${
              data.checkedIn
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            <CheckCircle2 size={14} />
            {data.checkedIn
              ? `Đã check-in${data.checkedInAt ? ` · ${formatShortTime(data.checkedInAt)}` : ""}`
              : "Chưa check-in tại sự kiện"}
          </div>
        )}
        </div>
      </div>
      <SiteLegalFooter variant="subpage-light" />
    </div>
  );
}
