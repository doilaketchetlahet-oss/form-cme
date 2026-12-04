"use client";

import type { CSSProperties, MouseEvent } from "react";
import { useSyncExternalStore } from "react";
import { ArrowRight, CheckCircle2, Play } from "lucide-react";
import { LandingIcon } from "@/lib/landing/icons";
import {
  getContrastRatio,
  sanitizeAssetUrl,
  sanitizeUrl,
  toYouTubeEmbedUrl,
} from "@/lib/landing/sanitize";
import type { HeroSection, LandingButtonStyle, SectionStyle } from "@/lib/landing/types";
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

interface CountdownParts {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
  expired: boolean;
}

function computeCountdown(targetIso: string | null, nowMs: number | null): CountdownParts | null {
  if (!targetIso) return null;
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return null;
  if (nowMs === null) {
    return { days: "--", hours: "--", minutes: "--", seconds: "--", expired: false };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { days: "00", hours: "00", minutes: "00", seconds: "00", expired: true };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return {
    days: String(days).padStart(2, "0"),
    hours: String(hours).padStart(2, "0"),
    minutes: String(minutes).padStart(2, "0"),
    seconds: String(seconds).padStart(2, "0"),
    expired: false,
  };
}

// ─── Adaptive Button Styling ─────────────────────────────────────────────────

function shouldInvertPrimaryButton(style: SectionStyle, primaryHex: string): boolean {
  if (style.backgroundType === "primary") return true;
  if (style.backgroundType === "gradient" && style.gradientFrom) {
    return getContrastRatio(primaryHex, style.gradientFrom) < 2.4;
  }
  if (style.backgroundType === "custom_color" && style.customBg) {
    return getContrastRatio(primaryHex, style.customBg) < 2.4;
  }
  return false;
}

function getPrimaryButtonStyle(
  buttonStyle: LandingButtonStyle,
  invert: boolean,
): CSSProperties {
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
          backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 16%, transparent)",
          color: "var(--lp-section-fg)",
          border: "1px solid color-mix(in srgb, var(--lp-section-fg) 26%, transparent)",
        }
      : {
          borderRadius,
          backgroundColor: "color-mix(in srgb, var(--lp-primary) 14%, transparent)",
          color: "var(--lp-primary)",
          border: "1px solid color-mix(in srgb, var(--lp-primary) 26%, transparent)",
        };
  }
  return invert
    ? {
        borderRadius,
        backgroundColor: "var(--lp-primary-fg)",
        color: "var(--lp-primary)",
        border: "1px solid transparent",
        boxShadow: "0 10px 28px -10px rgba(0, 0, 0, 0.35)",
      }
    : {
        borderRadius,
        backgroundColor: "var(--lp-primary)",
        color: "var(--lp-primary-fg)",
        border: "1px solid transparent",
        boxShadow: "0 10px 28px -10px color-mix(in srgb, var(--lp-primary) 45%, transparent)",
      };
}

function getSecondaryButtonStyle(buttonStyle: LandingButtonStyle): CSSProperties {
  return {
    borderRadius: buttonStyle === "pill" ? "9999px" : "var(--lp-radius-btn)",
    backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 7%, transparent)",
    color: "var(--lp-section-fg)",
    border: "1px solid color-mix(in srgb, var(--lp-section-fg) 22%, transparent)",
  };
}

function isExternalHref(href: string): boolean {
  return href.startsWith("http://") || href.startsWith("https://");
}

// ─── Component ───────────────────────────────────────────────────────────────

