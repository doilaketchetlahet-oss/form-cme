"use client";

import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Loader2,
  Newspaper,
  Paperclip,
  Pin,
  PinOff,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { toast } from "sonner";
import {
  formatVietnamDate,
  getYouTubeThumbnailCandidates,
  MAX_HSCC_NEWS,
  MAX_HSCC_VIDEOS,
  parsePdfReportUrl,
  parseYouTubeUrl,
  type HsccNewsItem,
  type HsccPortalAdminPayload,
  type HsccPortalPatchAction,
  type HsccPortalPatchPayload,
  type HsccSiteConfig,
  type HsccVideoItem,
} from "@/lib/hscc";
import { useConfirm } from "@/lib/ui/confirm";
import { PortalApiError, portalFetchJson, uploadPortalAsset } from "./portal-api";
import { useEventPortal } from "./PortalContext";

type MediaTabId = "news" | "videos";

const NEWS_CATEGORY_PRESETS = ["Thông báo", "Tin tức", "Hướng dẫn", "CME"] as const;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

function getTodayVietnamIsoDate(): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fallback below
  }
  return new Date().toISOString().slice(0, 10);
}

function createItemId(prefix: "news" | "vid"): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function swapArrayItems<T>(list: readonly T[], indexA: number, indexB: number): T[] {
  if (
    indexA < 0 ||
    indexB < 0 ||
    indexA >= list.length ||
    indexB >= list.length ||
    indexA === indexB
  ) {
    return [...list];
  }
  const next = [...list];
  const temp = next[indexA];
  next[indexA] = next[indexB];
  next[indexB] = temp;
  return next;
}

function PreviewImage({
  src,
  fallbackSrcs,
  alt,
  className,
  fallback,
}: {
  src?: string;
  fallbackSrcs?: string[];
  alt: string;
  className: string;
  fallback: React.ReactNode;
}) {
  const sources = [
    (src ?? "").trim(),
    ...(fallbackSrcs ?? []).map((s) => s.trim()),
  ].filter(Boolean);
  const sourcesKey = sources.join("|");
  const [step, setStep] = useState<{ key: string; index: number }>({ key: sourcesKey, index: 0 });
  const currentIndex = step.key === sourcesKey ? step.index : 0;
  const currentSrc = sources[currentIndex];

  if (!currentSrc) {
    return <>{fallback}</>;
  }

  const advance = () => {
    setStep({ key: sourcesKey, index: currentIndex + 1 });
  };

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={currentSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={advance}
      onLoad={(e) => {
        if (
          fallbackSrcs?.length
          && e.currentTarget.naturalWidth <= 120
          && currentIndex + 1 < sources.length
        ) {
          advance();
        }
      }}
      className={className}
    />
  );
}

