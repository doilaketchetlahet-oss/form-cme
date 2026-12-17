"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CalendarDays,
  ClipboardList,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  ListChecks,
  Loader2,
  LogOut,
  Mail,
  Menu,
  MicVocal,
  Newspaper,
  QrCode,
  RefreshCw,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { signOut, useAuth } from "@/hooks/useAuth";
import { getEventRoleLabel, useAdminAccess } from "@/components/auth/AdminAccessProvider";
import type { HsccPortalAdminPayload } from "@/lib/hscc/types";
import { portalFetchJson } from "./portal-api";
import { useEventPortal } from "./PortalContext";

interface NavItem {
  segment: string;
  label: string;
  shortLabel: string;
  icon: typeof BarChart3;
  exact?: boolean;
  badge?: (data: HsccPortalAdminPayload) => number | null;
  requiresFormsPayos?: boolean;
  requiresGlobalAdmin?: boolean;
}

const PORTAL_NAV_ITEMS: NavItem[] = [
  {
    segment: "",
    label: "Tổng quan",
    shortLabel: "Tổng quan",
    icon: BarChart3,
    exact: true,
  },
  {
    segment: "/design",
    label: "Giao diện & Element",
    shortLabel: "Giao diện",
    icon: ImageIcon,
  },
  {
    segment: "/speakers",
    label: "Quản lý Diễn giả",
    shortLabel: "Diễn giả",
    icon: MicVocal,
    badge: (d) => d.stats.totalSpeakers,
  },
  {
    segment: "/session-groups",
    label: "Quản lý Phiên",
    shortLabel: "Phiên",
    icon: Layers,
    badge: (d) => d.stats.totalSessionGroups,
  },
  {
    segment: "/schedule",
    label: "Quản lý Lịch trình",
    shortLabel: "Lịch trình",
    icon: CalendarDays,
    badge: (d) => d.stats.totalSessions,
  },
  {
    segment: "/media",
    label: "Tin tức & Video",
    shortLabel: "Tin & Video",
    icon: Newspaper,
    badge: (d) =>
      (d.draftConfig.news?.items?.length ?? 0) +
      (d.draftConfig.videos?.items?.length ?? 0),
  },
  {
    segment: "/registrations",
    label: "Quản lý Đăng ký",
    shortLabel: "Đăng ký",
    icon: ClipboardList,
    badge: (d) => d.stats.totalRegistrations,
  },
  {
    segment: "/registration-fields",
    label: "Biểu mẫu & PayOS",
    shortLabel: "Biểu mẫu",
    icon: ListChecks,
    requiresFormsPayos: true,
  },
  {
    segment: "/members",
    label: "Phân quyền sự kiện",
    shortLabel: "Phân quyền",
    icon: ShieldCheck,
    requiresGlobalAdmin: true,
  },
];

function getPageTitle(pathname: string, baseHref: string): string {
  const normalized = pathname.replace(/\/+$/, "");
  const base = baseHref.replace(/\/+$/, "");
  const matched = PORTAL_NAV_ITEMS.find((item) => {
    const target = `${base}${item.segment}`;
    return item.exact
      ? normalized === target
      : normalized === target || normalized.startsWith(`${target}/`);
  });
  return matched?.label ?? "Portal Sự kiện";
}

