"use client";

import { useState, type CSSProperties, type MouseEvent } from "react";
import { Globe, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import {
  sanitizeAssetUrl,
  sanitizeUrl,
  type FooterSection,
} from "@/lib/landing";
import type { LandingRenderContext } from "../renderer/context";
import { SiteLegalFooter } from "@/components/legal/SiteLegalFooter";

function handleFooterLinkClick(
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

function getBrandInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "EV";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
}

function FooterBrandMark({
  logoUrl,
  name,
  isSectionPrimary,
}: {
  logoUrl: string | null;
  name: string;
  isSectionPrimary: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (logoUrl && !imgFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt={name}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className="h-10 w-auto max-w-[180px] object-contain"
      />
    );
  }

  return (
    <div
      className="flex h-10 w-10 shrink-0 items-center justify-center text-sm font-bold"
      style={{
        backgroundColor: isSectionPrimary
          ? "var(--lp-primary-fg, #ffffff)"
          : "var(--lp-primary, #0f4c5c)",
        color: isSectionPrimary
          ? "var(--lp-primary, #0f4c5c)"
          : "var(--lp-primary-fg, #ffffff)",
        borderRadius: "var(--lp-radius-sm, 8px)",
        fontFamily: "var(--lp-font-display, var(--lp-font-body))",
      }}
      aria-hidden
    >
      {getBrandInitials(name)}
    </div>
  );
}

function FacebookMark() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

export function FooterBlock({
  section,
  ctx,
}: {
  section: FooterSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const isEditing = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const isSectionPrimary = style.backgroundType === "primary";

  const organizerName = data.organizerName.trim() || ctx.eventName;
  const safeLogoUrl = sanitizeAssetUrl(data.logoUrl);
  const safeZaloUrl = sanitizeUrl(data.zaloUrl);
  const safeFacebookUrl = sanitizeUrl(data.facebookUrl);
  const safeWebsiteUrl = sanitizeUrl(data.websiteUrl);

  const trimmedEmail = data.contactEmail.trim();
  const safeEmailHref = trimmedEmail ? sanitizeUrl(`mailto:${trimmedEmail}`) : null;
  const trimmedPhone = data.contactPhone.trim();
  const digitsPhone = trimmedPhone.replace(/[^+\d]/g, "");
  const safePhoneHref = digitsPhone ? sanitizeUrl(`tel:${digitsPhone}`) : null;

  const safeQuickLinks = data.quickLinks
    .map((item) => ({
      ...item,
      safeHref: sanitizeUrl(item.href),
    }))
    .filter((item): item is typeof item & { safeHref: string } =>
      Boolean(item.label.trim() && item.safeHref),
    );

  const socialItems = [
    safeZaloUrl
      ? { key: "zalo", label: "Zalo", href: safeZaloUrl, icon: <MessageCircle size={15} aria-hidden /> }
      : null,
    safeFacebookUrl
      ? { key: "facebook", label: "Facebook", href: safeFacebookUrl, icon: <FacebookMark /> }
      : null,
    safeWebsiteUrl
      ? { key: "website", label: "Website", href: safeWebsiteUrl, icon: <Globe size={15} aria-hidden /> }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  const fgColor = isSectionPrimary
    ? "var(--lp-primary-fg, #ffffff)"
    : "var(--lp-section-fg, var(--lp-text, #0f172a))";
  const mutedColor = isSectionPrimary
    ? "color-mix(in srgb, var(--lp-primary-fg, #ffffff) 78%, transparent)"
    : "var(--lp-section-muted, var(--lp-muted, #475569))";
  const borderColor = isSectionPrimary
    ? "color-mix(in srgb, var(--lp-primary-fg, #ffffff) 20%, transparent)"
    : "var(--lp-section-border, var(--lp-border, #dce7f0))";

  const socialPillStyle: CSSProperties = {
    backgroundColor: isSectionPrimary
      ? "color-mix(in srgb, var(--lp-primary-fg, #ffffff) 12%, transparent)"
      : "var(--lp-section-surface, var(--lp-surface, #ffffff))",
    border: `1px solid ${borderColor}`,
    color: fgColor,
    borderRadius: "var(--lp-radius-btn, 10px)",
    textDecoration: "none",
  };

  const copyrightText =
    data.copyright.trim() ||
    `© ${new Date().getFullYear()} ${organizerName}. Bảo lưu mọi quyền.`;

  const renderSocialLinks = (centered: boolean) => {
    if (socialItems.length === 0) return null;
    return (
      <div
        className={`flex flex-wrap items-center gap-2.5 ${
          centered ? "justify-center" : "justify-start"
        }`}
      >
        {socialItems.map((social) => {
          const isExternal =
            social.href.startsWith("http://") || social.href.startsWith("https://");
          return (
            <a
              key={social.key}
              href={social.href}
              target={isExternal ? "_blank" : undefined}
              rel={isExternal ? "noopener noreferrer" : undefined}
              onClick={(e) => handleFooterLinkClick(e, social.href, isEditing)}
              className="inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-80"
              style={socialPillStyle}
            >
              {social.icon}
              <span>{social.label}</span>
            </a>
          );
        })}
      </div>
    );
  };

  const renderPoweredBy = () =>
    data.showPoweredBy ? (
      <span
        className="inline-flex items-center gap-1.5 text-xs"
        style={{ color: mutedColor }}
      >
        <span>Powered by</span>
        <strong className="font-semibold" style={{ color: fgColor }}>
          I-solution Manager
        </strong>
      </span>
    ) : null;

  // Variant 1: Minimal Centered
  if (data.variant === "minimal_centered") {
    return (
      <footer className="mx-auto max-w-3xl space-y-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <FooterBrandMark
            key={safeLogoUrl ?? "no-logo"}
            logoUrl={safeLogoUrl}
            name={organizerName}
            isSectionPrimary={isSectionPrimary}
          />
          <h3
            className="text-lg @2xl:text-xl font-bold leading-snug"
            style={{
              fontFamily: "var(--lp-font-display, var(--lp-font-body))",
              color: fgColor,
            }}
          >
            {organizerName}
          </h3>
          {data.organizerDescription ? (
            <p
              className="max-w-xl text-sm leading-relaxed"
              style={{ color: mutedColor }}
            >
              {data.organizerDescription}
            </p>
          ) : null}
        </div>

        {/* Contact Summary */}
        {trimmedPhone || trimmedEmail || data.contactAddress.trim() ? (
          <div
            className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs @2xl:text-sm"
            style={{ color: mutedColor }}
          >
            {trimmedPhone && safePhoneHref ? (
              <a
                href={safePhoneHref}
                onClick={(e) => {
                  if (isEditing) e.preventDefault();
                }}
                className="inline-flex items-center gap-1.5 transition-opacity hover:opacity-80"
                style={{ color: fgColor, textDecoration: "none" }}
              >
                <Phone size={14} aria-hidden />
                <span>{trimmedPhone}</span>
              </a>
            ) : null}

            {trimmedEmail && safeEmailHref ? (
              <a
                href={safeEmailHref}
                onClick={(e) => {
                  if (isEditing) e.preventDefault();
                }}
                className="inline-flex items-center gap-1.5 transition-opacity hover:opacity-80"
                style={{ color: fgColor, textDecoration: "none" }}
              >
                <Mail size={14} aria-hidden />
                <span>{trimmedEmail}</span>
              </a>
            ) : null}

            {data.contactAddress.trim() ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={14} aria-hidden />
                <span>{data.contactAddress.trim()}</span>
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Quick Links */}
        {safeQuickLinks.length > 0 ? (
          <nav
            aria-label="Liên kết nhanh"
            className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2"
          >
            {safeQuickLinks.map((link) => {
              const isExternal =
                link.safeHref.startsWith("http://") ||
                link.safeHref.startsWith("https://");
              return (
                <a
                  key={link.id}
                  href={link.safeHref}
                  target={isExternal ? "_blank" : undefined}
                  rel={isExternal ? "noopener noreferrer" : undefined}
                  onClick={(e) => handleFooterLinkClick(e, link.safeHref, isEditing)}
                  className="text-sm font-medium transition-opacity hover:opacity-75"
                  style={{ color: fgColor, textDecoration: "none" }}
                >
                  {link.label}
                </a>
              );
            })}
          </nav>
        ) : null}

        {renderSocialLinks(true)}

        <div
          className="flex flex-col items-center justify-center gap-2 border-t pt-6 text-xs"
          style={{ borderColor, color: mutedColor }}
        >
          <p>{copyrightText}</p>
          {renderPoweredBy()}
        </div>
      </footer>
    );
  }

  // Variant 2: Multi-Column Footer (default)
  const hasQuickLinks = safeQuickLinks.length > 0;
  return (
    <footer className="space-y-8 text-left">
      <div className="grid grid-cols-1 gap-8 @2xl:grid-cols-2 @4xl:grid-cols-12 @4xl:gap-10">
        {/* Column 1: Brand & Socials */}
        <div className="space-y-4 @2xl:col-span-2 @4xl:col-span-5">
          <div className="flex items-center gap-3">
            <FooterBrandMark
              key={safeLogoUrl ?? "no-logo"}
              logoUrl={safeLogoUrl}
              name={organizerName}
              isSectionPrimary={isSectionPrimary}
            />
            <h3
              className="text-lg @2xl:text-xl font-bold leading-snug"
              style={{
                fontFamily: "var(--lp-font-display, var(--lp-font-body))",
                color: fgColor,
              }}
            >
              {organizerName}
            </h3>
          </div>

          {data.organizerDescription ? (
            <p
              className="max-w-md text-sm leading-relaxed"
              style={{ color: mutedColor }}
            >
              {data.organizerDescription}
            </p>
          ) : null}

          {renderSocialLinks(false)}
        </div>

        {/* Column 2: Quick Links */}
        {hasQuickLinks ? (
          <div className="space-y-3.5 @4xl:col-span-3">
            <h4
              className="text-xs font-bold uppercase tracking-[0.14em]"
              style={{ color: fgColor }}
            >
              Liên kết nhanh
            </h4>
            <nav aria-label="Liên kết chân trang">
              <ul className="space-y-2.5">
                {safeQuickLinks.map((link) => {
                  const isExternal =
                    link.safeHref.startsWith("http://") ||
                    link.safeHref.startsWith("https://");
                  return (
                    <li key={link.id}>
                      <a
                        href={link.safeHref}
                        target={isExternal ? "_blank" : undefined}
                        rel={isExternal ? "noopener noreferrer" : undefined}
                        onClick={(e) =>
                          handleFooterLinkClick(e, link.safeHref, isEditing)
                        }
                        className="inline-block text-sm transition-opacity hover:opacity-75"
                        style={{ color: mutedColor, textDecoration: "none" }}
                      >
                        {link.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>
        ) : null}

        {/* Column 3: Contact Info */}
        <div
          className={`space-y-3.5 ${
            hasQuickLinks ? "@4xl:col-span-4" : "@2xl:col-span-2 @4xl:col-span-7"
          }`}
        >
          <h4
            className="text-xs font-bold uppercase tracking-[0.14em]"
            style={{ color: fgColor }}
          >
            Liên hệ Ban Tổ chức
          </h4>
          <ul className="space-y-3 text-sm" style={{ color: mutedColor }}>
            {data.contactAddress.trim() ? (
              <li className="flex items-start gap-2.5">
                <MapPin
                  size={16}
                  className="mt-0.5 shrink-0"
                  style={{ color: fgColor }}
                  aria-hidden
                />
                <span className="leading-relaxed">{data.contactAddress.trim()}</span>
              </li>
            ) : null}

            {trimmedPhone && safePhoneHref ? (
              <li className="flex items-center gap-2.5">
                <Phone
                  size={16}
                  className="shrink-0"
                  style={{ color: fgColor }}
                  aria-hidden
                />
                <a
                  href={safePhoneHref}
                  onClick={(e) => {
                    if (isEditing) e.preventDefault();
                  }}
                  className="font-medium transition-opacity hover:opacity-80"
                  style={{ color: fgColor, textDecoration: "none" }}
                >
                  {trimmedPhone}
                </a>
              </li>
            ) : null}

            {trimmedEmail && safeEmailHref ? (
              <li className="flex items-center gap-2.5">
                <Mail
                  size={16}
                  className="shrink-0"
                  style={{ color: fgColor }}
                  aria-hidden
                />
                <a
                  href={safeEmailHref}
                  onClick={(e) => {
                    if (isEditing) e.preventDefault();
                  }}
                  className="break-all font-medium transition-opacity hover:opacity-80"
                  style={{ color: fgColor, textDecoration: "none" }}
                >
                  {trimmedEmail}
                </a>
              </li>
            ) : null}
          </ul>
        </div>
      </div>

      {/* Bottom Legal Bar */}
      <div
        className="flex flex-col gap-3 border-t pt-6 text-xs @2xl:flex-row @2xl:items-center @2xl:justify-between"
        style={{ borderColor, color: mutedColor }}
      >
        <p>{copyrightText}</p>
        {renderPoweredBy()}
      </div>

      <SiteLegalFooter variant="landing-builder" disableNavigation={isEditing} />
    </footer>
  );
}
