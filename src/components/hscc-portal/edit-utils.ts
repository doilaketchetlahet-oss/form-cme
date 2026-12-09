import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";
import type { HsccEditableElementId, HsccSiteConfig } from "@/lib/hscc";
import { sanitizeHsccUrl } from "@/lib/hscc";

export const HSCC_ELEMENT_LABELS: Record<HsccEditableElementId, string> = {
  "navbar-org": "Tên đơn vị tổ chức",
  "navbar-logos": "Logo thanh điều hướng",
  "navbar-links": "Liên kết điều hướng & Kỷ yếu",
  "navbar-cta": "Nút Đăng ký",
  "hero-image": "Ảnh nền Hero",
  "hero-eyebrow": "Dòng tiêu đề phụ",
  "hero-title": "Tiêu đề chính Hội nghị",
  "hero-description": "Mô tả ngắn Hero",
  "hero-meta": "Thời gian & Địa điểm",
  "hero-countdown": "Đếm ngược ngày hội nghị",
  "program-header": "Chương trình hội nghị",
  "speakers-section": "Khu vực Diễn giả",
  "registration-section": "Khu vực Đăng ký",
  "register-header-card": "Card đầu trang /dang-ky",
  "sponsors-section": "Đơn vị Tài trợ",
  "footer-section": "Chân trang (Footer)",
};

export interface EditableBindingOptions {
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

export function buildEditableProps(
  elementId: HsccEditableElementId,
  options: EditableBindingOptions,
) {
  if (!options.editMode) return {};

  return {
    "data-hscc-editable": elementId,
    "data-hscc-label": HSCC_ELEMENT_LABELS[elementId],
    "data-hscc-active": options.activeElement === elementId ? "true" : undefined,
    tabIndex: 0,
    onClick: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      options.onSelectElement?.(elementId);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        options.onSelectElement?.(elementId);
      }
    },
  };
}

export function buildHsccThemeStyle(config: HsccSiteConfig): CSSProperties {
  return {
    "--hscc-page-bg": config.colors.pageBg,
    "--hscc-navbar-bg": config.colors.navbarBg,
    "--hscc-navbar-border": config.colors.navbarBorder,
    "--hscc-primary": config.colors.primary,
    "--hscc-primary-dark": config.colors.primaryDark,
    "--hscc-crimson": config.colors.accentCrimson,
    "--hscc-blue": config.colors.accentBlue,
    "--hscc-cta": config.colors.ctaBg,
    "--hscc-cta-hover": config.colors.ctaHover,
    "--hscc-card-border": config.colors.cardBorder,
    "--hscc-overview-cell": config.colors.overviewCellBg,
  } as CSSProperties;
}

export function normalizeBasePath(basePath: string): string {
  const trimmed = (basePath ?? "").trim().replace(/\/+$/, "");
  if (!trimmed || trimmed === "/") return "";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

export function joinPortalPath(basePath: string, subPath: string): string {
  const base = normalizeBasePath(basePath);
  const sub = subPath.startsWith("/") ? subPath : `/${subPath}`;
  return `${base}${sub}`;
}

export function resolveRegistrationLink(
  config: HsccSiteConfig,
  basePath: string,
  hasPrimarySurvey: boolean,
): { href: string | null; isExternal: boolean } {
  if (config.registration.mode === "external_url") {
    const safe = sanitizeHsccUrl(config.registration.externalUrl);
    if (!safe) return { href: null, isExternal: false };
    return { href: safe, isExternal: /^https?:\/\//i.test(safe) };
  }

  if (config.sections.showRegistration && config.registration.showInlineForm && hasPrimarySurvey) {
    return { href: "#dang-ky", isExternal: false };
  }

  return {
    href: joinPortalPath(basePath, "/dang-ky"),
    isExternal: false,
  };
}

export function getNameInitials(name: string): string {
  const parts = (name ?? "")
    .replace(/^(?:(?:PGS|GS|TS|ThS|BS|CKI|CKII|BSCKI|BSCKII|ĐD|CN|TTND|BSNT)[\s.]+)+/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "HS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}
