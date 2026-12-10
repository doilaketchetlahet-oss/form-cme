"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  ListChecks,
  Loader2,
  MicVocal,
  Pencil,
  QrCode,
  Sparkles,
  UsersRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { HsccPortalAdminPayload, HsccRecentRegistration } from "@/lib/hscc/types";
import { portalFetchJson } from "./portal-api";
import { useEventPortal } from "./PortalContext";

function formatVnd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString("vi-VN")} ₫`;
}

function formatDateTimeVi(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function PaymentBadge({ reg }: { reg: HsccRecentRegistration }) {
  const status = (reg.paymentStatus ?? "").toLowerCase();
  if (status === "paid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-inset ring-emerald-200">
        Đã thanh toán
        {typeof reg.paymentAmount === "number" && reg.paymentAmount > 0 ? (
          <span className="font-semibold tabular-nums">
            · {reg.paymentAmount.toLocaleString("vi-VN")}₫
          </span>
        ) : null}
      </span>
    );
  }
  if (status === "pending") {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-inset ring-amber-200">
        Chờ PayOS
      </span>
    );
  }
  if (status === "failed" || status === "cancelled" || status === "expired") {
    return (
      <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700 ring-1 ring-inset ring-red-200">
        Hủy / Hết hạn
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
      Miễn phí
    </span>
  );
}

export function PortalOverview() {
  const {
    eventId,
    data,
    loading,
    canWrite,
    canManageFormsPayos,
    isGlobalAdmin,
    refresh,
    setData,
  } = useEventPortal();

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Inline ePoster count editor
  const [editingPosters, setEditingPosters] = useState(false);
  const [postersInput, setPostersInput] = useState("0");
  const [savingPosters, setSavingPosters] = useState(false);

  const baseHref = `/admin/events/${eventId}/portal`;

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
        <div className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const { event, stats, draftConfig, recentRegistrations, primarySurveySummary } =
    data;

  const isPublished =
    event.landing_status === "published" && event.landing_enabled;
  const isProgramEmpty =
    data.speakers.length === 0 &&
    data.sessionGroups.length === 0 &&
    data.sessions.length === 0;

  const platformOrigin = (() => {
    if (data.previewUrl && /^https?:\/\//i.test(data.previewUrl)) {
      try {
        return new URL(data.previewUrl).origin;
      } catch {
        // Fallback below
      }
    }
    if (typeof window !== "undefined") {
      return window.location.origin;
    }
    return "";
  })();
  const defaultPublicPath = event.slug ? `/e/${event.slug}` : "";
  const publicUrlDisplay = defaultPublicPath
    ? `${platformOrigin}${defaultPublicPath}`
    : "";
  const customDomainUrl = event.custom_domain
    ? `https://${event.custom_domain}`
    : null;
  const previewUrl =
    data.previewUrl ||
    (event.slug && data.previewToken
      ? `/e/${event.slug}?preview=${encodeURIComponent(data.previewToken)}`
      : null);

  const currentPosters =
    typeof draftConfig.stats?.totalPosters === "number"
      ? draftConfig.stats.totalPosters
      : stats.totalPosters;

  const handleCopy = async (key: string, value: string, label: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedKey(key);
      toast.success(`Đã sao chép ${label}`);
      window.setTimeout(
        () => setCopiedKey((curr) => (curr === key ? null : curr)),
        1800,
      );
    } else {
      toast.error("Không sao chép được. Vui lòng copy thủ công.");
    }
  };

  const handleSeedSample = async () => {
    if (!canWrite || seeding) return;
    setSeeding(true);
    try {
      const res = await portalFetchJson<{
        ok: true;
        seeded: boolean;
        speakersCount: number;
        groupsCount: number;
        sessionsCount: number;
      }>(`/api/admin/events/${encodeURIComponent(eventId)}/portal/seed`, {
        method: "POST",
        body: JSON.stringify({ force: false }),
      });
      await refresh();
      if (res.seeded) {
        toast.success(
          `Đã nạp dữ liệu mẫu HSCC (${res.speakersCount} diễn giả, ${res.groupsCount} phiên, ${res.sessionsCount} báo cáo).`,
        );
      } else {
        toast.info("Sự kiện đã có dữ liệu chương trình.");
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không thể nạp dữ liệu mẫu HSCC.",
      );
    } finally {
      setSeeding(false);
    }
  };

  const startEditPosters = () => {
    if (!canWrite) return;
    setPostersInput(String(currentPosters));
    setEditingPosters(true);
  };

  const handleSavePosters = async () => {
    if (!canWrite || savingPosters) return;
    const parsed = Math.max(0, Math.min(99999, Math.round(Number(postersInput))));
    if (!Number.isFinite(parsed)) {
      toast.error("Vui lòng nhập số lượng ePoster hợp lệ.");
      return;
    }
    setSavingPosters(true);
    try {
      const nextConfig = {
        ...draftConfig,
        stats: {
          ...draftConfig.stats,
          totalPosters: parsed,
        },
      };
      const updated = await portalFetchJson<HsccPortalAdminPayload>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action: "save_draft",
            config: nextConfig,
            expected_updated_at: event.landing_updated_at,
          }),
        },
      );
      setData(updated);
      setEditingPosters(false);
      toast.success("Đã cập nhật số lượng ePoster.");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không lưu được số lượng ePoster.",
      );
    } finally {
      setSavingPosters(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. KPI Cards Grid (Faithful HSCC Cards + PayOS & Check-in) */}
      <section
        aria-label="Thống kê tổng quan sự kiện"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        <Link
          href={`${baseHref}/speakers`}
          className="group min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-600">Diễn giả</p>
              <p className="mt-2 text-3xl font-black tabular-nums text-slate-950">
                {stats.totalSpeakers.toLocaleString("vi-VN")}
              </p>
              <p className="mt-1 truncate text-xs text-slate-500">
                {stats.landingSpeakers} hiển thị nổi bật trên trang chủ
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-900">
              <MicVocal className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </Link>

        <Link
          href={`${baseHref}/schedule`}
          className="group min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-cyan-300 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-600">
                Phiên & Báo cáo
              </p>
              <p className="mt-2 text-3xl font-black tabular-nums text-slate-950">
                {stats.totalSessionGroups.toLocaleString("vi-VN")}
                <span className="mx-1.5 text-lg font-bold text-slate-400">/</span>
                {stats.totalSessions.toLocaleString("vi-VN")}
              </p>
              <p className="mt-1 truncate text-xs text-slate-500">
                {stats.totalSessionGroups} phiên · {stats.totalSessions} báo cáo lịch trình
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-cyan-50 text-cyan-900">
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </Link>

        <Link
          href={`${baseHref}/registrations`}
          className="group min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-300 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-600">Đăng ký</p>
              <p className="mt-2 text-3xl font-black tabular-nums text-slate-950">
                {stats.totalRegistrations.toLocaleString("vi-VN")}
              </p>
              <p className="mt-1 truncate text-xs text-slate-500">
                {primarySurveySummary
                  ? primarySurveySummary.title
                  : "Chưa gắn Form đăng ký chính"}
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-900">
              <UsersRound className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </Link>

        <Link
          href={
            event.primary_survey_id && isGlobalAdmin
              ? `/attendees/${event.primary_survey_id}`
              : `${baseHref}/registrations`
          }
          className="group min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-600">Đã Check-in</p>
              <p className="mt-2 text-3xl font-black tabular-nums text-slate-950">
                {stats.totalCheckins.toLocaleString("vi-VN")}
              </p>
              <p className="mt-1 truncate text-xs text-slate-500">
                Tỷ lệ có mặt: <strong className="text-teal-700">{stats.checkinRate}%</strong>
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-800">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </Link>

        <Link
          href={`${baseHref}/registrations`}
          className="group min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-600">
                Doanh thu PayOS
              </p>
              <p className="mt-2 truncate text-2xl font-black tabular-nums text-slate-950 sm:text-3xl">
                {formatVnd(stats.revenue)}
              </p>
              <p className="mt-1 truncate text-xs text-slate-500">
                {stats.paidCount} đã thanh toán
                {stats.pendingPayments > 0
                  ? ` · ${stats.pendingPayments} chờ xử lý`
                  : ""}
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-800">
              <CreditCard className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </Link>

        {/* Editable ePoster KPI Card */}
        <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-slate-600">ePoster</p>
                {canWrite && !editingPosters ? (
                  <button
                    type="button"
                    onClick={startEditPosters}
                    title="Chỉnh sửa số lượng ePoster"
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-amber-700 hover:bg-amber-50"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    Sửa
                  </button>
                ) : null}
              </div>

              {editingPosters ? (
                <div className="mt-2 flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={99999}
                    value={postersInput}
                    onChange={(e) => setPostersInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleSavePosters();
                      if (e.key === "Escape") setEditingPosters(false);
                    }}
                    aria-label="Số lượng ePoster"
                    autoFocus
                    className="w-24 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-lg font-black tabular-nums text-slate-950 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSavePosters()}
                    disabled={savingPosters}
                    aria-label="Lưu số lượng ePoster"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    {savingPosters ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingPosters(false)}
                    disabled={savingPosters}
                    aria-label="Hủy sửa ePoster"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <p className="mt-2 text-3xl font-black tabular-nums text-slate-950">
                  {currentPosters.toLocaleString("vi-VN")}
                </p>
              )}

              <p className="mt-1 text-xs text-slate-500">
                Số bài báo cáo ePoster hiển thị thống kê
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-900">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </article>
      </section>

      {/* 2. One-Click HSCC Sample Seeder when empty */}
      {isProgramEmpty && !data.migrationRequired ? (
        <section className="flex flex-col gap-4 rounded-xl border border-cyan-200 bg-gradient-to-r from-cyan-50 via-white to-emerald-50 p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-950">
                Chương trình hội nghị đang trống
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-600">
                Nạp ngay bộ dữ liệu mẫu HSCC (6 diễn giả, 4 phiên chuyên đề, lịch tổng thể và các bài báo cáo mẫu) để xem trước website hoàn chỉnh rồi tùy chỉnh lại nội dung thật.
              </p>
            </div>
          </div>
          {canWrite ? (
            <button
              type="button"
              onClick={() => void handleSeedSample()}
              disabled={seeding}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60"
            >
              {seeding ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              )}
              Nạp dữ liệu mẫu HSCC
            </button>
          ) : null}
        </section>
      ) : null}

      {/* 3. Live URL & Custom Domain (hoithao.*) Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-cyan-300">
              <Globe className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-950">
                Địa chỉ Website & Tên miền riêng
              </h2>
              <p className="text-xs text-slate-500">
                Trạng thái:{" "}
                <strong
                  className={isPublished ? "text-emerald-700" : "text-amber-700"}
                >
                  {isPublished ? "Đang xuất bản công khai" : "Bản nháp (chỉ xem thử)"}
                </strong>
                {event.landing_published_at
                  ? ` · Xuất bản lần cuối: ${formatDateTimeVi(event.landing_published_at)}`
                  : ""}
              </p>
            </div>
          </div>

          <Link
            href={`${baseHref}/design`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-cyan-300 hover:bg-cyan-50 hover:text-cyan-900"
          >
            Cấu hình Slug & Tên miền
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {/* Default /e/[slug] URL */}
          <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Đường dẫn mặc định
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800">
                {publicUrlDisplay || "Chưa khởi tạo slug"}
              </code>
              {publicUrlDisplay ? (
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy("public", publicUrlDisplay, "đường dẫn sự kiện")
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  {copiedKey === "public" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedKey === "public" ? "Đã chép" : "Chép"}
                </button>
              ) : null}
              {isPublished && publicUrlDisplay ? (
                <a
                  href={publicUrlDisplay}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Mở
                </a>
              ) : previewUrl ? (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Xem thử
                </a>
              ) : null}
            </div>
          </div>

          {/* Custom Subdomain (hoithao.*) */}
          <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tên miền phụ sự kiện (hoithao.*)
            </p>
            {customDomainUrl ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-indigo-200 bg-indigo-50/60 px-2.5 py-1.5 font-mono text-xs font-semibold text-indigo-900">
                  {customDomainUrl}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy("domain", customDomainUrl, "tên miền riêng")
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  {copiedKey === "domain" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedKey === "domain" ? "Đã chép" : "Chép"}
                </button>
                {isPublished ? (
                  <a
                    href={customDomainUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Mở
                  </a>
                ) : null}
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500">
                  Chưa gắn tên miền riêng (VD:{" "}
                  <span className="font-mono text-slate-700">hoithao.donvicuaban.vn</span>)
                </span>
                <Link
                  href={`${baseHref}/design`}
                  className="text-xs font-bold text-cyan-700 hover:underline"
                >
                  Gắn tên miền →
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. Quick Actions Grid */}
      <section aria-label="Thao tác nhanh" className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-50 text-cyan-800">
              <ImageIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-base font-black text-slate-950">
              Chỉnh sửa Element
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Bấm trực tiếp vào từng phần tử trên website để sửa tiêu đề, ảnh nền, logo, màu sắc, chia sẻ Zalo và xuất bản.
            </p>
          </div>
          <div className="mt-4">
            <Link
              href={`${baseHref}/design`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Mở trình chỉnh sửa
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-800">
              <Layers className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-base font-black text-slate-950">
              Quản lý Chương trình
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Quản lý danh sách diễn giả, chủ tọa đoàn, các phiên hội trường và lịch trình khoa học tổng thể — chi tiết.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={`${baseHref}/speakers`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-900"
            >
              <MicVocal className="h-3.5 w-3.5" aria-hidden="true" />
              Diễn giả
            </Link>
            <Link
              href={`${baseHref}/session-groups`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-900"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Phiên
            </Link>
            <Link
              href={`${baseHref}/schedule`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-900"
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              Lịch trình
            </Link>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800">
              <ListChecks className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-base font-black text-slate-950">
              {canManageFormsPayos ? "Biểu mẫu & PayOS" : "Danh sách Đăng ký"}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {canManageFormsPayos
                ? "Thiết lập trường thông tin đăng ký, bật thanh toán PayOS tự động và vận hành quét mã QR check-in tại hội trường."
                : "Theo dõi danh sách đại biểu đăng ký, tìm kiếm, lọc trạng thái và xuất báo cáo Excel (CSV)."}
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {canManageFormsPayos ? (
              <Link
                href={`${baseHref}/registration-fields`}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900"
              >
                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                Biểu mẫu
              </Link>
            ) : null}
            <Link
              href={`${baseHref}/registrations`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900"
            >
              <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
              Đăng ký
            </Link>
            {event.primary_survey_id && isGlobalAdmin ? (
              <Link
                href={`/scan/${event.primary_survey_id}`}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900"
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                Quét QR
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {/* 5. Recent Registrations Table (Faithful HSCC Table + PayOS & Check-in Pills) */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-black text-slate-950">Đăng ký gần đây</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold tabular-nums text-slate-600">
              {stats.totalRegistrations.toLocaleString("vi-VN")} tổng
            </span>
          </div>
          <Link
            href={`${baseHref}/registrations`}
            className="inline-flex items-center gap-1 text-xs font-bold text-cyan-700 hover:text-cyan-900 hover:underline"
          >
            Xem tất cả đăng ký
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {!event.primary_survey_id ? (
          <div className="px-5 py-10 text-center">
            <ClipboardList
              className="mx-auto h-9 w-9 text-slate-300"
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-bold text-slate-800">
              Sự kiện chưa gắn Form Đăng ký chính
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Gắn một form có sẵn hoặc tạo nhanh Form Đăng ký + PayOS để thu thập danh sách đại biểu trực tiếp trên website sự kiện.
            </p>
            <Link
              href={`${baseHref}/registrations`}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Thiết lập Form Đăng ký
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : recentRegistrations.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            Chưa có lượt đăng ký nào được ghi nhận cho sự kiện này.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Đại biểu</th>
                  <th className="px-5 py-3">Vai trò / Học vị</th>
                  <th className="px-5 py-3">Đơn vị</th>
                  <th className="px-5 py-3">Thanh toán PayOS</th>
                  <th className="px-5 py-3">Check-in</th>
                  <th className="px-5 py-3 text-right">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {recentRegistrations.map((reg) => (
                  <tr key={reg.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-slate-900">{reg.name}</p>
                      {reg.email ? (
                        <p className="text-xs text-slate-500">{reg.email}</p>
                      ) : null}
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">
                      {reg.role || "—"}
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">
                      {reg.hospital || "—"}
                    </td>
                    <td className="px-5 py-3.5">
                      <PaymentBadge reg={reg} />
                    </td>
                    <td className="px-5 py-3.5">
                      {reg.checkedIn ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Đã check-in
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          Chưa check-in
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right text-xs tabular-nums text-slate-500">
                      {formatDateTimeVi(reg.submittedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
