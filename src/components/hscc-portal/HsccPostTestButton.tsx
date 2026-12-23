"use client";

import { CalendarDays, Check, ClipboardCheck, Copy, ExternalLink, Link2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  formatVietnamDateRange,
  sanitizeHsccUrl,
  type HsccSiteConfig,
} from "@/lib/hscc";

export interface HsccPostTestButtonProps {
  config: HsccSiteConfig;
  variant: "navbar" | "mobile-menu" | "hero" | "section";
  editMode?: boolean;
  onActionClick?: () => void;
}

const POST_TEST_ACCENT = "#0f766e";

export function HsccPostTestButton({
  config,
  variant,
  editMode = false,
  onActionClick,
}: HsccPostTestButtonProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const postTest = config.postTest;
  const enabled = Boolean(postTest?.enabled);
  const label = postTest?.label?.trim() || "Post-test";
  const safeUrl = sanitizeHsccUrl(postTest?.url);
  const isExternal = Boolean(safeUrl && /^https?:\/\//i.test(safeUrl));
  const note =
    postTest?.note?.trim()
    || "Quý Đại biểu vui lòng truy cập đường link bên dưới để làm bài kiểm tra Post-test.";
  const unavailableMessage =
    postTest?.unavailableMessage?.trim()
    || "Đường link làm bài Post-test đang được Ban Tổ chức cập nhật và sẽ hiển thị tại đây khi mở bài kiểm tra.";
  const dateLabel =
    config.hero.dateLabel?.trim()
    || formatVietnamDateRange(config.hero.startDate, config.hero.endDate);

  const closeModal = () => {
    setModalOpen(false);
    onActionClick?.();
  };

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setModalOpen(false);
        onActionClick?.();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [modalOpen, onActionClick]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!enabled) return null;

  const buttonClasses =
    variant === "navbar"
      ? "hidden items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 font-black uppercase text-white shadow-sm transition hover:brightness-110 focus:outline-none focus-visible:ring-2 @2xl:inline-flex @2xl:px-3.5 @2xl:py-2 @5xl:px-4"
      : variant === "mobile-menu"
        ? "inline-flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-black uppercase text-white transition hover:brightness-110"
        : variant === "section"
          ? "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-center text-sm font-black uppercase text-white shadow-sm transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e] focus-visible:ring-offset-2 @2xl:w-auto @2xl:px-6"
          : "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-black uppercase text-white shadow-sm transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e] focus-visible:ring-offset-2";

  const iconSizeClass =
    variant === "navbar" || variant === "mobile-menu"
      ? "h-3.5 w-3.5 shrink-0"
      : "h-4 w-4 shrink-0";

  const handleOpen = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (editMode) return;
    setCopied(false);
    setModalOpen(true);
  };

  const handleCopy = async () => {
    if (!safeUrl || typeof window === "undefined") return;
    const fullUrl = isExternal ? safeUrl : `${window.location.origin}${safeUrl}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
    } catch {
      // Clipboard API unavailable in restricted contexts; user can still click or select the link.
    }
  };

  const displayUrl =
    safeUrl && !isExternal && typeof window !== "undefined"
      ? `${window.location.origin}${safeUrl}`
      : safeUrl;

  const modal =
    modalOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            data-lp-root="true"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hscc-post-test-title"
            data-post-test-modal="true"
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
            onClick={closeModal}
          >
            <div
              className="relative w-full max-w-md rounded-2xl border bg-white p-6 text-left shadow-2xl"
              style={{ borderColor: config.colors.cardBorder || "#9ecceb" }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                aria-label="Đóng thông báo Post-test"
                onClick={closeModal}
                className="absolute right-3.5 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="flex items-start gap-3.5">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200/80"
                >
                  <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 pr-6">
                  <p className="text-[11px] font-black uppercase tracking-wider text-teal-700">
                    Đánh giá sau hội nghị (CME)
                  </p>
                  <h3
                    id="hscc-post-test-title"
                    className="mt-0.5 text-lg font-black leading-snug text-slate-900"
                  >
                    {safeUrl ? "Đường link làm bài Post-test" : "Đường link Post-test đang được cập nhật"}
                  </h3>
                </div>
              </div>

              {safeUrl ? (
                <>
                  <p className="mt-4 text-sm font-medium leading-6 text-slate-700">
                    {note}
                  </p>

                  <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/60 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-teal-800">
                        <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Link Post-test
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy()}
                        className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-800 transition hover:bg-teal-50"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                            Đã sao chép
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            Sao chép
                          </>
                        )}
                      </button>
                    </div>
                    <a
                      href={safeUrl}
                      target={isExternal ? "_blank" : undefined}
                      rel={isExternal ? "noopener noreferrer" : undefined}
                      data-post-test-link="true"
                      className="mt-2 block break-all rounded-lg bg-white px-3 py-2 font-mono text-xs font-semibold text-teal-900 underline decoration-teal-300 underline-offset-2 ring-1 ring-teal-200/80 transition hover:bg-teal-50/40"
                    >
                      {displayUrl}
                    </a>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
                    <a
                      href={safeUrl}
                      target={isExternal ? "_blank" : undefined}
                      rel={isExternal ? "noopener noreferrer" : undefined}
                      onClick={closeModal}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full px-5 py-2 text-xs font-black uppercase text-white shadow-xs transition hover:brightness-110"
                      style={{ backgroundColor: POST_TEST_ACCENT }}
                    >
                      <span>Mở bài Post-test</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={closeModal}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-slate-200 bg-slate-100 px-5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-200"
                    >
                      Đóng
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-4 text-sm font-medium leading-6 text-slate-700">
                    {unavailableMessage}
                  </p>

                  {dateLabel ? (
                    <div
                      className="mt-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold"
                      style={{
                        backgroundColor: config.colors.pageBg || "#eef7fc",
                        borderColor: config.colors.cardBorder || "#9ecceb",
                        color: config.colors.primaryDark || "#10305e",
                      }}
                    >
                      <CalendarDays className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                      <span className="tabular-nums">Thời gian diễn ra: Ngày {dateLabel}</span>
                    </div>
                  ) : null}

                  <div className="mt-5 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={closeModal}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-slate-200 bg-slate-100 px-5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-200"
                    >
                      Đóng
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        data-post-test-trigger={variant}
        onClick={handleOpen}
        className={buttonClasses}
        style={{ backgroundColor: POST_TEST_ACCENT }}
      >
        <ClipboardCheck className={iconSizeClass} aria-hidden="true" />
        <span>{label}</span>
      </button>
      {modal}
    </>
  );
}
