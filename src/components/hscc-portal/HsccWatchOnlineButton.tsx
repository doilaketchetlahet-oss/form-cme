"use client";

import { CalendarDays, ExternalLink, Radio, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  formatVietnamDateRange,
  sanitizeHsccUrl,
  type HsccSiteConfig,
} from "@/lib/hscc";
import { resolveRegistrationLink } from "./edit-utils";

export interface HsccWatchOnlineButtonProps {
  config: HsccSiteConfig;
  labelOverride?: string;
  basePath?: string;
  hasPrimarySurvey?: boolean;
  onSubpage?: boolean;
  variant: "navbar" | "mobile-menu" | "hero" | "section";
  editMode?: boolean;
  onActionClick?: () => void;
}

export function HsccWatchOnlineButton({
  config,
  labelOverride,
  basePath = "",
  hasPrimarySurvey = false,
  onSubpage = false,
  variant,
  editMode = false,
  onActionClick,
}: HsccWatchOnlineButtonProps) {
  const [modalOpen, setModalOpen] = useState(false);

  const watch = config.watchOnline;
  const enabled = Boolean(watch?.enabled);
  const configuredLabel = labelOverride || watch?.label?.trim();
  const label = !configuredLabel || /^xem\s+online$/i.test(configuredLabel) ? "Trực tuyến" : configuredLabel;
  const safeUrl = sanitizeHsccUrl(watch?.url);
  const isExternal = Boolean(safeUrl && /^https?:\/\//i.test(safeUrl));
  const unavailableMessage =
    watch?.unavailableMessage?.trim()
    || "Chương trình chưa diễn ra. Kênh xem trực tuyến sẽ được mở khi hội nghị bắt đầu.";
  const dateLabel =
    config.hero.dateLabel?.trim()
    || formatVietnamDateRange(config.hero.startDate, config.hero.endDate);
  const regLink = resolveRegistrationLink(config, basePath, hasPrimarySurvey);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModalOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  if (!enabled) return null;

  const buttonClasses =
    variant === "navbar"
      ? "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 font-black uppercase text-white shadow-sm transition hover:brightness-110 focus:outline-none focus-visible:ring-2 @2xl:px-3.5 @2xl:py-2 @5xl:px-4"
      : variant === "mobile-menu"
        ? "inline-flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-black uppercase text-white transition hover:brightness-110"
        : variant === "section"
          ? "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-center text-sm font-black uppercase text-white shadow-sm transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2 @2xl:w-auto @2xl:px-6"
          : "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-black uppercase text-white shadow-sm transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2";

  const iconSizeClass =
    variant === "navbar" || variant === "mobile-menu"
      ? "h-3.5 w-3.5 shrink-0"
      : "h-4 w-4 shrink-0";

  const handleOpenPending = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (editMode) return;
    onActionClick?.();
    setModalOpen(true);
  };

  const trigger = safeUrl ? (
    <a
      href={safeUrl}
      target={isExternal ? "_blank" : undefined}
      rel={isExternal ? "noopener noreferrer" : undefined}
      data-watch-online-trigger={variant}
      onClick={(e) => {
        if (editMode) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        onActionClick?.();
      }}
      className={buttonClasses}
      style={{ backgroundColor: "var(--hscc-primary)" }}
    >
      <Radio className={iconSizeClass} aria-hidden="true" />
      <span>{label}</span>
      {isExternal && variant !== "navbar" ? (
        <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-85" aria-hidden="true" />
      ) : null}
    </a>
  ) : (
    <button
      type="button"
      data-watch-online-trigger={variant}
      onClick={handleOpenPending}
      className={buttonClasses}
      style={{ backgroundColor: "var(--hscc-primary)" }}
    >
      <Radio className={iconSizeClass} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );

  const modal =
    modalOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="hscc-watch-online-title"
            data-watch-online-modal="true"
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="relative w-full max-w-md rounded-2xl border bg-white p-6 text-left shadow-2xl"
              style={{ borderColor: config.colors.cardBorder || "#9ecceb" }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => setModalOpen(false)}
                className="absolute right-3.5 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="flex items-start gap-3.5">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: config.colors.overviewCellBg || "#d9eefb",
                    color: config.colors.primary || "#1b4b8a",
                  }}
                >
                  <Radio className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 pr-6">
                  <p
                    className="text-[11px] font-black uppercase tracking-wider"
                    style={{ color: config.colors.primary || "#1b4b8a" }}
                  >
                    Phát sóng trực tuyến
                  </p>
                  <h3
                    id="hscc-watch-online-title"
                    className="mt-0.5 text-lg font-black leading-snug text-slate-900"
                  >
                    Chương trình chưa diễn ra
                  </h3>
                </div>
              </div>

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

              <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
                {!onSubpage && regLink.href ? (
                  regLink.isExternal ? (
                    <a
                      href={regLink.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setModalOpen(false)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-black uppercase text-white shadow-xs transition hover:brightness-95"
                      style={{ backgroundColor: config.colors.ctaBg || "#d85116" }}
                    >
                      <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Đăng ký tham dự
                    </a>
                  ) : (
                    <Link
                      href={regLink.href}
                      onClick={() => setModalOpen(false)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-black uppercase text-white shadow-xs transition hover:brightness-95"
                      style={{ backgroundColor: config.colors.ctaBg || "#d85116" }}
                    >
                      <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Đăng ký tham dự
                    </Link>
                  )
                ) : null}
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-slate-200 bg-slate-100 px-5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-200"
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
    <>
      {trigger}
      {modal}
    </>
  );
}
