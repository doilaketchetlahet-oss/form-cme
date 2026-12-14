"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  CalendarDays,
  Clock,
  ExternalLink,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Info,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Sparkles,
} from "lucide-react";
import {
  buildDefaultHsccRegisterCardConfig,
  formatVietnamDateRange,
  resolveRegisterCardPillOrder,
  sanitizeHsccImageUrl,
  sanitizeHsccUrl,
  type HsccEditableElementId,
  type HsccRegisterCardBadgeIcon,
  type HsccRegisterCardBannerHeight,
  type HsccRegisterCardConfig,
  type HsccSiteConfig,
} from "@/lib/hscc";
import { buildEditableProps } from "./edit-utils";

export interface HsccRegisterHeaderCardProps {
  config: HsccSiteConfig;
  homeHref: string;
  editMode?: boolean;
  canEditInline?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
  onUpdateCard?: (updater: (current: HsccRegisterCardConfig) => HsccRegisterCardConfig) => void;
}

function renderBadgeIcon(icon: HsccRegisterCardBadgeIcon, isOverlay: boolean, compact = false) {
  const size = compact ? "h-3.5 w-3.5" : "h-4 w-4";
  const cls = isOverlay
    ? `${size} shrink-0 text-amber-300`
    : `${size} shrink-0 text-[#ef8b22]`;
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

/**
 * Seamless WYSIWYG auto-growing textarea stacked via CSS Grid so the admin can
 * click directly on Eyebrow / Title / Subtitle in the preview card and type or
 * press Enter for line breaks with pixel-identical typography.
 */
function InlineEditableText({
  ariaLabel,
  customValue,
  inheritedValue,
  placeholder,
  className,
  style,
  isCentered,
  maxLength,
  onSelectCard,
  onChangeValue,
}: {
  ariaLabel: string;
  customValue: string;
  inheritedValue: string;
  placeholder: string;
  className: string;
  style?: CSSProperties;
  isCentered: boolean;
  maxLength: number;
  onSelectCard?: () => void;
  onChangeValue: (next: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [localValue, setLocalValue] = useState("");

  const displayed = focused ? localValue : customValue || inheritedValue;
  const alignClass = isCentered ? "text-center" : "text-left";

  return (
    <div
      className="relative grid w-full"
      onClick={(e) => {
        e.stopPropagation();
        onSelectCard?.();
      }}
      onKeyDown={(e) => {
        // Prevent parent card keyboard handler from swallowing Space / Enter while typing!
        e.stopPropagation();
      }}
    >
      <span
        aria-hidden="true"
        className={`invisible whitespace-pre-wrap break-words rounded-md px-1 -mx-1 ${alignClass} ${className}`}
        style={{ gridArea: "1 / 1", ...style }}
      >
        {(displayed || placeholder) + "\u200b"}
      </span>
      <textarea
        aria-label={ariaLabel}
        title="Bấm trực tiếp để gõ chữ · Nhấn Enter để xuống dòng"
        rows={1}
        maxLength={maxLength}
        value={displayed}
        placeholder={placeholder}
        onFocus={() => {
          setFocused(true);
          setLocalValue(customValue || inheritedValue);
          onSelectCard?.();
        }}
        onBlur={() => {
          setFocused(false);
        }}
        onChange={(e) => {
          const next = e.target.value;
          setLocalValue(next);
          onChangeValue(next);
        }}
        className={`w-full cursor-text resize-none overflow-hidden rounded-md bg-transparent px-1 -mx-1 outline-none ring-1 ring-transparent transition hover:ring-sky-400/80 focus:bg-sky-50/20 focus:ring-2 focus:ring-sky-500 ${alignClass} ${className}`}
        style={{ gridArea: "1 / 1", ...style }}
      />
    </div>
  );
}

interface ResolvedPill {
  key: string;
  icon: HsccRegisterCardBadgeIcon;
  text: string;
  href?: string;
  tabular?: boolean;
}

export function HsccRegisterHeaderCard({
  config,
  homeHref,
  editMode = false,
  canEditInline = false,
  activeElement = null,
  onSelectElement,
  onUpdateCard,
}: HsccRegisterHeaderCardProps) {
  const card = config.registration.headerCard ?? buildDefaultHsccRegisterCardConfig();
  const editOpts = { editMode, activeElement, onSelectElement };
  const editableProps = buildEditableProps("register-header-card", editOpts);
  const inlineActive = Boolean(editMode && canEditInline && onUpdateCard);

  const [draggedPillKey, setDraggedPillKey] = useState<string | null>(null);
  const [dragOverPillKey, setDragOverPillKey] = useState<string | null>(null);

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
  const pillsPosition = card.pillsPosition ?? "below_subtitle";
  const pillsLayout = card.pillsLayout ?? "wrap";
  const isCompactPills = pillsLayout === "compact_row";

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

  // Build ordered visible pills from unified pillOrder
  const orderedKeys = resolveRegisterCardPillOrder(card.pillOrder, card.customBadges);
  const badgeMap = new Map(card.customBadges.map((b) => [`badge:${b.id}`, b]));
  const visiblePills: ResolvedPill[] = [];

  for (const key of orderedKeys) {
    if (key === "date") {
      if (card.showDate && effectiveDate) {
        visiblePills.push({ key, icon: "calendar", text: effectiveDate, tabular: true });
      }
    } else if (key === "venue") {
      if (card.showVenue && effectiveVenue) {
        visiblePills.push({ key, icon: "map_pin", text: effectiveVenue });
      }
    } else if (key === "hotline") {
      const hotline = config.registration.hotline?.trim();
      if (card.showHotline && hotline) {
        visiblePills.push({
          key,
          icon: "phone",
          text: hotline,
          href: `tel:${hotline.replace(/\s+/g, "")}`,
        });
      }
    } else if (key === "email") {
      const email = config.registration.email?.trim();
      if (card.showEmail && email) {
        visiblePills.push({
          key,
          icon: "mail",
          text: email,
          href: `mailto:${email}`,
        });
      }
    } else {
      const badge = badgeMap.get(key);
      if (badge && badge.text.trim()) {
        visiblePills.push({
          key,
          icon: badge.icon,
          text: badge.text.trim(),
          href: badge.href ? sanitizeHsccUrl(badge.href) || undefined : undefined,
        });
      }
    }
  }

  const handleDropPill = (targetKey: string) => {
    if (!inlineActive || !onUpdateCard || !draggedPillKey || draggedPillKey === targetKey) {
      setDraggedPillKey(null);
      setDragOverPillKey(null);
      return;
    }
    onUpdateCard((cur) => {
      const currentOrder = resolveRegisterCardPillOrder(cur.pillOrder, cur.customBadges);
      const fromIdx = currentOrder.indexOf(draggedPillKey);
      const toIdx = currentOrder.indexOf(targetKey);
      if (fromIdx < 0 || toIdx < 0) return cur;
      const next = [...currentOrder];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...cur, pillOrder: next };
    });
    setDraggedPillKey(null);
    setDragOverPillKey(null);
  };

  const renderPillsBlock = (spacingClass: string): ReactNode => {
    if (visiblePills.length === 0) return null;

    const containerClass = (() => {
      if (pillsLayout === "stack") {
        return `${spacingClass} flex flex-col gap-2 text-xs font-bold sm:text-sm ${
          isCentered ? "items-center" : "items-start"
        }`;
      }
      if (pillsLayout === "grid_2") {
        return `${spacingClass} grid grid-cols-1 gap-2 text-xs font-bold sm:grid-cols-2 sm:text-sm`;
      }
      if (pillsLayout === "compact_row") {
        return `${spacingClass} flex flex-wrap items-center gap-1.5 text-[11px] font-bold sm:gap-2 sm:text-xs ${
          isCentered ? "justify-center" : "justify-start"
        }`;
      }
      return `${spacingClass} flex flex-wrap gap-2.5 text-xs font-bold sm:gap-3 sm:text-sm ${
        isCentered ? "justify-center" : "justify-start"
      }`;
    })();

    const itemBaseClass = `${
      pillsLayout === "grid_2" ? "flex w-full items-center" : "inline-flex max-w-full items-center"
    } gap-1.5 rounded-full ${isCompactPills ? "px-2.5 py-1" : "px-3 py-1"}`;

    return (
      <div className={containerClass} data-register-pills={pillsPosition} data-register-pills-layout={pillsLayout}>
        {visiblePills.map((pill) => {
          const isExternal = Boolean(pill.href && /^https?:\/\//i.test(pill.href));
          const isDragOver = dragOverPillKey === pill.key && draggedPillKey !== pill.key;
          const isDragging = draggedPillKey === pill.key;
          const inner = (
            <>
              {inlineActive ? (
                <GripVertical
                  className="h-3 w-3 shrink-0 opacity-55"
                  aria-hidden="true"
                />
              ) : null}
              {renderBadgeIcon(pill.icon, isOverlay, isCompactPills)}
              <span className={`min-w-0 break-words ${pill.tabular ? "tabular-nums" : ""}`}>{pill.text}</span>
            </>
          );

          if (inlineActive) {
            return (
              <span
                key={pill.key}
                data-pill-key={pill.key}
                draggable
                title="Kéo thả thẻ này để thay đổi vị trí"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectElement?.("register-header-card");
                }}
                onDragStart={(e) => {
                  e.stopPropagation();
                  setDraggedPillKey(pill.key);
                  e.dataTransfer.effectAllowed = "move";
                  try {
                    e.dataTransfer.setData("text/plain", pill.key);
                  } catch {
                    // ignore synthetic drag events
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragOverPillKey !== pill.key) setDragOverPillKey(pill.key);
                }}
                onDragLeave={() => {
                  if (dragOverPillKey === pill.key) setDragOverPillKey(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleDropPill(pill.key);
                }}
                onDragEnd={() => {
                  setDraggedPillKey(null);
                  setDragOverPillKey(null);
                }}
                className={`${itemBaseClass} cursor-grab select-none transition active:cursor-grabbing ${
                  isDragging ? "opacity-50" : ""
                } ${isDragOver ? "ring-2 ring-sky-500 ring-offset-1 scale-[1.02]" : ""}`}
                style={pillStyle}
              >
                {inner}
              </span>
            );
          }

          if (pill.href && !editMode) {
            return (
              <a
                key={pill.key}
                data-pill-key={pill.key}
                href={pill.href}
                target={isExternal ? "_blank" : undefined}
                rel={isExternal ? "noopener noreferrer" : undefined}
                className={`${itemBaseClass} transition hover:opacity-80`}
                style={pillStyle}
              >
                {inner}
              </a>
            );
          }

          return (
            <span
              key={pill.key}
              data-pill-key={pill.key}
              className={itemBaseClass}
              style={pillStyle}
            >
              {inner}
            </span>
          );
        })}
      </div>
    );
  };

  const selectThisCard = () => onSelectElement?.("register-header-card");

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
              <div
                className="w-full overflow-hidden border-b"
                style={{ borderColor: card.borderColor || "var(--hscc-card-border)" }}
              >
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

          {/* Inline editing hint bar in preview */}
          {inlineActive ? (
            <div className="relative z-20 flex flex-wrap items-center justify-end gap-2 px-4 pt-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50/95 px-2.5 py-0.5 text-sky-800 shadow-xs">
                <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
                Bấm chữ để sửa trực tiếp (Enter xuống dòng) · Kéo thẻ để đổi vị trí
              </span>
            </div>
          ) : null}

          {/* Card Content Body */}
          <div
            className={`relative z-10 ${inlineActive ? "px-5 pb-5 pt-3 sm:px-8 sm:pb-8 sm:pt-4" : "p-5 sm:p-8"} ${
              isCentered ? "text-center" : "text-left"
            }`}
          >
            {/* Eyebrow */}
            {card.showEyebrow && (effectiveEyebrow || inlineActive) ? (
              inlineActive && onUpdateCard ? (
                <InlineEditableText
                  ariaLabel="Dòng nhãn nhỏ"
                  customValue={card.eyebrow}
                  inheritedValue={config.hero.eyebrow?.trim() || ""}
                  placeholder="Nhập dòng nhãn nhỏ (VD: HỘI NGHỊ KHOA HỌC THƯỜNG NIÊN)..."
                  className="hscc-title text-xs uppercase tracking-wide sm:text-sm"
                  style={{ color: eyebrowColor }}
                  isCentered={isCentered}
                  maxLength={200}
                  onSelectCard={selectThisCard}
                  onChangeValue={(next) => onUpdateCard((cur) => ({ ...cur, eyebrow: next }))}
                />
              ) : (
                <p
                  className="hscc-title whitespace-pre-line text-xs uppercase tracking-wide sm:text-sm"
                  style={{ color: eyebrowColor }}
                >
                  {effectiveEyebrow}
                </p>
              )
            ) : null}

            {/* Pills above title */}
            {pillsPosition === "above_title"
              ? renderPillsBlock(card.showEyebrow && (effectiveEyebrow || inlineActive) ? "mt-2.5" : "")
              : null}

            {/* Title (supports multi-line line breaks!) */}
            {inlineActive && onUpdateCard ? (
              <div
                className={
                  (card.showEyebrow && (effectiveEyebrow || inlineActive)) ||
                  (pillsPosition === "above_title" && visiblePills.length > 0)
                    ? "mt-2"
                    : ""
                }
              >
                <InlineEditableText
                  ariaLabel="Tiêu đề chính"
                  customValue={card.title}
                  inheritedValue={config.registration.sectionTitle?.trim() || "Đăng ký tham dự hội nghị"}
                  placeholder="Nhập tiêu đề chính (Enter để xuống dòng)..."
                  className="hscc-title text-2xl uppercase leading-tight sm:text-3xl"
                  style={{ color: titleColor }}
                  isCentered={isCentered}
                  maxLength={260}
                  onSelectCard={selectThisCard}
                  onChangeValue={(next) => onUpdateCard((cur) => ({ ...cur, title: next }))}
                />
              </div>
            ) : (
              <h1
                className={`hscc-title whitespace-pre-line text-2xl uppercase leading-tight sm:text-3xl ${
                  (card.showEyebrow && effectiveEyebrow) ||
                  (pillsPosition === "above_title" && visiblePills.length > 0)
                    ? "mt-2"
                    : ""
                }`}
                style={{ color: titleColor }}
              >
                {effectiveTitle}
              </h1>
            )}

            {/* Pills between title & subtitle */}
            {pillsPosition === "above_subtitle" ? renderPillsBlock("mt-3.5") : null}

            {/* Subtitle */}
            {card.showSubtitle && (effectiveSubtitle || inlineActive) ? (
              inlineActive && onUpdateCard ? (
                <div className={`mt-3 ${isCentered ? "mx-auto max-w-2xl" : ""}`}>
                  <InlineEditableText
                    ariaLabel="Mô tả ngắn"
                    customValue={card.subtitle}
                    inheritedValue={config.registration.sectionSubtitle?.trim() || ""}
                    placeholder="Nhập mô tả / hướng dẫn ngắn..."
                    className="text-sm font-medium leading-6"
                    style={{ color: subtitleColor }}
                    isCentered={isCentered}
                    maxLength={800}
                    onSelectCard={selectThisCard}
                    onChangeValue={(next) => onUpdateCard((cur) => ({ ...cur, subtitle: next }))}
                  />
                </div>
              ) : (
                <p
                  className={`mt-3 whitespace-pre-line text-sm font-medium leading-6 ${
                    isCentered ? "mx-auto max-w-2xl" : ""
                  }`}
                  style={{ color: subtitleColor }}
                >
                  {effectiveSubtitle}
                </p>
              )
            ) : null}

            {/* Optional Highlight Notice Box */}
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
                {inlineActive && onUpdateCard ? (
                  <InlineEditableText
                    ariaLabel="Khung lưu ý nổi bật"
                    customValue={card.noticeText}
                    inheritedValue=""
                    placeholder="Nhập lưu ý nổi bật..."
                    className="text-xs font-semibold leading-5 sm:text-sm"
                    style={{ color: isOverlay ? "#ffffff" : card.subtitleColor || "var(--hscc-ink)" }}
                    isCentered={false}
                    maxLength={600}
                    onSelectCard={selectThisCard}
                    onChangeValue={(next) => onUpdateCard((cur) => ({ ...cur, noticeText: next }))}
                  />
                ) : (
                  <p className="whitespace-pre-line">{card.noticeText.trim()}</p>
                )}
              </div>
            ) : null}

            {/* Pills below subtitle (default) */}
            {pillsPosition === "below_subtitle" ? renderPillsBlock("mt-4") : null}
          </div>
        </section>
      )}
    </>
  );
}
