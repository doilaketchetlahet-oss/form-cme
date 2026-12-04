"use client";

import type { CSSProperties, MouseEvent } from "react";
import { useSyncExternalStore } from "react";
import { ArrowRight } from "lucide-react";
import { LandingIcon } from "@/lib/landing/icons";
import { getContrastRatio, sanitizeUrl } from "@/lib/landing/sanitize";
import type { CountdownSection, LandingButtonStyle, SectionStyle } from "@/lib/landing/types";
import type { LandingRenderContext } from "../renderer/context";

// ─── Hydration-Safe Shared 1s Clock Store ────────────────────────────────────

let clockNow = 0;
let clockTimer: number | null = null;
const clockListeners = new Set<() => void>();

function subscribeClock(listener: () => void): () => void {
  clockListeners.add(listener);
  if (clockNow === 0 && typeof window !== "undefined") {
    clockNow = Date.now();
  }
  if (clockTimer === null && typeof window !== "undefined") {
    clockTimer = window.setInterval(() => {
      clockNow = Date.now();
      clockListeners.forEach((cb) => cb());
    }, 1000);
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && clockTimer !== null) {
      window.clearInterval(clockTimer);
      clockTimer = null;
    }
  };
}

function getClockSnapshot(): number {
  if (clockNow === 0) {
    clockNow = Date.now();
  }
  return clockNow;
}

function getServerClockSnapshot(): null {
  return null;
}

interface CountdownState {
  status: "missing" | "pending" | "active" | "expired";
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
}

function resolveCountdown(targetIso: string | null, nowMs: number | null): CountdownState {
  if (!targetIso) {
    return { status: "missing", days: "00", hours: "00", minutes: "00", seconds: "00" };
  }
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) {
    return { status: "missing", days: "00", hours: "00", minutes: "00", seconds: "00" };
  }
  if (nowMs === null) {
    return { status: "pending", days: "--", hours: "--", minutes: "--", seconds: "--" };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { status: "expired", days: "00", hours: "00", minutes: "00", seconds: "00" };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return {
    status: "active",
    days: String(days).padStart(2, "0"),
    hours: String(hours).padStart(2, "0"),
    minutes: String(minutes).padStart(2, "0"),
    seconds: String(seconds).padStart(2, "0"),
  };
}

function shouldInvertPrimary(style: SectionStyle, primaryHex: string): boolean {
  if (style.backgroundType === "primary") return true;
  if (style.backgroundType === "gradient" && style.gradientFrom) {
    return getContrastRatio(primaryHex, style.gradientFrom) < 2.4;
  }
  if (style.backgroundType === "custom_color" && style.customBg) {
    return getContrastRatio(primaryHex, style.customBg) < 2.4;
  }
  return false;
}

function getCtaStyle(buttonStyle: LandingButtonStyle, invert: boolean): CSSProperties {
  const borderRadius = buttonStyle === "pill" ? "9999px" : "var(--lp-radius-btn)";
  if (buttonStyle === "outline") {
    const tone = invert ? "var(--lp-section-fg)" : "var(--lp-primary)";
    return {
      borderRadius,
      backgroundColor: "transparent",
      color: tone,
      border: `1.5px solid ${tone}`,
    };
  }
  if (buttonStyle === "soft") {
    return invert
      ? {
          borderRadius,
          backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 15%, transparent)",
          color: "var(--lp-section-fg)",
          border: "1px solid color-mix(in srgb, var(--lp-section-fg) 25%, transparent)",
        }
      : {
          borderRadius,
          backgroundColor: "color-mix(in srgb, var(--lp-primary) 14%, transparent)",
          color: "var(--lp-primary)",
          border: "1px solid color-mix(in srgb, var(--lp-primary) 24%, transparent)",
        };
  }
  return invert
    ? {
        borderRadius,
        backgroundColor: "var(--lp-primary-fg)",
        color: "var(--lp-primary)",
        border: "1px solid transparent",
      }
    : {
        borderRadius,
        backgroundColor: "var(--lp-primary)",
        color: "var(--lp-primary-fg)",
        border: "1px solid transparent",
      };
}

