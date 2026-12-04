"use client";

import { useState, type CSSProperties } from "react";
import { Building2, ExternalLink } from "lucide-react";
import {
  sanitizeAssetUrl,
  sanitizeUrl,
  type SponsorLogoItem,
  type SponsorsSection,
  type SponsorTier,
} from "@/lib/landing";
import type { LandingRenderContext } from "../renderer/context";

function getMonogram(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return "ĐP";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
}

const TIER_SIZE_CONFIG: Record<
  SponsorTier["size"],
  { cardClass: string; imgHeightClass: string; monogramSize: string; nameClass: string }
> = {
  lg: {
    cardClass: "min-h-[112px] @2xl:min-h-[126px] w-full @xl:w-[236px] @3xl:w-[268px] px-6 py-5",
    imgHeightClass: "max-h-14 @2xl:max-h-16",
    monogramSize: "h-11 w-11 text-sm",
    nameClass: "text-sm font-semibold",
  },
  md: {
    cardClass: "min-h-[92px] @2xl:min-h-[104px] w-full @xl:w-[196px] @3xl:w-[216px] px-5 py-4",
    imgHeightClass: "max-h-11 @2xl:max-h-12",
    monogramSize: "h-9 w-9 text-xs",
    nameClass: "text-xs @2xl:text-sm font-semibold",
  },
  sm: {
    cardClass: "min-h-[76px] @2xl:min-h-[84px] w-[calc(50%-0.5rem)] @xl:w-[164px] @3xl:w-[178px] px-4 py-3",
    imgHeightClass: "max-h-8 @2xl:max-h-9",
    monogramSize: "h-8 w-8 text-xs",
    nameClass: "text-xs font-medium",
  },
};

