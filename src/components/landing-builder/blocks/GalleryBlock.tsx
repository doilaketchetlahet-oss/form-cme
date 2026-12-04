"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  PlayCircle,
  Video,
  X,
  ZoomIn,
} from "lucide-react";
import {
  sanitizeAssetUrl,
  sanitizeEmbedUrl,
  toYouTubeEmbedUrl,
  type GalleryMediaItem,
  type GallerySection,
} from "@/lib/landing";
import type { LandingRenderContext } from "../renderer/context";

interface ResolvedGalleryItem {
  raw: GalleryMediaItem;
  mediaType: "image" | "youtube";
  safeUrl: string;
  imageIndex: number | null;
}

function getGridColumnClasses(columns: 2 | 3 | 4): string {
  switch (columns) {
    case 2:
      return "grid-cols-1 @2xl:grid-cols-2";
    case 4:
      return "grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3 @5xl:grid-cols-4";
    case 3:
    default:
      return "grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3";
  }
}

function getMasonryColumnClasses(columns: 2 | 3 | 4): string {
  switch (columns) {
    case 2:
      return "columns-1 @2xl:columns-2";
    case 4:
      return "columns-1 @2xl:columns-2 @4xl:columns-3 @5xl:columns-4";
    case 3:
    default:
      return "columns-1 @2xl:columns-2 @4xl:columns-3";
  }
}

