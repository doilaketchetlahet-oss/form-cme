"use client";

import type { CSSProperties, MouseEvent } from "react";
import { ArrowRight, Check } from "lucide-react";
import { LandingIcon } from "@/lib/landing/icons";
import { getContrastRatio, sanitizeUrl } from "@/lib/landing/sanitize";
import type {
  LandingButtonStyle,
  SectionStyle,
  TicketTierItem,
  TicketsSection,
} from "@/lib/landing/types";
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

function shouldShowCurrencySuffix(priceLabel: string, currency: string): boolean {
  const c = currency.trim();
  const p = priceLabel.trim();
  if (!c || !p) return false;
  if (/[đ₫$€£]|vnd|vnđ|usd|miễn|liên hệ|free/i.test(p)) return false;
  return /\d/.test(p);
}

function getTierButtonStyle(
  buttonStyle: LandingButtonStyle,
  highlighted: boolean,
  soldOut: boolean,
  clash: boolean,
): CSSProperties {
  const borderRadius = buttonStyle === "pill" ? "9999px" : "var(--lp-radius-btn)";
  if (soldOut) {
    return {
      borderRadius,
      backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 10%, transparent)",
      color: "var(--lp-section-muted)",
      border: "1px solid var(--lp-section-border)",
      cursor: "not-allowed",
    };
  }
  if (highlighted) {
    if (buttonStyle === "outline") {
      const tone = clash ? "var(--lp-section-fg)" : "var(--lp-primary)";
      return {
        borderRadius,
        backgroundColor: "transparent",
        color: tone,
        border: `1.5px solid ${tone}`,
      };
    }
    if (buttonStyle === "soft") {
      return clash
        ? {
            borderRadius,
            backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 18%, transparent)",
            color: "var(--lp-section-fg)",
            border: "1px solid color-mix(in srgb, var(--lp-section-fg) 30%, transparent)",
          }
        : {
            borderRadius,
            backgroundColor: "color-mix(in srgb, var(--lp-primary) 16%, transparent)",
            color: "var(--lp-primary)",
            border: "1px solid color-mix(in srgb, var(--lp-primary) 30%, transparent)",
          };
    }
    return clash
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

  return {
    borderRadius,
    backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 7%, transparent)",
    color: "var(--lp-section-fg)",
    border: "1px solid var(--lp-section-border)",
  };
}

function getCardsGridClass(count: number): string {
  if (count <= 1) return "grid-cols-1 max-w-md mx-auto";
  if (count === 2) return "grid-cols-1 @2xl:grid-cols-2 max-w-4xl mx-auto";
  if (count === 4) return "grid-cols-1 @xl:grid-cols-2 @5xl:grid-cols-4";
  return "grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3";
}

