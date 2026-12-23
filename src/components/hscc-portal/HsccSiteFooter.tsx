"use client";

import type { HsccEditableElementId, HsccSiteConfig } from "@/lib/hscc";
import { SiteLegalFooter } from "@/components/legal/SiteLegalFooter";
import { buildEditableProps } from "./edit-utils";

export interface HsccSiteFooterProps {
  config: HsccSiteConfig;
  eventName: string;
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

export function HsccSiteFooter({
  config,
  eventName,
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccSiteFooterProps) {
  const editOpts = { editMode, activeElement, onSelectElement };

  return (
    <footer
      {...buildEditableProps("footer-section", editOpts)}
      className="relative z-0 border-t text-white"
      style={{
        backgroundColor: "var(--hscc-primary)",
        borderColor: "var(--hscc-card-border)",
      }}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-7 text-sm font-semibold @2xl:flex-row @2xl:items-start @2xl:justify-between @2xl:gap-8 @2xl:px-6 @5xl:px-8">
        <div className="min-w-0">
          <p className="font-bold text-white">{config.footer.orgTitle || eventName}</p>
          {config.footer.contactLine ? (
            <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-white/85">
              {config.footer.contactLine}
            </p>
          ) : null}
        </div>
        <div className="min-w-0 @2xl:shrink-0 @2xl:text-right">
          {config.footer.metaLine ? (
            <p className="whitespace-pre-line text-xs font-bold leading-relaxed @2xl:text-[13px]" style={{ color: "var(--hscc-selection)" }}>
              {config.footer.metaLine}
            </p>
          ) : null}
          {config.footer.copyright ? (
            <p className="mt-1 text-xs text-white/75">{config.footer.copyright}</p>
          ) : null}
        </div>
      </div>

      <SiteLegalFooter variant="embedded-hscc" disableNavigation={editMode} />
    </footer>
  );
}