export function GalleryBlock({
  section,
  ctx,
}: {
  section: GallerySection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const isEditing = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const isCentered = style.align === "center";
  const isSectionPrimary = style.backgroundType === "primary";

  const [carouselIdx, setCarouselIdx] = useState(0);
  const [lightboxImageIdx, setLightboxImageIdx] = useState<number | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const resolvedItems = useMemo<ResolvedGalleryItem[]>(() => {
    let runningImageIdx = 0;
    const out: ResolvedGalleryItem[] = [];
    for (const raw of data.items) {
      if (raw.mediaType === "youtube") {
        const yt = toYouTubeEmbedUrl(raw.url) ?? sanitizeEmbedUrl(raw.url);
        if (!yt) continue;
        out.push({ raw, mediaType: "youtube", safeUrl: yt, imageIndex: null });
      } else {
        const img = sanitizeAssetUrl(raw.url);
        if (!img) continue;
        out.push({ raw, mediaType: "image", safeUrl: img, imageIndex: runningImageIdx });
        runningImageIdx += 1;
      }
    }
    return out;
  }, [data.items]);

  const imageItems = useMemo(
    () => resolvedItems.filter((it) => it.mediaType === "image"),
    [resolvedItems],
  );

  const safeCarouselIndex =
    resolvedItems.length > 0 ? ((carouselIdx % resolvedItems.length) + resolvedItems.length) % resolvedItems.length : 0;
  const activeSlide = resolvedItems[safeCarouselIndex] ?? null;
  const activeLightbox =
    lightboxImageIdx !== null && imageItems[lightboxImageIdx]
      ? imageItems[lightboxImageIdx]
      : null;

  useEffect(() => {
    if (lightboxImageIdx === null) return;
    closeBtnRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxImageIdx(null);
      } else if (e.key === "ArrowRight" && imageItems.length > 1) {
        setLightboxImageIdx((prev) =>
          prev === null ? 0 : (prev + 1) % imageItems.length,
        );
      } else if (e.key === "ArrowLeft" && imageItems.length > 1) {
        setLightboxImageIdx((prev) =>
          prev === null ? 0 : (prev - 1 + imageItems.length) % imageItems.length,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightboxImageIdx, imageItems.length]);

  const cardStyle: CSSProperties = {
    backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
    border: "1px solid var(--lp-section-border, var(--lp-border, #dce7f0))",
    borderRadius: "var(--lp-radius-md, 12px)",
  };

  const renderMediaCard = (
    item: ResolvedGalleryItem,
    mode: "uniform" | "masonry",
  ) => {
    const altText = item.raw.alt || item.raw.caption || data.heading || ctx.eventName;

    if (item.mediaType === "youtube") {
      return (
        <figure
          key={item.raw.id}
          className={`overflow-hidden text-left ${mode === "masonry" ? "mb-4 break-inside-avoid" : ""}`}
          style={cardStyle}
        >
          <div className="relative aspect-video w-full overflow-hidden">
            <iframe
              src={item.safeUrl}
              title={item.raw.caption || item.raw.alt || "Video sự kiện"}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full block"
              style={{
                border: 0,
                pointerEvents: isEditing ? "none" : "auto",
              }}
            />
          </div>
          {item.raw.caption ? (
            <figcaption
              className="px-4 py-3 text-xs @2xl:text-sm leading-snug"
              style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
            >
              {item.raw.caption}
            </figcaption>
          ) : null}
        </figure>
      );
    }

    return (
      <figure
        key={item.raw.id}
        className={`group overflow-hidden text-left ${mode === "masonry" ? "mb-4 break-inside-avoid" : ""}`}
        style={cardStyle}
      >
        <button
          type="button"
          onClick={(e) => {
            if (isEditing || item.imageIndex === null) return;
            e.stopPropagation();
            setLightboxImageIdx(item.imageIndex);
          }}
          aria-label={`Phóng to ảnh: ${altText}`}
          className={`relative block w-full overflow-hidden ${
            mode === "uniform" ? "aspect-[16/10]" : ""
          }`}
          style={{ cursor: isEditing ? "pointer" : "zoom-in" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.safeUrl}
            alt={altText}
            loading="lazy"
            className={`w-full transition-transform duration-300 group-hover:scale-[1.03] ${
              mode === "uniform" ? "h-full object-cover" : "h-auto block"
            }`}
          />
          {!isEditing ? (
            <span
              className="pointer-events-none absolute right-3 bottom-3 flex h-9 w-9 items-center justify-center rounded-full opacity-0 transition-opacity duration-200 group-hover:opacity-100"
              style={{
                backgroundColor: "rgba(10, 16, 28, 0.72)",
                color: "#F8FAFC",
              }}
              aria-hidden
            >
              <ZoomIn size={16} />
            </span>
          ) : null}
        </button>
        {item.raw.caption ? (
          <figcaption
            className="px-4 py-3 text-xs @2xl:text-sm leading-snug"
            style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
          >
            {item.raw.caption}
          </figcaption>
        ) : null}
      </figure>
    );
  };

  return (
    <div className="space-y-8 @3xl:space-y-10">
      {/* Header */}
      {data.eyebrow || data.heading || data.subheading ? (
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

          {data.subheading ? (
            <p
              className="text-sm @2xl:text-base leading-relaxed"
              style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
            >
              {data.subheading}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Empty State */}
      {resolvedItems.length === 0 ? (
        ctx.editorMode ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="flex aspect-[16/10] flex-col items-center justify-center gap-2 p-5 text-center"
                  style={{
                    borderRadius: "var(--lp-radius-md, 12px)",
                    border: "1px dashed var(--lp-section-border, var(--lp-border, #dce7f0))",
                    backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
                    color: "var(--lp-section-muted, var(--lp-muted, #475569))",
                  }}
                >
                  {idx === 2 ? <Video size={22} aria-hidden /> : <ImageIcon size={22} aria-hidden />}
                  <span className="text-xs font-medium">
                    {idx === 2 ? "Video YouTube" : `Ảnh hội nghị #${idx + 1}`}
                  </span>
                </div>
              ))}
            </div>
            <p
              className="text-center text-xs"
              style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
            >
              Tải ảnh lên hoặc dán đường dẫn YouTube tại mục Nội dung bên phải.
            </p>
          </div>
        ) : (
          <div
            className="mx-auto max-w-xl px-6 py-8 text-center text-sm"
            style={{
              borderRadius: "var(--lp-radius-md, 12px)",
              border: "1px dashed var(--lp-section-border, var(--lp-border, #dce7f0))",
              backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
              color: "var(--lp-section-muted, var(--lp-muted, #475569))",
            }}
          >
            Thư viện hình ảnh và video hội nghị đang được cập nhật.
          </div>
        )
      ) : null}

      {/* Variant 1: Uniform Grid */}
      {resolvedItems.length > 0 && data.variant === "uniform_grid" ? (
        <div className={`grid gap-4 @3xl:gap-5 ${getGridColumnClasses(data.columns)}`}>
          {resolvedItems.map((item) => renderMediaCard(item, "uniform"))}
        </div>
      ) : null}

      {/* Variant 2: Masonry Grid */}
      {resolvedItems.length > 0 && data.variant === "masonry_grid" ? (
        <div className={`gap-4 @3xl:gap-5 ${getMasonryColumnClasses(data.columns)}`}>
          {resolvedItems.map((item) => renderMediaCard(item, "masonry"))}
        </div>
      ) : null}

      {/* Variant 3: Carousel */}
      {resolvedItems.length > 0 && data.variant === "carousel" && activeSlide ? (
        <div className="mx-auto max-w-4xl space-y-4">
          <div
            className="relative overflow-hidden"
            style={{
              ...cardStyle,
              borderRadius: "var(--lp-radius-lg, 18px)",
            }}
          >
            {activeSlide.mediaType === "youtube" ? (
              <div className="relative aspect-video w-full">
                <iframe
                  key={activeSlide.raw.id}
                  src={activeSlide.safeUrl}
                  title={activeSlide.raw.caption || activeSlide.raw.alt || "Video hội nghị"}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full block"
                  style={{
                    border: 0,
                    pointerEvents: isEditing ? "none" : "auto",
                  }}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  if (isEditing || activeSlide.imageIndex === null) return;
                  e.stopPropagation();
                  setLightboxImageIdx(activeSlide.imageIndex);
                }}
                aria-label={`Phóng to ảnh: ${activeSlide.raw.alt || activeSlide.raw.caption || ctx.eventName}`}
                className="group relative block aspect-[16/10] w-full overflow-hidden"
                style={{ cursor: isEditing ? "pointer" : "zoom-in" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeSlide.safeUrl}
                  alt={activeSlide.raw.alt || activeSlide.raw.caption || ctx.eventName}
                  className="h-full w-full object-cover"
                />
                {!isEditing ? (
                  <span
                    className="pointer-events-none absolute right-3.5 bottom-3.5 flex h-9 w-9 items-center justify-center rounded-full opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                    style={{
                      backgroundColor: "rgba(10, 16, 28, 0.72)",
                      color: "#F8FAFC",
                    }}
                    aria-hidden
                  >
                    <ZoomIn size={16} />
                  </span>
                ) : null}
              </button>
            )}

            {/* Carousel Controls Bar */}
            <div
              className="flex items-center justify-between gap-4 border-t px-4 py-3 @2xl:px-5"
              style={{ borderColor: "var(--lp-section-border, var(--lp-border, #dce7f0))" }}
            >
              <div className="min-w-0 flex-1 text-left">
                {activeSlide.raw.caption ? (
                  <p
                    className="truncate text-sm font-medium"
                    style={{ color: "var(--lp-section-fg, var(--lp-text, #0f172a))" }}
                  >
                    {activeSlide.raw.caption}
                  </p>
                ) : (
                  <p
                    className="text-xs font-medium"
                    style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                  >
                    {activeSlide.mediaType === "youtube" ? "Video nổi bật" : "Hình ảnh sự kiện"}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span
                  className="text-xs font-semibold tabular-nums"
                  style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                >
                  {safeCarouselIndex + 1} / {resolvedItems.length}
                </span>
                {resolvedItems.length > 1 ? (
                  <>
                    <button
                      type="button"
                      aria-label="Mục trước"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCarouselIdx(
                          (prev) =>
                            (prev - 1 + resolvedItems.length) % resolvedItems.length,
                        );
                      }}
                      className="flex h-9 w-9 items-center justify-center transition-opacity hover:opacity-80"
                      style={{
                        borderRadius: "var(--lp-radius-sm, 8px)",
                        border: "1px solid var(--lp-section-border, var(--lp-border, #dce7f0))",
                        backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
                        color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
                      }}
                    >
                      <ChevronLeft size={18} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label="Mục tiếp theo"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCarouselIdx((prev) => (prev + 1) % resolvedItems.length);
                      }}
                      className="flex h-9 w-9 items-center justify-center transition-opacity hover:opacity-80"
                      style={{
                        borderRadius: "var(--lp-radius-sm, 8px)",
                        border: "1px solid var(--lp-section-border, var(--lp-border, #dce7f0))",
                        backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
                        color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
                      }}
                    >
                      <ChevronRight size={18} aria-hidden />
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {/* Thumbnail Strip */}
          {resolvedItems.length > 1 ? (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {resolvedItems.map((item, idx) => {
                const isActive = idx === safeCarouselIndex;
                return (
                  <button
                    key={item.raw.id}
                    type="button"
                    aria-label={`Xem mục ${idx + 1}${item.raw.caption ? `: ${item.raw.caption}` : ""}`}
                    aria-current={isActive ? "true" : undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      setCarouselIdx(idx);
                    }}
                    className="relative h-14 w-22 shrink-0 overflow-hidden transition-opacity"
                    style={{
                      borderRadius: "var(--lp-radius-sm, 8px)",
                      border: isActive
                        ? "2px solid var(--lp-primary, #0f4c5c)"
                        : "1px solid var(--lp-section-border, var(--lp-border, #dce7f0))",
                      backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
                      opacity: isActive ? 1 : 0.65,
                    }}
                  >
                    {item.mediaType === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.safeUrl}
                        alt={item.raw.alt || item.raw.caption || `Ảnh ${idx + 1}`}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        className="flex h-full w-full items-center justify-center gap-1 text-xs font-medium"
                        style={{ color: "var(--lp-section-fg, var(--lp-text, #0f172a))" }}
                      >
                        <PlayCircle size={18} aria-hidden />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Accessible Lightbox Modal (Portaled to body for Public & Interactive Preview) */}
      {activeLightbox && !isEditing && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={
                activeLightbox.raw.caption ||
                activeLightbox.raw.alt ||
                "Xem hình ảnh phóng to"
              }
              className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8"
              style={{ backgroundColor: "rgba(8, 13, 24, 0.92)" }}
              onClick={() => setLightboxImageIdx(null)}
            >
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setLightboxImageIdx(null)}
                aria-label="Đóng cửa sổ phóng to"
                className="fixed top-4 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.14)",
                  color: "#F8FAFC",
                  border: "1px solid rgba(255, 255, 255, 0.24)",
                }}
              >
                <X size={20} aria-hidden />
              </button>

              {imageItems.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label="Ảnh trước"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightboxImageIdx((prev) =>
                        prev === null
                          ? 0
                          : (prev - 1 + imageItems.length) % imageItems.length,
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
                      setLightboxImageIdx((prev) =>
                        prev === null ? 0 : (prev + 1) % imageItems.length,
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
                className="flex max-h-[88vh] max-w-5xl flex-col items-center gap-3"
                onClick={(e) => e.stopPropagation()}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeLightbox.safeUrl}
                  alt={activeLightbox.raw.alt || activeLightbox.raw.caption || ctx.eventName}
                  className="max-h-[78vh] max-w-full object-contain"
                  style={{ borderRadius: "12px" }}
                />
                <div className="max-w-2xl text-center">
                  {activeLightbox.raw.caption ? (
                    <p
                      className="text-sm sm:text-base font-medium"
                      style={{ color: "#F8FAFC" }}
                    >
                      {activeLightbox.raw.caption}
                    </p>
                  ) : null}
                  <p className="mt-1 text-xs tabular-nums" style={{ color: "#CBD5E1" }}>
                    {(lightboxImageIdx ?? 0) + 1} / {imageItems.length}
                  </p>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