export function CountdownBlock({
  section,
  ctx,
}: {
  section: CountdownSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const nowMs = useSyncExternalStore(
    subscribeClock,
    getClockSnapshot,
    getServerClockSnapshot,
  );
  const state = resolveCountdown(data.targetIso, nowMs);
  const isStaticEditor = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const invert = shouldInvertPrimary(style, ctx.config.theme.colors.primary);
  const ctaHref = data.ctaLabel ? sanitizeUrl(data.ctaHref) : null;
  const ctaStyle = getCtaStyle(ctx.config.theme.buttonStyle, invert);

  const units = [
    { key: "days", value: state.days, label: "Ngày" },
    { key: "hours", value: state.hours, label: "Giờ" },
    { key: "minutes", value: state.minutes, label: "Phút" },
    { key: "seconds", value: state.seconds, label: "Giây" },
  ];

  const handleCtaClick = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (isStaticEditor) {
      e.preventDefault();
      return;
    }
    if (href.startsWith("#") && href.length > 1) {
      const target = document.getElementById(href.slice(1));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  };

  const renderCta = (compact = false) => {
    if (!data.ctaLabel || !ctaHref) return null;
    const isExt = ctaHref.startsWith("http://") || ctaHref.startsWith("https://");
    return (
      <a
        href={ctaHref}
        target={isExt ? "_blank" : undefined}
        rel={isExt ? "noopener noreferrer" : undefined}
        onClick={(e) => handleCtaClick(e, ctaHref)}
        className={`inline-flex shrink-0 items-center justify-center gap-2 font-semibold transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 ${
          compact ? "px-4 py-2.5 text-sm" : "px-6 py-3 text-sm @sm:text-base"
        }`}
        style={ctaStyle}
      >
        <span>{data.ctaLabel}</span>
        <ArrowRight size={16} aria-hidden="true" />
      </a>
    );
  };

  const renderExpiredBadge = (centered: boolean) => (
    <div
      className={`inline-flex items-center gap-2.5 px-5 py-3 text-sm @sm:text-base font-semibold ${
        centered ? "mx-auto" : ""
      }`}
      style={{
        borderRadius: "var(--lp-radius-md)",
        backgroundColor: "color-mix(in srgb, var(--lp-accent) 16%, var(--lp-section-surface))",
        border: "1px solid color-mix(in srgb, var(--lp-accent) 36%, transparent)",
        color: "var(--lp-section-fg)",
      }}
    >
      <LandingIcon name="sparkles" size={18} />
      <span>{data.expiredMessage || "Sự kiện đang diễn ra"}</span>
    </div>
  );

  // ─── Variant: Bar ─────────────────────────────────────────────────────────
  if (data.variant === "bar") {
    return (
      <div
        className="flex flex-col gap-5 p-5 @sm:p-6 @4xl:flex-row @4xl:items-center @4xl:justify-between @4xl:gap-8"
        style={{
          borderRadius: "var(--lp-radius-lg)",
          backgroundColor: "var(--lp-section-surface)",
          border: "1px solid var(--lp-section-border)",
        }}
      >
        <div className="min-w-0 space-y-1">
          {data.title ? (
            <h2
              className="text-lg @sm:text-xl font-bold tracking-tight"
              style={{
                fontFamily: "var(--lp-font-display)",
                color: "var(--lp-section-fg)",
              }}
            >
              {data.title}
            </h2>
          ) : null}
          {data.subtitle ? (
            <p className="text-sm" style={{ color: "var(--lp-section-muted)" }}>
              {data.subtitle}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-4 @4xl:justify-end">
          {state.status === "expired" ? (
            renderExpiredBadge(false)
          ) : state.status === "missing" && !ctx.editorMode ? null : (
            <div
              className="flex items-center gap-2 @sm:gap-3"
              aria-label="Đồng hồ đếm ngược"
            >
              {units.map((u, idx) => (
                <div key={u.key} className="flex items-center gap-2 @sm:gap-3">
                  <div
                    className="flex min-w-[3.5rem] @sm:min-w-[4.25rem] flex-col items-center px-2.5 py-2"
                    style={{
                      borderRadius: "var(--lp-radius-md)",
                      backgroundColor:
                        "color-mix(in srgb, var(--lp-section-fg) 6%, transparent)",
                      border: "1px solid var(--lp-section-border)",
                    }}
                  >
                    <span
                      className="text-xl @sm:text-2xl font-bold tabular-nums leading-none"
                      style={{
                        fontFamily: "var(--lp-font-display)",
                        color: "var(--lp-section-fg)",
                      }}
                    >
                      {u.value}
                    </span>
                    <span
                      className="mt-1 text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: "var(--lp-section-muted)" }}
                    >
                      {u.label}
                    </span>
                  </div>
                  {idx < units.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="text-lg font-bold opacity-40"
                      style={{ color: "var(--lp-section-fg)" }}
                    >
                      :
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          {renderCta(true)}
        </div>
      </div>
    );
  }

  // ─── Variant: Minimal ─────────────────────────────────────────────────────
  if (data.variant === "minimal") {
    const alignCenter = style.align === "center";
    return (
      <div
        className={`flex flex-col gap-4 py-2 ${
          alignCenter
            ? "items-center text-center"
            : "@2xl:flex-row @2xl:items-center @2xl:justify-between"
        }`}
      >
        <div
          className={`flex items-center gap-3 ${alignCenter ? "justify-center" : ""}`}
        >
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center"
            style={{
              borderRadius: "var(--lp-radius-sm)",
              backgroundColor:
                invert
                  ? "color-mix(in srgb, var(--lp-section-fg) 12%, transparent)"
                  : "color-mix(in srgb, var(--lp-primary) 12%, transparent)",
              color: invert ? "var(--lp-section-fg)" : "var(--lp-primary)",
            }}
          >
            <LandingIcon name="clock" size={18} />
          </span>
          <div className="text-left">
            {data.title ? (
              <p
                className="text-sm @sm:text-base font-semibold"
                style={{
                  fontFamily: "var(--lp-font-display)",
                  color: "var(--lp-section-fg)",
                }}
              >
                {data.title}
              </p>
            ) : null}
            {data.subtitle ? (
              <p className="text-xs @sm:text-sm" style={{ color: "var(--lp-section-muted)" }}>
                {data.subtitle}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4">
          {state.status === "expired" ? (
            renderExpiredBadge(alignCenter)
          ) : state.status === "missing" && !ctx.editorMode ? null : (
            <div
              className="flex items-baseline gap-2.5 text-xl @sm:text-2xl font-bold tabular-nums"
              style={{
                fontFamily: "var(--lp-font-display)",
                color: "var(--lp-section-fg)",
              }}
              aria-label="Đồng hồ đếm ngược"
            >
              {units.map((u, idx) => (
                <span key={u.key} className="inline-flex items-baseline gap-1">
                  <span>{u.value}</span>
                  <span
                    className="text-xs font-medium uppercase tracking-wider"
                    style={{
                      fontFamily: "var(--lp-font-body)",
                      color: "var(--lp-section-muted)",
                    }}
                  >
                    {u.label}
                  </span>
                  {idx < units.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="pl-1 opacity-35"
                    >
                      ·
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
          )}
          {renderCta(true)}
        </div>
      </div>
    );
  }

  // ─── Variant: Cards (Default) ─────────────────────────────────────────────
  const alignCenter = style.align === "center";

  return (
    <div className={`space-y-6 @sm:space-y-8 ${alignCenter ? "text-center" : "text-left"}`}>
      {(data.title || data.subtitle) && (
        <div className={`space-y-2 ${alignCenter ? "mx-auto max-w-2xl" : "max-w-2xl"}`}>
          {data.title ? (
            <h2
              className="text-2xl @sm:text-3xl font-bold tracking-tight"
              style={{
                fontFamily: "var(--lp-font-display)",
                color: "var(--lp-section-fg)",
              }}
            >
              {data.title}
            </h2>
          ) : null}
          {data.subtitle ? (
            <p className="text-sm @sm:text-base" style={{ color: "var(--lp-section-muted)" }}>
              {data.subtitle}
            </p>
          ) : null}
        </div>
      )}

      {state.status === "expired" ? (
        <div className={alignCenter ? "flex justify-center" : ""}>
          {renderExpiredBadge(alignCenter)}
        </div>
      ) : state.status === "missing" && !ctx.editorMode ? null : (
        <div
          className={`grid grid-cols-2 @xl:grid-cols-4 gap-3 @sm:gap-4 max-w-2xl ${
            alignCenter ? "mx-auto" : ""
          }`}
          aria-label="Đồng hồ đếm ngược"
        >
          {units.map((u) => (
            <div
              key={u.key}
              className="relative overflow-hidden px-4 py-5 @sm:py-6 text-center"
              style={{
                borderRadius: "var(--lp-radius-lg)",
                backgroundColor: "var(--lp-section-surface)",
                border: "1px solid var(--lp-section-border)",
              }}
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5"
                style={{
                  backgroundColor: invert ? "var(--lp-accent)" : "var(--lp-primary)",
                }}
              />
              <div
                className="text-3xl @sm:text-4xl @md:text-5xl font-bold tabular-nums leading-none"
                style={{
                  fontFamily: "var(--lp-font-display)",
                  color: "var(--lp-section-fg)",
                }}
              >
                {u.value}
              </div>
              <div
                className="mt-2 text-xs font-semibold uppercase tracking-[0.14em]"
                style={{ color: "var(--lp-section-muted)" }}
              >
                {u.label}
              </div>
            </div>
          ))}
        </div>
      )}

      {state.status === "missing" && ctx.editorMode ? (
        <p className="text-xs" style={{ color: "var(--lp-section-muted)" }}>
          Chưa thiết lập mốc thời gian — chọn ngày giờ khai mạc trong bảng chỉnh sửa bên phải.
        </p>
      ) : null}

      {data.ctaLabel && ctaHref ? (
        <div className={alignCenter ? "flex justify-center pt-1" : "pt-1"}>
          {renderCta(false)}
        </div>
      ) : null}
    </div>
  );
}
