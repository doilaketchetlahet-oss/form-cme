"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ExternalLink, MapPin, X, ZoomIn } from "lucide-react";
import {
  buildGoogleMapsEmbedUrl,
  sanitizeAssetUrl,
  sanitizeUrl,
  type VenueSection,
} from "@/lib/landing";
import { LandingIcon } from "@/lib/landing/icons";
import type { LandingRenderContext } from "../renderer/context";

function getCtaStyles(
  isSectionPrimary: boolean,
  buttonStyle: LandingRenderContext["config"]["theme"]["buttonStyle"],
): CSSProperties {
  const radius =
    buttonStyle === "pill" ? "9999px" : "var(--lp-radius-btn, 10px)";

  if (isSectionPrimary) {
    if (buttonStyle === "outline") {
      return {
        borderRadius: radius,
        backgroundColor: "transparent",
        color: "var(--lp-primary-fg, #ffffff)",
        border: "1.5px solid color-mix(in srgb, var(--lp-primary-fg, #ffffff) 65%, transparent)",
      };
    }
    return {
      borderRadius: radius,
      backgroundColor: "var(--lp-primary-fg, #ffffff)",
      color: "var(--lp-primary, #0f4c5c)",
      border: "1.5px solid transparent",
    };
  }

  if (buttonStyle === "outline") {
    return {
      borderRadius: radius,
      backgroundColor: "transparent",
      color: "var(--lp-primary, #0f4c5c)",
      border: "1.5px solid var(--lp-primary, #0f4c5c)",
    };
  }
  if (buttonStyle === "soft") {
    return {
      borderRadius: radius,
      backgroundColor: "color-mix(in srgb, var(--lp-primary, #0f4c5c) 14%, transparent)",
      color: "var(--lp-primary, #0f4c5c)",
      border: "1.5px solid color-mix(in srgb, var(--lp-primary, #0f4c5c) 24%, transparent)",
    };
  }
  return {
    borderRadius: radius,
    backgroundColor: "var(--lp-primary, #0f4c5c)",
    color: "var(--lp-primary-fg, #ffffff)",
    border: "1.5px solid transparent",
  };
}

