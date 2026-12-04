"use client";

import { LandingIcon } from "@/lib/landing/icons";
import { getContrastRatio } from "@/lib/landing/sanitize";
import type { HighlightsSection, SectionStyle } from "@/lib/landing/types";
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

function getFeatureGridClass(columns: 2 | 3 | 4): string {
  switch (columns) {
    case 2:
      return "grid-cols-1 @xl:grid-cols-2";
    case 4:
      return "grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-4";
    case 3:
    default:
      return "grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3";
  }
}

function getStatGridClass(count: number): string {
  if (count <= 1) return "grid-cols-1 max-w-sm";
  if (count === 2) return "grid-cols-2";
  if (count === 3) return "grid-cols-1 @xl:grid-cols-3";
  return "grid-cols-2 @2xl:grid-cols-4";
}

export function HighlightsBlock({
  section,
  ctx,
}: {
  section: HighlightsSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const alignCenter = style.align === "center";
  const clash = isPrimaryClashing(style, ctx.config.theme.colors.primary);
  const accentColor = clash ? "var(--lp-accent)" : "var(--lp-primary)";

  const showStats =
    (data.variant === "stats_only" || data.variant === "stats_and_cards") &&
    data.stats.length > 0;
  const showCards =
    (data.variant === "cards_only" || data.variant === "stats_and_cards") &&
    data.features.length > 0;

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

      {showStats ? (
        <div
          className={`grid gap-3 @sm:gap-4 ${getStatGridClass(data.stats.length)} ${
            alignCenter && data.stats.length <= 1 ? "mx-auto" : ""
          }`}
        >
          {data.stats.map((stat) => (
            <div
              key={stat.id}
              className={`relative overflow-hidden px-5 py-6 @sm:px-6 @sm:py-7 ${
                alignCenter ? "text-center" : "text-left"
              }`}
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
                  backgroundColor:
                    "color-mix(in srgb, var(--lp-accent) 70%, transparent)",
                }}
              />
              <div
                className={`flex items-baseline gap-1 text-3xl @sm:text-4xl font-bold tracking-tight tabular-nums leading-none ${
                  alignCenter ? "justify-center" : "justify-start"
                }`}
                style={{
                  fontFamily: "var(--lp-font-display)",
                  color: "var(--lp-section-fg)",
                }}
              >
                <span>{stat.value}</span>
                {stat.suffix ? (
                  <span
                    className="text-lg @sm:text-xl font-semibold"
                    style={{ color: accentColor }}
                  >
                    {stat.suffix}
                  </span>
                ) : null}
              </div>
              <p
                className="mt-2.5 text-xs @sm:text-sm font-medium leading-snug"
                style={{ color: "var(--lp-section-muted)" }}
              >
                {stat.label}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      {showCards ? (
        <div className={`grid gap-4 @sm:gap-5 ${getFeatureGridClass(data.columns)}`}>
          {data.features.map((feat) => (
            <article
              key={feat.id}
              className="group flex flex-col p-6 transition-transform duration-200 hover:-translate-y-0.5"
              style={{
                borderRadius: "var(--lp-radius-lg)",
                backgroundColor: "var(--lp-section-surface)",
                border: "1px solid var(--lp-section-border)",
              }}
            >
              <div
                className="mb-4 flex h-11 w-11 items-center justify-center"
                style={{
                  borderRadius: "var(--lp-radius-md)",
                  backgroundColor: clash
                    ? "color-mix(in srgb, var(--lp-section-fg) 12%, transparent)"
                    : "color-mix(in srgb, var(--lp-primary) 12%, transparent)",
                  color: clash ? "var(--lp-section-fg)" : "var(--lp-primary)",
                }}
              >
                <LandingIcon name={feat.icon} size={22} />
              </div>

              <h3
                className="text-base @sm:text-lg font-bold tracking-tight leading-snug"
                style={{
                  fontFamily: "var(--lp-font-display)",
                  color: "var(--lp-section-fg)",
                }}
              >
                {feat.title}
              </h3>

              {feat.description ? (
                <p
                  className="mt-2.5 text-sm leading-relaxed"
                  style={{ color: "var(--lp-section-muted)" }}
                >
                  {feat.description}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}

      {!showStats && !showCards && ctx.editorMode ? (
        <div
          className="p-8 text-center text-sm"
          style={{
            borderRadius: "var(--lp-radius-md)",
            border: "1.5px dashed var(--lp-section-border)",
            color: "var(--lp-section-muted)",
          }}
        >
          Thêm số liệu hoặc thẻ điểm nhấn trong bảng chỉnh sửa bên phải.
        </div>
      ) : null}
    </div>
  );
}
