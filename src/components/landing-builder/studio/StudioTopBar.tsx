"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Loader2,
  Monitor,
  Palette,
  PanelLeft,
  PanelRight,
  Play,
  Redo2,
  RefreshCw,
  RotateCcw,
  Send,
  Smartphone,
  Tablet,
  Undo2,
  EyeOff,
} from "lucide-react";
import { toast } from "sonner";
import {
  LANDING_PRESET_LIST,
  type LandingPresetId,
  type LandingStatus,
} from "@/lib/landing";
import { supabase } from "@/lib/supabase";
import { useConfirm } from "@/lib/ui/confirm";
import { buildPublicUrl } from "@/lib/site-url";
import {
  useLandingBuilderStore,
  type StudioViewport,
} from "./useLandingBuilderStore";

interface EventSwitcherItem {
  id: string;
  name: string;
  slug: string | null;
  landing_status: LandingStatus;
}

export interface StudioTopBarProps {
  readOnly: boolean;
  onRetrySave: () => void;
  onPublish: () => Promise<void>;
  onUnpublish: () => Promise<void>;
  onRevertToPublished: () => Promise<void>;
  onToggleLeftDrawer: () => void;
  onToggleRightDrawer: () => void;
}

export function StudioTopBar({
  readOnly,
  onRetrySave,
  onPublish,
  onUnpublish,
  onRevertToPublished,
  onToggleLeftDrawer,
  onToggleRightDrawer,
}: StudioTopBarProps) {
  const router = useRouter();
  const confirm = useConfirm();

  const meta = useLandingBuilderStore((s) => s.meta);
  const draft = useLandingBuilderStore((s) => s.draft);
  const publishedConfig = useLandingBuilderStore((s) => s.publishedConfig);
  const previewToken = useLandingBuilderStore((s) => s.previewToken);
  const previewUrl = useLandingBuilderStore((s) => s.previewUrl);
  const publicUrl = useLandingBuilderStore((s) => s.publicUrl);
  const hasUnpublishedChanges = useLandingBuilderStore((s) => s.hasUnpublishedChanges);
  const viewport = useLandingBuilderStore((s) => s.viewport);
  const interactivePreview = useLandingBuilderStore((s) => s.interactivePreview);
  const pastCount = useLandingBuilderStore((s) => s.past.length);
  const futureCount = useLandingBuilderStore((s) => s.future.length);
  const saveState = useLandingBuilderStore((s) => s.saveState);
  const saveError = useLandingBuilderStore((s) => s.saveError);
  const isPublishing = useLandingBuilderStore((s) => s.isPublishing);
  const lastSavedAt = useLandingBuilderStore((s) => s.lastSavedAt);

  const setViewport = useLandingBuilderStore((s) => s.setViewport);
  const setInteractivePreview = useLandingBuilderStore((s) => s.setInteractivePreview);
  const undo = useLandingBuilderStore((s) => s.undo);
  const redo = useLandingBuilderStore((s) => s.redo);
  const applyPreset = useLandingBuilderStore((s) => s.applyPreset);

  const [eventsOpen, setEventsOpen] = useState(false);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsList, setEventsList] = useState<EventSwitcherItem[]>([]);
  const [presetOpen, setPresetOpen] = useState(false);
  const [publishMenuOpen, setPublishMenuOpen] = useState(false);
  const [copiedLive, setCopiedLive] = useState(false);

  const eventsMenuRef = useRef<HTMLDivElement>(null);
  const presetMenuRef = useRef<HTMLDivElement>(null);
  const publishMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (eventsOpen && eventsMenuRef.current && !eventsMenuRef.current.contains(target)) {
        setEventsOpen(false);
      }
      if (presetOpen && presetMenuRef.current && !presetMenuRef.current.contains(target)) {
        setPresetOpen(false);
      }
      if (publishMenuOpen && publishMenuRef.current && !publishMenuRef.current.contains(target)) {
        setPublishMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [eventsOpen, presetOpen, publishMenuOpen]);

  const loadEventsList = async () => {
    setEventsLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) return;
      const res = await fetch("/api/admin/events", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        events?: EventSwitcherItem[];
      } | null;
      if (res.ok && json?.ok && Array.isArray(json.events)) {
        setEventsList(json.events);
      }
    } finally {
      setEventsLoading(false);
    }
  };

  const toggleEventsMenu = () => {
    const next = !eventsOpen;
    setEventsOpen(next);
    if (next) {
      void loadEventsList();
    }
  };

  const handleApplyPreset = async (presetId: LandingPresetId, mode: "theme_only" | "full_layout") => {
    if (readOnly) return;
    setPresetOpen(false);
    if (mode === "full_layout") {
      const ok = await confirm({
        title: "Áp dụng toàn bộ bố cục mẫu?",
        description:
          "Thao tác này sẽ thay thế danh sách các khối hiện tại bằng bố cục mặc định của giao diện mẫu (logo, SEO và form đăng ký chính vẫn được giữ lại). Bạn vẫn có thể bấm Hoàn tác (Ctrl+Z).",
        confirmText: "Áp dụng bố cục mẫu",
        cancelText: "Giữ nguyên",
      });
      if (!ok) return;
    }
    applyPreset(presetId, mode);
    toast.success(mode === "theme_only" ? "Đã áp dụng bảng màu & phông chữ mẫu." : "Đã áp dụng toàn bộ bố cục mẫu.");
  };

  const resolvedLiveUrl = (() => {
    if (meta?.custom_domain) return `https://${meta.custom_domain}`;
    if (publicUrl) return publicUrl;
    if (meta?.slug) return buildPublicUrl(`/e/${meta.slug}`);
    return "";
  })();

  const resolvedPreviewHref = (() => {
    if (meta?.slug && previewToken) {
      return `/e/${meta.slug}?preview=${encodeURIComponent(previewToken)}`;
    }
    return previewUrl || "";
  })();

  const handleCopyLiveUrl = async () => {
    if (!resolvedLiveUrl) {
      toast.error("Sự kiện chưa có đường dẫn công khai.");
      return;
    }
    try {
      await navigator.clipboard.writeText(resolvedLiveUrl);
      setCopiedLive(true);
      toast.success(`Đã sao chép: ${resolvedLiveUrl}`);
      window.setTimeout(() => setCopiedLive(false), 1800);
    } catch {
      toast.error("Không thể sao chép liên kết vào bộ nhớ tạm.");
    }
  };

  const handleOpenPreview = () => {
    if (!resolvedPreviewHref) {
      toast.error("Chưa có liên kết xem thử bản nháp.");
      return;
    }
    window.open(resolvedPreviewHref, "_blank", "noopener,noreferrer");
  };

  const handleUnpublishClick = async () => {
    setPublishMenuOpen(false);
    const ok = await confirm({
      title: "Hủy xuất bản Landing Page?",
      description:
        "Trang sự kiện sẽ chuyển về trạng thái Bản nháp và tạm ngừng hiển thị với khách truy cập. Dữ liệu thiết kế và các đăng ký cũ vẫn được giữ nguyên.",
      confirmText: "Chuyển về bản nháp",
      cancelText: "Hủy",
      destructive: true,
    });
    if (!ok) return;
    await onUnpublish();
  };

  const handleRevertClick = async () => {
    setPublishMenuOpen(false);
    const ok = await confirm({
      title: "Khôi phục bản nháp về bản đang xuất bản?",
      description:
        "Mọi chỉnh sửa chưa xuất bản trong bản nháp hiện tại sẽ bị thay thế bằng phiên bản đang live.",
      confirmText: "Khôi phục bản live",
      cancelText: "Hủy",
      destructive: true,
    });
    if (!ok) return;
    await onRevertToPublished();
  };

  const isPublished = meta?.landing_status === "published" && Boolean(meta?.landing_enabled);

  const viewportOptions: { id: StudioViewport; label: string; widthHint: string; icon: React.ReactNode }[] = [
    { id: "desktop", label: "Máy tính", widthHint: "100%", icon: <Monitor size={15} /> },
    { id: "tablet", label: "Tablet", widthHint: "768px", icon: <Tablet size={15} /> },
    { id: "mobile", label: "Điện thoại", widthHint: "390px", icon: <Smartphone size={15} /> },
  ];

  const savedTimeLabel = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <header className="relative z-40 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 text-slate-900">
      {/* LEFT: Back + Mobile Rail Trigger + Event Switcher + Status */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleLeftDrawer}
          aria-label="Mở thanh công cụ bên trái"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 lg:hidden"
        >
          <PanelLeft size={16} />
        </button>

        <Link
          href="/admin/events"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
        >
          <ArrowLeft size={14} />
          <span className="hidden sm:inline">Sự kiện</span>
        </Link>

        {/* Event Switcher */}
        <div className="relative min-w-0" ref={eventsMenuRef}>
          <button
            type="button"
            onClick={toggleEventsMenu}
            aria-expanded={eventsOpen}
            aria-haspopup="listbox"
            className="flex h-8 max-w-[190px] items-center gap-1.5 rounded-lg border border-transparent px-2 text-left text-xs font-semibold text-slate-900 transition-colors hover:border-slate-200 hover:bg-slate-50 sm:max-w-[230px]"
            title={meta?.name ?? "Chọn sự kiện"}
          >
            <span className="truncate">{meta?.name ?? "Đang tải sự kiện..."}</span>
            <ChevronDown size={14} className="shrink-0 text-slate-500" />
          </button>

          {eventsOpen && (
            <div className="absolute left-0 top-10 z-50 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-3 py-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Chuyển nhanh sự kiện
                </span>
                {eventsLoading && <Loader2 size={13} className="animate-spin text-sky-600" />}
              </div>
              <div className="max-h-72 overflow-y-auto py-1" role="listbox">
                {!eventsLoading && eventsList.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-slate-500">
                    Chưa có sự kiện nào khác.
                  </p>
                ) : (
                  eventsList.map((ev) => {
                    const active = ev.id === meta?.id;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setEventsOpen(false);
                          if (!active) {
                            router.push(`/admin/events/${ev.id}/landing`);
                          }
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                          active
                            ? "bg-sky-50 font-semibold text-sky-800"
                            : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span className="min-w-0 truncate">{ev.name}</span>
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            ev.landing_status === "published"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {ev.landing_status === "published" ? "Live" : "Nháp"}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Status Badges */}
        <div className="hidden items-center gap-1.5 md:flex">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
              isPublished
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-slate-200 bg-slate-100 text-slate-600"
            }`}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: isPublished ? "#059669" : "#64748b" }}
            />
            {isPublished ? "Đã xuất bản" : "Bản nháp"}
          </span>

          {isPublished && hasUnpublishedChanges && (
            <span
              className="hidden items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 xl:inline-flex"
              title="Bản nháp có chỉnh sửa mới chưa được cập nhật lên trang live"
            >
              Có thay đổi chưa xuất bản
            </span>
          )}

          {readOnly && (
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              Chỉ xem
            </span>
          )}
        </div>
      </div>

      {/* CENTER: Viewport Switcher + Interactive Test Mode + Undo/Redo */}
      <div className="hidden items-center gap-1.5 md:flex">
        <div
          className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          role="group"
          aria-label="Kích thước khung xem trước"
        >
          {viewportOptions.map((item) => {
            const active = viewport === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setViewport(item.id)}
                title={`${item.label} (${item.widthHint})`}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-white text-sky-700 shadow-xs ring-1 ring-slate-200/80"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {item.icon}
                <span className="hidden xl:inline">{item.widthHint}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-pressed={interactivePreview}
          onClick={() => setInteractivePreview(!interactivePreview)}
          title="Chuyển sang chế độ thao tác thử như khách tham dự (tắt khung chọn khối)"
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
            interactivePreview
              ? "border-sky-600 bg-sky-600 text-on-brand"
              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
          }`}
        >
          <Play size={13} />
          <span className="hidden lg:inline">Thử tương tác</span>
        </button>

        {!readOnly && (
          <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={undo}
              disabled={pastCount === 0}
              title="Hoàn tác (Ctrl+Z)"
              aria-label="Hoàn tác"
              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={futureCount === 0}
              title="Làm lại (Ctrl+Shift+Z)"
              aria-label="Làm lại"
              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Redo2 size={14} />
            </button>
          </div>
        )}
      </div>

      {/* RIGHT: Preset Switcher + Autosave + Preview + Copy URL + Publish */}
      <div className="flex shrink-0 items-center gap-1.5">
        {/* Quick Preset Switcher */}
        {!readOnly && draft && (
          <div className="relative hidden sm:block" ref={presetMenuRef}>
            <button
              type="button"
              onClick={() => setPresetOpen((v) => !v)}
              aria-expanded={presetOpen}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
              title="Đổi nhanh bộ giao diện mẫu"
            >
              <Palette size={14} className="text-sky-600" />
              <span className="hidden 2xl:inline">Mẫu giao diện</span>
              <ChevronDown size={13} className="text-slate-500" />
            </button>

            {presetOpen && (
              <div className="absolute right-0 top-10 z-50 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                <div className="border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                  <p className="text-xs font-semibold text-slate-900">Chọn nhanh mẫu giao diện</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Đổi màu & phông chữ giữ nguyên nội dung, hoặc thay toàn bộ bố cục mẫu.
                  </p>
                </div>
                <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                  {LANDING_PRESET_LIST.map((preset) => {
                    const isCurrent = draft.presetId === preset.id;
                    return (
                      <div key={preset.id} className="p-3 hover:bg-slate-50/70">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-slate-900">
                                {preset.name}
                              </span>
                              {isCurrent && (
                                <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                                  Đang dùng
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500">{preset.tagline}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {preset.previewSwatches.map((hex, i) => (
                              <span
                                key={`${preset.id}-${i}`}
                                className="h-4 w-4 rounded-full border border-slate-300/80"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </div>
                        <div className="mt-2 flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleApplyPreset(preset.id, "theme_only")}
                            className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800"
                          >
                            Chỉ màu & font
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleApplyPreset(preset.id, "full_layout")}
                            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900"
                          >
                            Cả bố cục mẫu
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Live Autosave Indicator */}
        {!readOnly && (
          <div className="hidden items-center sm:flex">
            {saveState === "saving" && (
              <span className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-sky-700">
                <Loader2 size={13} className="animate-spin" />
                Đang lưu...
              </span>
            )}
            {saveState === "dirty" && (
              <button
                type="button"
                onClick={onRetrySave}
                title="Có thay đổi chưa lưu — bấm để lưu ngay (Ctrl+S)"
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-50"
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "#d97706" }} />
                Chưa lưu
              </button>
            )}
            {saveState === "saved" && (
              <span
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-emerald-700"
                title={savedTimeLabel ? `Đã tự động lưu lúc ${savedTimeLabel}` : "Đã lưu bản nháp"}
              >
                <Check size={13} />
                Đã lưu{savedTimeLabel ? ` · ${savedTimeLabel}` : ""}
              </span>
            )}
            {saveState === "error" && (
              <button
                type="button"
                onClick={onRetrySave}
                title={saveError ?? "Lưu thất bại — bấm để thử lại"}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
              >
                <AlertCircle size={13} />
                Lỗi lưu · Thử lại
              </button>
            )}
          </div>
        )}

        {/* Preview Draft */}
        <button
          type="button"
          onClick={handleOpenPreview}
          disabled={!resolvedPreviewHref}
          title="Mở trang xem thử bản nháp trong tab mới"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Eye size={14} />
          <span className="hidden lg:inline">Xem thử</span>
        </button>

        {/* Copy Live URL / Custom Domain */}
        <button
          type="button"
          onClick={() => void handleCopyLiveUrl()}
          disabled={!resolvedLiveUrl}
          title={resolvedLiveUrl ? `Sao chép liên kết: ${resolvedLiveUrl}` : "Chưa có liên kết"}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {copiedLive ? <Check size={14} className="text-emerald-600" /> : meta?.custom_domain ? <Globe size={14} className="text-sky-600" /> : <Copy size={14} />}
          <span className="hidden xl:inline">{meta?.custom_domain ? "Tên miền" : "Copy link"}</span>
        </button>

        {/* Primary Publish / Update Split CTA */}
        {!readOnly && (
          <div className="relative flex items-center" ref={publishMenuRef}>
            <button
              type="button"
              onClick={() => void onPublish()}
              disabled={isPublishing || !draft}
              className={`inline-flex h-8 items-center gap-1.5 bg-sky-600 px-3 text-xs font-semibold text-on-brand transition-colors hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-60 ${
                isPublished || publishedConfig ? "rounded-l-lg" : "rounded-lg"
              }`}
            >
              {isPublishing ? (
                <Loader2 size={13} className="animate-spin" />
              ) : isPublished ? (
                <RefreshCw size={13} />
              ) : (
                <Send size={13} />
              )}
              <span>{isPublished ? "Cập nhật trang live" : "Xuất bản"}</span>
            </button>

            {(isPublished || publishedConfig) && (
              <>
                <button
                  type="button"
                  onClick={() => setPublishMenuOpen((v) => !v)}
                  disabled={isPublishing}
                  aria-label="Tùy chọn xuất bản"
                  aria-expanded={publishMenuOpen}
                  className="flex h-8 w-7 items-center justify-center rounded-r-lg border-l border-sky-500 bg-sky-600 text-on-brand transition-colors hover:bg-sky-700 disabled:opacity-60"
                >
                  <ChevronDown size={14} />
                </button>

                {publishMenuOpen && (
                  <div className="absolute right-0 top-10 z-50 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
                    {isPublished && resolvedLiveUrl && (
                      <a
                        href={resolvedLiveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setPublishMenuOpen(false)}
                        className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ExternalLink size={14} className="text-sky-600" />
                        Mở trang đang live
                      </a>
                    )}
                    {publishedConfig && hasUnpublishedChanges && (
                      <button
                        type="button"
                        onClick={() => void handleRevertClick()}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-amber-50 hover:text-amber-900"
                      >
                        <RotateCcw size={14} className="text-amber-600" />
                        Khôi phục về bản đang live
                      </button>
                    )}
                    {isPublished && (
                      <button
                        type="button"
                        onClick={() => void handleUnpublishClick()}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        <EyeOff size={14} />
                        Hủy xuất bản (Về bản nháp)
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Mobile Right Inspector Drawer Trigger */}
        <button
          type="button"
          onClick={onToggleRightDrawer}
          aria-label="Mở bảng thuộc tính bên phải"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 xl:hidden"
        >
          <PanelRight size={16} />
        </button>
      </div>
    </header>
  );
}
