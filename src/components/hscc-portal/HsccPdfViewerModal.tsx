"use client";

import { Download, ExternalLink, FileText, Info, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { parsePdfReportUrl, type HsccThemeColors } from "@/lib/hscc";

export interface HsccPdfViewerModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  url: string;
  onClose: () => void;
  colors?: Partial<HsccThemeColors>;
}

export function HsccPdfViewerModal({
  open,
  title,
  subtitle,
  url,
  onClose,
  colors,
}: HsccPdfViewerModalProps) {
  const parsed = open ? parsePdfReportUrl(url) : null;
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !parsed) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, parsed, onClose]);

  if (!open || !parsed || typeof document === "undefined") {
    return null;
  }

  const primaryColor = colors?.primary || "#1b4b8a";
  const primaryDark = colors?.primaryDark || "#10305e";
  const cardBorder = colors?.cardBorder || "#9ecceb";
  const softSurface = colors?.pageBg || "#eef7fc";
  const isLoading = loadedUrl !== parsed.previewUrl;
  const sourceBadgeLabel = parsed.kind === "gdrive" ? "Google Drive" : "PDF";
  const displayTitle = title.trim() || "Bài báo cáo khoa học";
  const displaySubtitle = subtitle?.trim() || "";

  return createPortal(
    <div
      data-lp-root="true"
      data-pdf-viewer-modal="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hscc-pdf-viewer-title"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/65 p-2.5 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border bg-white text-left shadow-2xl"
        style={{ borderColor: cardBorder }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header & Toolbar */}
        <div
          className="flex flex-col gap-3 border-b px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-5 sm:py-4"
          style={{
            borderColor: cardBorder,
            backgroundColor: softSurface,
          }}
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <div
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
              style={{ backgroundColor: primaryColor }}
              aria-hidden="true"
            >
              <FileText className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center rounded-full border bg-white px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide"
                  style={{
                    borderColor: cardBorder,
                    color: primaryColor,
                  }}
                >
                  {sourceBadgeLabel}
                </span>
                {displaySubtitle ? (
                  <span
                    className="truncate text-xs font-semibold"
                    style={{ color: primaryDark }}
                    title={displaySubtitle}
                  >
                    {displaySubtitle}
                  </span>
                ) : null}
              </div>
              <h3
                id="hscc-pdf-viewer-title"
                className="mt-1 line-clamp-2 text-sm font-black leading-snug text-slate-900 sm:text-base"
              >
                {displayTitle}
              </h3>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
            <a
              href={parsed.openUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-full border bg-white px-3.5 py-1.5 text-xs font-extrabold transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22]"
              style={{
                borderColor: cardBorder,
                color: primaryDark,
              }}
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Mở tab mới</span>
            </a>

            <a
              href={parsed.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={parsed.kind === "direct_pdf" ? "" : undefined}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22]"
              style={{ backgroundColor: primaryColor }}
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Tải PDF</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng trình xem tài liệu"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22]"
            >
              <X className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Responsive Embedded PDF / Drive Preview */}
        <div className="relative min-h-0 flex-1 bg-slate-100">
          {isLoading ? (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-50/90 text-slate-600">
              <Loader2
                className="h-6 w-6 animate-spin"
                style={{ color: primaryColor }}
                aria-hidden="true"
              />
              <p className="text-xs font-bold">Đang tải bản xem trước tài liệu...</p>
            </div>
          ) : null}

          <iframe
            key={parsed.previewUrl}
            src={parsed.previewUrl}
            title={displayTitle}
            className="h-[70vh] w-full sm:h-[76vh]"
            allow="autoplay"
            onLoad={() => setLoadedUrl(parsed.previewUrl)}
          />
        </div>

        {/* Fallback Notice for iOS Safari / Google Drive permissions */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs font-medium text-slate-600 sm:px-5"
          style={{
            borderColor: cardBorder,
            backgroundColor: softSurface,
          }}
        >
          <p className="flex items-start gap-1.5 leading-5">
            <Info
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              style={{ color: primaryColor }}
              aria-hidden="true"
            />
            <span>
              Trên một số trình duyệt di động (iOS/Safari) hoặc khi Google Drive hạn chế nhúng, nếu
              bản xem trước chưa hiển thị, vui lòng chọn{" "}
              <a
                href={parsed.openUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-extrabold underline underline-offset-2"
                style={{ color: primaryDark }}
              >
                Mở tab mới
              </a>{" "}
              hoặc{" "}
              <a
                href={parsed.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-extrabold underline underline-offset-2"
                style={{ color: primaryDark }}
              >
                Tải PDF
              </a>
              .
            </span>
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
