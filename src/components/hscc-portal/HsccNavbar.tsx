"use client";

import { BookOpen, Menu, Stethoscope, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { TMH2027_EVENT_ID } from "@/lib/hscc/program";
import { sanitizeHsccImageUrl, sanitizeHsccUrl, type HsccEditableElementId, type HsccSiteConfig } from "@/lib/hscc";
import {
  buildEditableProps,
  normalizeBasePath,
  resolveRegistrationLink,
} from "./edit-utils";
import { HsccPostTestButton } from "./HsccPostTestButton";
import { HsccWatchOnlineButton } from "./HsccWatchOnlineButton";

export interface HsccNavbarProps {
  eventId: string;
  config: HsccSiteConfig;
  basePath: string;
  hasPrimarySurvey?: boolean;
  onSubpage?: boolean;
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

export function HsccNavbar({
  eventId,
  config,
  basePath,
  hasPrimarySurvey = false,
  onSubpage = false,
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccNavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const alignActionsRight = eventId === TMH2027_EVENT_ID;

  const homeHref = normalizeBasePath(basePath) || "/";
  const scheduleHref = onSubpage ? `${homeHref}#schedule` : "#schedule";
  const speakersHref = onSubpage ? `${homeHref}#speakers` : "#speakers";

  const leftLogoUrl = sanitizeHsccImageUrl(config.navbar.leftLogoUrl, "");
  const rightLogoUrl = alignActionsRight ? "" : sanitizeHsccImageUrl(config.navbar.rightLogoUrl, "");
  const watchOnlineLabel = alignActionsRight ? "Trực tuyến" : undefined;
  const proceedingsHref = sanitizeHsccUrl(config.navbar.proceedingsUrl);
  const isProceedingsExternal = Boolean(proceedingsHref && /^https?:\/\//i.test(proceedingsHref));

  const reg = resolveRegistrationLink(config, basePath, hasPrimarySurvey);
  const hasWatchOnline = Boolean(config.watchOnline?.enabled);
  const showRightBrand = Boolean(rightLogoUrl) || editMode;
  const editOpts = { editMode, activeElement, onSelectElement };

  const handleNavClick = (event: React.MouseEvent, elementId: HsccEditableElementId) => {
    if (editMode) {
      event.preventDefault();
      event.stopPropagation();
      onSelectElement?.(elementId);
      return;
    }
    setMobileMenuOpen(false);
  };

  return (
    <header
      className="sticky top-0 z-30 border-b shadow-sm backdrop-blur"
      style={{
        backgroundColor: "color-mix(in srgb, var(--hscc-navbar-bg) 95%, transparent)",
        borderColor: "var(--hscc-navbar-border)",
      }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 @2xl:gap-3 @2xl:px-6 @5xl:px-8">
        {/* Left: Organization Logo + 2-line Org Name */}
        <div className="flex min-w-0 shrink-0 items-center gap-2 @4xl:flex-1 @4xl:gap-3">
          <div
            {...buildEditableProps("navbar-logos", editOpts)}
            className="shrink-0"
          >
            {leftLogoUrl ? (
              <Link
                href={homeHref}
                onClick={(e) => handleNavClick(e, "navbar-logos")}
                aria-label="Trang chủ hội nghị"
                className="block"
              >
                <img
                  className="h-9 w-9 shrink-0 rounded-lg object-contain @2xl:h-11 @2xl:w-11 @5xl:h-14 @5xl:w-14"
                  src={leftLogoUrl}
                  alt={config.navbar.orgNameLine1 || "Logo đơn vị tổ chức"}
                />
              </Link>
            ) : (
              <Link
                href={homeHref}
                onClick={(e) => handleNavClick(e, "navbar-logos")}
                aria-label="Trang chủ hội nghị"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/85 shadow-sm @2xl:h-11 @2xl:w-11 @5xl:h-12 @5xl:w-12"
                style={{ color: "var(--hscc-primary)" }}
              >
                <Stethoscope className="h-5 w-5 @5xl:h-6 @5xl:w-6" aria-hidden="true" />
              </Link>
            )}
          </div>

          <Link
            href={homeHref}
            {...buildEditableProps("navbar-org", editOpts)}
            className="hidden min-w-0 @4xl:block"
            style={{ color: "var(--hscc-blue)" }}
          >
            <span className={`block text-xs font-black uppercase leading-snug ${alignActionsRight ? "break-words" : "truncate"}`}>
              {config.navbar.orgNameLine1 || "Ban Tổ chức Hội nghị"}
            </span>
            {config.navbar.orgNameLine2 ? (
              <span className={`block text-[11px] font-extrabold uppercase leading-snug opacity-90 ${alignActionsRight ? "break-words" : "truncate"}`}>
                {config.navbar.orgNameLine2}
              </span>
            ) : null}
          </Link>
        </div>

        {/* Primary navigation */}
        <nav
          className={`min-w-0 items-center gap-1.5 text-[11px] font-black uppercase @2xl:shrink-0 @2xl:flex-nowrap @2xl:gap-2 @5xl:text-xs ${alignActionsRight ? "ml-auto hidden justify-end @2xl:flex" : "flex justify-center"}`}
          style={{ color: "var(--hscc-primary-dark)" }}
          aria-label="Điều hướng chính"
        >
          <div
            {...buildEditableProps("navbar-links", editOpts)}
            className="flex items-center gap-1.5 @2xl:gap-2"
          >
            <a
              className={`${
                hasWatchOnline ? "hidden @xl:inline-flex" : "inline-flex"
              } whitespace-nowrap rounded-full bg-white/75 px-2.5 py-1.5 transition hover:bg-white focus:outline-none focus-visible:ring-2 @2xl:px-3.5 @2xl:py-2 @5xl:px-4`}
              style={{ color: "var(--hscc-primary-dark)" }}
              href={scheduleHref}
              onClick={(e) => handleNavClick(e, "navbar-links")}
            >
              {config.navbar.programLabel || "Chương trình"}
            </a>

            {proceedingsHref ? (
              isProceedingsExternal ? (
                <a
                  className="hidden items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-white transition hover:opacity-90 focus:outline-none focus-visible:ring-2 @2xl:inline-flex @2xl:px-3.5 @2xl:py-2 @5xl:px-4"
                  style={{ backgroundColor: "var(--hscc-primary-dark)" }}
                  href={proceedingsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${config.navbar.proceedingsLabel || "Kỷ yếu"} (mở trong tab mới)`}
                  onClick={(e) => handleNavClick(e, "navbar-links")}
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {config.navbar.proceedingsLabel || "Kỷ yếu"}
                </a>
              ) : (
                <Link
                  className="hidden items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-white transition hover:opacity-90 focus:outline-none focus-visible:ring-2 @2xl:inline-flex @2xl:px-3.5 @2xl:py-2 @5xl:px-4"
                  style={{ backgroundColor: "var(--hscc-primary-dark)" }}
                  href={proceedingsHref}
                  onClick={(e) => handleNavClick(e, "navbar-links")}
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {config.navbar.proceedingsLabel || "Kỷ yếu"}
                </Link>
              )
            ) : editMode ? (
              <span
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-white/80 px-2.5 py-1.5 text-white/90 @2xl:inline-flex @2xl:px-3.5 @2xl:py-2"
                style={{ backgroundColor: "color-mix(in srgb, var(--hscc-primary-dark) 70%, transparent)" }}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {config.navbar.proceedingsLabel || "Kỷ yếu"}
              </span>
            ) : null}
          </div>

          <div {...buildEditableProps("navbar-cta", editOpts)}>
            {reg.href ? (
              reg.isExternal ? (
                <a
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-white shadow-sm transition hover:brightness-95 focus:outline-none focus-visible:ring-2 @2xl:px-3.5 @2xl:py-2 @5xl:px-4"
                  style={{ backgroundColor: "var(--hscc-cta)" }}
                  href={reg.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${config.navbar.registerLabel || "Đăng ký"} (mở trong tab mới)`}
                  onClick={(e) => handleNavClick(e, "navbar-cta")}
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {config.navbar.registerLabel || "Đăng ký"}
                </a>
              ) : reg.href.startsWith("#") ? (
                <a
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-white shadow-sm transition hover:brightness-95 focus:outline-none focus-visible:ring-2 @2xl:px-3.5 @2xl:py-2 @5xl:px-4"
                  style={{ backgroundColor: "var(--hscc-cta)" }}
                  href={onSubpage ? `${homeHref}${reg.href}` : reg.href}
                  onClick={(e) => handleNavClick(e, "navbar-cta")}
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {config.navbar.registerLabel || "Đăng ký"}
                </a>
              ) : (
                <Link
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-white shadow-sm transition hover:brightness-95 focus:outline-none focus-visible:ring-2 @2xl:px-3.5 @2xl:py-2 @5xl:px-4"
                  style={{ backgroundColor: "var(--hscc-cta)" }}
                  href={reg.href}
                  onClick={(e) => handleNavClick(e, "navbar-cta")}
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {config.navbar.registerLabel || "Đăng ký"}
                </Link>
              )
            ) : (
              <span
                className="inline-flex cursor-not-allowed items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-white/90 opacity-65 @2xl:px-3.5 @2xl:py-2 @5xl:px-4"
                style={{ backgroundColor: "var(--hscc-cta)" }}
                role="link"
                aria-disabled="true"
                title="Chưa cấu hình đường dẫn đăng ký"
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {config.navbar.registerLabel || "Đăng ký"}
              </span>
            )}
          </div>

          <HsccWatchOnlineButton
            config={config}
            labelOverride={watchOnlineLabel}
            basePath={basePath}
            hasPrimarySurvey={hasPrimarySurvey}
            onSubpage={onSubpage}
            variant="navbar"
            editMode={editMode}
            onActionClick={() => setMobileMenuOpen(false)}
          />

          <HsccPostTestButton
            config={config}
            variant="navbar"
            editMode={editMode}
            onActionClick={() => setMobileMenuOpen(false)}
          />
        </nav>

        {/* Right: Partner Logo + Mobile Menu Toggle */}
        <div
          className={`flex min-w-0 shrink-0 items-center justify-end gap-2 ${
            alignActionsRight || !showRightBrand ? "@2xl:hidden" : "@4xl:flex-1"
          }`}
        >
          {rightLogoUrl ? (
            <div {...buildEditableProps("navbar-logos", editOpts)} className="hidden shrink-0 @2xl:block">
              <img
                className="h-11 w-11 shrink-0 rounded-lg object-contain @5xl:h-14 @5xl:w-14"
                src={rightLogoUrl}
                alt="Logo đơn vị đồng tổ chức"
              />
            </div>
          ) : editMode && !alignActionsRight ? (
            <div
              {...buildEditableProps("navbar-logos", editOpts)}
              className="hidden h-10 items-center whitespace-nowrap rounded-lg border border-dashed border-white/80 bg-white/35 px-2.5 text-[10px] font-bold uppercase @2xl:inline-flex @5xl:h-11"
              style={{ color: "var(--hscc-primary-dark)" }}
            >
              + Logo phải
            </div>
          ) : null}

          <button
            type="button"
            aria-label={mobileMenuOpen ? "Đóng menu" : "Mở menu điều hướng"}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/75 transition hover:bg-white @2xl:hidden"
            style={{ color: "var(--hscc-primary-dark)" }}
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Menu */}
      {mobileMenuOpen ? (
        <div
          className="border-t px-4 py-3 @2xl:hidden"
          style={{
            backgroundColor: "var(--hscc-soft-surface)",
            borderColor: "var(--hscc-card-border)",
          }}
        >
          <p
            {...buildEditableProps("navbar-org", editOpts)}
            className="text-xs font-black uppercase leading-snug"
            style={{ color: "var(--hscc-blue)" }}
          >
            {config.navbar.orgNameLine1}
            {config.navbar.orgNameLine2 ? ` — ${config.navbar.orgNameLine2}` : ""}
          </p>
          <div className="mt-3 flex flex-col gap-2 text-xs font-black uppercase">
            <a
              href={scheduleHref}
              onClick={(e) => handleNavClick(e, "navbar-links")}
              className="rounded-lg bg-white px-3 py-2.5 shadow-sm"
              style={{ color: "var(--hscc-primary-dark)" }}
            >
              {config.navbar.programLabel || "Chương trình"}
            </a>
            {config.sections.showSpeakers ? (
              <a
                href={speakersHref}
                onClick={(e) => handleNavClick(e, "speakers-section")}
                className="rounded-lg bg-white px-3 py-2.5 shadow-sm"
                style={{ color: "var(--hscc-primary-dark)" }}
              >
                Diễn giả
              </a>
            ) : null}
            {proceedingsHref ? (
              <a
                href={proceedingsHref}
                target={isProceedingsExternal ? "_blank" : undefined}
                rel={isProceedingsExternal ? "noopener noreferrer" : undefined}
                onClick={(e) => handleNavClick(e, "navbar-links")}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2.5 text-white"
                style={{ backgroundColor: "var(--hscc-primary-dark)" }}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                {config.navbar.proceedingsLabel || "Kỷ yếu"}
              </a>
            ) : null}
            {reg.href ? (
              <a
                href={reg.href}
                target={reg.isExternal ? "_blank" : undefined}
                rel={reg.isExternal ? "noopener noreferrer" : undefined}
                onClick={(e) => handleNavClick(e, "navbar-cta")}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2.5 text-white"
                style={{ backgroundColor: "var(--hscc-cta)" }}
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                {config.navbar.registerLabel || "Đăng ký"}
              </a>
            ) : null}
            <HsccWatchOnlineButton
              config={config}
              labelOverride={watchOnlineLabel}
              basePath={basePath}
              hasPrimarySurvey={hasPrimarySurvey}
              onSubpage={onSubpage}
              variant="mobile-menu"
              editMode={editMode}
              onActionClick={() => setMobileMenuOpen(false)}
            />
            <HsccPostTestButton
              config={config}
              variant="mobile-menu"
              editMode={editMode}
              onActionClick={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      ) : null}
    </header>
  );
}
