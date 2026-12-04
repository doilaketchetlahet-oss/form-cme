"use client";

import type { CSSProperties, MouseEvent } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { LandingIcon } from "@/lib/landing/icons";
import { getContrastRatio, sanitizeAssetUrl, sanitizeUrl } from "@/lib/landing/sanitize";
import type { AboutSection, LandingButtonStyle, SectionStyle } from "@/lib/landing/types";
import type { LandingRenderContext } from "../renderer/context";

function isPrimaryClashing(style: SectionStyle, primaryHex: string): boolean {
  if (style.backgroundType === "primary") return true;
  if (style.backgroundType === "gradient" && style.gradientFrom) {
    return getContrastRatio(primaryHex, style.gradientFrom) < 2.4;
  }
  if (style.backgroundType === "custom_color" && style.customBg) {
    return getContrastRatio(primaryHex, style.customBg) < 2.4;
  }
  return false;
}

function getButtonStyle(buttonStyle: LandingButtonStyle, invert: boolean): CSSProperties {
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

export function AboutBlock({
  section,
  ctx,
}: {
  section: AboutSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const isStaticEditor = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const clash = isPrimaryClashing(style, ctx.config.theme.colors.primary);
  const accentColor = clash ? "var(--lp-accent)" : "var(--lp-primary)";
  const btnStyle = getButtonStyle(ctx.config.theme.buttonStyle, clash);

  const safeImageUrl = sanitizeAssetUrl(data.imageUrl);
  const ctaHref = data.cta?.label ? sanitizeUrl(data.cta.href) : null;
  const hasCallout = Boolean(
    data.callout?.enabled && (data.callout.title || data.callout.body || data.callout.badge),
  );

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

  const renderCalloutCard = () => {
    if (!hasCallout) return null;
    return (
      <aside
        className="relative overflow-hidden p-6 @sm:p-7"
        style={{
          borderRadius: "var(--lp-radius-lg)",
          backgroundColor: "var(--lp-section-surface)",
          border: "1px solid var(--lp-section-border)",
        }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1"
          style={{ backgroundColor: "var(--lp-accent)" }}
        />
        <div className="space-y-3 pl-2">
          {data.callout.badge ? (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]"
              style={{
                borderRadius: "9999px",
                backgroundColor: "color-mix(in srgb, var(--lp-accent) 16%, transparent)",
                color: clash ? "var(--lp-section-fg)" : "var(--lp-accent)",
              }}
            >
              <LandingIcon name="graduation-cap" size={14} />
              <span>{data.callout.badge}</span>
            </span>
          ) : null}

          {data.callout.title ? (
            <h3
              className="text-lg @sm:text-xl font-bold tracking-tight leading-snug"
              style={{
                fontFamily: "var(--lp-font-display)",
                color: "var(--lp-section-fg)",
              }}
            >
              {data.callout.title}
            </h3>
          ) : null}

          {data.callout.body ? (
            <p
              className="text-sm @sm:text-[15px] leading-relaxed"
              style={{ color: "var(--lp-section-muted)" }}
            >
              {data.callout.body}
            </p>
          ) : null}
        </div>
      </aside>
    );
  };

  const renderImageFigure = (aspectClass = "aspect-[4/3]") => {
    if (safeImageUrl) {
      return (
        <figure className="space-y-2.5">
          <div
            className={`overflow-hidden ${aspectClass}`}
            style={{
              borderRadius: "var(--lp-radius-lg)",
              border: "1px solid var(--lp-section-border)",
              backgroundColor: "var(--lp-section-surface)",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={safeImageUrl}
              alt={data.imageCaption || data.heading}
              className="h-full w-full object-cover"
            />
          </div>
          {data.imageCaption ? (
            <figcaption
              className="flex items-center gap-2 text-xs @sm:text-sm"
              style={{ color: "var(--lp-section-muted)" }}
            >
              <LandingIcon name="map-pin" size={14} className="shrink-0 opacity-75" />
              <span>{data.imageCaption}</span>
            </figcaption>
          ) : null}
        </figure>
      );
    }

    if (ctx.editorMode) {
      return (
        <div
          className={`flex flex-col items-center justify-center gap-2 p-8 text-center ${aspectClass}`}
          style={{
            borderRadius: "var(--lp-radius-lg)",
            border: "1.5px dashed var(--lp-section-border)",
            backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 4%, transparent)",
            color: "var(--lp-section-muted)",
          }}
        >
          <LandingIcon name="book-open" size={24} />
          <p className="text-sm font-medium" style={{ color: "var(--lp-section-fg)" }}>
            Tải ảnh minh họa hội nghị ở bảng bên phải
          </p>
          <p className="text-xs">Hoặc chuyển sang kiểu Thẻ điểm nhấn CME</p>
        </div>
      );
    }

    return null;
  };

  const renderNarrative = (twoColBullets = false) => (
    <div className="space-y-5">
      {data.eyebrow ? (
        <p
          className="text-xs font-semibold uppercase tracking-[0.16em]"
          style={{ color: accentColor }}
        >
          {data.eyebrow}
        </p>
      ) : null}

      {data.heading ? (
        <h2
          className="text-2xl @sm:text-3xl @lg:text-4xl font-bold tracking-[-0.02em] leading-[1.18]"
          style={{
            fontFamily: "var(--lp-font-display)",
            color: "var(--lp-section-fg)",
          }}
        >
          {data.heading}
        </h2>
      ) : null}

      {data.paragraphs?.length ? (
        <div className="space-y-3.5">
          {data.paragraphs.map((para, idx) => (
            <p
              key={idx}
              className="text-sm @sm:text-base leading-relaxed"
              style={{ color: "var(--lp-section-muted)" }}
            >
              {para}
            </p>
          ))}
        </div>
      ) : null}

      {data.bullets?.length ? (
        <ul
          className={`grid gap-3 pt-1 ${
            twoColBullets ? "grid-cols-1 @2xl:grid-cols-2" : "grid-cols-1"
          }`}
        >
          {data.bullets.map((bullet, idx) => (
            <li
              key={idx}
              className="flex items-start gap-2.5 text-sm @sm:text-[15px] leading-snug"
              style={{ color: "var(--lp-section-fg)" }}
            >
              <CheckCircle2
                size={18}
                aria-hidden="true"
                className="mt-0.5 shrink-0"
                style={{ color: accentColor }}
              />
              <span>{bullet}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {data.cta?.label && ctaHref ? (
        <div className="pt-2">
          <a
            href={ctaHref}
            target={
              ctaHref.startsWith("http://") || ctaHref.startsWith("https://")
                ? "_blank"
                : undefined
            }
            rel={
              ctaHref.startsWith("http://") || ctaHref.startsWith("https://")
                ? "noopener noreferrer"
                : undefined
            }
            onClick={(e) => handleLinkClick(e, ctaHref)}
            className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
            style={btnStyle}
          >
            <span>{data.cta.label}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
      ) : null}
    </div>
  );

  // ─── Variant: Single Column ───────────────────────────────────────────────
  if (data.variant === "single_column") {
    const alignCenter = style.align === "center";
    return (
      <div className={`max-w-3xl space-y-8 ${alignCenter ? "mx-auto" : ""}`}>
        {renderNarrative(true)}
        {safeImageUrl ? renderImageFigure("aspect-[16/9]") : null}
        {renderCalloutCard()}
      </div>
    );
  }

  // ─── Variant: Editorial Callout (Signature CME Conference Layout) ─────────
  if (data.variant === "editorial_callout") {
    const hasSideContent = Boolean(hasCallout || safeImageUrl);
    return (
      <div
        className={
          hasSideContent
            ? "grid grid-cols-1 items-start gap-8 @4xl:grid-cols-12 @4xl:gap-10"
            : "max-w-3xl"
        }
      >
        <div className={hasSideContent ? "@4xl:col-span-7" : ""}>
          {renderNarrative(false)}
        </div>

        {hasSideContent ? (
          <div className="space-y-5 @4xl:col-span-5">
            {safeImageUrl ? renderImageFigure("aspect-[16/10]") : null}
            {renderCalloutCard()}
          </div>
        ) : null}
      </div>
    );
  }

  // ─── Variant: Split Image Left / Split Image Right ────────────────────────
  const imageLeft = data.variant === "split_image_left";
  const imageNode = renderImageFigure("aspect-[4/3]");
  const hasVisualCol = Boolean(imageNode || hasCallout);

  return (
    <div
      className={
        hasVisualCol
          ? "grid grid-cols-1 items-center gap-8 @4xl:grid-cols-12 @4xl:gap-12"
          : "max-w-3xl"
      }
    >
      <div
        className={`${hasVisualCol ? "@4xl:col-span-7" : ""} ${
          imageLeft && hasVisualCol ? "@4xl:order-last" : ""
        }`}
      >
        {renderNarrative(false)}
      </div>

      {hasVisualCol ? (
        <div
          className={`space-y-5 @4xl:col-span-5 ${
            imageLeft ? "@4xl:order-first" : ""
          }`}
        >
          {imageNode}
          {renderCalloutCard()}
        </div>
      ) : null}
    </div>
  );
}
