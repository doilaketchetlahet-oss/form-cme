"use client";

import type { HsccEditableElementId, HsccSiteConfig } from "@/lib/hscc";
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
      className="border-t text-white"
      style={{
        backgroundColor: "var(--hscc-primary)",
        borderColor: "var(--hscc-card-border)",
      }}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-7 text-sm font-semibold sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div>
          <p className="font-bold text-white">{config.footer.orgTitle || eventName}</p>
          {config.footer.contactLine ? (
            <p className="mt-1 text-xs text-white/85">{config.footer.contactLine}</p>
          ) : null}
        </div>
        <div className="sm:text-right">
          {config.footer.metaLine ? (
            <p style={{ color: "var(--hscc-selection)" }}>{config.footer.metaLine}</p>
          ) : null}
          {config.footer.copyright ? (
            <p className="mt-1 text-xs text-white/75">{config.footer.copyright}</p>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