export function VenueBlock({
  section,
  ctx,
}: {
  section: VenueSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const isEditing = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const isCentered = style.align === "center";
  const isSectionPrimary = style.backgroundType === "primary";
  const buttonStyle = ctx.config.theme.buttonStyle;

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const mapQuery = data.address.trim() || data.venueName.trim();
  const mapEmbedSrc = buildGoogleMapsEmbedUrl(data.mapsEmbedUrl, mapQuery);
  const fallbackDirections = mapQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`
    : null;
  const directionsHref = sanitizeUrl(data.directionsUrl) ?? fallbackDirections;
  const galleryPhotos = data.galleryUrls
    .map((url) => sanitizeAssetUrl(url))
    .filter((url): url is string => Boolean(url));

  const activeLightboxPhoto =
    lightboxIndex !== null && galleryPhotos[lightboxIndex]
      ? galleryPhotos[lightboxIndex]
      : null;

  useEffect(() => {
    if (lightboxIndex === null) return;
    closeBtnRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxIndex(null);
      } else if (e.key === "ArrowRight" && galleryPhotos.length > 1) {
        setLightboxIndex((prev) => (prev === null ? 0 : (prev + 1) % galleryPhotos.length));
      } else if (e.key === "ArrowLeft" && galleryPhotos.length > 1) {
        setLightboxIndex((prev) =>
          prev === null ? 0 : (prev - 1 + galleryPhotos.length) % galleryPhotos.length,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightboxIndex, galleryPhotos.length]);

  const cardSurfaceStyle: CSSProperties = {
    backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
    border: "1px solid var(--lp-section-border, var(--lp-border, #dce7f0))",
    borderRadius: "var(--lp-radius-lg, 18px)",
    color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
  };

  const iconWellStyle: CSSProperties = {
    backgroundColor: isSectionPrimary
      ? "color-mix(in srgb, var(--lp-section-fg, #ffffff) 14%, transparent)"
      : "color-mix(in srgb, var(--lp-primary, #0f4c5c) 12%, transparent)",
    color: isSectionPrimary
      ? "var(--lp-section-fg, #ffffff)"
      : "var(--lp-primary, #0f4c5c)",
    borderRadius: "var(--lp-radius-md, 12px)",
  };

  const ctaStyle = getCtaStyles(isSectionPrimary, buttonStyle);

  const renderMapFrame = (heightClass: string) => (
    <div
      className={`relative w-full overflow-hidden ${heightClass}`}
      style={{
        borderRadius: "var(--lp-radius-lg, 18px)",
        border: "1px solid var(--lp-section-border, var(--lp-border, #dce7f0))",
        backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
      }}
    >
      {mapEmbedSrc ? (
        <iframe
          src={mapEmbedSrc}
          title={data.venueName ? `Bản đồ ${data.venueName}` : "Bản đồ địa điểm tổ chức"}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
          className="h-full w-full block"
          style={{
            border: 0,
            pointerEvents: isEditing ? "none" : "auto",
          }}
        />
      ) : (
        <div
          className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2.5 p-6 text-center"
          style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
        >
          <div
            className="flex h-12 w-12 items-center justify-center"
            style={iconWellStyle}
          >
            <MapPin size={22} aria-hidden />
          </div>
          <p className="text-sm font-medium">
            Chưa có địa chỉ hoặc liên kết nhúng Google Maps
          </p>
        </div>
      )}
    </div>
  );

  const renderDirectionsButton = (compact = false) => {
    if (!directionsHref) return null;
    const isExternal =
      directionsHref.startsWith("http://") || directionsHref.startsWith("https://");
    return (
      <a
        href={directionsHref}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
        onClick={(e) => {
          if (isEditing) e.preventDefault();
        }}
        className={`inline-flex items-center justify-center gap-2 font-semibold transition-opacity hover:opacity-90 ${
          compact ? "min-h-10 px-4 py-2 text-sm" : "min-h-11 px-5 py-2.5 text-sm"
        }`}
        style={{
          ...ctaStyle,
          textDecoration: "none",
        }}
      >
        <LandingIcon name="compass" size={16} />
        <span>Chỉ đường Google Maps</span>
        <ExternalLink size={14} aria-hidden />
      </a>
    );
  };

  const renderTravelNotes = () => {
    if (!data.travelNotes.length) return null;
    const gridCols =
      data.travelNotes.length === 1
        ? "grid-cols-1"
        : data.travelNotes.length === 2
          ? "grid-cols-1 @2xl:grid-cols-2"
          : "grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3";

    return (
      <div className={`grid gap-4 @3xl:gap-5 ${gridCols}`}>
        {data.travelNotes.map((note) => (
          <div
            key={note.id}
            className="flex items-start gap-3.5 p-5 text-left transition-transform duration-200 hover:-translate-y-0.5"
            style={cardSurfaceStyle}
          >
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center"
              style={iconWellStyle}
            >
              <LandingIcon name={note.icon} size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <h3
                className="text-base font-bold leading-snug"
                style={{
                  fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                  color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
                }}
              >
                {note.title}
              </h3>
              {note.detail ? (
                <p
                  className="mt-1.5 text-sm leading-relaxed whitespace-pre-line"
                  style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                >
                  {note.detail}
                </p>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-8 @3xl:space-y-10">
      {/* Section Header */}
      {data.eyebrow || data.heading ? (
        <div
          className={`space-y-2.5 ${
            isCentered ? "mx-auto max-w-2xl text-center" : "max-w-2xl text-left"
          }`}
        >
          {data.eyebrow ? (
            <div
              className={`inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] ${
                isCentered ? "justify-center" : ""
              }`}
              style={{
                color: isSectionPrimary
                  ? "var(--lp-section-fg, #ffffff)"
                  : "var(--lp-accent, var(--lp-primary, #0f4c5c))",
              }}
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: isSectionPrimary
                    ? "var(--lp-section-fg, #ffffff)"
                    : "var(--lp-accent, var(--lp-primary, #0f4c5c))",
                }}
                aria-hidden
              />
              <span>{data.eyebrow}</span>
            </div>
          ) : null}
          {data.heading ? (
            <h2
              className="text-2xl @2xl:text-3xl @4xl:text-4xl font-bold tracking-tight leading-tight"
              style={{
                fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
              }}
            >
              {data.heading}
            </h2>
          ) : null}
        </div>
      ) : null}

      {/* Variant 1: Split Map */}
      {data.variant === "split_map" ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-5 @4xl:grid-cols-12 @4xl:gap-6 items-stretch">
            {/* Venue Summary Card */}
            <div
              className="flex flex-col justify-between gap-6 p-6 @4xl:col-span-5 @4xl:p-7 text-left"
              style={cardSurfaceStyle}
            >
              <div className="space-y-5">
                <div className="flex items-start gap-3.5">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center"
                    style={iconWellStyle}
                  >
                    <LandingIcon name="building-2" size={21} />
                  </div>
                  <div className="min-w-0">
                    <p
                      className="text-xs font-semibold uppercase tracking-[0.1em]"
                      style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                    >
                      Địa điểm tổ chức
                    </p>
                    <h3
                      className="mt-1 text-xl @2xl:text-2xl font-bold leading-snug"
                      style={{
                        fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                        color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
                      }}
                    >
                      {data.venueName || ctx.eventName}
                    </h3>
                  </div>
                </div>

                <div
                  className="space-y-3.5 border-t pt-4"
                  style={{ borderColor: "var(--lp-section-border, var(--lp-border, #dce7f0))" }}
                >
                  {data.address ? (
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 shrink-0"
                        style={{
                          color: isSectionPrimary
                            ? "var(--lp-section-fg, #ffffff)"
                            : "var(--lp-primary, #0f4c5c)",
                        }}
                      >
                        <LandingIcon name="map-pin" size={18} />
                      </span>
                      <div className="min-w-0">
                        <div
                          className="text-xs font-semibold uppercase tracking-wide"
                          style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                        >
                          Địa chỉ
                        </div>
                        <p
                          className="mt-0.5 text-sm leading-relaxed"
                          style={{ color: "var(--lp-section-fg, var(--lp-text, #0f172a))" }}
                        >
                          {data.address}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {data.dateTimeSummary ? (
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 shrink-0"
                        style={{
                          color: isSectionPrimary
                            ? "var(--lp-section-fg, #ffffff)"
                            : "var(--lp-primary, #0f4c5c)",
                        }}
                      >
                        <LandingIcon name="calendar" size={18} />
                      </span>
                      <div className="min-w-0">
                        <div
                          className="text-xs font-semibold uppercase tracking-wide"
                          style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                        >
                          Thời gian diễn ra
                        </div>
                        <p
                          className="mt-0.5 text-sm font-medium leading-relaxed"
                          style={{ color: "var(--lp-section-fg, var(--lp-text, #0f172a))" }}
                        >
                          {data.dateTimeSummary}
                        </p>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="pt-2">{renderDirectionsButton()}</div>
            </div>

            {/* Interactive Google Maps Frame */}
            <div className="@4xl:col-span-7">
              {renderMapFrame("h-[280px] @2xl:h-[340px] @4xl:h-full @4xl:min-h-[360px]")}
            </div>
          </div>

          {renderTravelNotes()}
        </div>
      ) : null}

      {/* Variant 2: Stacked Map */}
      {data.variant === "stacked_map" ? (
        <div className="space-y-6">
          {/* Top Venue Info Strip */}
          <div
            className="flex flex-col gap-5 p-6 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:p-7 text-left"
            style={cardSurfaceStyle}
          >
            <div className="space-y-2.5 min-w-0">
              <h3
                className="text-xl @2xl:text-2xl font-bold leading-snug"
                style={{
                  fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                  color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
                }}
              >
                {data.venueName || ctx.eventName}
              </h3>
              <div
                className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm"
                style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
              >
                {data.address ? (
                  <span className="inline-flex items-center gap-1.5">
                    <LandingIcon name="map-pin" size={16} />
                    <span>{data.address}</span>
                  </span>
                ) : null}
                {data.dateTimeSummary ? (
                  <span className="inline-flex items-center gap-1.5">
                    <LandingIcon name="clock" size={16} />
                    <span>{data.dateTimeSummary}</span>
                  </span>
                ) : null}
              </div>
            </div>

            <div className="shrink-0">{renderDirectionsButton()}</div>
          </div>

          {/* Wide Map */}
          {renderMapFrame("h-[280px] @2xl:h-[360px] @4xl:h-[420px]")}

          {renderTravelNotes()}
        </div>
      ) : null}

      {/* Variant 3: Cards Bento */}
      {data.variant === "cards" ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3 @3xl:gap-5">
            {/* Primary Venue Card */}
            <div
              className="flex flex-col justify-between gap-4 p-6 text-left"
              style={cardSurfaceStyle}
            >
              <div className="space-y-3">
                <div
                  className="flex h-11 w-11 items-center justify-center"
                  style={iconWellStyle}
                >
                  <LandingIcon name="map-pin" size={20} />
                </div>
                <div>
                  <p
                    className="text-xs font-semibold uppercase tracking-wide"
                    style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                  >
                    Hội trường & Địa chỉ
                  </p>
                  <h3
                    className="mt-1 text-lg font-bold leading-snug"
                    style={{
                      fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                      color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
                    }}
                  >
                    {data.venueName || ctx.eventName}
                  </h3>
                  {data.address ? (
                    <p
                      className="mt-1.5 text-sm leading-relaxed"
                      style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                    >
                      {data.address}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="pt-1">{renderDirectionsButton(true)}</div>
            </div>

            {/* Date & Time Card */}
            <div
              className="flex flex-col justify-between gap-4 p-6 text-left"
              style={cardSurfaceStyle}
            >
              <div className="space-y-3">
                <div
                  className="flex h-11 w-11 items-center justify-center"
                  style={iconWellStyle}
                >
                  <LandingIcon name="calendar" size={20} />
                </div>
                <div>
                  <p
                    className="text-xs font-semibold uppercase tracking-wide"
                    style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                  >
                    Thời gian tổ chức
                  </p>
                  <h3
                    className="mt-1 text-lg font-bold leading-snug"
                    style={{
                      fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                      color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
                    }}
                  >
                    {data.dateTimeSummary || "Đang cập nhật thời gian"}
                  </h3>
                  <p
                    className="mt-1.5 text-sm leading-relaxed"
                    style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                  >
                    Quý đại biểu vui lòng có mặt sớm 15–30 phút để làm thủ tục check-in mã QR thuận tiện.
                  </p>
                </div>
              </div>
            </div>

            {/* Compact Map Preview Card */}
            <div className="@2xl:col-span-2 @4xl:col-span-1">
              {renderMapFrame("h-[240px] @4xl:h-full @4xl:min-h-[240px]")}
            </div>
          </div>

          {renderTravelNotes()}
        </div>
      ) : null}

      {/* Optional Venue Photo Gallery */}
      {galleryPhotos.length > 0 ? (
        <div className="space-y-3.5 pt-2">
          <div className="flex items-center justify-between gap-3">
            <h3
              className="text-sm font-semibold uppercase tracking-[0.1em]"
              style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
            >
              Không gian tổ chức
            </h3>
            <span
              className="text-xs"
              style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
            >
              {galleryPhotos.length} hình ảnh
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @4xl:grid-cols-4 @3xl:gap-4">
            {galleryPhotos.map((photoUrl, idx) => (
              <button
                key={`${photoUrl}-${idx}`}
                type="button"
                onClick={(e) => {
                  if (isEditing) return;
                  e.stopPropagation();
                  setLightboxIndex(idx);
                }}
                aria-label={`Phóng to ảnh không gian ${data.venueName || "sự kiện"} số ${idx + 1}`}
                className="group relative aspect-[16/10] w-full overflow-hidden text-left focus-visible:outline-2"
                style={{
                  borderRadius: "var(--lp-radius-md, 12px)",
                  border: "1px solid var(--lp-section-border, var(--lp-border, #dce7f0))",
                  backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
                  cursor: isEditing ? "pointer" : "zoom-in",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoUrl}
                  alt={`${data.venueName || ctx.eventName} - Ảnh ${idx + 1}`}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                {!isEditing ? (
                  <span
                    className="pointer-events-none absolute right-2.5 bottom-2.5 flex h-8 w-8 items-center justify-center rounded-full opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                    style={{
                      backgroundColor: "rgba(10, 16, 28, 0.72)",
                      color: "#F8FAFC",
                    }}
                    aria-hidden
                  >
                    <ZoomIn size={15} />
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Accessible Lightbox for Venue Photos (Portaled to body) */}
      {activeLightboxPhoto && !isEditing && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Ảnh không gian ${data.venueName || ctx.eventName}`}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8"
              style={{ backgroundColor: "rgba(8, 13, 24, 0.9)" }}
              onClick={() => setLightboxIndex(null)}
            >
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Đóng xem ảnh"
                className="fixed top-4 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.14)",
                  color: "#F8FAFC",
                  border: "1px solid rgba(255, 255, 255, 0.24)",
                }}
              >
                <X size={20} aria-hidden />
              </button>

              {galleryPhotos.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label="Ảnh trước"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightboxIndex((prev) =>
                        prev === null
                          ? 0
                          : (prev - 1 + galleryPhotos.length) % galleryPhotos.length,
                      );
                    }}
                    className="fixed top-1/2 left-3 sm:left-6 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full transition-opacity hover:opacity-85"
                    style={{
                      backgroundColor: "rgba(255, 255, 255, 0.14)",
                      color: "#F8FAFC",
                      border: "1px solid rgba(255, 255, 255, 0.24)",
                    }}
                  >
                    <ChevronLeft size={22} aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label="Ảnh tiếp theo"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightboxIndex((prev) =>
                        prev === null ? 0 : (prev + 1) % galleryPhotos.length,
                      );
                    }}
                    className="fixed top-1/2 right-3 sm:right-6 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full transition-opacity hover:opacity-85"
                    style={{
                      backgroundColor: "rgba(255, 255, 255, 0.14)",
                      color: "#F8FAFC",
                      border: "1px solid rgba(255, 255, 255, 0.24)",
                    }}
                  >
                    <ChevronRight size={22} aria-hidden />
                  </button>
                </>
              ) : null}

              <div
                className="relative max-h-[86vh] max-w-5xl"
                onClick={(e) => e.stopPropagation()}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeLightboxPhoto}
                  alt={`${data.venueName || ctx.eventName} - Ảnh ${(lightboxIndex ?? 0) + 1}`}
                  className="max-h-[80vh] max-w-full object-contain"
                  style={{ borderRadius: "12px" }}
                />
                <div
                  className="mt-3 text-center text-sm"
                  style={{ color: "#E2E8F0" }}
                >
                  {data.venueName || ctx.eventName} · {(lightboxIndex ?? 0) + 1} /{" "}
                  {galleryPhotos.length}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
