"use client";

import {
  ArrowRight,
  CalendarDays,
  ExternalLink,
  FileText,
  Pin,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  formatVietnamDate,
  parsePdfReportUrl,
  sanitizeHsccImageUrl,
  type HsccNewsItem,
  type HsccSiteConfig,
} from "@/lib/hscc";
import { HsccPdfViewerModal } from "./HsccPdfViewerModal";

export interface HsccNewsSectionProps {
  config: HsccSiteConfig;
  editMode?: boolean;
}

interface ActiveAttachmentPdf {
  title: string;
  subtitle?: string;
  url: string;
}

export function HsccNewsSection({
  config,
  editMode = false,
}: HsccNewsSectionProps) {
  const [activeNews, setActiveNews] = useState<HsccNewsItem | null>(null);
  const [activePdf, setActivePdf] = useState<ActiveAttachmentPdf | null>(null);

  const sortedItems = useMemo<HsccNewsItem[]>(() => {
    const raw = config.news?.items ?? [];
    return raw
      .map((item, idx) => ({ item, idx }))
      .sort((a, b) => {
        const pinDiff = Number(Boolean(b.item.pinned)) - Number(Boolean(a.item.pinned));
        if (pinDiff !== 0) return pinDiff;
        const dateDiff = (b.item.publishedAt || "").localeCompare(a.item.publishedAt || "");
        if (dateDiff !== 0) return dateDiff;
        return a.idx - b.idx;
      })
      .map(({ item }) => item);
  }, [config.news]);

  useEffect(() => {
    if (!activeNews || activePdf) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveNews(null);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeNews, activePdf]);

  if (config.sections.showNews === false || sortedItems.length === 0) {
    return null;
  }

  const heading = config.news?.heading?.trim() || "Thông tin & Tin tức";
  const subtitle = config.news?.subtitle?.trim() || "";

  const gridClassName =
    sortedItems.length === 1
      ? "mx-auto mt-8 grid max-w-3xl grid-cols-1 gap-5"
      : sortedItems.length === 2
        ? "mt-8 grid grid-cols-1 gap-5 @2xl:grid-cols-2 @2xl:gap-6"
        : "mt-8 grid grid-cols-1 gap-5 @2xl:grid-cols-2 @5xl:grid-cols-3 @2xl:gap-6";

  const activeCoverUrl = activeNews
    ? sanitizeHsccImageUrl(activeNews.coverImageUrl, "")
    : "";
  const activeAttachment = activeNews?.attachmentUrl
    ? parsePdfReportUrl(activeNews.attachmentUrl)
    : null;
  const activeAttachmentIsPdf = Boolean(
    activeAttachment
      && (activeAttachment.kind === "gdrive" || activeAttachment.kind === "direct_pdf"),
  );
  const trimmedSummary = activeNews?.summary?.trim() || "";
  const trimmedContent = activeNews?.content?.trim() || "";
  const showLeadSummary = Boolean(
    trimmedSummary && trimmedContent && !trimmedContent.startsWith(trimmedSummary),
  );

  const primaryColor = config.colors.primary || "#1b4b8a";
  const primaryDark = config.colors.primaryDark || "#10305e";
  const cardBorder = config.colors.cardBorder || "#9ecceb";
  const softSurface = config.colors.pageBg || "#eef7fc";

  const readerModal =
    activeNews && typeof document !== "undefined"
      ? createPortal(
          <div
            data-lp-root="true"
            data-news-reader-modal="true"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hscc-news-reader-title"
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[2px] sm:p-6"
            onClick={() => setActiveNews(null)}
          >
            <div
              className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-white text-left shadow-2xl"
              style={{ borderColor: cardBorder }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Top Bar */}
              <div
                className="flex items-center justify-between gap-3 border-b px-5 py-3.5 sm:px-6"
                style={{
                  borderColor: cardBorder,
                  backgroundColor: softSurface,
                }}
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  {activeNews.pinned ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#fff3dc] px-2.5 py-0.5 text-[11px] font-black uppercase text-[#b45309]">
                      <Pin className="h-3 w-3" aria-hidden="true" />
                      Nổi bật
                    </span>
                  ) : null}
                  <span
                    className="inline-flex items-center rounded-full border bg-white px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide"
                    style={{
                      borderColor: cardBorder,
                      color: primaryColor,
                    }}
                  >
                    {activeNews.category?.trim() || "Thông báo"}
                  </span>
                  {activeNews.publishedAt ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold tabular-nums text-slate-600">
                      <CalendarDays className="h-3.5 w-3.5 text-[#ef8b22]" aria-hidden="true" />
                      {formatVietnamDate(activeNews.publishedAt)}
                    </span>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveNews(null)}
                  aria-label="Đóng bài viết"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Scrollable Article Content */}
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
                {activeCoverUrl ? (
                  <div
                    className="mb-5 overflow-hidden rounded-xl border"
                    style={{ borderColor: cardBorder }}
                  >
                    <img
                      src={activeCoverUrl}
                      alt={activeNews.title}
                      className="aspect-[16/9] w-full object-cover"
                    />
                  </div>
                ) : null}

                <h3
                  id="hscc-news-reader-title"
                  className="text-xl font-black leading-snug text-slate-900 sm:text-2xl"
                  style={{ color: primaryDark }}
                >
                  {activeNews.title}
                </h3>

                {showLeadSummary ? (
                  <p
                    className="mt-4 rounded-xl border-l-4 px-4 py-3 text-sm font-semibold leading-6 text-slate-700"
                    style={{
                      backgroundColor: softSurface,
                      borderLeftColor: primaryColor,
                    }}
                  >
                    {trimmedSummary}
                  </p>
                ) : null}

                <div className="mt-4 whitespace-pre-line break-words text-sm font-medium leading-7 text-slate-700 sm:text-[15px]">
                  {trimmedContent || trimmedSummary}
                </div>

                {activeAttachment ? (
                  <div
                    className="mt-6 flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between"
                    style={{
                      borderColor: cardBorder,
                      backgroundColor: softSurface,
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FileText
                        className="h-5 w-5 shrink-0"
                        style={{ color: primaryColor }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">
                          Tài liệu đính kèm
                        </p>
                        <p
                          className="truncate text-sm font-bold"
                          style={{ color: primaryDark }}
                        >
                          {activeNews.attachmentLabel?.trim() || "Xem tài liệu đính kèm"}
                        </p>
                      </div>
                    </div>

                    {activeAttachmentIsPdf ? (
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setActivePdf({
                              title: activeNews.attachmentLabel?.trim() || activeNews.title,
                              subtitle: activeNews.title,
                              url: activeAttachment.rawUrl,
                            })
                          }
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22]"
                          style={{ backgroundColor: primaryColor }}
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Xem tài liệu PDF</span>
                        </button>
                        <a
                          href={activeAttachment.openUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border bg-white px-3.5 py-2 text-xs font-extrabold transition hover:bg-slate-50"
                          style={{
                            borderColor: cardBorder,
                            color: primaryDark,
                          }}
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Mở tab mới</span>
                        </a>
                      </div>
                    ) : (
                      <a
                        href={activeAttachment.openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:brightness-110"
                        style={{ backgroundColor: primaryColor }}
                      >
                        <span>{activeNews.attachmentLabel?.trim() || "Mở liên kết"}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ) : null}
              </div>

              {/* Modal Footer */}
              <div
                className="flex items-center justify-end border-t px-5 py-3 sm:px-6"
                style={{
                  borderColor: cardBorder,
                  backgroundColor: softSurface,
                }}
              >
                <button
                  type="button"
                  onClick={() => setActiveNews(null)}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-slate-200 bg-white px-5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22]"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <section
      id="news"
      className="scroll-mt-24 border-t bg-white px-4 py-10 @2xl:px-6 @2xl:py-16 @5xl:px-8"
      style={{ borderColor: "var(--hscc-row-border)" }}
    >
      <div data-hscc-reveal="" className="mx-auto max-w-6xl">
        <div
          className="flex flex-col gap-2 border-b pb-5 @xl:flex-row @xl:items-end @xl:justify-between"
          style={{ borderColor: "var(--hscc-card-border)" }}
        >
          <div className="min-w-0">
            <h2
              className="hscc-title text-2xl uppercase leading-tight @2xl:text-4xl"
              style={{ color: "var(--hscc-primary-dark)" }}
            >
              {heading}
            </h2>
            {subtitle ? (
              <p className="mt-2 text-sm font-semibold" style={{ color: "var(--hscc-muted)" }}>
                {subtitle}
              </p>
            ) : null}
          </div>
          <p
            className="shrink-0 whitespace-nowrap text-sm font-bold tabular-nums"
            style={{ color: "var(--hscc-primary-dark)" }}
          >
            {sortedItems.length} bài viết
          </p>
        </div>

        <div className={gridClassName}>
          {sortedItems.map((item) => {
            const coverUrl = sanitizeHsccImageUrl(item.coverImageUrl, "");
            const hasAttachment = Boolean(parsePdfReportUrl(item.attachmentUrl));
            const categoryLabel = item.category?.trim() || "Thông báo";

            return (
              <button
                key={item.id}
                type="button"
                data-news-card={item.id}
                onClick={(e) => {
                  if (editMode) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                  }
                  setActiveNews(item);
                }}
                className="group flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2"
                style={{ borderColor: "var(--hscc-card-border)" }}
              >
                {coverUrl ? (
                  <div
                    className="w-full overflow-hidden border-b"
                    style={{ borderColor: "var(--hscc-row-border)" }}
                  >
                    <img
                      src={coverUrl}
                      alt={item.title}
                      loading="lazy"
                      decoding="async"
                      className="aspect-[16/9] w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                ) : null}

                <div className="flex flex-1 flex-col p-5 @2xl:p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.pinned ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#fff3dc] px-2.5 py-0.5 text-[11px] font-black uppercase text-[#b45309]">
                        <Pin className="h-3 w-3" aria-hidden="true" />
                        Nổi bật
                      </span>
                    ) : null}
                    <span
                      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide"
                      style={{
                        backgroundColor: "var(--hscc-soft-surface)",
                        color: "var(--hscc-primary)",
                      }}
                    >
                      {categoryLabel}
                    </span>
                    {item.publishedAt ? (
                      <span
                        className="inline-flex items-center gap-1 text-xs font-bold tabular-nums"
                        style={{ color: "var(--hscc-muted)" }}
                      >
                        <CalendarDays
                          className="h-3.5 w-3.5 shrink-0 text-[#ef8b22]"
                          aria-hidden="true"
                        />
                        {formatVietnamDate(item.publishedAt)}
                      </span>
                    ) : null}
                  </div>

                  <h3
                    className="mt-3 text-base font-black leading-snug transition group-hover:opacity-85 @2xl:text-lg"
                    style={{ color: "var(--hscc-ink)" }}
                  >
                    {item.title}
                  </h3>

                  {item.summary ? (
                    <p
                      className="mt-2.5 line-clamp-3 text-sm font-medium leading-6"
                      style={{ color: "var(--hscc-muted)" }}
                    >
                      {item.summary}
                    </p>
                  ) : null}

                  <div className="mt-auto pt-4">
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 border-t pt-3.5"
                      style={{ borderColor: "var(--hscc-row-border)" }}
                    >
                      <span
                        className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wide"
                        style={{ color: "var(--hscc-primary)" }}
                      >
                        <span>Xem chi tiết</span>
                        <ArrowRight
                          className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </span>

                      {hasAttachment ? (
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                          style={{
                            backgroundColor: "var(--hscc-soft-surface)",
                            color: "var(--hscc-primary-dark)",
                          }}
                        >
                          <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                          Đính kèm
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {readerModal}

      <HsccPdfViewerModal
        open={Boolean(activePdf)}
        title={activePdf?.title ?? ""}
        subtitle={activePdf?.subtitle}
        url={activePdf?.url ?? ""}
        colors={config.colors}
        onClose={() => setActivePdf(null)}
      />
    </section>
  );
}
