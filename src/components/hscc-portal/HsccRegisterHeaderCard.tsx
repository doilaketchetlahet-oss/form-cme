"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  CalendarDays,
  Clock,
  ExternalLink,
  EyeOff,
  Image as ImageIcon,
  Info,
  Mail,
  MapPin,
  Phone,
  Sparkles,
} from "lucide-react";
import {
  buildDefaultHsccRegisterCardConfig,
  formatVietnamDateRange,
  sanitizeHsccImageUrl,
  sanitizeHsccUrl,
  type HsccEditableElementId,
  type HsccRegisterCardBadgeIcon,
  type HsccRegisterCardBannerHeight,
  type HsccSiteConfig,
} from "@/lib/hscc";
import { buildEditableProps } from "./edit-utils";

export interface HsccRegisterHeaderCardProps {
  config: HsccSiteConfig;
  homeHref: string;
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

function renderBadgeIcon(icon: HsccRegisterCardBadgeIcon, isOverlay: boolean) {
  const cls = isOverlay ? "h-4 w-4 shrink-0 text-amber-300" : "h-4 w-4 shrink-0 text-[#ef8b22]";
  switch (icon) {
    case "calendar":
      return <CalendarDays className={cls} aria-hidden="true" />;
    case "map_pin":
      return <MapPin className={cls} aria-hidden="true" />;
    case "phone":
      return <Phone className={cls} aria-hidden="true" />;
    case "mail":
      return <Mail className={cls} aria-hidden="true" />;
    case "award":
      return <Award className={cls} aria-hidden="true" />;
    case "clock":
      return <Clock className={cls} aria-hidden="true" />;
    case "info":
      return <Info className={cls} aria-hidden="true" />;
    case "link":
      return <ExternalLink className={cls} aria-hidden="true" />;
    case "sparkles":
      return <Sparkles className={cls} aria-hidden="true" />;
    case "none":
    default:
      return null;
  }
}

function bannerHeightClass(height: HsccRegisterCardBannerHeight, bannerOnly: boolean): string {
  switch (height) {
    case "auto":
      return "h-auto w-full object-contain";
    case "compact":
      return bannerOnly ? "h-36 w-full object-cover sm:h-48" : "h-32 w-full object-cover sm:h-40";
    case "tall":
      return bannerOnly ? "h-64 w-full object-cover sm:h-80" : "h-52 w-full object-cover sm:h-72";
    case "medium":
    default:
      return bannerOnly ? "h-48 w-full object-cover sm:h-64" : "h-40 w-full object-cover sm:h-56";
  }
}

export function HsccRegisterHeaderCard({
  config,
  homeHref,
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccRegisterHeaderCardProps) {
  const card = config.registration.headerCard ?? buildDefaultHsccRegisterCardConfig();
  const editOpts = { editMode, activeElement, onSelectElement };
  const editableProps = buildEditableProps("register-header-card", editOpts);

  const effectiveEyebrow = card.eyebrow.trim() || config.hero.eyebrow?.trim() || "";
  const effectiveTitle =
    card.title.trim()
    || config.registration.sectionTitle?.trim()
    || "Đăng ký tham dự hội nghị";
  const effectiveSubtitle =
    card.subtitle.trim()
    || config.registration.sectionSubtitle?.trim()
    || "";
  const effectiveDate =
    card.customDateLabel.trim()
    || config.hero.dateLabel?.trim()
    || formatVietnamDateRange(config.hero.startDate, config.hero.endDate);
  const effectiveVenue =
    card.customVenueLabel.trim()
    || [config.hero.venueName?.trim(), config.hero.venueCity?.trim()]
      .filter(Boolean)
      .join(" - ");
  const effectiveBannerUrl = sanitizeHsccImageUrl(card.bannerImageUrl, "");
  const backLabel = card.backButtonLabel.trim() || "Về trang hội nghị";

  const hasBanner = Boolean(effectiveBannerUrl);
  const effectiveLayout =
    card.layout === "banner_only" && !hasBanner && !editMode
      ? "classic"
      : card.layout === "cover_overlay" && !hasBanner
        ? "classic"
        : card.layout;

  const isOverlay = effectiveLayout === "cover_overlay" && hasBanner;
  const isCentered = card.align === "center";

  // Resolve surface styles
  const cardBgStyle: CSSProperties = (() => {
    if (isOverlay) {
      return {
        borderColor: card.borderColor || "var(--hscc-card-border)",
        backgroundColor: card.bgColor || "#0f172a",
      };
    }
    if (card.bgColor && card.bgGradientTo) {
      return {
        backgroundImage: `linear-gradient(135deg, ${card.bgColor}, ${card.bgGradientTo})`,
        borderColor: card.borderColor || "var(--hscc-card-border)",
      };
    }
    if (card.bgColor) {
      return {
        backgroundColor: card.bgColor,
        borderColor: card.borderColor || "var(--hscc-card-border)",
      };
    }
    return {
      backgroundColor: "#ffffff",
      borderColor: card.borderColor || "var(--hscc-card-border)",
    };
  })();

  const eyebrowColor = card.eyebrowColor || (isOverlay ? "#fde68a" : "var(--hscc-blue)");
  const titleColor = card.titleColor || (isOverlay ? "#ffffff" : "var(--hscc-crimson)");
  const subtitleColor = card.subtitleColor || (isOverlay ? "rgba(255,255,255,0.92)" : "var(--hscc-ink)");
  const pillStyle: CSSProperties = isOverlay
    ? {
        backgroundColor: card.pillBgColor || "rgba(255, 255, 255, 0.16)",
        color: card.pillTextColor || "#ffffff",
        border: "1px solid rgba(255, 255, 255, 0.24)",
        backdropFilter: "blur(6px)",
      }
    : {
        backgroundColor: card.pillBgColor || "var(--hscc-soft-surface)",
        color: card.pillTextColor || "var(--hscc-primary-dark)",
      };

  const hasAnyPill =
    (card.showDate && Boolean(effectiveDate))
    || (card.showVenue && Boolean(effectiveVenue))
    || (card.showHotline && Boolean(config.registration.hotline?.trim()))
    || (card.showEmail && Boolean(config.registration.email?.trim()))
    || card.customBadges.length > 0;

  return (
    <>
      {card.showBackButton ? (
        editMode ? (
          <span
            className="inline-flex items-center gap-2 rounded-full border bg-white px-4 py-2 text-sm font-bold shadow-sm"
            style={{
              borderColor: "var(--hscc-card-border)",
              color: "var(--hscc-ink)",
            }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {backLabel}
          </span>
        ) : (
          <Link
            href={homeHref}
            className="inline-flex items-center gap-2 rounded-full border bg-white px-4 py-2 text-sm font-bold shadow-sm transition hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22]"
            style={{
              borderColor: "var(--hscc-card-border)",
              color: "var(--hscc-ink)",
            }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {backLabel}
          </Link>
        )
      ) : null}

      {!card.visible ? (
        editMode ? (
          <section
            {...editableProps}
            data-register-header-card="hidden"
            className={`${card.showBackButton ? "mt-6" : ""} rounded-2xl border-2 border-dashed border-slate-300 bg-white/80 p-5 text-center`}
          >
            <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-600">
              <EyeOff className="h-4 w-4 text-slate-500" aria-hidden="true" />
              Card đầu trang /dang-ky đang được ẩn (khách truy cập sẽ vào thẳng form đăng ký)
            </div>
          </section>
        ) : null
      ) : effectiveLayout === "banner_only" ? (
        <section
          {...editableProps}
          data-register-header-card="banner_only"
          className={`${card.showBackButton ? "mt-6" : ""} overflow-hidden rounded-2xl border bg-white shadow-sm`}
          style={{ borderColor: card.borderColor || "var(--hscc-card-border)" }}
        >
          {hasBanner ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={effectiveBannerUrl}
              alt={effectiveTitle}
              className={`block ${bannerHeightClass(card.bannerHeight, true)}`}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 bg-slate-100 px-6 py-12 text-center text-slate-500">
              <ImageIcon className="h-8 w-8 text-slate-400" aria-hidden="true" />
              <p className="text-sm font-bold text-slate-700">Chưa tải ảnh banner</p>
              <p className="text-xs">
                Tải ảnh banner ở bảng bên trái để hiển thị chế độ Chỉ ảnh banner.
              </p>
            </div>
          )}
        </section>
      ) : (
        <section
          {...editableProps}
          data-register-header-card={effectiveLayout}
          className={`${card.showBackButton ? "mt-6" : ""} relative overflow-hidden rounded-2xl border shadow-sm`}
          style={cardBgStyle}
        >
          {/* Optional top accent bar */}
          {card.showAccentBar && !isOverlay ? (
            <div
              className="h-2 w-full"
              style={{
                background: card.bgGradientTo
                  ? `linear-gradient(90deg, ${card.titleColor || "var(--hscc-primary)"}, ${card.bgGradientTo})`
                  : card.titleColor || "var(--hscc-primary)",
              }}
            />
          ) : null}

          {/* Top banner image (Google Forms style) */}
          {effectiveLayout === "banner_top" ? (
            hasBanner ? (
              <div className="w-full overflow-hidden border-b" style={{ borderColor: card.borderColor || "var(--hscc-card-border)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={effectiveBannerUrl}
                  alt={effectiveTitle}
                  className={`block ${bannerHeightClass(card.bannerHeight, false)}`}
                />
              </div>
            ) : editMode ? (
              <div className="flex items-center justify-center gap-2 border-b border-dashed border-slate-300 bg-slate-100/90 px-4 py-8 text-xs font-semibold text-slate-500">
                <ImageIcon className="h-4 w-4 text-slate-400" aria-hidden="true" />
                Tải ảnh banner ở bảng bên trái để hiển thị phía trên thẻ này
              </div>
            ) : null
          ) : null}

          {/* Full background cover image + scrim */}
          {isOverlay ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={effectiveBannerUrl}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `linear-gradient(135deg, rgba(15, 23, 42, ${(card.overlayOpacity / 100).toFixed(2)}), rgba(15, 23, 42, ${Math.min(0.92, (card.overlayOpacity + 15) / 100).toFixed(2)}))`,
                }}
              />
            </>
          ) : null}

          {/* Card Content Body */}
          <div
            className={`relative z-10 p-6 sm:p-8 ${isCentered ? "text-center" : "text-left"}`}
          >
            {card.showEyebrow && effectiveEyebrow ? (
              <p
                className="hscc-title text-xs uppercase tracking-wide sm:text-sm"
                style={{ color: eyebrowColor }}
              >
                {effectiveEyebrow}
              </p>
            ) : null}

            <h1
              className={`hscc-title text-2xl uppercase leading-tight sm:text-3xl ${
                card.showEyebrow && effectiveEyebrow ? "mt-2" : ""
              }`}
              style={{ color: titleColor }}
            >
              {effectiveTitle}
            </h1>

            {card.showSubtitle && effectiveSubtitle ? (
              <p
                className={`mt-3 whitespace-pre-line text-sm font-medium leading-6 ${
                  isCentered ? "mx-auto max-w-2xl" : ""
                }`}
                style={{ color: subtitleColor }}
              >
                {effectiveSubtitle}
              </p>
            ) : null}

            {card.noticeText.trim() ? (
              <div
                className={`mt-4 rounded-xl border px-4 py-3 text-xs font-semibold leading-5 sm:text-sm ${
                  isCentered ? "mx-auto max-w-2xl text-left" : ""
                }`}
                style={
                  isOverlay
                    ? {
                        backgroundColor: "rgba(255, 255, 255, 0.14)",
                        borderColor: "rgba(255, 255, 255, 0.25)",
                        color: "#ffffff",
                        backdropFilter: "blur(6px)",
                      }
                    : {
                        backgroundColor: "var(--hscc-soft-surface)",
                        borderColor: card.borderColor || "var(--hscc-card-border)",
                        color: card.subtitleColor || "var(--hscc-ink)",
                      }
                }
              >
                <p className="whitespace-pre-line">{card.noticeText.trim()}</p>
              </div>
            ) : null}

            {hasAnyPill ? (
              <div
                className={`mt-4 flex flex-wrap gap-2.5 text-xs font-bold sm:gap-3 sm:text-sm ${
                  isCentered ? "justify-center" : "justify-start"
                }`}
              >
                {card.showDate && effectiveDate ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 tabular-nums"
                    style={pillStyle}
                  >
                    {renderBadgeIcon("calendar", isOverlay)}
                    {effectiveDate}
                  </span>
                ) : null}

                {card.showVenue && effectiveVenue ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1"
                    style={pillStyle}
                  >
                    {renderBadgeIcon("map_pin", isOverlay)}
                    {effectiveVenue}
                  </span>
                ) : null}

                {card.showHotline && config.registration.hotline?.trim() ? (
                  editMode ? (
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1"
                      style={pillStyle}
                    >
                      {renderBadgeIcon("phone", isOverlay)}
                      {config.registration.hotline.trim()}
                    </span>
                  ) : (
                    <a
                      href={`tel:${config.registration.hotline.replace(/\s+/g, "")}`}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition hover:opacity-80"
                      style={pillStyle}
                    >
                      {renderBadgeIcon("phone", isOverlay)}
                      {config.registration.hotline.trim()}
                    </a>
                  )
                ) : null}

                {card.showEmail && config.registration.email?.trim() ? (
                  editMode ? (
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1"
                      style={pillStyle}
                    >
                      {renderBadgeIcon("mail", isOverlay)}
                      {config.registration.email.trim()}
                    </span>
                  ) : (
                    <a
                      href={`mailto:${config.registration.email.trim()}`}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition hover:opacity-80"
                      style={pillStyle}
                    >
                      {renderBadgeIcon("mail", isOverlay)}
                      {config.registration.email.trim()}
                    </a>
                  )
                ) : null}

                {card.customBadges.map((badge) => {
                  const safeHref = badge.href ? sanitizeHsccUrl(badge.href) : "";
                  const isExternal = /^https?:\/\//i.test(safeHref);
                  const content = (
                    <>
                      {renderBadgeIcon(badge.icon, isOverlay)}
                      <span>{badge.text}</span>
                    </>
                  );
                  if (safeHref && !editMode) {
                    return (
                      <a
                        key={badge.id}
                        href={safeHref}
                        target={isExternal ? "_blank" : undefined}
                        rel={isExternal ? "noopener noreferrer" : undefined}
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition hover:opacity-80"
                        style={pillStyle}
                      >
                        {content}
                      </a>
                    );
                  }
                  return (
                    <span
                      key={badge.id}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1"
                      style={pillStyle}
                    >
                      {content}
                    </span>
                  );
                })}
              </div>
            ) : null}
          </div>
        </section>
      )}
    </>
  );
}
