"use client";

import type { CSSProperties, MouseEvent } from "react";
import { ArrowRight, ExternalLink } from "lucide-react";
import { sanitizeUrl, type CtaBannerSection } from "@/lib/landing";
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

export function CtaBannerBlock({
  section,
  ctx,
}: {
  section: CtaBannerSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const isEditing = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const isSectionPrimary = style.backgroundType === "primary";
  const buttonStyle = ctx.config.theme.buttonStyle;
  const btnRadius =
    buttonStyle === "pill" ? "9999px" : "var(--lp-radius-btn, 10px)";

  const primaryHref = sanitizeUrl(data.primaryCta?.href) ?? "#dang-ky";
  const primaryLabel = data.primaryCta?.label?.trim() || "Đăng ký ngay";
  const secondaryLabel = data.secondaryCta?.label?.trim() || "";
  const secondaryHref = secondaryLabel
    ? sanitizeUrl(data.secondaryCta?.href)
    : null;

  const isPrimaryExternal =
    primaryHref.startsWith("http://") || primaryHref.startsWith("https://");
  const isSecondaryExternal = Boolean(
    secondaryHref &&
      (secondaryHref.startsWith("http://") || secondaryHref.startsWith("https://")),
  );

  // Determine foreground & button contrast based on whether the text sits on `--lp-primary`
  const floatingUsesPrimaryCard = data.variant === "floating_card" && !isSectionPrimary;
  const sitsOnPrimaryFill =
    floatingUsesPrimaryCard || (data.variant !== "floating_card" && isSectionPrimary);

  const headingColor = sitsOnPrimaryFill
    ? "var(--lp-primary-fg, #ffffff)"
    : data.variant === "floating_card"
      ? "var(--lp-text, #0f172a)"
      : "var(--lp-section-fg, var(--lp-text, #0f172a))";

  const subheadingColor = sitsOnPrimaryFill
    ? "color-mix(in srgb, var(--lp-primary-fg, #ffffff) 84%, transparent)"
    : data.variant === "floating_card"
      ? "var(--lp-muted, #475569)"
      : "var(--lp-section-muted, var(--lp-muted, #475569))";

  const eyebrowStyle: CSSProperties = sitsOnPrimaryFill
    ? {
        backgroundColor: "color-mix(in srgb, var(--lp-primary-fg, #ffffff) 14%, transparent)",
        border: "1px solid color-mix(in srgb, var(--lp-primary-fg, #ffffff) 26%, transparent)",
        color: "var(--lp-primary-fg, #ffffff)",
        borderRadius: "9999px",
      }
    : {
        backgroundColor: "color-mix(in srgb, var(--lp-accent, var(--lp-primary, #0f4c5c)) 14%, transparent)",
        border: "1px solid color-mix(in srgb, var(--lp-accent, var(--lp-primary, #0f4c5c)) 28%, transparent)",
        color:
          data.variant === "floating_card"
            ? "var(--lp-primary, #0f4c5c)"
            : "var(--lp-section-fg, var(--lp-primary, #0f4c5c))",
        borderRadius: "9999px",
      };

  const primaryBtnStyle: CSSProperties = sitsOnPrimaryFill
    ? {
        borderRadius: btnRadius,
        backgroundColor: "var(--lp-primary-fg, #ffffff)",
        color: "var(--lp-primary, #0f4c5c)",
        border: "1.5px solid transparent",
        textDecoration: "none",
        boxShadow: "0 10px 26px -10px rgba(0, 0, 0, 0.28)",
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
          boxShadow: "0 10px 24px -10px color-mix(in srgb, var(--lp-primary, #0f4c5c) 55%, transparent)",
        };

  const secondaryBtnStyle: CSSProperties = sitsOnPrimaryFill
    ? {
        borderRadius: btnRadius,
        backgroundColor: "color-mix(in srgb, var(--lp-primary-fg, #ffffff) 10%, transparent)",
        color: "var(--lp-primary-fg, #ffffff)",
        border: "1.5px solid color-mix(in srgb, var(--lp-primary-fg, #ffffff) 38%, transparent)",
        textDecoration: "none",
      }
    : {
        borderRadius: btnRadius,
        backgroundColor:
          data.variant === "floating_card"
            ? "transparent"
            : "var(--lp-section-surface, transparent)",
        color:
          data.variant === "floating_card"
            ? "var(--lp-text, #0f172a)"
            : "var(--lp-section-fg, var(--lp-text, #0f172a))",
        border:
          data.variant === "floating_card"
            ? "1.5px solid var(--lp-border, #dce7f0)"
            : "1.5px solid var(--lp-section-border, var(--lp-border, #dce7f0))",
        textDecoration: "none",
      };

  const renderActions = (centered: boolean) => (
    <div
      className={`flex flex-wrap items-center gap-3 @2xl:gap-3.5 ${
        centered ? "justify-center" : "justify-start"
      }`}
    >
      <a
        href={primaryHref}
        target={isPrimaryExternal ? "_blank" : undefined}
        rel={isPrimaryExternal ? "noopener noreferrer" : undefined}
        onClick={(e) => handleSafeLinkClick(e, primaryHref, isEditing)}
        className="inline-flex min-h-12 items-center justify-center gap-2 px-6 py-3 text-sm @2xl:text-base font-bold transition-transform duration-150 hover:-translate-y-0.5 hover:opacity-95"
        style={primaryBtnStyle}
      >
        <span>{primaryLabel}</span>
        {isPrimaryExternal ? (
          <ExternalLink size={16} aria-hidden />
        ) : (
          <ArrowRight size={17} aria-hidden />
        )}
      </a>

      {secondaryLabel && secondaryHref ? (
        <a
          href={secondaryHref}
          target={isSecondaryExternal ? "_blank" : undefined}
          rel={isSecondaryExternal ? "noopener noreferrer" : undefined}
          onClick={(e) => handleSafeLinkClick(e, secondaryHref, isEditing)}
          className="inline-flex min-h-12 items-center justify-center gap-2 px-5 py-3 text-sm @2xl:text-base font-semibold transition-opacity hover:opacity-85"
          style={secondaryBtnStyle}
        >
          <span>{secondaryLabel}</span>
          {isSecondaryExternal ? <ExternalLink size={15} aria-hidden /> : null}
        </a>
      ) : null}
    </div>
  );

  // Variant 1: Floating Card
  if (data.variant === "floating_card") {
    const isCardCentered = style.align === "center";
    const cardContainerStyle: CSSProperties = floatingUsesPrimaryCard
      ? {
          backgroundImage:
            "linear-gradient(135deg, var(--lp-primary, #0f4c5c) 0%, color-mix(in srgb, var(--lp-primary, #0f4c5c) 76%, var(--lp-accent, #b45309)) 100%)",
          borderRadius: "var(--lp-radius-lg, 20px)",
          boxShadow:
            "0 24px 60px -18px color-mix(in srgb, var(--lp-primary, #0f4c5c) 45%, rgba(0, 0, 0, 0.3))",
          border: "1px solid color-mix(in srgb, var(--lp-primary-fg, #ffffff) 16%, transparent)",
        }
      : {
          backgroundColor: "var(--lp-surface, #ffffff)",
          borderRadius: "var(--lp-radius-lg, 20px)",
          boxShadow: "0 24px 60px -18px rgba(0, 0, 0, 0.28)",
          border: "1px solid var(--lp-border, #dce7f0)",
          borderTop: "4px solid var(--lp-accent, var(--lp-primary, #0f4c5c))",
        };

    return (
      <div
        className="relative overflow-hidden px-6 py-9 @2xl:px-10 @2xl:py-12 @4xl:px-14 @4xl:py-14"
        style={cardContainerStyle}
      >
        {/* Subtle decorative radial accent */}
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full"
          style={{
            background: floatingUsesPrimaryCard
              ? "radial-gradient(circle, color-mix(in srgb, var(--lp-accent, #ffffff) 32%, transparent) 0%, transparent 70%)"
              : "radial-gradient(circle, color-mix(in srgb, var(--lp-accent, var(--lp-primary, #0f4c5c)) 14%, transparent) 0%, transparent 70%)",
          }}
          aria-hidden
        />

        <div
          className={`relative z-10 flex flex-col gap-7 ${
            isCardCentered
              ? "mx-auto max-w-3xl items-center text-center"
              : "@3xl:flex-row @3xl:items-center @3xl:justify-between text-left"
          }`}
        >
          <div className={isCardCentered ? "space-y-3.5" : "max-w-2xl space-y-3.5"}>
            {data.eyebrow ? (
              <span
                className="inline-flex items-center px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em]"
                style={eyebrowStyle}
              >
                {data.eyebrow}
              </span>
            ) : null}

            {data.heading ? (
              <h2
                className="text-2xl @2xl:text-3xl @4xl:text-4xl font-bold tracking-tight leading-[1.16]"
                style={{
                  fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                  color: headingColor,
                }}
              >
                {data.heading}
              </h2>
            ) : null}

            {data.subheading ? (
              <p
                className="text-sm @2xl:text-base @4xl:text-lg leading-relaxed"
                style={{ color: subheadingColor }}
              >
                {data.subheading}
              </p>
            ) : null}
          </div>

          <div className="shrink-0">{renderActions(isCardCentered)}</div>
        </div>
      </div>
    );
  }

  // Variant 2: Split
  if (data.variant === "split") {
    return (
      <div className="flex flex-col gap-7 @3xl:flex-row @3xl:items-center @3xl:justify-between text-left">
        <div className="max-w-2xl space-y-3">
          {data.eyebrow ? (
            <span
              className="inline-flex items-center px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em]"
              style={eyebrowStyle}
            >
              {data.eyebrow}
            </span>
          ) : null}

          {data.heading ? (
            <h2
              className="text-2xl @2xl:text-3xl @4xl:text-4xl font-bold tracking-tight leading-[1.16]"
              style={{
                fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                color: headingColor,
              }}
            >
              {data.heading}
            </h2>
          ) : null}

          {data.subheading ? (
            <p
              className="text-sm @2xl:text-base @4xl:text-lg leading-relaxed"
              style={{ color: subheadingColor }}
            >
              {data.subheading}
            </p>
          ) : null}
        </div>

        <div className="shrink-0">{renderActions(false)}</div>
      </div>
    );
  }

  // Variant 3: Centered (default)
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center space-y-5 text-center">
      {data.eyebrow ? (
        <span
          className="inline-flex items-center px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em]"
          style={eyebrowStyle}
        >
          {data.eyebrow}
        </span>
      ) : null}

      {data.heading ? (
        <h2
          className="text-2xl @2xl:text-4xl @4xl:text-[2.65rem] font-bold tracking-tight leading-[1.14]"
          style={{
            fontFamily: "var(--lp-font-display, var(--lp-font-body))",
            color: headingColor,
          }}
        >
          {data.heading}
        </h2>
      ) : null}

      {data.subheading ? (
        <p
          className="max-w-2xl text-sm @2xl:text-base @4xl:text-lg leading-relaxed"
          style={{ color: subheadingColor }}
        >
          {data.subheading}
        </p>
      ) : null}

      <div className="pt-2">{renderActions(true)}</div>
    </div>
  );
}