export function PortalMediaNewsManager() {
  const { eventId, data, loading, error, canWrite, refresh, setData } = useEventPortal();
  const confirm = useConfirm();

  const [activeTab, setActiveTab] = useState<MediaTabId>("news");
  const [draftOverride, setDraftOverride] = useState<HsccSiteConfig | null>(null);
  const [savingAction, setSavingAction] = useState<HsccPortalPatchAction | null>(null);
  const [staleConflict, setStaleConflict] = useState<string | null>(null);

  const [newsModalOpen, setNewsModalOpen] = useState(false);
  const [editingNews, setEditingNews] = useState<HsccNewsItem | null>(null);

  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<HsccVideoItem | null>(null);

  const draft = draftOverride ?? data?.draftConfig ?? null;
  const serverDraftConfig = data?.draftConfig ?? null;

  const hasLocalChanges = useMemo(() => {
    if (!draftOverride || !serverDraftConfig) return false;
    return JSON.stringify(draftOverride) !== JSON.stringify(serverDraftConfig);
  }, [draftOverride, serverDraftConfig]);

  const newsSection = useMemo(
    () => ({
      heading: draft?.news?.heading ?? "Thông tin & Tin tức",
      subtitle: draft?.news?.subtitle ?? "",
      items: draft?.news?.items ?? [],
    }),
    [draft?.news],
  );

  const videosSection = useMemo(
    () => ({
      heading: draft?.videos?.heading ?? "Video & Clip Hội nghị",
      subtitle: draft?.videos?.subtitle ?? "",
      items: draft?.videos?.items ?? [],
    }),
    [draft?.videos],
  );

  const showNews = draft?.sections?.showNews !== false;
  const showVideos = draft?.sections?.showVideos !== false;

  const isPublished = Boolean(
    data?.event && data.event.landing_status === "published" && data.event.landing_enabled,
  );
  const hasUnpublishedChanges = Boolean(data?.hasUnpublishedChanges);

  const updateDraft = useCallback(
    (updater: (current: HsccSiteConfig) => HsccSiteConfig) => {
      if (!canWrite) return;
      setDraftOverride((prev) => {
        const base = prev ?? data?.draftConfig;
        if (!base) return prev;
        return updater(base);
      });
    },
    [canWrite, data?.draftConfig],
  );

  const persistPortal = async (
    action: "save_draft" | "publish",
    opts?: { forceOverwrite?: boolean },
  ) => {
    if (!canWrite || !data || !draft || savingAction) return;

    setSavingAction(action);
    setStaleConflict(null);

    try {
      const payload: HsccPortalPatchPayload = {
        action,
        config: draft,
        ...(opts?.forceOverwrite
          ? {}
          : { expected_updated_at: data.event.landing_updated_at }),
      };

      const updated = await portalFetchJson<HsccPortalAdminPayload>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        },
      );

      setData(updated);
      setDraftOverride(null);
      setStaleConflict(null);

      if (action === "publish") {
        toast.success("Đã lưu và xuất bản Tin tức & Video lên trang hội nghị!");
      } else {
        toast.success("Đã lưu bản nháp Tin tức & Video.");
      }
    } catch (err) {
      if (
        err instanceof PortalApiError &&
        err.status === 409 &&
        (err.code === "STALE_REVISION" ||
          err.message.toLowerCase().includes("phiên khác") ||
          err.message.toLowerCase().includes("tải lại"))
      ) {
        setStaleConflict(
          err.message ||
            "Cấu hình website vừa được cập nhật ở phiên khác. Vui lòng tải lại để đồng bộ trước khi lưu.",
        );
        toast.error("Phát hiện phiên bản mới hơn trên máy chủ.");
      } else {
        toast.error(err instanceof Error ? err.message : "Không thể lưu thay đổi.");
      }
    } finally {
      setSavingAction(null);
    }
  };

  const handleDiscardLocalChanges = async () => {
    if (!hasLocalChanges) return;
    const accepted = await confirm({
      title: "Hoàn tác các thay đổi chưa lưu?",
      description:
        "Mọi chỉnh sửa Tin tức & Video chưa lưu trong phiên hiện tại sẽ quay về bản nháp gần nhất trên máy chủ.",
      confirmText: "Hoàn tác",
      cancelText: "Tiếp tục chỉnh sửa",
      destructive: true,
    });
    if (!accepted) return;
    setDraftOverride(null);
    setStaleConflict(null);
    toast.success("Đã hoàn tác về dữ liệu đã lưu.");
  };

  const handleReloadFromServer = async () => {
    setStaleConflict(null);
    await refresh();
    setDraftOverride(null);
    toast.success("Đã đồng bộ dữ liệu mới nhất từ máy chủ.");
  };

  // --- News mutations ---
  const handleToggleShowNews = (checked: boolean) => {
    updateDraft((cur) => ({
      ...cur,
      sections: {
        ...cur.sections,
        showNews: checked,
      },
    }));
  };

  const handleNewsMetaChange = (field: "heading" | "subtitle", value: string) => {
    updateDraft((cur) => ({
      ...cur,
      news: {
        heading: cur.news?.heading ?? "Thông tin & Tin tức",
        subtitle: cur.news?.subtitle ?? "",
        items: cur.news?.items ?? [],
        [field]: value,
      },
    }));
  };

  const handleSaveNewsItem = (item: HsccNewsItem, isEdit: boolean) => {
    updateDraft((cur) => {
      const existing = cur.news?.items ?? [];
      const nextItems = isEdit
        ? existing.map((entry) => (entry.id === item.id ? item : entry))
        : [item, ...existing];
      return {
        ...cur,
        news: {
          heading: cur.news?.heading ?? "Thông tin & Tin tức",
          subtitle: cur.news?.subtitle ?? "",
          items: nextItems,
        },
      };
    });
    setNewsModalOpen(false);
    setEditingNews(null);
    toast.success(
      isEdit
        ? "Đã cập nhật tin tức. Nhấn \"Lưu & Xuất bản\" hoặc \"Lưu nháp\" để lưu lên hệ thống."
        : "Đã thêm tin tức mới. Nhấn \"Lưu & Xuất bản\" hoặc \"Lưu nháp\" để lưu lên hệ thống.",
    );
  };

  const handleTogglePinNews = (itemId: string) => {
    updateDraft((cur) => ({
      ...cur,
      news: {
        heading: cur.news?.heading ?? "Thông tin & Tin tức",
        subtitle: cur.news?.subtitle ?? "",
        items: (cur.news?.items ?? []).map((entry) =>
          entry.id === itemId ? { ...entry, pinned: !entry.pinned } : entry,
        ),
      },
    }));
  };

  const handleMoveNews = (index: number, direction: -1 | 1) => {
    updateDraft((cur) => ({
      ...cur,
      news: {
        heading: cur.news?.heading ?? "Thông tin & Tin tức",
        subtitle: cur.news?.subtitle ?? "",
        items: swapArrayItems(cur.news?.items ?? [], index, index + direction),
      },
    }));
  };

  const handleDeleteNews = async (item: HsccNewsItem) => {
    if (!canWrite) return;
    const accepted = await confirm({
      title: "Xóa tin tức / thông báo này?",
      description: `"${item.title}" sẽ bị gỡ khỏi danh sách. Hãy nhấn "Lưu & Xuất bản" hoặc "Lưu nháp" sau khi xóa để áp dụng.`,
      confirmText: "Xóa tin",
      cancelText: "Hủy",
      destructive: true,
    });
    if (!accepted) return;

    updateDraft((cur) => ({
      ...cur,
      news: {
        heading: cur.news?.heading ?? "Thông tin & Tin tức",
        subtitle: cur.news?.subtitle ?? "",
        items: (cur.news?.items ?? []).filter((entry) => entry.id !== item.id),
      },
    }));
    toast.success("Đã gỡ tin tức khỏi bản nháp.");
  };

  // --- Video mutations ---
  const handleToggleShowVideos = (checked: boolean) => {
    updateDraft((cur) => ({
      ...cur,
      sections: {
        ...cur.sections,
        showVideos: checked,
      },
    }));
  };

  const handleVideosMetaChange = (field: "heading" | "subtitle", value: string) => {
    updateDraft((cur) => ({
      ...cur,
      videos: {
        heading: cur.videos?.heading ?? "Video & Clip Hội nghị",
        subtitle: cur.videos?.subtitle ?? "",
        items: cur.videos?.items ?? [],
        [field]: value,
      },
    }));
  };

  const handleSaveVideoItem = (item: HsccVideoItem, isEdit: boolean) => {
    updateDraft((cur) => {
      const existing = cur.videos?.items ?? [];
      const nextItems = isEdit
        ? existing.map((entry) => (entry.id === item.id ? item : entry))
        : [...existing, item];
      return {
        ...cur,
        videos: {
          heading: cur.videos?.heading ?? "Video & Clip Hội nghị",
          subtitle: cur.videos?.subtitle ?? "",
          items: nextItems,
        },
      };
    });
    setVideoModalOpen(false);
    setEditingVideo(null);
    toast.success(
      isEdit
        ? "Đã cập nhật video. Nhấn \"Lưu & Xuất bản\" hoặc \"Lưu nháp\" để lưu lên hệ thống."
        : "Đã thêm video YouTube mới. Nhấn \"Lưu & Xuất bản\" hoặc \"Lưu nháp\" để lưu lên hệ thống.",
    );
  };

  const handleMoveVideo = (index: number, direction: -1 | 1) => {
    updateDraft((cur) => ({
      ...cur,
      videos: {
        heading: cur.videos?.heading ?? "Video & Clip Hội nghị",
        subtitle: cur.videos?.subtitle ?? "",
        items: swapArrayItems(cur.videos?.items ?? [], index, index + direction),
      },
    }));
  };

  const handleDeleteVideo = async (item: HsccVideoItem) => {
    if (!canWrite) return;
    const accepted = await confirm({
      title: "Xóa video YouTube này?",
      description: `"${item.title}" sẽ bị gỡ khỏi danh sách video. Hãy nhấn "Lưu & Xuất bản" hoặc "Lưu nháp" để áp dụng.`,
      confirmText: "Xóa video",
      cancelText: "Hủy",
      destructive: true,
    });
    if (!accepted) return;

    updateDraft((cur) => ({
      ...cur,
      videos: {
        heading: cur.videos?.heading ?? "Video & Clip Hội nghị",
        subtitle: cur.videos?.subtitle ?? "",
        items: (cur.videos?.items ?? []).filter((entry) => entry.id !== item.id),
      },
    }));
    toast.success("Đã gỡ video khỏi bản nháp.");
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-sm text-slate-600 shadow-sm">
        <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-blue-700" aria-hidden="true" />
        Đang tải dữ liệu Tin tức & Video...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
        <p className="font-bold">Không thể tải dữ liệu Tin tức & Video</p>
        <p className="mt-1 text-rose-700">{error}</p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-800"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Thử lại
        </button>
      </div>
    );
  }

  const canPublishNow =
    canWrite &&
    !data?.migrationRequired &&
    Boolean(draft) &&
    (hasLocalChanges || hasUnpublishedChanges || !isPublished);

  return (
    <div className="space-y-5">
      {/* Top Persistence & Status Header Card */}
      <section
        className={`rounded-xl border bg-white p-5 shadow-sm transition-colors ${
          hasLocalChanges ? "border-amber-300 ring-1 ring-amber-200/70" : "border-slate-200"
        }`}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-black text-slate-950">Tin tức & Video Hội nghị</h2>
              {hasLocalChanges ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  Có thay đổi chưa lưu
                </span>
              ) : hasUnpublishedChanges ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-800">
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                  Bản nháp chưa xuất bản
                </span>
              ) : isPublished ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Đã đồng bộ trang Live
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                  Bản nháp
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Đăng tải thông báo chính thức, hướng dẫn tham dự, tài liệu PDF đính kèm và video clip
              YouTube hiển thị trên trang chủ sự kiện.
            </p>
          </div>

          {canWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              {hasLocalChanges ? (
                <button
                  type="button"
                  disabled={Boolean(savingAction)}
                  onClick={() => void handleDiscardLocalChanges()}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Hoàn tác
                </button>
              ) : null}

              <button
                type="button"
                disabled={!hasLocalChanges || Boolean(savingAction) || Boolean(data?.migrationRequired)}
                onClick={() => void persistPortal("save_draft")}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 transition hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingAction === "save_draft" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                )}
                Lưu nháp
              </button>

              <button
                type="button"
                disabled={!canPublishNow || Boolean(savingAction)}
                onClick={() => void persistPortal("publish")}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-blue-800 px-4 text-xs font-black text-white shadow-xs transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingAction === "publish" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Lưu & Xuất bản
              </button>
            </div>
          ) : null}
        </div>

        {!canWrite ? (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
            Chế độ chỉ xem: bạn không có quyền chỉnh sửa Tin tức hoặc Video của sự kiện này.
          </div>
        ) : null}

        {staleConflict ? (
          <div
            role="alert"
            className="mt-4 flex flex-col gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <p className="font-semibold leading-relaxed">{staleConflict}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void handleReloadFromServer()}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rose-300 bg-white px-3 font-bold text-rose-800 hover:bg-rose-100"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Tải lại bản mới
              </button>
              <button
                type="button"
                onClick={() => void persistPortal("publish", { forceOverwrite: true })}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-rose-700 px-3 font-bold text-white hover:bg-rose-800"
              >
                Ghi đè & Xuất bản
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* 2-Tab Switcher */}
      <div
        role="tablist"
        aria-label="Quản lý Tin tức và Video"
        className="inline-flex w-full rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "news"}
          onClick={() => setActiveTab("news")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold transition sm:flex-initial ${
            activeTab === "news"
              ? "bg-slate-900 text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <Newspaper className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Tin tức & Thông báo</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums ${
              activeTab === "news"
                ? "bg-white/20 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            {newsSection.items.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "videos"}
          onClick={() => setActiveTab("videos")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold transition sm:flex-initial ${
            activeTab === "videos"
              ? "bg-slate-900 text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Video / Clip YouTube</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums ${
              activeTab === "videos"
                ? "bg-white/20 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            {videosSection.items.length}
          </span>
        </button>
      </div>

      {/* TAB 1: NEWS & ANNOUNCEMENTS */}
      {activeTab === "news" ? (
        <div role="tabpanel" className="space-y-4">
          {/* Section visibility & heading settings */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={showNews}
                  disabled={!canWrite}
                  onChange={(event) => handleToggleShowNews(event.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-2 focus:ring-blue-700/30 disabled:cursor-not-allowed disabled:opacity-50"
                />
                <div>
                  <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    Hiển thị mục Tin tức & Thông báo trên trang chủ
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        showNews
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {showNews ? (
                        <>
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          Đang bật
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                          Đang ẩn
                        </>
                      )}
                    </span>
                  </span>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Khi danh sách chưa có bài viết nào, mục này tự động ẩn trên trang công khai.
                  </p>
                </div>
              </label>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-700">
                  Tiêu đề mục hiển thị
                </span>
                <input
                  type="text"
                  maxLength={140}
                  disabled={!canWrite}
                  value={newsSection.heading}
                  onChange={(event) => handleNewsMetaChange("heading", event.target.value)}
                  placeholder="Thông tin & Tin tức Hội nghị"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50 disabled:text-slate-500"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-700">
                  Mô tả ngắn (tùy chọn)
                </span>
                <input
                  type="text"
                  maxLength={280}
                  disabled={!canWrite}
                  value={newsSection.subtitle}
                  onChange={(event) => handleNewsMetaChange("subtitle", event.target.value)}
                  placeholder="VD: Các thông báo chính thức từ Ban Tổ chức và hướng dẫn CME"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50 disabled:text-slate-500"
                />
              </label>
            </div>
          </section>

          {/* News List Card */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-black text-slate-950">
                  Danh sách bài viết ({newsSection.items.length}/{MAX_HSCC_NEWS})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Bài viết được ghim sẽ hiển thị nổi bật đầu tiên trên trang hội nghị.
                </p>
              </div>
              <button
                type="button"
                disabled={!canWrite || newsSection.items.length >= MAX_HSCC_NEWS}
                title={
                  !canWrite
                    ? "Bạn chỉ có quyền xem"
                    : newsSection.items.length >= MAX_HSCC_NEWS
                      ? `Tối đa ${MAX_HSCC_NEWS} bài viết`
                      : undefined
                }
                onClick={() => {
                  setEditingNews(null);
                  setNewsModalOpen(true);
                }}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-800 px-4 text-xs font-black text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Thêm tin tức / thông báo
              </button>
            </div>

            {newsSection.items.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                  <Newspaper className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-bold text-slate-900">
                  Chưa có tin tức hoặc thông báo nào
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                  Tạo thông báo chính thức, hướng dẫn đăng ký, mức lệ phí hoặc thông tin CME để đại
                  biểu dễ dàng theo dõi ngay trên trang hội nghị.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {newsSection.items.map((item, idx) => {
                  const parsedAttachment = item.attachmentUrl
                    ? parsePdfReportUrl(item.attachmentUrl)
                    : null;
                  return (
                    <li
                      key={item.id}
                      className="flex flex-col gap-4 px-5 py-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-start"
                    >
                      {/* Thumbnail */}
                      <div className="h-24 w-full shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 sm:h-20 sm:w-32">
                        <PreviewImage
                          src={item.coverImageUrl}
                          alt={item.title}
                          className="h-full w-full object-cover"
                          fallback={
                            <div className="flex h-full w-full items-center justify-center text-slate-400">
                              <Newspaper className="h-6 w-6" aria-hidden="true" />
                            </div>
                          }
                        />
                      </div>

                      {/* Content Summary */}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.pinned ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-800">
                              <Pin className="h-3 w-3" aria-hidden="true" />
                              Đã ghim
                            </span>
                          ) : null}
                          {item.category ? (
                            <span className="inline-flex rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                              {item.category}
                            </span>
                          ) : null}
                          {item.publishedAt ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 tabular-nums">
                              <Calendar className="h-3 w-3" aria-hidden="true" />
                              {formatVietnamDate(item.publishedAt)}
                            </span>
                          ) : null}
                          {parsedAttachment ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700">
                              <Paperclip className="h-3 w-3" aria-hidden="true" />
                              {parsedAttachment.kind === "gdrive"
                                ? "Google Drive"
                                : parsedAttachment.kind === "direct_pdf"
                                  ? "PDF"
                                  : "Tài liệu"}
                            </span>
                          ) : null}
                        </div>

                        <h4 className="text-sm font-black leading-snug text-slate-950">
                          {item.title}
                        </h4>

                        {item.summary ? (
                          <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {item.summary}
                          </p>
                        ) : null}
                      </div>

                      {/* Row Actions */}
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:self-center">
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => handleTogglePinNews(item.id)}
                          title={item.pinned ? "Bỏ ghim bài viết" : "Ghim bài viết lên đầu"}
                          aria-label={item.pinned ? `Bỏ ghim ${item.title}` : `Ghim ${item.title}`}
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-40 ${
                            item.pinned
                              ? "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100"
                              : "border-slate-200 bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-700"
                          }`}
                        >
                          {item.pinned ? (
                            <PinOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Pin className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={!canWrite || idx === 0}
                          onClick={() => handleMoveNews(idx, -1)}
                          title="Di chuyển lên"
                          aria-label={`Di chuyển ${item.title} lên`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          disabled={!canWrite || idx === newsSection.items.length - 1}
                          onClick={() => handleMoveNews(idx, 1)}
                          title="Di chuyển xuống"
                          aria-label={`Di chuyển ${item.title} xuống`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => {
                            setEditingNews(item);
                            setNewsModalOpen(true);
                          }}
                          title={`Sửa ${item.title}`}
                          aria-label={`Sửa ${item.title}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-blue-50 hover:text-blue-900 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => void handleDeleteNews(item)}
                          title={`Xóa ${item.title}`}
                          aria-label={`Xóa ${item.title}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      ) : null}

      {/* TAB 2: YOUTUBE VIDEO CLIPS */}
      {activeTab === "videos" ? (
        <div role="tabpanel" className="space-y-4">
          {/* Section visibility & heading settings */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={showVideos}
                  disabled={!canWrite}
                  onChange={(event) => handleToggleShowVideos(event.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-2 focus:ring-blue-700/30 disabled:cursor-not-allowed disabled:opacity-50"
                />
                <div>
                  <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    Hiển thị mục Video / Clip YouTube trên trang chủ
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        showVideos
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {showVideos ? (
                        <>
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          Đang bật
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                          Đang ẩn
                        </>
                      )}
                    </span>
                  </span>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Mục video tự động ẩn ngoài trang công khai khi chưa có clip nào được thêm.
                  </p>
                </div>
              </label>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-700">
                  Tiêu đề mục hiển thị
                </span>
                <input
                  type="text"
                  maxLength={140}
                  disabled={!canWrite}
                  value={videosSection.heading}
                  onChange={(event) => handleVideosMetaChange("heading", event.target.value)}
                  placeholder="Video & Clip Hội nghị"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50 disabled:text-slate-500"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-700">
                  Mô tả ngắn (tùy chọn)
                </span>
                <input
                  type="text"
                  maxLength={280}
                  disabled={!canWrite}
                  value={videosSection.subtitle}
                  onChange={(event) => handleVideosMetaChange("subtitle", event.target.value)}
                  placeholder="VD: Video giới thiệu hội nghị, điểm nhấn chuyên môn và hậu trường"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50 disabled:text-slate-500"
                />
              </label>
            </div>
          </section>

          {/* Videos List Card */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-black text-slate-950">
                  Danh sách Video YouTube ({videosSection.items.length}/{MAX_HSCC_VIDEOS})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Hỗ trợ đường dẫn youtube.com/watch?v=..., youtu.be/..., YouTube Shorts và Live.
                </p>
              </div>
              <button
                type="button"
                disabled={!canWrite || videosSection.items.length >= MAX_HSCC_VIDEOS}
                title={
                  !canWrite
                    ? "Bạn chỉ có quyền xem"
                    : videosSection.items.length >= MAX_HSCC_VIDEOS
                      ? `Tối đa ${MAX_HSCC_VIDEOS} video`
                      : undefined
                }
                onClick={() => {
                  setEditingVideo(null);
                  setVideoModalOpen(true);
                }}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-800 px-4 text-xs font-black text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Thêm Video YouTube
              </button>
            </div>

            {videosSection.items.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                  <Video className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-bold text-slate-900">Chưa có video YouTube nào</p>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                  Dán link YouTube trailer hội nghị, clip tổng kết hoặc bài giảng nổi bật. Video
                  tải nhanh dạng ảnh thu nhỏ và chỉ phát khi khách bấm xem.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {videosSection.items.map((item, idx) => {
                  const parsed = parseYouTubeUrl(item.youtubeUrl);
                  return (
                    <li
                      key={item.id}
                      className="flex flex-col gap-4 px-5 py-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-center"
                    >
                      {/* YouTube Thumbnail */}
                      <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-900 sm:w-44">
                        {parsed ? (
                          <>
                            <PreviewImage
                              src={getYouTubeThumbnailCandidates(parsed.videoId)[0]}
                              fallbackSrcs={getYouTubeThumbnailCandidates(parsed.videoId).slice(1)}
                              alt={item.title}
                              className="h-full w-full object-cover"
                              fallback={
                                <div className="flex h-full w-full items-center justify-center text-slate-400">
                                  <Video className="h-6 w-6" aria-hidden="true" />
                                </div>
                              }
                            />
                            <span
                              aria-hidden="true"
                              className="absolute inset-0 flex items-center justify-center bg-slate-950/25"
                            >
                              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-red-600 text-white shadow-md">
                                <Play className="ml-0.5 h-4 w-4 fill-current" />
                              </span>
                            </span>
                          </>
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-amber-50 p-2 text-center text-amber-800">
                            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                            <span className="text-[11px] font-bold">Link lỗi</span>
                          </div>
                        )}
                      </div>

                      {/* Details */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <h4 className="text-sm font-black leading-snug text-slate-950">
                          {item.title}
                        </h4>
                        {item.description ? (
                          <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {item.description}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {parsed ? (
                            <a
                              href={parsed.watchUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              <span className="truncate font-mono">{parsed.watchUrl}</span>
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              Đường dẫn YouTube không hợp lệ
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Controls */}
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!canWrite || idx === 0}
                          onClick={() => handleMoveVideo(idx, -1)}
                          title="Di chuyển lên"
                          aria-label={`Di chuyển ${item.title} lên`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          disabled={!canWrite || idx === videosSection.items.length - 1}
                          onClick={() => handleMoveVideo(idx, 1)}
                          title="Di chuyển xuống"
                          aria-label={`Di chuyển ${item.title} xuống`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => {
                            setEditingVideo(item);
                            setVideoModalOpen(true);
                          }}
                          title={`Sửa ${item.title}`}
                          aria-label={`Sửa ${item.title}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-blue-50 hover:text-blue-900 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => void handleDeleteVideo(item)}
                          title={`Xóa ${item.title}`}
                          aria-label={`Xóa ${item.title}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      ) : null}

      {/* Add/Edit News Modal */}
      {newsModalOpen ? (
        <NewsItemModal
          eventId={eventId}
          item={editingNews}
          onClose={() => {
            setNewsModalOpen(false);
            setEditingNews(null);
          }}
          onSave={handleSaveNewsItem}
        />
      ) : null}

      {/* Add/Edit Video Modal */}
      {videoModalOpen ? (
        <VideoItemModal
          item={editingVideo}
          onClose={() => {
            setVideoModalOpen(false);
            setEditingVideo(null);
          }}
          onSave={handleSaveVideoItem}
        />
      ) : null}
    </div>
  );
}

function NewsItemModal({
  eventId,
  item,
  onClose,
  onSave,
}: {
  eventId: string;
  item: HsccNewsItem | null;
  onClose: () => void;
  onSave: (item: HsccNewsItem, isEdit: boolean) => void;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [category, setCategory] = useState(item?.category ?? "Thông báo");
  const [publishedAt, setPublishedAt] = useState(() =>
    item?.publishedAt || getTodayVietnamIsoDate(),
  );
  const [pinned, setPinned] = useState(Boolean(item?.pinned));
  const [summary, setSummary] = useState(item?.summary ?? "");
  const [content, setContent] = useState(item?.content ?? "");
  const [coverImageUrl, setCoverImageUrl] = useState(item?.coverImageUrl ?? "");
  const [attachmentUrl, setAttachmentUrl] = useState(item?.attachmentUrl ?? "");
  const [attachmentLabel, setAttachmentLabel] = useState(item?.attachmentLabel ?? "");

  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [errors, setErrors] = useState<{
    title?: string;
    attachmentUrl?: string;
  }>({});

  const coverInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const isBusy = uploadingCover || uploadingAttachment;

  const parsedAttachment = useMemo(
    () => (attachmentUrl.trim() ? parsePdfReportUrl(attachmentUrl) : null),
    [attachmentUrl],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBusy) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, isBusy]);

  const handleCoverUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || isBusy) return;
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error("Ảnh bìa tối đa 6 MB.");
      return;
    }

    setUploadingCover(true);
    try {
      const url = await uploadPortalAsset(eventId, file, "section");
      setCoverImageUrl(url);
      toast.success("Đã tải ảnh bìa lên thành công.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tải ảnh bìa thất bại.");
    } finally {
      setUploadingCover(false);
    }
  };

  const handleAttachmentPdfUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || isBusy) return;

    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      toast.error("Tệp đính kèm tải trực tiếp phải có định dạng PDF (.pdf).");
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      toast.error(
        "Tệp PDF vượt quá 10MB. Hãy tải lên Google Drive và dán link chia sẻ vào ô đường dẫn.",
      );
      return;
    }

    setUploadingAttachment(true);
    try {
      const url = await uploadPortalAsset(eventId, file, "report_pdf");
      setAttachmentUrl(url);
      if (errors.attachmentUrl) {
        setErrors((prev) => ({ ...prev, attachmentUrl: undefined }));
      }
      toast.success("Đã tải tệp PDF đính kèm lên thành công.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tải tệp PDF thất bại.");
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: { title?: string; attachmentUrl?: string } = {};

    if (!title.trim()) {
      nextErrors.title = "Vui lòng nhập tiêu đề bài viết / thông báo.";
    }
    if (attachmentUrl.trim() && !parsePdfReportUrl(attachmentUrl)) {
      nextErrors.attachmentUrl =
        "Link đính kèm chưa hợp lệ. Hãy dán link Google Drive hoặc đường dẫn https://... hợp lệ.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const trimmedCategory = category.trim().slice(0, 60);
    const trimmedCover = coverImageUrl.trim();
    const trimmedAttachment = attachmentUrl.trim();
    const trimmedAttachmentLabel = attachmentLabel.trim().slice(0, 100);

    const nextItem: HsccNewsItem = {
      id: item?.id ?? createItemId("news"),
      title: title.trim().slice(0, 240),
      summary: summary.trim().slice(0, 600),
      content: content.trim().slice(0, 6000),
      publishedAt: publishedAt.trim() || getTodayVietnamIsoDate(),
      ...(trimmedCategory ? { category: trimmedCategory } : {}),
      ...(trimmedCover ? { coverImageUrl: trimmedCover } : {}),
      ...(trimmedAttachment ? { attachmentUrl: trimmedAttachment } : {}),
      ...(trimmedAttachment && trimmedAttachmentLabel
        ? { attachmentLabel: trimmedAttachmentLabel }
        : {}),
      ...(pinned ? { pinned: true } : {}),
    };

    onSave(nextItem, Boolean(item));
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 px-4 py-6"
      role="presentation"
      onMouseDown={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="news-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            <h3 id="news-modal-title" className="text-xl font-black text-slate-950">
              {item ? "Chỉnh sửa tin tức / thông báo" : "Thêm tin tức / thông báo mới"}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Hiển thị dạng thẻ trên trang sự kiện và mở chi tiết trong cửa sổ đọc bài viết.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            disabled={isBusy}
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form className="grid gap-5 px-6 py-6" onSubmit={handleSubmit}>
          {/* Title */}
          <label className="block">
            <span className="mb-1.5 block text-sm font-bold text-slate-900">
              Tiêu đề bài viết *
            </span>
            <input
              type="text"
              maxLength={240}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
              }}
              placeholder="VD: Thông báo tổ chức Hội nghị Khoa học Thường niên 2027"
              className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
            />
            {errors.title ? (
              <span className="mt-1.5 block text-xs font-semibold text-rose-700">
                {errors.title}
              </span>
            ) : null}
          </label>

          {/* Category + Date */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block">
                <span className="mb-1.5 block text-sm font-bold text-slate-900">Phân loại</span>
                <input
                  type="text"
                  maxLength={60}
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  placeholder="Thông báo, Tin tức, Hướng dẫn, CME..."
                  className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                />
              </label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {NEWS_CATEGORY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCategory(preset)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                      category.trim() === preset
                        ? "bg-blue-800 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-sm font-bold text-slate-900">Ngày đăng</span>
                <input
                  type="date"
                  value={publishedAt}
                  onChange={(event) => setPublishedAt(event.target.value)}
                  className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                />
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(event) => setPinned(event.target.checked)}
                  className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-2 focus:ring-blue-700/30"
                />
                <span className="text-xs font-bold text-slate-800">
                  Ghim nổi bật lên đầu danh sách
                </span>
              </label>
            </div>
          </div>

          {/* Summary */}
          <label className="block">
            <span className="mb-1.5 block text-sm font-bold text-slate-900">
              Tóm tắt ngắn (hiển thị trên thẻ bài viết)
            </span>
            <textarea
              rows={2}
              maxLength={600}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              placeholder="1–2 câu mô tả ngắn gọn nội dung chính của thông báo..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
            />
          </label>

          {/* Content */}
          <label className="block">
            <span className="mb-1.5 block text-sm font-bold text-slate-900">
              Nội dung chi tiết
            </span>
            <textarea
              rows={7}
              maxLength={6000}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="Nhập toàn văn thông báo, lịch trình mốc thời gian, hướng dẫn đăng ký hoặc thông tin liên hệ..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm leading-relaxed text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
            />
          </label>

          {/* Cover Image */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/75 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <ImageIcon className="h-4 w-4 text-slate-600" aria-hidden="true" />
                Ảnh bìa (tùy chọn)
              </span>
              <span className="text-[11px] text-slate-500">JPG, PNG, WebP ≤ 6MB</span>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                value={coverImageUrl}
                disabled={isBusy}
                onChange={(event) => setCoverImageUrl(event.target.value)}
                placeholder="Dán URL ảnh hoặc bấm Tải ảnh..."
                className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 disabled:opacity-60"
              />
              <input
                ref={coverInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleCoverUpload(e)}
              />
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {uploadingCover ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{uploadingCover ? "Đang tải..." : "Tải ảnh"}</span>
                </button>
                {coverImageUrl.trim() ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setCoverImageUrl("")}
                    aria-label="Xóa ảnh bìa"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            {coverImageUrl.trim() ? (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5">
                <PreviewImage
                  src={coverImageUrl}
                  alt="Xem trước ảnh bìa"
                  className="h-36 w-full rounded object-cover"
                  fallback={
                    <p className="py-4 text-center text-xs font-medium text-amber-700">
                      Không tải được ảnh xem trước từ URL này.
                    </p>
                  }
                />
              </div>
            ) : null}
          </div>

          {/* Attachment (Google Drive OR Direct PDF Upload <= 10MB) */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/75 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <FileText className="h-4 w-4 text-sky-700" aria-hidden="true" />
                Tài liệu / PDF đính kèm (tùy chọn)
              </span>
              {attachmentUrl.trim() ? (
                parsedAttachment?.kind === "gdrive" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Google Drive (tự động xem trước)
                  </span>
                ) : parsedAttachment?.kind === "direct_pdf" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    File PDF trực tiếp
                  </span>
                ) : parsedAttachment?.kind === "external" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                    <CheckCircle2 className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                    Liên kết hợp lệ
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Link chưa hợp lệ
                  </span>
                )
              ) : null}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                value={attachmentUrl}
                disabled={isBusy}
                onChange={(event) => {
                  setAttachmentUrl(event.target.value);
                  if (errors.attachmentUrl) {
                    setErrors((prev) => ({ ...prev, attachmentUrl: undefined }));
                  }
                }}
                placeholder="Dán link Google Drive hoặc link PDF trực tiếp..."
                className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 disabled:opacity-60"
              />
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => void handleAttachmentPdfUpload(e)}
              />
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => pdfInputRef.current?.click()}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 text-xs font-bold text-sky-800 transition hover:bg-sky-50 disabled:opacity-50"
                >
                  {uploadingAttachment ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{uploadingAttachment ? "Đang tải..." : "Tải PDF (≤ 10MB)"}</span>
                </button>
                {attachmentUrl.trim() ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setAttachmentUrl("");
                      if (errors.attachmentUrl) {
                        setErrors((prev) => ({ ...prev, attachmentUrl: undefined }));
                      }
                    }}
                    aria-label="Xóa tệp đính kèm"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            {errors.attachmentUrl ? (
              <p className="text-xs font-semibold text-rose-700">{errors.attachmentUrl}</p>
            ) : null}

            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-700">
                Nhãn nút đính kèm (tùy chọn)
              </span>
              <input
                type="text"
                maxLength={100}
                value={attachmentLabel}
                disabled={isBusy}
                onChange={(event) => setAttachmentLabel(event.target.value)}
                placeholder="VD: Xem Thư mời chính thức (PDF)"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 disabled:opacity-60"
              />
            </label>
          </div>

          {/* Modal Footer */}
          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="inline-flex h-11 items-center justify-center rounded-lg border border-slate-200 px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 text-sm font-black text-white transition hover:bg-blue-900 disabled:opacity-60"
            >
              {item ? "Cập nhật bài viết" : "Thêm vào danh sách"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function VideoItemModal({
  item,
  onClose,
  onSave,
}: {
  item: HsccVideoItem | null;
  onClose: () => void;
  onSave: (item: HsccVideoItem, isEdit: boolean) => void;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [youtubeUrl, setYoutubeUrl] = useState(item?.youtubeUrl ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [errors, setErrors] = useState<{ title?: string; youtubeUrl?: string }>({});

  const parsedYouTube = useMemo(
    () => (youtubeUrl.trim() ? parseYouTubeUrl(youtubeUrl) : null),
    [youtubeUrl],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: { title?: string; youtubeUrl?: string } = {};

    if (!title.trim()) {
      nextErrors.title = "Vui lòng nhập tiêu đề video.";
    }
    const parsed = parseYouTubeUrl(youtubeUrl);
    if (!youtubeUrl.trim()) {
      nextErrors.youtubeUrl = "Vui lòng dán đường dẫn video YouTube.";
    } else if (!parsed) {
      nextErrors.youtubeUrl =
        "Đường dẫn không phải link YouTube hợp lệ (hỗ trợ youtube.com/watch?v=..., youtu.be/..., shorts, live).";
    }

    if (Object.keys(nextErrors).length > 0 || !parsed) {
      setErrors(nextErrors);
      return;
    }

    const trimmedDesc = description.trim().slice(0, 600);
    const nextItem: HsccVideoItem = {
      id: item?.id ?? createItemId("vid"),
      title: title.trim().slice(0, 200),
      youtubeUrl: parsed.watchUrl,
      ...(trimmedDesc ? { description: trimmedDesc } : {}),
    };

    onSave(nextItem, Boolean(item));
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 px-4 py-6"
      role="presentation"
      onMouseDown={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="video-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            <h3 id="video-modal-title" className="text-xl font-black text-slate-950">
              {item ? "Chỉnh sửa Video YouTube" : "Thêm Video / Clip YouTube"}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Dán đường dẫn YouTube để hiển thị khung xem trước mượt mà ngay trên trang hội nghị.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form className="grid gap-5 px-6 py-6" onSubmit={handleSubmit}>
          {/* YouTube URL + Live Thumbnail Preview */}
          <div className="space-y-2.5">
            <label className="block">
              <span className="mb-1.5 block text-sm font-bold text-slate-900">
                Đường dẫn YouTube *
              </span>
              <input
                type="text"
                value={youtubeUrl}
                onChange={(event) => {
                  setYoutubeUrl(event.target.value);
                  if (errors.youtubeUrl) {
                    setErrors((prev) => ({ ...prev, youtubeUrl: undefined }));
                  }
                }}
                placeholder="https://www.youtube.com/watch?v=... hoặc https://youtu.be/..."
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
              />
            </label>

            {youtubeUrl.trim() ? (
              parsedYouTube ? (
                <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-800">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Nhận diện video YouTube hợp lệ
                    </span>
                    <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-emerald-900 ring-1 ring-emerald-200">
                      ID: {parsedYouTube.videoId}
                    </span>
                  </div>
                  <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-emerald-200 bg-slate-950">
                    <PreviewImage
                      src={getYouTubeThumbnailCandidates(parsedYouTube.videoId)[0]}
                      fallbackSrcs={getYouTubeThumbnailCandidates(parsedYouTube.videoId).slice(1)}
                      alt={title.trim() || "Xem trước video YouTube"}
                      className="h-full w-full object-cover"
                      fallback={
                        <div className="flex h-full w-full items-center justify-center text-slate-300">
                          <Video className="h-8 w-8" aria-hidden="true" />
                        </div>
                      }
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 flex items-center justify-center bg-slate-950/20"
                    >
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white shadow-lg">
                        <Play className="ml-0.5 h-5 w-5 fill-current" />
                      </span>
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>
                    Đường dẫn chưa phải link YouTube hợp lệ. Vui lòng dán link dạng{" "}
                    <code className="font-mono">youtube.com/watch?v=...</code>,{" "}
                    <code className="font-mono">youtu.be/...</code>,{" "}
                    <code className="font-mono">youtube.com/shorts/...</code> hoặc{" "}
                    <code className="font-mono">youtube.com/live/...</code>.
                  </span>
                </div>
              )
            ) : null}

            {errors.youtubeUrl && !youtubeUrl.trim() ? (
              <span className="block text-xs font-semibold text-rose-700">
                {errors.youtubeUrl}
              </span>
            ) : null}
          </div>

          {/* Title */}
          <label className="block">
            <span className="mb-1.5 block text-sm font-bold text-slate-900">Tiêu đề video *</span>
            <input
              type="text"
              maxLength={200}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
              }}
              placeholder="VD: Trailer Hội nghị Khoa học Tai-Mũi-Họng Thường niên 2027"
              className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
            />
            {errors.title ? (
              <span className="mt-1.5 block text-xs font-semibold text-rose-700">
                {errors.title}
              </span>
            ) : null}
          </label>

          {/* Description */}
          <label className="block">
            <span className="mb-1.5 block text-sm font-bold text-slate-900">
              Mô tả ngắn (tùy chọn)
            </span>
            <textarea
              rows={3}
              maxLength={600}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Mô tả nội dung clip hoặc tên báo cáo viên / đơn vị thực hiện..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
            />
          </label>

          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 items-center justify-center rounded-lg border border-slate-200 px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 text-sm font-black text-white transition hover:bg-blue-900"
            >
              {item ? "Cập nhật video" : "Thêm video"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