export function HeroBlock({
  section,
  ctx,
}: {
  section: HeroSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const nowMs = useSyncExternalStore(
    subscribeClock,
    getClockSnapshot,
    getServerClockSnapshot,
  );

  const countdown = data.showCountdown
    ? computeCountdown(data.countdownTargetIso, nowMs)
    : null;

  const isStaticEditor = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const invertPrimary = shouldInvertPrimaryButton(style, ctx.config.theme.colors.primary);
  const primaryBtnStyle = getPrimaryButtonStyle(ctx.config.theme.buttonStyle, invertPrimary);
  const secondaryBtnStyle = getSecondaryButtonStyle(ctx.config.theme.buttonStyle);

  const primaryHref = sanitizeUrl(data.primaryCta?.href) ?? "#dang-ky";
  const secondaryHref = data.secondaryCta?.label
    ? sanitizeUrl(data.secondaryCta.href)
    : null;

  const safeImageUrl = data.mediaType === "image" ? sanitizeAssetUrl(data.mediaUrl) : null;
  const youtubeEmbedUrl = data.mediaType === "video" ? toYouTubeEmbedUrl(data.mediaUrl) : null;
  const directVideoUrl =
    data.mediaType === "video" && !youtubeEmbedUrl ? sanitizeAssetUrl(data.mediaUrl) : null;
  const safePosterUrl = sanitizeAssetUrl(data.videoPosterUrl);

  const handleLinkClick = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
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

  const hasMeta = Boolean(data.eventDateLabel || data.eventTimeLabel || data.venueLabel);

  const renderMetaPills = (centered: boolean) => {
    if (!hasMeta) return null;
    return (
      <div
        className={`flex flex-wrap items-center gap-2.5 ${
          centered ? "justify-center" : "justify-start"
        }`}
      >
        {data.eventDateLabel ? (
          <span
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs @sm:text-sm font-medium"
            style={{
              borderRadius: "var(--lp-radius-sm)",
              backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 8%, transparent)",
              border: "1px solid color-mix(in srgb, var(--lp-section-fg) 16%, transparent)",
              color: "var(--lp-section-fg)",
            }}
          >
            <LandingIcon name="calendar" size={15} className="shrink-0 opacity-85" />
            <span>{data.eventDateLabel}</span>
          </span>
        ) : null}
        {data.eventTimeLabel ? (
          <span
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs @sm:text-sm font-medium tabular-nums"
            style={{
              borderRadius: "var(--lp-radius-sm)",
              backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 8%, transparent)",
              border: "1px solid color-mix(in srgb, var(--lp-section-fg) 16%, transparent)",
              color: "var(--lp-section-fg)",
            }}
          >
            <LandingIcon name="clock" size={15} className="shrink-0 opacity-85" />
            <span>{data.eventTimeLabel}</span>
          </span>
        ) : null}
        {data.venueLabel ? (
          <span
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs @sm:text-sm font-medium"
            style={{
              borderRadius: "var(--lp-radius-sm)",
              backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 8%, transparent)",
              border: "1px solid color-mix(in srgb, var(--lp-section-fg) 16%, transparent)",
              color: "var(--lp-section-fg)",
            }}
          >
            <LandingIcon name="map-pin" size={15} className="shrink-0 opacity-85" />
            <span>{data.venueLabel}</span>
          </span>
        ) : null}
      </div>
    );
  };

  const renderCountdownStrip = (centered: boolean) => {
    if (!countdown) return null;
    if (countdown.expired) {
      return (
        <div
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs @sm:text-sm font-semibold ${
            centered ? "mx-auto" : ""
          }`}
          style={{
            borderRadius: "var(--lp-radius-sm)",
            backgroundColor: "color-mix(in srgb, var(--lp-accent) 18%, transparent)",
            border: "1px solid color-mix(in srgb, var(--lp-accent) 40%, transparent)",
            color: "var(--lp-section-fg)",
          }}
        >
          <LandingIcon name="sparkles" size={15} />
          <span>Sự kiện đang diễn ra</span>
        </div>
      );
    }

    const units = [
      { value: countdown.days, label: "Ngày" },
      { value: countdown.hours, label: "Giờ" },
      { value: countdown.minutes, label: "Phút" },
      { value: countdown.seconds, label: "Giây" },
    ];

    return (
      <div
        className={`grid grid-cols-4 gap-2 @sm:gap-3 max-w-sm ${centered ? "mx-auto" : ""}`}
        aria-label="Đếm ngược thời gian sự kiện"
      >
        {units.map((u) => (
          <div
            key={u.label}
            className="flex flex-col items-center justify-center px-2.5 py-2.5 @sm:py-3"
            style={{
              borderRadius: "var(--lp-radius-md)",
              backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 9%, transparent)",
              border: "1px solid color-mix(in srgb, var(--lp-section-fg) 16%, transparent)",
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
              className="mt-1 text-[10px] @sm:text-[11px] font-medium uppercase tracking-wider"
              style={{ color: "var(--lp-section-muted)" }}
            >
              {u.label}
            </span>
          </div>
        ))}
      </div>
    );
  };

  const renderCtas = (centered: boolean) => {
    const hasPrimary = Boolean(data.primaryCta?.label?.trim());
    const hasSecondary = Boolean(data.secondaryCta?.label?.trim() && secondaryHref);
    if (!hasPrimary && !hasSecondary) return null;

    return (
      <div
        className={`flex flex-wrap items-center gap-3 ${
          centered ? "justify-center" : "justify-start"
        }`}
      >
        {hasPrimary ? (
          <a
            href={primaryHref}
            target={isExternalHref(primaryHref) ? "_blank" : undefined}
            rel={isExternalHref(primaryHref) ? "noopener noreferrer" : undefined}
            onClick={(e) => handleLinkClick(e, primaryHref)}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm @sm:text-base font-semibold transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
            style={primaryBtnStyle}
          >
            <span>{data.primaryCta.label}</span>
            <ArrowRight size={17} aria-hidden="true" />
          </a>
        ) : null}
        {hasSecondary && secondaryHref ? (
          <a
            href={secondaryHref}
            target={isExternalHref(secondaryHref) ? "_blank" : undefined}
            rel={isExternalHref(secondaryHref) ? "noopener noreferrer" : undefined}
            onClick={(e) => handleLinkClick(e, secondaryHref)}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm @sm:text-base font-semibold transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
            style={secondaryBtnStyle}
          >
            <span>{data.secondaryCta?.label}</span>
          </a>
        ) : null}
      </div>
    );
  };

  const renderHighlightChips = (centered: boolean) => {
    if (!data.highlightChips?.length) return null;
    return (
      <ul
        className={`flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 ${
          centered ? "justify-center" : "justify-start"
        }`}
      >
        {data.highlightChips.map((chip, idx) => (
          <li
            key={`${chip}-${idx}`}
            className="inline-flex items-center gap-2 text-xs @sm:text-sm"
            style={{ color: "var(--lp-section-muted)" }}
          >
            <CheckCircle2
              size={15}
              aria-hidden="true"
              className="shrink-0"
              style={{
                color: invertPrimary ? "var(--lp-accent)" : "var(--lp-primary)",
              }}
            />
            <span>{chip}</span>
          </li>
        ))}
      </ul>
    );
  };

  const renderDossierCard = () => (
    <div
      className="relative overflow-hidden p-6 @sm:p-7"
      style={{
        borderRadius: "var(--lp-radius-lg)",
        backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 7%, transparent)",
        border: "1px solid color-mix(in srgb, var(--lp-section-fg) 18%, transparent)",
      }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1"
        style={{ backgroundColor: "var(--lp-accent)" }}
      />
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4" style={{ borderBottom: "1px solid color-mix(in srgb, var(--lp-section-fg) 14%, transparent)" }}>
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center"
            style={{
              borderRadius: "var(--lp-radius-sm)",
              backgroundColor: "color-mix(in srgb, var(--lp-accent) 22%, transparent)",
              color: "var(--lp-section-fg)",
            }}
          >
            <LandingIcon name="qr-code" size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: "var(--lp-section-muted)" }}
            >
              Thông tin sự kiện
            </p>
            <p
              className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug"
              style={{ color: "var(--lp-section-fg)" }}
            >
              {ctx.eventName || data.headline}
            </p>
          </div>
        </div>
        <span
          className="shrink-0 whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider"
          style={{
            borderRadius: "9999px",
            backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 12%, transparent)",
            color: "var(--lp-section-fg)",
          }}
        >
          Chính thức
        </span>
      </div>

      <dl className="mt-5 space-y-4">
        {data.eventDateLabel ? (
          <div className="flex items-start gap-3">
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center"
              style={{
                borderRadius: "var(--lp-radius-sm)",
                backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 10%, transparent)",
                color: "var(--lp-section-fg)",
              }}
            >
              <LandingIcon name="calendar" size={16} />
            </span>
            <div>
              <dt
                className="text-[11px] font-medium uppercase tracking-wider"
                style={{ color: "var(--lp-section-muted)" }}
              >
                Ngày tổ chức
              </dt>
              <dd
                className="mt-0.5 text-sm @sm:text-base font-semibold"
                style={{ color: "var(--lp-section-fg)" }}
              >
                {data.eventDateLabel}
              </dd>
            </div>
          </div>
        ) : null}

        {data.eventTimeLabel ? (
          <div className="flex items-start gap-3">
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center"
              style={{
                borderRadius: "var(--lp-radius-sm)",
                backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 10%, transparent)",
                color: "var(--lp-section-fg)",
              }}
            >
              <LandingIcon name="clock" size={16} />
            </span>
            <div>
              <dt
                className="text-[11px] font-medium uppercase tracking-wider"
                style={{ color: "var(--lp-section-muted)" }}
              >
                Thời gian
              </dt>
              <dd
                className="mt-0.5 text-sm @sm:text-base font-semibold tabular-nums"
                style={{ color: "var(--lp-section-fg)" }}
              >
                {data.eventTimeLabel}
              </dd>
            </div>
          </div>
        ) : null}

        {data.venueLabel ? (
          <div className="flex items-start gap-3">
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center"
              style={{
                borderRadius: "var(--lp-radius-sm)",
                backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 10%, transparent)",
                color: "var(--lp-section-fg)",
              }}
            >
              <LandingIcon name="map-pin" size={16} />
            </span>
            <div>
              <dt
                className="text-[11px] font-medium uppercase tracking-wider"
                style={{ color: "var(--lp-section-muted)" }}
              >
                Địa điểm
              </dt>
              <dd
                className="mt-0.5 text-sm @sm:text-base font-semibold leading-snug"
                style={{ color: "var(--lp-section-fg)" }}
              >
                {data.venueLabel}
              </dd>
            </div>
          </div>
        ) : null}
      </dl>

      {data.highlightChips?.length ? (
        <div
          className="mt-5 pt-4 flex flex-wrap gap-2"
          style={{
            borderTop: "1px solid color-mix(in srgb, var(--lp-section-fg) 14%, transparent)",
          }}
        >
          {data.highlightChips.slice(0, 3).map((chip, idx) => (
            <span
              key={`${chip}-${idx}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
              style={{
                borderRadius: "var(--lp-radius-sm)",
                backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 10%, transparent)",
                color: "var(--lp-section-fg)",
              }}
            >
              <CheckCircle2 size={13} aria-hidden="true" className="shrink-0 opacity-85" />
              <span>{chip}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );

  const renderMediaSlot = (wide = false) => {
    if (data.mediaType === "none") return null;

    if (data.mediaType === "image") {
      if (safeImageUrl) {
        return (
          <div
            className={`relative overflow-hidden ${wide ? "aspect-[16/9]" : "aspect-[4/3]"}`}
            style={{
              borderRadius: "var(--lp-radius-lg)",
              border: "1px solid color-mix(in srgb, var(--lp-section-fg) 18%, transparent)",
              backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 6%, transparent)",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={safeImageUrl}
              alt={data.mediaAlt || data.headline}
              className="h-full w-full object-cover"
            />
          </div>
        );
      }
      if (ctx.editorMode) {
        return (
          <div
            className={`flex flex-col items-center justify-center gap-2 p-8 text-center ${
              wide ? "aspect-[16/9] max-h-80" : "aspect-[4/3]"
            }`}
            style={{
              borderRadius: "var(--lp-radius-lg)",
              border: "1.5px dashed color-mix(in srgb, var(--lp-section-fg) 30%, transparent)",
              backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 5%, transparent)",
              color: "var(--lp-section-muted)",
            }}
          >
            <LandingIcon name="sparkles" size={24} />
            <p className="text-sm font-medium" style={{ color: "var(--lp-section-fg)" }}>
              Tải ảnh banner sự kiện trong bảng bên phải
            </p>
            <p className="text-xs">Khuyến nghị tỷ lệ 4:3 hoặc 16:9, rõ nét</p>
          </div>
        );
      }
      return renderDossierCard();
    }

    if (data.mediaType === "video") {
      if (youtubeEmbedUrl) {
        return (
          <div
            className="relative aspect-video overflow-hidden"
            style={{
              borderRadius: "var(--lp-radius-lg)",
              border: "1px solid color-mix(in srgb, var(--lp-section-fg) 18%, transparent)",
              backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 8%, transparent)",
            }}
          >
            <iframe
              src={youtubeEmbedUrl}
              title={data.mediaAlt || data.headline}
              loading="lazy"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              sandbox="allow-scripts allow-same-origin allow-presentation"
              className="h-full w-full border-0"
            />
          </div>
        );
      }
      if (directVideoUrl) {
        return (
          <div
            className="relative aspect-video overflow-hidden"
            style={{
              borderRadius: "var(--lp-radius-lg)",
              border: "1px solid color-mix(in srgb, var(--lp-section-fg) 18%, transparent)",
              backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 8%, transparent)",
            }}
          >
            <video
              src={directVideoUrl}
              poster={safePosterUrl ?? undefined}
              controls
              playsInline
              className="h-full w-full object-cover"
            />
          </div>
        );
      }
      if (ctx.editorMode) {
        return (
          <div
            className="flex aspect-video flex-col items-center justify-center gap-2 p-8 text-center"
            style={{
              borderRadius: "var(--lp-radius-lg)",
              border: "1.5px dashed color-mix(in srgb, var(--lp-section-fg) 30%, transparent)",
              backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 5%, transparent)",
              color: "var(--lp-section-muted)",
            }}
          >
            <Play size={26} aria-hidden="true" />
            <p className="text-sm font-medium" style={{ color: "var(--lp-section-fg)" }}>
              Nhập đường dẫn YouTube hoặc video MP4
            </p>
          </div>
        );
      }
      return renderDossierCard();
    }

    return renderDossierCard();
  };

  // ─── Variant: Editorial Masthead ──────────────────────────────────────────
  if (data.variant === "editorial") {
    return (
      <div className="space-y-8 @lg:space-y-10">
        <div
          className="flex flex-wrap items-center justify-between gap-3 pb-4 text-xs font-semibold uppercase tracking-[0.14em]"
          style={{
            borderBottom: "1px solid color-mix(in srgb, var(--lp-section-fg) 20%, transparent)",
            color: "var(--lp-section-muted)",
          }}
        >
          <span>{data.badge || "HỘI NGHỊ CHUYÊN ĐỀ"}</span>
          {data.eventDateLabel ? (
            <span className="tabular-nums" style={{ color: "var(--lp-section-fg)" }}>
              {data.eventDateLabel}
            </span>
          ) : null}
        </div>

        <h1
          className="max-w-5xl text-3xl @sm:text-5xl @lg:text-6xl font-bold tracking-[-0.025em] leading-[1.12]"
          style={{
            fontFamily: "var(--lp-font-display)",
            color: "var(--lp-section-fg)",
          }}
        >
          {data.headline}
        </h1>

        <div
          className="grid grid-cols-1 gap-8 pt-6 @4xl:grid-cols-12 @4xl:gap-10"
          style={{
            borderTop: "1px solid color-mix(in srgb, var(--lp-section-fg) 16%, transparent)",
          }}
        >
          <div className="space-y-6 @4xl:col-span-7">
            {data.subheadline ? (
              <p
                className="text-base @sm:text-lg leading-relaxed"
                style={{ color: "var(--lp-section-muted)" }}
              >
                {data.subheadline}
              </p>
            ) : null}
            {renderCtas(false)}
            {renderHighlightChips(false)}
          </div>

          <div className="space-y-5 @4xl:col-span-5">
            {renderCountdownStrip(false)}
            {renderMetaPills(false)}
          </div>
        </div>

        {data.mediaType !== "none" && data.mediaType !== "card" ? (
          <div className="pt-2">{renderMediaSlot(true)}</div>
        ) : null}
      </div>
    );
  }

  // ─── Variant: Centered ────────────────────────────────────────────────────
  if (data.variant === "centered") {
    return (
      <div className="mx-auto max-w-4xl text-center space-y-6 @sm:space-y-7">
        {data.badge ? (
          <div className="flex justify-center">
            <span
              className="inline-flex items-center gap-2 px-4 py-1.5 text-[11px] @sm:text-xs font-semibold uppercase tracking-[0.14em]"
              style={{
                borderRadius: "9999px",
                backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 10%, transparent)",
                border: "1px solid color-mix(in srgb, var(--lp-section-fg) 20%, transparent)",
                color: "var(--lp-section-fg)",
              }}
            >
              <LandingIcon name="sparkles" size={14} />
              <span>{data.badge}</span>
            </span>
          </div>
        ) : null}

        <h1
          className="text-3xl @sm:text-4xl @lg:text-5xl @xl:text-[3.5rem] font-bold tracking-[-0.025em] leading-[1.13]"
          style={{
            fontFamily: "var(--lp-font-display)",
            color: "var(--lp-section-fg)",
          }}
        >
          {data.headline}
        </h1>

        {data.subheadline ? (
          <p
            className="mx-auto max-w-2xl text-base @sm:text-lg leading-relaxed"
            style={{ color: "var(--lp-section-muted)" }}
          >
            {data.subheadline}
          </p>
        ) : null}

        {renderMetaPills(true)}
        {renderCountdownStrip(true)}
        <div className="pt-1">{renderCtas(true)}</div>
        {renderHighlightChips(true)}

        {data.mediaType !== "none" ? (
          <div className="mx-auto max-w-3xl pt-4 text-left">{renderMediaSlot(true)}</div>
        ) : null}
      </div>
    );
  }

  // ─── Variant: Fullbleed Showcase ──────────────────────────────────────────
  if (data.variant === "fullbleed") {
    const alignCenter = style.align === "center";
    return (
      <div
        className="relative overflow-hidden px-6 py-10 @sm:px-10 @sm:py-14 @lg:px-14 @lg:py-16"
        style={{
          borderRadius: "var(--lp-radius-lg)",
          border: "1px solid color-mix(in srgb, var(--lp-section-fg) 16%, transparent)",
          backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 5%, transparent)",
        }}
      >
        {safeImageUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={safeImageUrl}
              alt={data.mediaAlt || data.headline}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "linear-gradient(120deg, rgba(8, 15, 28, 0.84) 0%, rgba(8, 15, 28, 0.68) 55%, rgba(8, 15, 28, 0.48) 100%)",
              }}
            />
          </>
        ) : null}

        <div
          className={`relative z-10 space-y-6 ${
            alignCenter ? "mx-auto max-w-3xl text-center" : "max-w-3xl text-left"
          }`}
          style={
            safeImageUrl
              ? ({
                  "--lp-section-fg": "#FFFFFF",
                  "--lp-section-muted": "rgba(255, 255, 255, 0.84)",
                  "--lp-section-border": "rgba(255, 255, 255, 0.22)",
                } as CSSProperties)
              : undefined
          }
        >
          {data.badge ? (
            <span
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-[11px] @sm:text-xs font-semibold uppercase tracking-[0.14em]"
              style={{
                borderRadius: "9999px",
                backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 12%, transparent)",
                border: "1px solid color-mix(in srgb, var(--lp-section-fg) 22%, transparent)",
                color: "var(--lp-section-fg)",
              }}
            >
              <LandingIcon name="sparkles" size={14} />
              <span>{data.badge}</span>
            </span>
          ) : null}

          <h1
            className="text-3xl @sm:text-4xl @lg:text-5xl @xl:text-[3.5rem] font-bold tracking-[-0.025em] leading-[1.12]"
            style={{
              fontFamily: "var(--lp-font-display)",
              color: "var(--lp-section-fg)",
            }}
          >
            {data.headline}
          </h1>

          {data.subheadline ? (
            <p
              className="text-base @sm:text-lg leading-relaxed"
              style={{ color: "var(--lp-section-muted)" }}
            >
              {data.subheadline}
            </p>
          ) : null}

          {renderMetaPills(alignCenter)}
          {renderCountdownStrip(alignCenter)}
          <div className="pt-1">{renderCtas(alignCenter)}</div>
          {renderHighlightChips(alignCenter)}

          {data.mediaType === "video" ? <div className="pt-4">{renderMediaSlot(true)}</div> : null}
        </div>
      </div>
    );
  }

  // ─── Variant: Split (Default Conference Hero) ─────────────────────────────
  const showMediaColumn = data.mediaType !== "none";

  return (
    <div
      className={
        showMediaColumn
          ? "grid grid-cols-1 items-center gap-10 @4xl:grid-cols-12 @4xl:gap-12"
          : "max-w-4xl"
      }
    >
      <div className={`space-y-6 ${showMediaColumn ? "@4xl:col-span-7" : ""}`}>
        {data.badge ? (
          <span
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-[11px] @sm:text-xs font-semibold uppercase tracking-[0.14em]"
            style={{
              borderRadius: "9999px",
              backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 10%, transparent)",
              border: "1px solid color-mix(in srgb, var(--lp-section-fg) 20%, transparent)",
              color: "var(--lp-section-fg)",
            }}
          >
            <LandingIcon name="sparkles" size={14} />
            <span>{data.badge}</span>
          </span>
        ) : null}

        <h1
          className="text-3xl @sm:text-4xl @lg:text-5xl font-bold tracking-[-0.025em] leading-[1.13]"
          style={{
            fontFamily: "var(--lp-font-display)",
            color: "var(--lp-section-fg)",
          }}
        >
          {data.headline}
        </h1>

        {data.subheadline ? (
          <p
            className="max-w-2xl text-base @sm:text-lg leading-relaxed"
            style={{ color: "var(--lp-section-muted)" }}
          >
            {data.subheadline}
          </p>
        ) : null}

        {data.mediaType !== "card" ? renderMetaPills(false) : null}
        {renderCountdownStrip(false)}
        <div className="pt-1">{renderCtas(false)}</div>
        {data.mediaType !== "card" ? renderHighlightChips(false) : null}
      </div>

      {showMediaColumn ? (
        <div className="@4xl:col-span-5">{renderMediaSlot(false)}</div>
      ) : null}
    </div>
  );
}