export function TicketsBlock({
  section,
  ctx,
}: {
  section: TicketsSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const alignCenter = style.align === "center";
  const isStaticEditor = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const clash = isPrimaryClashing(style, ctx.config.theme.colors.primary);
  const accentColor = clash ? "var(--lp-accent)" : "var(--lp-primary)";

  const handleSelectTier = (tier: TicketTierItem) => {
    if (tier.soldOut || isStaticEditor) return;
    if (ctx.onSelectTicket) {
      ctx.onSelectTicket({
        tierId: tier.id,
        tierName: tier.name,
        priceLabel: tier.priceLabel,
        targetSurveyId: tier.actionType === "switch_form" ? tier.targetSurveyId ?? null : null,
        prefillQuestionId: tier.prefillQuestionId ?? null,
        prefillOptionValue: tier.prefillOptionValue ?? null,
      });
      return;
    }
    const target =
      document.querySelector("[data-lp-registration]") ??
      document.getElementById("dang-ky");
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const renderTierAction = (tier: TicketTierItem, fullWidth: boolean) => {
    const soldOut = Boolean(tier.soldOut);
    const btnStyle = getTierButtonStyle(
      ctx.config.theme.buttonStyle,
      tier.highlighted,
      soldOut,
      clash,
    );
    const label = soldOut ? "Đã hết suất" : tier.ctaLabel || "Chọn gói này";
    const widthClass = fullWidth ? "w-full" : "w-full @4xl:w-auto";

    if (!soldOut && tier.actionType === "external_url") {
      const safeExternal = sanitizeUrl(tier.externalUrl);
      if (safeExternal) {
        const isExt =
          safeExternal.startsWith("http://") || safeExternal.startsWith("https://");
        const handleExternalClick = (e: MouseEvent<HTMLAnchorElement>) => {
          if (isStaticEditor) {
            e.preventDefault();
          }
        };
        return (
          <a
            href={safeExternal}
            target={isExt ? "_blank" : undefined}
            rel={isExt ? "noopener noreferrer" : undefined}
            onClick={handleExternalClick}
            className={`inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 ${widthClass}`}
            style={btnStyle}
          >
            <span>{label}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </a>
        );
      }
    }

    return (
      <button
        type="button"
        disabled={soldOut}
        aria-disabled={soldOut}
        onClick={() => handleSelectTier(tier)}
        className={`inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 ${
          soldOut ? "" : "hover:-translate-y-0.5 cursor-pointer"
        } ${widthClass}`}
        style={btnStyle}
      >
        <span>{label}</span>
        {!soldOut ? <ArrowRight size={16} aria-hidden="true" /> : null}
      </button>
    );
  };

  return (
    <div className="space-y-8 @sm:space-y-10">
      {(data.eyebrow || data.heading || data.subheading) && (
        <div
          className={`space-y-3 ${
            alignCenter ? "mx-auto max-w-3xl text-center" : "max-w-3xl text-left"
          }`}
        >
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
          {data.subheading ? (
            <p
              className="text-sm @sm:text-base leading-relaxed"
              style={{ color: "var(--lp-section-muted)" }}
            >
              {data.subheading}
            </p>
          ) : null}
        </div>
      )}

      {data.tiers.length === 0 ? (
        ctx.editorMode ? (
          <div
            className="p-8 text-center text-sm"
            style={{
              borderRadius: "var(--lp-radius-lg)",
              border: "1.5px dashed var(--lp-section-border)",
              color: "var(--lp-section-muted)",
            }}
          >
            Thêm các hạng vé / gói lệ phí trong bảng chỉnh sửa bên phải.
          </div>
        ) : null
      ) : data.variant === "comparison_strip" ? (
        <div className="space-y-4">
          {data.tiers.map((tier) => {
            const isSelected = ctx.ticketIntent?.tierId === tier.id;
            const showCurrency = shouldShowCurrencySuffix(tier.priceLabel, data.currency);
            return (
              <article
                key={tier.id}
                className={`relative overflow-hidden grid grid-cols-1 gap-6 p-6 @4xl:grid-cols-12 @4xl:items-center ${
                  tier.soldOut ? "opacity-70" : ""
                }`}
                style={{
                  borderRadius: "var(--lp-radius-lg)",
                  backgroundColor: "var(--lp-section-surface)",
                  border: tier.highlighted || isSelected
                    ? `2px solid ${accentColor}`
                    : "1px solid var(--lp-section-border)",
                }}
              >
                {tier.highlighted ? (
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-1"
                    style={{ backgroundColor: accentColor }}
                  />
                ) : null}

                <div className="space-y-2 @4xl:col-span-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {tier.badge ? (
                      <span
                        className="inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider"
                        style={{
                          borderRadius: "9999px",
                          backgroundColor: tier.highlighted
                            ? "color-mix(in srgb, var(--lp-accent) 18%, transparent)"
                            : "color-mix(in srgb, var(--lp-section-fg) 9%, transparent)",
                          color: tier.highlighted
                            ? clash
                              ? "var(--lp-section-fg)"
                              : "var(--lp-accent)"
                            : "var(--lp-section-fg)",
                        }}
                      >
                        {tier.badge}
                      </span>
                    ) : null}
                    {tier.soldOut ? (
                      <span
                        className="inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider"
                        style={{
                          borderRadius: "9999px",
                          backgroundColor:
                            "color-mix(in srgb, var(--lp-section-fg) 12%, transparent)",
                          color: "var(--lp-section-muted)",
                        }}
                      >
                        Hết suất
                      </span>
                    ) : isSelected ? (
                      <span
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          borderRadius: "9999px",
                          backgroundColor:
                            "color-mix(in srgb, var(--lp-primary) 16%, transparent)",
                          color: accentColor,
                        }}
                      >
                        <Check size={12} aria-hidden="true" />
                        <span>Đang chọn</span>
                      </span>
                    ) : null}
                  </div>
                  <h3
                    className="text-lg @sm:text-xl font-bold leading-snug"
                    style={{
                      fontFamily: "var(--lp-font-display)",
                      color: "var(--lp-section-fg)",
                    }}
                  >
                    {tier.name}
                  </h3>
                  {tier.description ? (
                    <p
                      className="text-sm leading-relaxed"
                      style={{ color: "var(--lp-section-muted)" }}
                    >
                      {tier.description}
                    </p>
                  ) : null}
                </div>

                <div className="@4xl:col-span-5">
                  {tier.features.length > 0 ? (
                    <ul className="grid grid-cols-1 gap-2 @xl:grid-cols-2">
                      {tier.features.map((feat, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs @sm:text-sm leading-snug"
                          style={{ color: "var(--lp-section-fg)" }}
                        >
                          <Check
                            size={15}
                            aria-hidden="true"
                            className="mt-0.5 shrink-0"
                            style={{ color: accentColor }}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                <div className="flex flex-col gap-3 @4xl:col-span-3 @4xl:items-end @4xl:text-right">
                  <div>
                    {tier.originalPriceLabel ? (
                      <p
                        className="text-sm line-through tabular-nums"
                        style={{ color: "var(--lp-section-muted)" }}
                      >
                        {tier.originalPriceLabel}
                      </p>
                    ) : null}
                    <div className="flex items-baseline gap-1.5 @4xl:justify-end">
                      <span
                        className="text-2xl @sm:text-3xl font-bold tracking-tight tabular-nums"
                        style={{
                          fontFamily: "var(--lp-font-display)",
                          color: "var(--lp-section-fg)",
                        }}
                      >
                        {tier.priceLabel}
                      </span>
                      {showCurrency ? (
                        <span
                          className="text-xs font-semibold uppercase"
                          style={{ color: "var(--lp-section-muted)" }}
                        >
                          {data.currency}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {renderTierAction(tier, false)}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* Variant: Cards (Default Pricing Grid) */
        <div className={`grid gap-5 @sm:gap-6 ${getCardsGridClass(data.tiers.length)}`}>
          {data.tiers.map((tier) => {
            const isSelected = ctx.ticketIntent?.tierId === tier.id;
            const showCurrency = shouldShowCurrencySuffix(tier.priceLabel, data.currency);
            return (
              <article
                key={tier.id}
                className={`relative flex flex-col justify-between overflow-hidden p-6 @sm:p-7 text-left transition-transform duration-200 ${
                  tier.soldOut ? "opacity-70" : "hover:-translate-y-0.5"
                }`}
                style={{
                  borderRadius: "var(--lp-radius-lg)",
                  backgroundColor: "var(--lp-section-surface)",
                  border: tier.highlighted || isSelected
                    ? `2px solid ${accentColor}`
                    : "1px solid var(--lp-section-border)",
                  boxShadow: tier.highlighted
                    ? "0 18px 40px -24px rgba(15, 23, 42, 0.35)"
                    : undefined,
                }}
              >
                {tier.highlighted ? (
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-1"
                    style={{ backgroundColor: accentColor }}
                  />
                ) : null}

                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {tier.badge ? (
                      <span
                        className="inline-flex items-center px-3 py-1 text-[11px] font-semibold uppercase tracking-wider"
                        style={{
                          borderRadius: "9999px",
                          backgroundColor: tier.highlighted
                            ? "color-mix(in srgb, var(--lp-accent) 18%, transparent)"
                            : "color-mix(in srgb, var(--lp-section-fg) 9%, transparent)",
                          color: tier.highlighted
                            ? clash
                              ? "var(--lp-section-fg)"
                              : "var(--lp-accent)"
                            : "var(--lp-section-fg)",
                        }}
                      >
                        {tier.badge}
                      </span>
                    ) : (
                      <span />
                    )}

                    {tier.soldOut ? (
                      <span
                        className="inline-flex items-center px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider"
                        style={{
                          borderRadius: "9999px",
                          backgroundColor:
                            "color-mix(in srgb, var(--lp-section-fg) 12%, transparent)",
                          color: "var(--lp-section-muted)",
                        }}
                      >
                        Hết suất
                      </span>
                    ) : isSelected ? (
                      <span
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold"
                        style={{
                          borderRadius: "9999px",
                          backgroundColor:
                            "color-mix(in srgb, var(--lp-primary) 16%, transparent)",
                          color: accentColor,
                        }}
                      >
                        <Check size={12} aria-hidden="true" />
                        <span>Đang chọn</span>
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <h3
                      className="text-lg @sm:text-xl font-bold leading-snug"
                      style={{
                        fontFamily: "var(--lp-font-display)",
                        color: "var(--lp-section-fg)",
                      }}
                    >
                      {tier.name}
                    </h3>
                    {tier.description ? (
                      <p
                        className="text-sm leading-relaxed"
                        style={{ color: "var(--lp-section-muted)" }}
                      >
                        {tier.description}
                      </p>
                    ) : null}
                  </div>

                  <div
                    className="py-4"
                    style={{
                      borderTop: "1px solid var(--lp-section-border)",
                      borderBottom: "1px solid var(--lp-section-border)",
                    }}
                  >
                    {tier.originalPriceLabel ? (
                      <p
                        className="text-sm line-through tabular-nums"
                        style={{ color: "var(--lp-section-muted)" }}
                      >
                        {tier.originalPriceLabel}
                      </p>
                    ) : null}
                    <div className="mt-0.5 flex items-baseline gap-1.5">
                      <span
                        className="text-3xl @sm:text-4xl font-bold tracking-tight tabular-nums"
                        style={{
                          fontFamily: "var(--lp-font-display)",
                          color: "var(--lp-section-fg)",
                        }}
                      >
                        {tier.priceLabel}
                      </span>
                      {showCurrency ? (
                        <span
                          className="text-xs font-semibold uppercase"
                          style={{ color: "var(--lp-section-muted)" }}
                        >
                          {data.currency}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {tier.features.length > 0 ? (
                    <ul className="space-y-2.5">
                      {tier.features.map((feat, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-sm leading-snug"
                          style={{ color: "var(--lp-section-fg)" }}
                        >
                          <Check
                            size={16}
                            aria-hidden="true"
                            className="mt-0.5 shrink-0"
                            style={{ color: accentColor }}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                <div className="mt-7 pt-2">{renderTierAction(tier, true)}</div>
              </article>
            );
          })}
        </div>
      )}

      {data.footnote ? (
        <div
          className={`flex items-start gap-2.5 text-xs @sm:text-sm ${
            alignCenter ? "mx-auto max-w-2xl justify-center text-center" : "max-w-3xl"
          }`}
          style={{ color: "var(--lp-section-muted)" }}
        >
          <LandingIcon name="shield-check" size={16} className="mt-0.5 shrink-0" />
          <p className="leading-relaxed">{data.footnote}</p>
        </div>
      ) : null}
    </div>
  );
}
