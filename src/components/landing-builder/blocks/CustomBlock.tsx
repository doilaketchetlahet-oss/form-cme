"use client";

import type { CSSProperties, MouseEvent } from "react";
import {
  ArrowRight,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Video,
} from "lucide-react";
import {
  sanitizeAssetUrl,
  sanitizeEmbedUrl,
  sanitizeUrl,
  toYouTubeEmbedUrl,
  type CustomBlockSection,
} from "@/lib/landing";
import { LandingIcon } from "@/lib/landing/icons";
import type { LandingRenderContext } from "../renderer/context";

function handleSafeLinkClick(
  e: MouseEvent<HTMLAnchorElement>,
  href: string,
  isEditing: boolean,
) {
  if (isEditing) {
    e.preventDefault();
    return;
  }
  if (href.startsWith("#") && href.length > 1) {
    const target = document.getElementById(href.slice(1));
    if (target) {
      e.preventDefault();
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }
  }
}

function getCardGridCols(columns: 1 | 2 | 3): string {
  switch (columns) {
    case 1:
      return "grid-cols-1 max-w-3xl";
    case 2:
      return "grid-cols-1 @2xl:grid-cols-2";
    case 3:
    default:
      return "grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3";
  }
}

function getAspectClass(aspect: CustomBlockSection["data"]["embedAspect"]): string {
  switch (aspect) {
    case "4/3":
      return "aspect-[4/3]";
    case "tall":
      return "h-[520px] @3xl:h-[640px]";
    case "16/9":
    default:
      return "aspect-video";
  }
}