export function EventPortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const access = useAdminAccess();
  const {
    eventId,
    data,
    loading,
    error,
    canWrite,
    canManageFormsPayos,
    isGlobalAdmin,
    eventRole,
    refresh,
    setData,
  } = useEventPortal();

  const visibleNavItems = PORTAL_NAV_ITEMS.filter((item) => {
    if (item.requiresFormsPayos && !canManageFormsPayos) return false;
    if (item.requiresGlobalAdmin && (!isGlobalAdmin || access.role === "viewer")) return false;
    return true;
  });

  const handleSignOut = async () => {
    await signOut();
    window.location.href = "/login";
  };

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const baseHref = `/admin/events/${eventId}/portal`;
  const pageTitle = getPageTitle(pathname, baseHref);

  const event = data?.event ?? null;
  const isPublished = Boolean(
    event && event.landing_status === "published" && event.landing_enabled,
  );
  const hasUnpublishedChanges = Boolean(data?.hasUnpublishedChanges);

  const previewHref =
    data?.previewUrl ||
    (event?.slug && data?.previewToken
      ? `/e/${event.slug}?preview=${encodeURIComponent(data.previewToken)}`
      : null);

  const liveHref = event?.custom_domain
    ? `https://${event.custom_domain}`
    : data?.publicUrl || (event?.slug ? `/e/${event.slug}` : null);

  const domainDisplayLabel = event?.custom_domain
    ? event.custom_domain
    : event?.slug
      ? `/e/${event.slug}`
      : "Chưa có đường dẫn";

  const primarySurveyId = event?.primary_survey_id ?? null;

  const isTabActive = (item: NavItem) => {
    const target = `${baseHref}${item.segment}`;
    const normalized = pathname.replace(/\/+$/, "");
    if (item.exact) return normalized === target;
    return normalized === target || normalized.startsWith(`${target}/`);
  };

  const handleQuickPublish = async () => {
    if (!canWrite || !data || publishing) return;
    setPublishing(true);
    try {
      const updated = await portalFetchJson<HsccPortalAdminPayload>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action: "publish",
            expected_updated_at: data.event.landing_updated_at,
          }),
        },
      );
      setData(updated);
      toast.success("Đã xuất bản website sự kiện thành công!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Xuất bản website thất bại.",
      );
    } finally {
      setPublishing(false);
    }
  };

  const toolShortcuts =
    primarySurveyId && isGlobalAdmin
      ? [
        {
          href: `/scan/${primarySurveyId}`,
          label: "Quét QR",
          icon: QrCode,
        },
        {
          href: `/attendees/${primarySurveyId}`,
          label: "Khách tham dự",
          icon: Users,
        },
        {
          href: `/admin/forms/${primarySurveyId}/pdf`,
          label: "Thiệp PDF",
          icon: FileText,
        },
        {
          href: `/admin/forms/${primarySurveyId}/email`,
          label: "Email",
          icon: Mail,
        },
      ]
    : [];

  const renderSidebarNavigation = (onNavigate?: () => void) => (
    <>
      <nav
        className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
        aria-label="Điều hướng Portal Sự kiện"
      >
        <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Quản trị Website Sự kiện
        </p>
        {visibleNavItems.map((item) => {
          const active = isTabActive(item);
          const Icon = item.icon;
          const count = data && item.badge ? item.badge(data) : null;
          return (
            <Link
              key={item.segment || "overview"}
              href={`${baseHref}${item.segment}`}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                active
                  ? "bg-cyan-400/15 text-cyan-300 ring-1 ring-inset ring-cyan-400/30"
                  : "text-slate-200 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? "text-cyan-300" : "text-slate-400"}`}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {typeof count === "number" ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                    active
                      ? "bg-cyan-400/20 text-cyan-200"
                      : "bg-white/10 text-slate-300"
                  }`}
                >
                  {count}
                </span>
              ) : null}
            </Link>
          );
        })}

        {toolShortcuts.length > 0 ? (
          <div className="mt-5 border-t border-white/10 pt-4">
            <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Công cụ sự kiện
            </p>
            <div className="grid grid-cols-2 gap-1.5 px-1">
              {toolShortcuts.map((tool) => {
                const Icon = tool.icon;
                return (
                  <Link
                    key={tool.href}
                    href={tool.href}
                    onClick={onNavigate}
                    className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/40 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                  >
                    <Icon
                      className="h-3.5 w-3.5 shrink-0 text-cyan-300"
                      aria-hidden="true"
                    />
                    <span className="truncate">{tool.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ) : null}
      </nav>

      {/* Sidebar Bottom Footer */}
      <div className="border-t border-white/10 p-3 space-y-2">
        {isGlobalAdmin ? (
          <Link
            href="/admin/events"
            onClick={onNavigate}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm font-bold text-white transition hover:border-cyan-400/50 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <ArrowLeft className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
            <span className="truncate">Quay về I-solution Manager</span>
          </Link>
        ) : (
          <>
            {access.eventAssignments.length > 1 ? (
              <Link
                href="/admin"
                onClick={onNavigate}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-white transition hover:border-cyan-400/50 hover:bg-white/10"
              >
                <ArrowLeft className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
                <span className="truncate">Đổi sự kiện quản trị</span>
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="flex min-h-10 w-full items-center gap-2.5 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/20"
            >
              <LogOut className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
              <span className="truncate">Đăng xuất ({getEventRoleLabel(eventRole)})</span>
            </button>
          </>
        )}
      </div>
    </>
  );

  return (
    <div
      data-lp-root="true"
      className="min-h-dvh bg-gray-50 text-slate-900 lg:grid lg:grid-cols-[280px_minmax(0,1fr)]"
    >
      {/* Desktop Dark HSCC Sidebar */}
      <aside className="hidden bg-slate-900 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="border-b border-white/10 px-5 py-5">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-400 text-slate-950 shadow-sm">
              <Activity className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-black leading-snug text-white">
                {event?.name ?? (loading ? "Đang tải sự kiện..." : "Portal Sự kiện")}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isPublished
                      ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30"
                      : "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/30"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isPublished ? "bg-emerald-400" : "bg-amber-400"
                    }`}
                  />
                  {isPublished ? "Đang xuất bản" : "Bản nháp"}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-300">
            <Globe className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
            <span className="truncate font-mono">{domainDisplayLabel}</span>
          </div>
        </div>

        {renderSidebarNavigation()}
      </aside>

      {/* Mobile Dark HSCC Top Bar + Horizontal Scroll Tabs */}
      <div className="bg-slate-900 text-white lg:hidden">
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Mở menu Portal Sự kiện"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white hover:bg-white/10"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-400 text-slate-950">
            <Activity className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-black text-white">
              {event?.name ?? "Portal Sự kiện"}
            </p>
            <p className="truncate font-mono text-[11px] text-slate-300">
              {domainDisplayLabel}
            </p>
          </div>
          <Link
            href="/admin/events"
            title="Quay về I-solution Manager"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            Hub
          </Link>
        </div>

        <nav
          className="flex gap-1.5 overflow-x-auto px-3 py-2.5"
          aria-label="Điều hướng nhanh Portal Sự kiện"
        >
          {visibleNavItems.map((item) => {
            const active = isTabActive(item);
            const Icon = item.icon;
            return (
              <Link
                key={item.segment || "overview"}
                href={`${baseHref}${item.segment}`}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-cyan-400 text-slate-950"
                    : "bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {item.shortLabel}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Mobile Slide-Over Drawer */}
      {mobileDrawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 flex w-80 max-w-[88vw] flex-col bg-slate-900 text-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-400 text-slate-950">
                  <Activity className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-white">
                    {event?.name ?? "Portal Sự kiện"}
                  </p>
                  <p className="truncate font-mono text-[11px] text-slate-300">
                    {domainDisplayLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Đóng menu"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {renderSidebarNavigation(() => setMobileDrawerOpen(false))}
          </aside>
        </div>
      ) : null}

      {/* Main Workspace Column */}
      <div className="flex min-w-0 flex-col">
        {/* Sticky White HSCC EventPortalHeader */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-500">
                Portal Sự kiện / {pageTitle}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
                <h1 className="truncate text-xl font-black tracking-tight text-slate-950">
                  {pageTitle}
                </h1>
                {event ? (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      isPublished
                        ? hasUnpublishedChanges
                          ? "border border-sky-200 bg-sky-50 text-sky-800"
                          : "border border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border border-amber-200 bg-amber-50 text-amber-800"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isPublished
                          ? hasUnpublishedChanges
                            ? "bg-sky-500"
                            : "bg-emerald-500"
                          : "bg-amber-500"
                      }`}
                    />
                    {isPublished
                      ? hasUnpublishedChanges
                        ? "Đang xuất bản · Có nháp mới"
                        : "Đang xuất bản"
                      : "Bản nháp"}
                  </span>
                ) : null}
                {!canWrite ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    Chỉ xem
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {previewHref ? (
                <a
                  href={previewHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
                >
                  <Eye className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  Xem thử
                </a>
              ) : null}

              {isPublished && liveHref ? (
                <a
                  href={liveHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Mở trang Live
                </a>
              ) : null}

              {event && !isPublished && canWrite && !data?.migrationRequired ? (
                <button
                  type="button"
                  onClick={() => void handleQuickPublish()}
                  disabled={publishing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-cyan-700 disabled:opacity-60"
                >
                  {publishing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Xuất bản ngay
                </button>
              ) : null}

              <div
                title={user?.email ?? access.email}
                className="hidden h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-blue-50 text-blue-900 sm:flex"
              >
                <UserRound className="h-4 w-4" aria-hidden="true" />
              </div>
            </div>
          </div>
        </header>

        {/* Optional Migration Banner */}
        {data?.migrationRequired ? (
          <div
            role="alert"
            className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:mx-6 lg:mx-8"
          >
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-xs leading-relaxed sm:text-sm">
              Database chưa cập nhật đầy đủ bảng dữ liệu chương trình HSCC. Hãy chạy{" "}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
                supabase/hscc-portal.sql
              </code>{" "}
              hoặc{" "}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
                node scripts/setup-hscc-portal.cjs
              </code>
              .
            </p>
          </div>
        ) : null}

        {/* Fatal Load Error State */}
        {error && !data && !loading ? (
          <main className="flex flex-1 items-center justify-center p-6">
            <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600">
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="text-lg font-black text-slate-950">
                Không tải được Portal Sự kiện
              </h2>
              <p className="mt-2 text-sm text-slate-600">{error}</p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Thử lại
                </button>
                <Link
                  href="/admin/events"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Về danh sách sự kiện
                </Link>
              </div>
            </div>
          </main>
        ) : (
          <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
        )}
      </div>
    </div>
  );
}
