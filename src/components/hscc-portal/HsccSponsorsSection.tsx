"use client";

import { ExternalLink } from "lucide-react";
import {
  sanitizeHsccImageUrl,
  sanitizeHsccUrl,
  type HsccEditableElementId,
  type HsccSiteConfig,
} from "@/lib/hscc";
import { buildEditableProps } from "./edit-utils";

export interface HsccSponsorsSectionProps {
  config: HsccSiteConfig;
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

export function HsccSponsorsSection({
  config,
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccSponsorsSectionProps) {
  if (!config.sections.showSponsors) {
    return null;
  }

  const bannerUrl = sanitizeHsccImageUrl(config.sponsors.bannerImageUrl, "");
  const items = config.sponsors.items ?? [];
  const hasContent = Boolean(bannerUrl) || items.length > 0;

  if (!hasContent && !editMode) {
    return null;
  }

  const editOpts = { editMode, activeElement, onSelectElement };

  return (
    <section
      id="sponsors"
      {...buildEditableProps("sponsors-section", editOpts)}
      className="scroll-mt-24 border-t bg-white"
      style={{ borderColor: "var(--hscc-row-border)" }}
    >
      {config.sponsors.heading && (items.length > 0 || !bannerUrl) ? (
        <div className="mx-auto max-w-6xl px-4 pt-8 text-center @2xl:px-6 @2xl:pt-10 @5xl:px-8">
          <h2
            className="hscc-title text-xl uppercase leading-tight @2xl:text-3xl"
            style={{ color: "var(--hscc-primary-dark)" }}
          >
            {config.sponsors.heading}
          </h2>
        </div>
      ) : null}

      {bannerUrl ? (
        <div data-hscc-reveal="" className="mx-auto max-w-7xl">
          <img
            className="block h-auto w-full"
            src={bannerUrl}
            alt={config.sponsors.heading || "Danh sách các công ty tài trợ hội nghị"}
            loading="lazy"
            decoding="async"
          />
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className="mx-auto max-w-6xl px-4 py-8 @2xl:px-6 @2xl:py-10 @5xl:px-8">
          <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @2xl:gap-4 @3xl:grid-cols-4">
            {items.map((item) => {
              const logoUrl = sanitizeHsccImageUrl(item.logoUrl, "");
              const websiteUrl = sanitizeHsccUrl(item.websiteUrl);
              const isExternal = Boolean(websiteUrl && /^https?:\/\//i.test(websiteUrl));

              const inner = (
                <div
                  className="flex h-full flex-col items-center justify-center rounded-2xl border bg-white p-4 text-center shadow-sm transition hover:shadow-md"
                  style={{ borderColor: "var(--hscc-row-border)" }}
                >
                  {item.tier ? (
                    <span
                      className="mb-2 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide"
                      style={{
                        backgroundColor: "var(--hscc-soft-surface)",
                        color: "var(--hscc-primary)",
                      }}
                    >
                      {item.tier}
                    </span>
                  ) : null}
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={item.name}
                      loading="lazy"
                      decoding="async"
                      className="max-h-16 w-auto max-w-full object-contain"
                    />
                  ) : null}
                  <p
                    className="mt-2.5 inline-flex items-center gap-1 text-xs font-bold leading-snug"
                    style={{ color: "var(--hscc-ink)" }}
                  >
                    <span>{item.name}</span>
                    {websiteUrl && !editMode ? (
                      <ExternalLink className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
                    ) : null}
                  </p>
                </div>
              );

              if (websiteUrl && !editMode) {
                return (
                  <a
                    key={item.id}
                    href={websiteUrl}
                    target={isExternal ? "_blank" : undefined}
                    rel={isExternal ? "noopener noreferrer" : undefined}
                    className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] rounded-2xl"
                  >
                    {inner}
                  </a>
                );
              }

              return <div key={item.id}>{inner}</div>;
            })}
          </div>
        </div>
      ) : null}

      {!hasContent && editMode ? (
        <div className="mx-auto max-w-4xl px-4 py-10 text-center">
          <p
            className="rounded-2xl border border-dashed p-6 text-sm font-semibold"
            style={{
              borderColor: "var(--hscc-card-border)",
              color: "var(--hscc-muted)",
            }}
          >
            Nhấp vào đây để tải lên ảnh banner nhà tài trợ hoặc thêm danh sách logo đơn vị đồng hành.
          </p>
        </div>
      ) : null}
    </section>
  );
}