function SponsorLogoTile({
  item,
  size,
  grayscale,
  isEditing,
  isSectionPrimary,
  uniformWidth = false,
  tierLabel,
}: {
  item: SponsorLogoItem;
  size: SponsorTier["size"];
  grayscale: boolean;
  isEditing: boolean;
  isSectionPrimary: boolean;
  uniformWidth?: boolean;
  tierLabel?: string;
}) {
  const safeLogo = sanitizeAssetUrl(item.logoUrl);
  const safeWebsite = sanitizeUrl(item.websiteUrl);
  const [imgError, setImgError] = useState(false);
  const showImage = Boolean(safeLogo) && !imgError;
  const sizing = TIER_SIZE_CONFIG[size] ?? TIER_SIZE_CONFIG.md;

  const tileStyle: CSSProperties = {
    backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
    border: "1px solid var(--lp-section-border, var(--lp-border, #dce7f0))",
    borderRadius: "var(--lp-radius-md, 12px)",
    color: "var(--lp-section-fg, var(--lp-text, #0f172a))",
    textDecoration: "none",
  };

  const monogramStyle: CSSProperties = {
    backgroundColor: isSectionPrimary
      ? "color-mix(in srgb, var(--lp-section-fg, #ffffff) 14%, transparent)"
      : "color-mix(in srgb, var(--lp-primary, #0f4c5c) 12%, transparent)",
    color: isSectionPrimary
      ? "var(--lp-section-fg, #ffffff)"
      : "var(--lp-primary, #0f4c5c)",
    borderRadius: "var(--lp-radius-sm, 8px)",
    fontFamily: "var(--lp-font-display, var(--lp-font-body))",
  };

  const content = (
    <>
      {showImage && safeLogo ? (
        <div className="flex w-full items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={safeLogo}
            alt={item.name}
            loading="lazy"
            onError={() => setImgError(true)}
            className={`w-auto max-w-full object-contain transition-all duration-300 ${sizing.imgHeightClass} ${
              grayscale
                ? "grayscale opacity-75 group-hover:grayscale-0 group-hover:opacity-100 group-focus-visible:grayscale-0 group-focus-visible:opacity-100"
                : "opacity-95 group-hover:opacity-100"
            }`}
          />
        </div>
      ) : (
        <div className="flex w-full items-center justify-center gap-3 text-left">
          <div
            className={`flex shrink-0 items-center justify-center font-bold tracking-wide ${sizing.monogramSize}`}
            style={monogramStyle}
            aria-hidden
          >
            {getMonogram(item.name)}
          </div>
          <div className="min-w-0">
            <div
              className={`line-clamp-2 leading-snug ${sizing.nameClass}`}
              style={{ color: "var(--lp-section-fg, var(--lp-text, #0f172a))" }}
            >
              {item.name}
            </div>
            {tierLabel ? (
              <div
                className="mt-0.5 truncate text-[11px]"
                style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
              >
                {tierLabel}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {safeWebsite ? (
        <span
          className="pointer-events-none absolute top-2 right-2 opacity-0 transition-opacity duration-200 group-hover:opacity-70"
          style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
          aria-hidden
        >
          <ExternalLink size={12} />
        </span>
      ) : null}
    </>
  );

  const sharedClasses = `group relative flex items-center justify-center transition-all duration-200 ${
    uniformWidth ? "min-h-[96px] w-full px-5 py-4" : sizing.cardClass
  } ${safeWebsite ? "hover:-translate-y-0.5" : ""}`;

  if (safeWebsite) {
    const isExternal =
      safeWebsite.startsWith("http://") || safeWebsite.startsWith("https://");
    return (
      <a
        href={safeWebsite}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
        aria-label={`Truy cập trang web ${item.name}`}
        title={item.name}
        onClick={(e) => {
          if (isEditing) e.preventDefault();
        }}
        className={sharedClasses}
        style={tileStyle}
      >
        {content}
      </a>
    );
  }

  return (
    <div title={item.name} className={sharedClasses} style={tileStyle}>
      {content}
    </div>
  );
}

export function SponsorsBlock({
  section,
  ctx,
}: {
  section: SponsorsSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const isEditing = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const isCentered = style.align === "center";
  const isSectionPrimary = style.backgroundType === "primary";

  const flattenedItems = data.tiers.flatMap((tier) =>
    tier.items.map((item) => ({
      item,
      tierName: tier.tierName,
      size: tier.size,
    })),
  );
  const totalLogos = flattenedItems.length;

  const marqueeItems =
    totalLogos > 0
      ? totalLogos < 6
        ? Array.from({ length: Math.ceil(6 / totalLogos) }).flatMap((_, copyIdx) =>
            flattenedItems.map((entry) => ({
              ...entry,
              uniqueKey: `${entry.item.id}-c${copyIdx}`,
            })),
          )
        : flattenedItems.map((entry) => ({
            ...entry,
            uniqueKey: entry.item.id,
          }))
      : [];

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
      {totalLogos === 0 ? (
        <div className="space-y-5">
          {ctx.editorMode ? (
            <div className="space-y-5">
              {(data.tiers.length > 0 ? data.tiers : [{ id: "empty", tierName: "Nhà tài trợ", size: "md" as const, items: [] }]).map(
                (tier) => (
                  <div key={tier.id} className="space-y-3">
                    <div className="flex items-center justify-center gap-3">
                      <span
                        className="h-px flex-1 max-w-20"
                        style={{ backgroundColor: "var(--lp-section-border, var(--lp-border, #dce7f0))" }}
                      />
                      <span
                        className="text-xs font-semibold uppercase tracking-[0.12em]"
                        style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                      >
                        {tier.tierName}
                      </span>
                      <span
                        className="h-px flex-1 max-w-20"
                        style={{ backgroundColor: "var(--lp-section-border, var(--lp-border, #dce7f0))" }}
                      />
                    </div>
                    <div className="grid grid-cols-2 @2xl:grid-cols-3 gap-3 max-w-3xl mx-auto">
                      {[1, 2, 3].map((slot) => (
                        <div
                          key={slot}
                          className="flex min-h-[78px] items-center justify-center gap-2 px-4 py-3 text-xs"
                          style={{
                            borderRadius: "var(--lp-radius-md, 12px)",
                            border: "1px dashed var(--lp-section-border, var(--lp-border, #dce7f0))",
                            backgroundColor: "var(--lp-section-surface, var(--lp-surface, #ffffff))",
                            color: "var(--lp-section-muted, var(--lp-muted, #475569))",
                          }}
                        >
                          <Building2 size={15} aria-hidden />
                          <span>Logo đối tác #{slot}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ),
              )}
              <p
                className="text-center text-xs"
                style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
              >
                Thêm logo nhà tài trợ & đường dẫn website ở bảng Nội dung bên phải.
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
              Thông tin các đơn vị đồng hành và nhà tài trợ đang được cập nhật.
            </div>
          )}
        </div>
      ) : null}

      {/* Variant 1: Tiered */}
      {totalLogos > 0 && data.variant === "tiered" ? (
        <div className="space-y-9">
          {data.tiers
            .filter((tier) => tier.items.length > 0 || ctx.editorMode)
            .map((tier) => (
              <div key={tier.id} className="space-y-4">
                {tier.tierName ? (
                  <div
                    className={`flex items-center gap-3 ${
                      isCentered ? "justify-center" : "justify-start"
                    }`}
                  >
                    {isCentered ? (
                      <span
                        className="h-px flex-1 max-w-16 @2xl:max-w-28"
                        style={{
                          backgroundColor: "var(--lp-section-border, var(--lp-border, #dce7f0))",
                        }}
                        aria-hidden
                      />
                    ) : null}
                    <h3
                      className="text-xs @2xl:text-sm font-bold uppercase tracking-[0.14em]"
                      style={{ color: "var(--lp-section-muted, var(--lp-muted, #475569))" }}
                    >
                      {tier.tierName}
                    </h3>
                    <span
                      className={`h-px flex-1 ${
                        isCentered ? "max-w-16 @2xl:max-w-28" : ""
                      }`}
                      style={{
                        backgroundColor: "var(--lp-section-border, var(--lp-border, #dce7f0))",
                      }}
                      aria-hidden
                    />
                  </div>
                ) : null}

                {tier.items.length > 0 ? (
                  <div
                    className={`flex flex-wrap gap-3.5 @2xl:gap-4 ${
                      isCentered ? "justify-center" : "justify-start"
                    }`}
                  >
                    {tier.items.map((item) => (
                      <SponsorLogoTile
                        key={`${item.id}-${item.logoUrl}`}
                        item={item}
                        size={tier.size}
                        grayscale={data.grayscale}
                        isEditing={isEditing}
                        isSectionPrimary={isSectionPrimary}
                      />
                    ))}
                  </div>
                ) : (
                  <div
                    className="mx-auto max-w-md px-4 py-4 text-center text-xs"
                    style={{
                      borderRadius: "var(--lp-radius-md, 12px)",
                      border: "1px dashed var(--lp-section-border, var(--lp-border, #dce7f0))",
                      color: "var(--lp-section-muted, var(--lp-muted, #475569))",
                    }}
                  >
                    Chưa có logo trong hạng “{tier.tierName}”
                  </div>
                )}
              </div>
            ))}
        </div>
      ) : null}

      {/* Variant 2: Unified Grid */}
      {totalLogos > 0 && data.variant === "unified_grid" ? (
        <div className="grid grid-cols-2 gap-3.5 @2xl:grid-cols-3 @4xl:grid-cols-4 @5xl:grid-cols-5 @3xl:gap-4">
          {flattenedItems.map(({ item, tierName }) => (
            <SponsorLogoTile
              key={`${item.id}-${item.logoUrl}`}
              item={item}
              size="md"
              grayscale={data.grayscale}
              isEditing={isEditing}
              isSectionPrimary={isSectionPrimary}
              uniformWidth
              tierLabel={tierName}
            />
          ))}
        </div>
      ) : null}

      {/* Variant 3: Marquee */}
      {totalLogos > 0 && data.variant === "marquee" ? (
        <div
          className="relative overflow-hidden py-2"
          style={{
            maskImage:
              "linear-gradient(to right, transparent 0%, #000 7%, #000 93%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to right, transparent 0%, #000 7%, #000 93%, transparent 100%)",
          }}
        >
          <style>{`
            @keyframes lp-sponsor-marquee {
              0% { transform: translateX(0); }
              100% { transform: translateX(-50%); }
            }
            .lp-marquee-track {
              display: flex;
              width: max-content;
              animation: lp-sponsor-marquee 32s linear infinite;
            }
            .lp-marquee-track:hover,
            .lp-marquee-track:focus-within {
              animation-play-state: paused;
            }
            @media (prefers-reduced-motion: reduce) {
              .lp-marquee-track {
                animation: none !important;
                flex-wrap: wrap;
                width: 100%;
                justify-content: center;
                gap: 12px;
              }
              .lp-marquee-clone {
                display: none !important;
              }
            }
          `}</style>

          <div className="lp-marquee-track">
            <div className="flex shrink-0 items-stretch gap-4 pr-4">
              {marqueeItems.map(({ item, uniqueKey }) => (
                <div key={`a-${uniqueKey}`} className="w-[188px] @2xl:w-[220px] shrink-0">
                  <SponsorLogoTile
                    key={`${item.id}-${item.logoUrl}`}
                    item={item}
                    size="md"
                    grayscale={data.grayscale}
                    isEditing={isEditing}
                    isSectionPrimary={isSectionPrimary}
                    uniformWidth
                  />
                </div>
              ))}
            </div>
            <div
              className="lp-marquee-clone flex shrink-0 items-stretch gap-4 pr-4"
              aria-hidden="true"
            >
              {marqueeItems.map(({ item, uniqueKey }) => (
                <div key={`b-${uniqueKey}`} className="w-[188px] @2xl:w-[220px] shrink-0">
                  <SponsorLogoTile
                    key={`${item.id}-${item.logoUrl}`}
                    item={item}
                    size="md"
                    grayscale={data.grayscale}
                    isEditing={isEditing}
                    isSectionPrimary={isSectionPrimary}
                    uniformWidth
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