export function CustomBlock({
  section,
  ctx,
}: {
  section: CustomBlockSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const isEditing = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const isCentered = style.align === "center";
  const isSectionPrimary = style.backgroundType === "primary";
  const buttonStyle = ctx.config.theme.buttonStyle;
  const btnRadius =
    buttonStyle === "pill" ? "9999px" : "var(--lp-radius-btn, 10px)";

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

  const downloadBtnStyle: CSSProperties = isSectionPrimary
    ? {
        borderRadius: btnRadius,
        backgroundColor: "var(--lp-primary-fg, #ffffff)",
        color: "var(--lp-primary, #0f4c5c)",
        border: "1.5px solid transparent",
        textDecoration: "none",
      }
    : buttonStyle === "outline"
      ? {
          borderRadius: btnRadius,
          backgroundColor: "transparent",
          color: "var(--lp-primary, #0f4c5c)",
          border: "1.5px solid var(--lp-primary, #0f4c5c)",
          textDecoration: "none",
        }
      : {
          borderRadius: btnRadius,
          backgroundColor: "var(--lp-primary, #0f4c5c)",
          color: "var(--lp-primary-fg, #ffffff)",
          border: "1.5px solid transparent",
          textDecoration: "none",
        };

  const safeVideoEmbed =
    data.variant === "embed_video"
      ? toYouTubeEmbedUrl(data.embedUrl) ?? sanitizeEmbedUrl(data.embedUrl)
      : null;

  const safeIframeEmbed =
    data.variant === "iframe_embed" ? sanitizeEmbedUrl(data.embedUrl) : null;

  const safeDocuments = data.documents
    .map((doc) => ({
      ...doc,
      safeFileUrl: sanitizeAssetUrl(doc.fileUrl),
    }))
    .filter((doc): doc is typeof doc & { safeFileUrl: string } =>
      Boolean(doc.safeFileUrl),
    );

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

      {/* Variant 1: Cards Grid */}
      {data.variant === "cards_grid" ? (
        data.cards.length === 0 ? (
          <div
            className="mx-auto flex max-w-xl flex-col items-center gap-2 px-6 py-8 text-center text-sm"
            style={{
              borderRadius: "var(--lp-radius-md, 12px)",
              border: "1px dashed var(--lp-section-border, var(--lp-border, #dce7f0))",
              backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
              color: "var(--lp-section-muted, var(--lp-muted, #475569))",
            }}
          >
            <FileText size={22} aria-hidden />
            <p>
              {ctx.editorMode
                ? "Chưa có thẻ nội dung. Thêm thẻ ở bảng Nội dung bên phải."
                : "Nội dung bổ sung đang được cập nhật."}
            </p>
          </div>
        ) : (
          <div
            className={`grid gap-5 @3xl:gap-6 ${getCardGridCols(data.columns)} ${
              data.columns === 1 && isCentered ? "mx-auto" : ""
            }`}
          >
            {data.cards.map((card, idx) => {
              const safeImg = sanitizeAssetUrl(card.imageUrl);
              const safeLink = sanitizeUrl(card.linkUrl);
              const isExternal = Boolean(
                safeLink &&
                  (safeLink.startsWith("http://") || safeLink.startsWith("https://")),
              );

              return (
                <article
                  key={card.id}
                  className="flex flex-col overflow-hidden text-left transition-transform duration-200 hover:-translate-y-0.5"
                  style={cardSurfaceStyle}
                >
                  {safeImg ? (
                    <div className="aspect-[16/10] w-full overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={safeImg}
                        alt={card.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : null}

                  <div className="flex flex-1 flex-col justify-between gap-4 p-6">
                    <div className="space-y-3">
                      {!safeImg ? (
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className="flex h-10 w-10 items-center justify-center"
                            style={iconWellStyle}
                          >
                            <LandingIcon name="file-text" size={19} />
                          </div>
                          <span
                            className="text-xs font-bold tabular-nums opacity-60"
                            style={{
                              color: "var(--lp-section-muted, var(--lp-muted, #475569))",
                            }}
                          >
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                        </div>
                      ) : null}

                      <h3
                        className="text-lg font-bold leading-snug"
                        style={{
                          fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                          color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
                        }}
                      >
                        {card.title}
                      </h3>

                      {card.body ? (
                        <p
                          className="text-sm leading-relaxed whitespace-pre-line"
                          style={{
                            color: "var(--lp-section-muted, var(--lp-muted, #475569))",
                          }}
                        >
                          {card.body}
                        </p>
                      ) : null}
                    </div>

                    {safeLink ? (
                      <div className="pt-1">
                        <a
                          href={safeLink}
                          target={isExternal ? "_blank" : undefined}
                          rel={isExternal ? "noopener noreferrer" : undefined}
                          onClick={(e) => handleSafeLinkClick(e, safeLink, isEditing)}
                          className="inline-flex items-center gap-1.5 text-sm font-semibold transition-opacity hover:opacity-80"
                          style={{
                            color: isSectionPrimary
                              ? "var(--lp-section-fg, #ffffff)"
                              : "var(--lp-primary, #0f4c5c)",
                            textDecoration: "none",
                          }}
                        >
                          <span>{card.linkLabel?.trim() || "Xem chi tiết"}</span>
                          {isExternal ? (
                            <ExternalLink size={14} aria-hidden />
                          ) : (
                            <ArrowRight size={15} aria-hidden />
                          )}
                        </a>
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : null}

      {/* Variant 2: Embed Video */}
      {data.variant === "embed_video" ? (
        <div
          className={`w-full overflow-hidden ${
            isCentered ? "mx-auto max-w-4xl" : "max-w-4xl"
          }`}
          style={cardSurfaceStyle}
        >
          {safeVideoEmbed ? (
            <div className={`relative w-full ${getAspectClass(data.embedAspect)}`}>
              <iframe
                src={safeVideoEmbed}
                title={data.heading || "Video giới thiệu sự kiện"}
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
            <div
              className="flex min-h-[260px] flex-col items-center justify-center gap-2.5 p-8 text-center"
              style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
            >
              <div
                className="flex h-12 w-12 items-center justify-center"
                style={iconWellStyle}
              >
                <Video size={22} aria-hidden />
              </div>
              <p
                className="text-sm font-semibold"
                style={{ color: "var(--lp-section-fg, var(--lp-text, #0f172a))" }}
              >
                Chưa có liên kết video hợp lệ
              </p>
              <p className="max-w-md text-xs leading-relaxed">
                Hỗ trợ đường dẫn video từ YouTube (youtube.com / youtu.be) hoặc Vimeo (player.vimeo.com).
              </p>
            </div>
          )}
        </div>
      ) : null}

      {/* Variant 3: Generic Allowlisted Iframe Embed */}
      {data.variant === "iframe_embed" ? (
        <div
          className={`w-full overflow-hidden ${
            isCentered ? "mx-auto max-w-5xl" : "max-w-5xl"
          }`}
          style={cardSurfaceStyle}
        >
          {safeIframeEmbed ? (
            <div className={`relative w-full ${getAspectClass(data.embedAspect)}`}>
              <iframe
                src={safeIframeEmbed}
                title={data.heading || "Nội dung nhúng"}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                className="h-full w-full block"
                style={{
                  border: 0,
                  pointerEvents: isEditing ? "none" : "auto",
                }}
              />
            </div>
          ) : (
            <div
              className="flex min-h-[260px] flex-col items-center justify-center gap-2.5 p-8 text-center"
              style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
            >
              <div
                className="flex h-12 w-12 items-center justify-center"
                style={iconWellStyle}
              >
                <Globe size={22} aria-hidden />
              </div>
              <p
                className="text-sm font-semibold"
                style={{ color: "var(--lp-section-fg, var(--lp-text, #0f172a))" }}
              >
                Chưa có đường dẫn nhúng trong danh sách cho phép
              </p>
              <p className="max-w-lg text-xs leading-relaxed">
                Vì lý do bảo mật, chỉ hỗ trợ liên kết HTTPS từ YouTube, Vimeo, Google Maps, Google Docs/Forms/Slides/Sheets, Canva và Figma.
              </p>
            </div>
          )}
        </div>
      ) : null}

      {/* Variant 4: PDF & Document Downloads */}
      {data.variant === "pdf_downloads" ? (
        safeDocuments.length === 0 ? (
          <div
            className="mx-auto flex max-w-xl flex-col items-center gap-2 px-6 py-8 text-center text-sm"
            style={{
              borderRadius: "var(--lp-radius-md, 12px)",
              border: "1px dashed var(--lp-section-border, var(--lp-border, #dce7f0))",
              backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
              color: "var(--lp-section-muted, var(--lp-muted, #475569))",
            }}
          >
            <FileText size={22} aria-hidden />
            <p>
              {ctx.editorMode
                ? "Chưa có tài liệu PDF nào. Tải lên brochure hoặc dán liên kết tài liệu ở bảng Nội dung bên phải."
                : "Danh mục tài liệu và brochure hội nghị đang được cập nhật."}
            </p>
          </div>
        ) : (
          <div
            className={`grid gap-3.5 @3xl:gap-4 ${
              data.columns >= 2 && safeDocuments.length > 1
                ? "grid-cols-1 @4xl:grid-cols-2"
                : `grid-cols-1 max-w-3xl ${isCentered ? "mx-auto" : ""}`
            }`}
          >
            {safeDocuments.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-col gap-4 p-5 @xl:flex-row @xl:items-center @xl:justify-between text-left transition-transform duration-200 hover:-translate-y-0.5"
                style={cardSurfaceStyle}
              >
                <div className="flex min-w-0 items-start gap-3.5">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center"
                    style={iconWellStyle}
                  >
                    <LandingIcon name="file-text" size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3
                      className="text-base font-bold leading-snug"
                      style={{
                        fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                        color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
                      }}
                    >
                      {doc.title}
                    </h3>
                    {doc.fileSizeLabel ? (
                      <span
                        className="mt-1 inline-flex items-center px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          borderRadius: "var(--lp-radius-sm, 6px)",
                          backgroundColor: isSectionPrimary
                            ? "color-mix(in srgb, var(--lp-section-fg, #ffffff) 12%, transparent)"
                            : "color-mix(in srgb, var(--lp-section-fg, #0f172a) 6%, transparent)",
                          color: "var(--lp-section-muted, var(--lp-muted, #475569))",
                        }}
                      >
                        {doc.fileSizeLabel}
                      </span>
                    ) : null}
                  </div>
                </div>

                <a
                  href={doc.safeFileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  onClick={(e) => {
                    if (isEditing) e.preventDefault();
                  }}
                  className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 px-4 py-2 text-sm font-semibold transition-opacity hover:opacity-90"
                  style={downloadBtnStyle}
                >
                  <Download size={15} aria-hidden />
                  <span>Tải xuống</span>
                </a>
              </div>
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}
