import { buildDefaultLandingConfig, createDefaultSection, createItemId, DEFAULT_SECTION_STYLE } from "./defaults";
import { getLandingPreset } from "./presets";
import { slugifyAnchor } from "./slug";
import {
  LANDING_FONT_PAIRING_IDS,
  LANDING_ICON_NAMES,
  LANDING_PRESET_IDS,
  LANDING_SECTION_TYPES,
  type AboutSectionData,
  type AgendaDay,
  type AgendaItem,
  type AgendaSectionData,
  type AgendaSessionTag,
  type CountdownSectionData,
  type CtaBannerSectionData,
  type CustomBlockSectionData,
  type FaqSectionData,
  type FooterSectionData,
  type GallerySectionData,
  type HeroSectionData,
  type HighlightsSectionData,
  type LandingButtonStyle,
  type LandingConfig,
  type LandingCtaLink,
  type LandingDensity,
  type LandingFontPairingId,
  type LandingIconName,
  type LandingNavbarConfig,
  type LandingNavItem,
  type LandingPresetId,
  type LandingRadiusScale,
  type LandingSection,
  type LandingSectionType,
  type LandingSeedInput,
  type LandingSeoConfig,
  type LandingTheme,
  type RegistrationSectionData,
  type SectionAlign,
  type SectionAnimation,
  type SectionBackgroundType,
  type SectionContainerWidth,
  type SectionPadding,
  type SectionStyle,
  type SectionTextTone,
  type SpeakersSectionData,
  type SponsorsSectionData,
  type TicketActionType,
  type TicketsSectionData,
  type VenueSectionData,
} from "./types";

export const MAX_LANDING_SECTIONS = 40;
export const MAX_LANDING_CONFIG_BYTES = 512 * 1024; // 512KB
export const MAX_CUSTOM_CSS_CHARS = 16_000;

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const ICON_SET = new Set<string>(LANDING_ICON_NAMES);
const PRESET_SET = new Set<string>(LANDING_PRESET_IDS);
const FONT_SET = new Set<string>(LANDING_FONT_PAIRING_IDS);
const SECTION_TYPE_SET = new Set<string>(LANDING_SECTION_TYPES);

// ─── Color & WCAG Contrast Utilities ─────────────────────────────────────────

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const cleaned = hex.trim().replace(/^#/, "");
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
  }
  if (cleaned.length === 6 || cleaned.length === 8) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
  }
  return null;
}

function relativeLuminance(rgb: { r: number; g: number; b: number }): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

/** Computes WCAG 2.1 contrast ratio between two hex colors (1..21). */
export function getContrastRatio(fgHex: string, bgHex: string): number {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  if (!fg || !bg) return 1;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

export function isWcagAaContrast(fgHex: string, bgHex: string, largeText = false): boolean {
  return getContrastRatio(fgHex, bgHex) >= (largeText ? 3.0 : 4.5);
}

export function pickReadableForeground(bgHex: string, light = "#FFFFFF", dark = "#0F172A"): string {
  const lightRatio = getContrastRatio(light, bgHex);
  const darkRatio = getContrastRatio(dark, bgHex);
  return lightRatio >= darkRatio ? light : dark;
}

// ─── URL & Embed Sanitizers ──────────────────────────────────────────────────

export interface SanitizeUrlOptions {
  allowHash?: boolean;
  allowRelative?: boolean;
  allowMailtoTel?: boolean;
}

export function sanitizeUrl(value: unknown, options: SanitizeUrlOptions = {}): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;

  const { allowHash = true, allowRelative = true, allowMailtoTel = true } = options;

  if (trimmed.startsWith("#")) {
    return allowHash ? trimmed : null;
  }
  if (trimmed.startsWith("/")) {
    // Reject protocol-relative URLs like //evil.com
    if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return null;
    return allowRelative ? trimmed : null;
  }

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === "https:" || protocol === "http:") {
      return parsed.toString();
    }
    if (allowMailtoTel && (protocol === "mailto:" || protocol === "tel:")) {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeAssetUrl(value: unknown): string | null {
  return sanitizeUrl(value, { allowHash: false, allowRelative: true, allowMailtoTel: false });
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;

export function toYouTubeEmbedUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname.toLowerCase();
    let videoId: string | null = null;

    if (host === "youtu.be") {
      videoId = parsed.pathname.split("/").filter(Boolean)[0] ?? null;
    } else if (
      host === "youtube.com" ||
      host === "www.youtube.com" ||
      host === "m.youtube.com" ||
      host === "youtube-nocookie.com" ||
      host === "www.youtube-nocookie.com"
    ) {
      if (parsed.pathname.startsWith("/embed/")) {
        videoId = parsed.pathname.slice("/embed/".length).split("/")[0] ?? null;
      } else if (parsed.pathname.startsWith("/shorts/")) {
        videoId = parsed.pathname.slice("/shorts/".length).split("/")[0] ?? null;
      } else if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v");
      }
    }

    if (videoId && YOUTUBE_ID_RE.test(videoId)) {
      return `https://www.youtube-nocookie.com/embed/${videoId}`;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeEmbedUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  const yt = toYouTubeEmbedUrl(trimmed);
  if (yt) return yt;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname;

    if (host === "player.vimeo.com" && path.startsWith("/video/")) {
      return parsed.toString();
    }
    if (
      (host === "www.google.com" || host === "maps.google.com") &&
      (path.startsWith("/maps/embed") || (path.startsWith("/maps") && parsed.searchParams.get("output") === "embed"))
    ) {
      return parsed.toString();
    }
    if (
      host === "docs.google.com" &&
      (path.startsWith("/forms/") ||
        path.startsWith("/presentation/") ||
        path.startsWith("/document/") ||
        path.startsWith("/spreadsheets/"))
    ) {
      return parsed.toString();
    }
    if (host === "www.canva.com" || host === "canva.com") {
      return parsed.toString();
    }
    if (host === "www.figma.com" || host === "figma.com") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function buildGoogleMapsEmbedUrl(
  mapsEmbedUrl: string | null | undefined,
  address: string | null | undefined,
): string | null {
  if (mapsEmbedUrl) {
    const safe = sanitizeEmbedUrl(mapsEmbedUrl);
    if (safe && (safe.includes("google.com/maps") || safe.includes("maps.google.com"))) {
      return safe;
    }
  }
  const cleanAddr = typeof address === "string" ? address.trim() : "";
  if (!cleanAddr) return null;
  return `https://maps.google.com/maps?q=${encodeURIComponent(cleanAddr)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
}

// ─── Scoped CSS Sanitizer ────────────────────────────────────────────────────

function scopeCssBlock(css: string, scopePrefix: string): string {
  let out = "";
  let i = 0;
  const len = css.length;

  while (i < len) {
    // Skip whitespace
    while (i < len && /\s/.test(css[i])) {
      out += css[i];
      i += 1;
    }
    if (i >= len) break;

    // Find next `{` or `;`
    let braceIdx = -1;
    let semiIdx = -1;
    for (let j = i; j < len; j++) {
      if (css[j] === "{") {
        braceIdx = j;
        break;
      }
      if (css[j] === ";") {
        semiIdx = j;
        break;
      }
    }

    // Standalone statement like `@layer ...;` (already stripped @import/@charset/@namespace)
    if (semiIdx !== -1 && (braceIdx === -1 || semiIdx < braceIdx)) {
      i = semiIdx + 1;
      continue;
    }
    if (braceIdx === -1) break;

    const prelude = css.slice(i, braceIdx).trim();
    // Find matching closing `}`
    let depth = 0;
    let endIdx = braceIdx;
    for (let j = braceIdx; j < len; j++) {
      if (css[j] === "{") depth += 1;
      else if (css[j] === "}") {
        depth -= 1;
        if (depth === 0) {
          endIdx = j;
          break;
        }
      }
    }
    if (depth !== 0) break;

    const body = css.slice(braceIdx + 1, endIdx);
    i = endIdx + 1;

    if (!prelude) continue;

    if (prelude.startsWith("@")) {
      const lower = prelude.toLowerCase();
      if (lower.startsWith("@media") || lower.startsWith("@container") || lower.startsWith("@supports")) {
        out += `${prelude} {\n${scopeCssBlock(body, scopePrefix)}\n}\n`;
      } else if (lower.startsWith("@keyframes") || lower.startsWith("@-webkit-keyframes")) {
        out += `${prelude} {${body}}\n`;
      }
      // Drop other at-rules (@font-face, @page, @import, etc.)
      continue;
    }

    const scopedSelectors = prelude
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((sel) => {
        if (sel.includes(scopePrefix)) return sel;
        if (sel === ":root" || sel === "html" || sel === "body") return scopePrefix;
        return `${scopePrefix} ${sel}`;
      })
      .join(", ");

    if (scopedSelectors) {
      out += `${scopedSelectors} {${body}}\n`;
    }
  }

  return out;
}

/**
 * Sanitizes author-provided custom CSS and scopes all selectors strictly under `[data-lp-root]`.
 */
export function sanitizeScopedCss(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let css = raw.slice(0, MAX_CUSTOM_CSS_CHARS);
  // Strip comments and any HTML/script/style escape attempts
  css = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<\/?(?:style|script)[^>]*>/gi, "")
    .replace(/<!--|-->/g, "")
    .replace(/</g, "");

  // Strip dangerous CSS directives & legacy execution vectors
  css = css
    .replace(/@(?:import|charset|namespace)\b[^;]*(?:;|$)/gi, "")
    .replace(/expression\s*\(/gi, "/*blocked*/(")
    .replace(/behavior\s*:/gi, "/*blocked*/:")
    .replace(/-moz-binding\s*:/gi, "/*blocked*/:")
    .replace(/url\s*\(\s*['"]?\s*(?:javascript|vbscript|data):[^)]*\)/gi, "none")
    .replace(/javascript\s*:/gi, "")
    .replace(/vbscript\s*:/gi, "");

  return scopeCssBlock(css, "[data-lp-root]").trim();
}

// ─── Size & Structural Validation ────────────────────────────────────────────

export function getLandingConfigByteSize(config: unknown): number {
  const json = typeof config === "string" ? config : JSON.stringify(config ?? {});
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(json).byteLength;
  }
  return Buffer.byteLength(json, "utf8");
}

export function validateLandingConfigSize(
  config: unknown,
): { ok: true; bytes: number } | { ok: false; bytes: number; error: string } {
  const bytes = getLandingConfigByteSize(config);
  if (bytes > MAX_LANDING_CONFIG_BYTES) {
    return {
      ok: false,
      bytes,
      error: `Cấu hình Landing Page vượt giới hạn ${Math.round(MAX_LANDING_CONFIG_BYTES / 1024)}KB (hiện tại ${Math.round(bytes / 1024)}KB).`,
    };
  }
  const obj = asRecord(config);
  if (obj && Array.isArray(obj.sections) && obj.sections.length > MAX_LANDING_SECTIONS) {
    return {
      ok: false,
      bytes,
      error: `Số khối nội dung tối đa là ${MAX_LANDING_SECTIONS} khối.`,
    };
  }
  return { ok: true, bytes };
}

// ─── Primitive Coercion Helpers ──────────────────────────────────────────────

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function cleanStr(value: unknown, fallback = "", maxLen = 500): string {
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, maxLen);
}

function cleanBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function cleanEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function cleanColumns<T extends number>(value: unknown, allowed: readonly T[], fallback: T): T {
  const n = Number(value);
  return (allowed as readonly number[]).includes(n) ? (n as T) : fallback;
}

function cleanIcon(value: unknown, fallback: LandingIconName = "sparkles"): LandingIconName {
  return typeof value === "string" && ICON_SET.has(value) ? (value as LandingIconName) : fallback;
}

function cleanCta(value: unknown, fallback: LandingCtaLink): LandingCtaLink {
  const rec = asRecord(value);
  if (!rec) return fallback;
  const label = cleanStr(rec.label, fallback.label, 80);
  const href = sanitizeUrl(rec.href) ?? fallback.href;
  return { label: label || fallback.label, href };
}

function cleanNullableCta(value: unknown): LandingCtaLink | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const label = cleanStr(rec.label, "", 80);
  if (!label) return null;
  const href = sanitizeUrl(rec.href) ?? "#dang-ky";
  return { label, href };
}

function cleanStringArray(value: unknown, fallback: string[], maxItems = 12, maxLen = 280): string[] {
  if (!Array.isArray(value)) return fallback;
  return value
    .map((item) => cleanStr(item, "", maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function cleanNavItems(value: unknown, maxItems = 12): LandingNavItem[] {
  if (!Array.isArray(value)) return [];
  const out: LandingNavItem[] = [];
  for (const raw of value.slice(0, maxItems)) {
    const rec = asRecord(raw);
    if (!rec) continue;
    const label = cleanStr(rec.label, "", 60);
    const href = sanitizeUrl(rec.href);
    if (!label || !href) continue;
    out.push({ id: cleanStr(rec.id, createItemId("nav"), 64), label, href });
  }
  return out;
}

// ─── Section Style & Per-Block Sanitizers ────────────────────────────────────

const BG_TYPES: readonly SectionBackgroundType[] = [
  "inherit", "surface", "surfaceAlt", "primary", "dark", "custom_color", "gradient", "image",
];
const PADDINGS: readonly SectionPadding[] = ["none", "sm", "md", "lg", "xl"];
const WIDTHS: readonly SectionContainerWidth[] = ["narrow", "default", "wide", "full"];
const ALIGNS: readonly SectionAlign[] = ["left", "center"];
const ANIMS: readonly SectionAnimation[] = ["none", "fade-up", "fade-in", "scale-in"];
const TONES: readonly SectionTextTone[] = ["auto", "light", "dark"];

function sanitizeSectionStyle(raw: unknown, fallback: SectionStyle): SectionStyle {
  const rec = asRecord(raw);
  if (!rec) return { ...fallback };
  const opacityNum = Number(rec.overlayOpacity);
  return {
    backgroundType: cleanEnum(rec.backgroundType, BG_TYPES, fallback.backgroundType),
    customBg: rec.customBg ? sanitizeHexColor(rec.customBg, fallback.customBg ?? "#FFFFFF") : fallback.customBg,
    gradientFrom: rec.gradientFrom ? sanitizeHexColor(rec.gradientFrom, fallback.gradientFrom ?? "#0F4C5C") : fallback.gradientFrom,
    gradientTo: rec.gradientTo ? sanitizeHexColor(rec.gradientTo, fallback.gradientTo ?? "#0B3240") : fallback.gradientTo,
    backgroundImageUrl: sanitizeAssetUrl(rec.backgroundImageUrl) ?? null,
    overlayOpacity: Number.isFinite(opacityNum) ? Math.max(0, Math.min(90, Math.round(opacityNum))) : (fallback.overlayOpacity ?? 55),
    textTone: cleanEnum(rec.textTone, TONES, fallback.textTone ?? "auto"),
    paddingY: cleanEnum(rec.paddingY, PADDINGS, fallback.paddingY),
    containerWidth: cleanEnum(rec.containerWidth, WIDTHS, fallback.containerWidth),
    align: cleanEnum(rec.align, ALIGNS, fallback.align),
    animation: cleanEnum(rec.animation, ANIMS, fallback.animation),
  };
}

function sanitizeIsoOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return Number.isNaN(Date.parse(trimmed)) ? null : trimmed.slice(0, 64);
}

function sanitizeSectionData(
  type: LandingSectionType,
  raw: unknown,
  fallback: LandingSection["data"],
): LandingSection["data"] {
  const rec = asRecord(raw) ?? {};

  switch (type) {
    case "hero": {
      const fb = fallback as HeroSectionData;
      const data: HeroSectionData = {
        variant: cleanEnum(rec.variant, ["split", "centered", "fullbleed", "editorial"] as const, fb.variant),
        badge: cleanStr(rec.badge, fb.badge, 120),
        headline: cleanStr(rec.headline, fb.headline, 220),
        subheadline: cleanStr(rec.subheadline, fb.subheadline, 600),
        eventDateLabel: cleanStr(rec.eventDateLabel, fb.eventDateLabel, 100),
        eventTimeLabel: cleanStr(rec.eventTimeLabel, fb.eventTimeLabel, 100),
        venueLabel: cleanStr(rec.venueLabel, fb.venueLabel, 200),
        showCountdown: cleanBool(rec.showCountdown, fb.showCountdown),
        countdownTargetIso: rec.countdownTargetIso === undefined ? fb.countdownTargetIso : sanitizeIsoOrNull(rec.countdownTargetIso),
        primaryCta: cleanCta(rec.primaryCta, fb.primaryCta),
        secondaryCta: rec.secondaryCta === undefined ? fb.secondaryCta : cleanNullableCta(rec.secondaryCta),
        mediaType: cleanEnum(rec.mediaType, ["image", "video", "card", "none"] as const, fb.mediaType),
        mediaUrl: sanitizeAssetUrl(rec.mediaUrl) ?? (rec.mediaType === "video" ? toYouTubeEmbedUrl(rec.mediaUrl) : null),
        mediaAlt: cleanStr(rec.mediaAlt, fb.mediaAlt, 180),
        videoPosterUrl: sanitizeAssetUrl(rec.videoPosterUrl),
        highlightChips: cleanStringArray(rec.highlightChips, fb.highlightChips, 6, 80),
      };
      return data;
    }

    case "countdown": {
      const fb = fallback as CountdownSectionData;
      const data: CountdownSectionData = {
        variant: cleanEnum(rec.variant, ["bar", "cards", "minimal"] as const, fb.variant),
        title: cleanStr(rec.title, fb.title, 160),
        subtitle: cleanStr(rec.subtitle, fb.subtitle, 240),
        targetIso: rec.targetIso === undefined ? fb.targetIso : sanitizeIsoOrNull(rec.targetIso),
        expiredMessage: cleanStr(rec.expiredMessage, fb.expiredMessage, 200),
        ctaLabel: cleanStr(rec.ctaLabel, fb.ctaLabel ?? "", 80) || undefined,
        ctaHref: sanitizeUrl(rec.ctaHref) ?? fb.ctaHref,
      };
      return data;
    }

    case "highlights": {
      const fb = fallback as HighlightsSectionData;
      const stats = Array.isArray(rec.stats)
        ? rec.stats.slice(0, 8).map((s) => {
            const r = asRecord(s) ?? {};
            return {
              id: cleanStr(r.id, createItemId("stat"), 64),
              value: cleanStr(r.value, "0", 24),
              suffix: cleanStr(r.suffix, "", 24) || undefined,
              label: cleanStr(r.label, "Chỉ số", 80),
            };
          })
        : fb.stats;
      const features = Array.isArray(rec.features)
        ? rec.features.slice(0, 12).map((f) => {
            const r = asRecord(f) ?? {};
            return {
              id: cleanStr(r.id, createItemId("feat"), 64),
              icon: cleanIcon(r.icon, "sparkles"),
              title: cleanStr(r.title, "Điểm nổi bật", 120),
              description: cleanStr(r.description, "", 400),
            };
          })
        : fb.features;
      const data: HighlightsSectionData = {
        variant: cleanEnum(rec.variant, ["stats_only", "cards_only", "stats_and_cards"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 180),
        subheading: cleanStr(rec.subheading, fb.subheading, 400),
        stats,
        features,
        columns: cleanColumns(rec.columns, [2, 3, 4] as const, fb.columns),
      };
      return data;
    }

    case "about": {
      const fb = fallback as AboutSectionData;
      const calloutRec = asRecord(rec.callout);
      const data: AboutSectionData = {
        variant: cleanEnum(
          rec.variant,
          ["split_image_right", "split_image_left", "single_column", "editorial_callout"] as const,
          fb.variant,
        ),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 200),
        paragraphs: cleanStringArray(rec.paragraphs, fb.paragraphs, 10, 1500),
        bullets: cleanStringArray(rec.bullets, fb.bullets, 12, 300),
        imageUrl: sanitizeAssetUrl(rec.imageUrl),
        imageCaption: cleanStr(rec.imageCaption, fb.imageCaption, 180),
        callout: calloutRec
          ? {
              enabled: cleanBool(calloutRec.enabled, fb.callout.enabled),
              badge: cleanStr(calloutRec.badge, fb.callout.badge, 80),
              title: cleanStr(calloutRec.title, fb.callout.title, 180),
              body: cleanStr(calloutRec.body, fb.callout.body, 800),
            }
          : fb.callout,
        cta: rec.cta === undefined ? fb.cta : cleanNullableCta(rec.cta),
      };
      return data;
    }

    case "agenda": {
      const fb = fallback as AgendaSectionData;
      const tagOptions: readonly AgendaSessionTag[] = ["keynote", "session", "break", "gala", "registration"];
      const days: AgendaDay[] = Array.isArray(rec.days)
        ? rec.days.slice(0, 7).map((d, idx) => {
            const dr = asRecord(d) ?? {};
            const items: AgendaItem[] = Array.isArray(dr.items)
              ? dr.items.slice(0, 40).map((it) => {
                  const ir = asRecord(it) ?? {};
                  return {
                    id: cleanStr(ir.id, createItemId("ag"), 64),
                    startTime: cleanStr(ir.startTime, "08:00", 20),
                    endTime: cleanStr(ir.endTime, "09:00", 20),
                    title: cleanStr(ir.title, "Phiên báo cáo", 220),
                    hall: cleanStr(ir.hall, "", 80) || undefined,
                    track: cleanStr(ir.track, "", 80) || undefined,
                    speakerNames: cleanStr(ir.speakerNames, "", 200) || undefined,
                    description: cleanStr(ir.description, "", 800) || undefined,
                    tag: ir.tag ? cleanEnum(ir.tag, tagOptions, "session") : undefined,
                  };
                })
              : [];
            return {
              id: cleanStr(dr.id, createItemId("day"), 64),
              label: cleanStr(dr.label, `Ngày ${idx + 1}`, 80),
              dateLabel: cleanStr(dr.dateLabel, "", 60),
              tracks: cleanStringArray(dr.tracks, [], 10, 60),
              items,
            };
          })
        : fb.days;

      const data: AgendaSectionData = {
        variant: cleanEnum(rec.variant, ["timeline", "cards", "compact_table"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 180),
        subheading: cleanStr(rec.subheading, fb.subheading, 400),
        brochurePdfUrl: sanitizeAssetUrl(rec.brochurePdfUrl),
        days,
      };
      return data;
    }

    case "speakers": {
      const fb = fallback as SpeakersSectionData;
      const items = Array.isArray(rec.items)
        ? rec.items.slice(0, 60).map((s) => {
            const r = asRecord(s) ?? {};
            return {
              id: cleanStr(r.id, createItemId("spk"), 64),
              name: cleanStr(r.name, "Báo cáo viên", 120),
              academicTitle: cleanStr(r.academicTitle, "", 60),
              role: cleanStr(r.role, "", 120),
              organization: cleanStr(r.organization, "", 160),
              topic: cleanStr(r.topic, "", 240) || undefined,
              bio: cleanStr(r.bio, "", 1200) || undefined,
              avatarUrl: sanitizeAssetUrl(r.avatarUrl),
              featured: cleanBool(r.featured, false),
            };
          })
        : fb.items;
      const data: SpeakersSectionData = {
        variant: cleanEnum(rec.variant, ["grid", "featured_keynotes", "compact_list"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 180),
        subheading: cleanStr(rec.subheading, fb.subheading, 400),
        columns: cleanColumns(rec.columns, [2, 3, 4] as const, fb.columns),
        showBioModal: cleanBool(rec.showBioModal, fb.showBioModal),
        items,
      };
      return data;
    }

    case "tickets": {
      const fb = fallback as TicketsSectionData;
      const actionTypes: readonly TicketActionType[] = ["scroll_registration", "switch_form", "external_url"];
      const tiers = Array.isArray(rec.tiers)
        ? rec.tiers.slice(0, 12).map((t) => {
            const r = asRecord(t) ?? {};
            return {
              id: cleanStr(r.id, createItemId("tier"), 64),
              name: cleanStr(r.name, "Gói tham dự", 120),
              badge: cleanStr(r.badge, "", 48) || undefined,
              priceLabel: cleanStr(r.priceLabel, "Miễn phí", 48),
              originalPriceLabel: cleanStr(r.originalPriceLabel, "", 48) || undefined,
              description: cleanStr(r.description, "", 320),
              features: cleanStringArray(r.features, [], 15, 200),
              highlighted: cleanBool(r.highlighted, false),
              soldOut: cleanBool(r.soldOut, false),
              ctaLabel: cleanStr(r.ctaLabel, "Chọn gói này", 60),
              actionType: cleanEnum(r.actionType, actionTypes, "scroll_registration"),
              targetSurveyId: cleanStr(r.targetSurveyId, "", 64) || null,
              prefillQuestionId: cleanStr(r.prefillQuestionId, "", 64) || null,
              prefillOptionValue: cleanStr(r.prefillOptionValue, "", 200) || null,
              externalUrl: sanitizeUrl(r.externalUrl),
            };
          })
        : fb.tiers;
      const data: TicketsSectionData = {
        variant: cleanEnum(rec.variant, ["cards", "comparison_strip"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 180),
        subheading: cleanStr(rec.subheading, fb.subheading, 400),
        currency: cleanStr(rec.currency, fb.currency, 16),
        footnote: cleanStr(rec.footnote, fb.footnote, 400),
        tiers,
      };
      return data;
    }

    case "registration": {
      const fb = fallback as RegistrationSectionData;
      const data: RegistrationSectionData = {
        variant: cleanEnum(rec.variant, ["split", "centered_card", "modal_trigger"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 180),
        subheading: cleanStr(rec.subheading, fb.subheading, 500),
        surveyId: cleanStr(rec.surveyId, "", 64) || null,
        hideFormHeader: cleanBool(rec.hideFormHeader, fb.hideFormHeader),
        trustBadges: cleanStringArray(rec.trustBadges, fb.trustBadges, 6, 140),
        paymentNote: cleanStr(rec.paymentNote, fb.paymentNote, 600),
        supportHotline: cleanStr(rec.supportHotline, fb.supportHotline, 60),
        supportEmail: cleanStr(rec.supportEmail, fb.supportEmail, 120),
        supportZaloUrl: sanitizeUrl(rec.supportZaloUrl),
        modalButtonLabel: cleanStr(rec.modalButtonLabel, fb.modalButtonLabel ?? "Mở biểu mẫu đăng ký", 80),
      };
      return data;
    }

    case "venue": {
      const fb = fallback as VenueSectionData;
      const travelNotes = Array.isArray(rec.travelNotes)
        ? rec.travelNotes.slice(0, 8).map((n) => {
            const r = asRecord(n) ?? {};
            return {
              id: cleanStr(r.id, createItemId("note"), 64),
              icon: cleanIcon(r.icon, "map-pin"),
              title: cleanStr(r.title, "Lưu ý", 120),
              detail: cleanStr(r.detail, "", 400),
            };
          })
        : fb.travelNotes;
      const galleryUrls = Array.isArray(rec.galleryUrls)
        ? rec.galleryUrls.map((u) => sanitizeAssetUrl(u)).filter((u): u is string => Boolean(u)).slice(0, 8)
        : fb.galleryUrls;
      const data: VenueSectionData = {
        variant: cleanEnum(rec.variant, ["split_map", "stacked_map", "cards"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 180),
        venueName: cleanStr(rec.venueName, fb.venueName, 200),
        address: cleanStr(rec.address, fb.address, 300),
        dateTimeSummary: cleanStr(rec.dateTimeSummary, fb.dateTimeSummary, 160),
        mapsEmbedUrl: sanitizeEmbedUrl(rec.mapsEmbedUrl),
        directionsUrl: sanitizeUrl(rec.directionsUrl),
        travelNotes,
        galleryUrls,
      };
      return data;
    }

    case "sponsors": {
      const fb = fallback as SponsorsSectionData;
      const tiers = Array.isArray(rec.tiers)
        ? rec.tiers.slice(0, 10).map((t) => {
            const r = asRecord(t) ?? {};
            const items = Array.isArray(r.items)
              ? r.items.slice(0, 30).map((it) => {
                  const ir = asRecord(it) ?? {};
                  return {
                    id: cleanStr(ir.id, createItemId("sp"), 64),
                    name: cleanStr(ir.name, "Đối tác", 120),
                    logoUrl: sanitizeAssetUrl(ir.logoUrl) ?? "",
                    websiteUrl: sanitizeUrl(ir.websiteUrl),
                  };
                })
              : [];
            return {
              id: cleanStr(r.id, createItemId("stier"), 64),
              tierName: cleanStr(r.tierName, "Nhà tài trợ", 100),
              size: cleanEnum(r.size, ["lg", "md", "sm"] as const, "md"),
              items,
            };
          })
        : fb.tiers;
      const data: SponsorsSectionData = {
        variant: cleanEnum(rec.variant, ["tiered", "unified_grid", "marquee"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 180),
        subheading: cleanStr(rec.subheading, fb.subheading, 400),
        grayscale: cleanBool(rec.grayscale, fb.grayscale),
        tiers,
      };
      return data;
    }

    case "gallery": {
      const fb = fallback as GallerySectionData;
      const items = Array.isArray(rec.items)
        ? rec.items
            .slice(0, 36)
            .map((it) => {
              const r = asRecord(it) ?? {};
              const mediaType = cleanEnum(r.mediaType, ["image", "youtube"] as const, "image");
              const url =
                mediaType === "youtube"
                  ? toYouTubeEmbedUrl(r.url) ?? sanitizeEmbedUrl(r.url)
                  : sanitizeAssetUrl(r.url);
              if (!url) return null;
              return {
                id: cleanStr(r.id, createItemId("gal"), 64),
                mediaType,
                url,
                caption: cleanStr(r.caption, "", 180) || undefined,
                alt: cleanStr(r.alt, "", 180) || undefined,
              };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null)
        : fb.items;
      const data: GallerySectionData = {
        variant: cleanEnum(rec.variant, ["masonry_grid", "uniform_grid", "carousel"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 180),
        subheading: cleanStr(rec.subheading, fb.subheading, 400),
        columns: cleanColumns(rec.columns, [2, 3, 4] as const, fb.columns),
        items,
      };
      return data;
    }

    case "faq": {
      const fb = fallback as FaqSectionData;
      const items = Array.isArray(rec.items)
        ? rec.items.slice(0, 30).map((it) => {
            const r = asRecord(it) ?? {};
            return {
              id: cleanStr(r.id, createItemId("faq"), 64),
              question: cleanStr(r.question, "Câu hỏi", 240),
              answer: cleanStr(r.answer, "", 1500),
            };
          })
        : fb.items;
      const data: FaqSectionData = {
        variant: cleanEnum(rec.variant, ["accordion", "two_column"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 180),
        subheading: cleanStr(rec.subheading, fb.subheading, 400),
        items,
      };
      return data;
    }

    case "cta_banner": {
      const fb = fallback as CtaBannerSectionData;
      const data: CtaBannerSectionData = {
        variant: cleanEnum(rec.variant, ["centered", "split", "floating_card"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 200),
        subheading: cleanStr(rec.subheading, fb.subheading, 400),
        primaryCta: cleanCta(rec.primaryCta, fb.primaryCta),
        secondaryCta: rec.secondaryCta === undefined ? fb.secondaryCta : cleanNullableCta(rec.secondaryCta),
      };
      return data;
    }

    case "footer": {
      const fb = fallback as FooterSectionData;
      const data: FooterSectionData = {
        variant: cleanEnum(rec.variant, ["columns", "minimal_centered"] as const, fb.variant),
        organizerName: cleanStr(rec.organizerName, fb.organizerName, 180),
        organizerDescription: cleanStr(rec.organizerDescription, fb.organizerDescription, 500),
        logoUrl: sanitizeAssetUrl(rec.logoUrl),
        contactEmail: cleanStr(rec.contactEmail, fb.contactEmail, 120),
        contactPhone: cleanStr(rec.contactPhone, fb.contactPhone, 60),
        contactAddress: cleanStr(rec.contactAddress, fb.contactAddress, 260),
        zaloUrl: sanitizeUrl(rec.zaloUrl),
        facebookUrl: sanitizeUrl(rec.facebookUrl),
        websiteUrl: sanitizeUrl(rec.websiteUrl),
        quickLinks: rec.quickLinks === undefined ? fb.quickLinks : cleanNavItems(rec.quickLinks, 10),
        copyright: cleanStr(rec.copyright, fb.copyright, 200),
        showPoweredBy: cleanBool(rec.showPoweredBy, fb.showPoweredBy),
      };
      return data;
    }

    case "custom_block": {
      const fb = fallback as CustomBlockSectionData;
      const cards = Array.isArray(rec.cards)
        ? rec.cards.slice(0, 12).map((c) => {
            const r = asRecord(c) ?? {};
            return {
              id: cleanStr(r.id, createItemId("card"), 64),
              title: cleanStr(r.title, "Mục nội dung", 140),
              body: cleanStr(r.body, "", 800),
              imageUrl: sanitizeAssetUrl(r.imageUrl),
              linkLabel: cleanStr(r.linkLabel, "", 60) || undefined,
              linkUrl: sanitizeUrl(r.linkUrl),
            };
          })
        : fb.cards;
      const documents = Array.isArray(rec.documents)
        ? rec.documents
            .slice(0, 20)
            .map((doc) => {
              const r = asRecord(doc) ?? {};
              const fileUrl = sanitizeAssetUrl(r.fileUrl);
              if (!fileUrl) return null;
              return {
                id: cleanStr(r.id, createItemId("doc"), 64),
                title: cleanStr(r.title, "Tài liệu PDF", 180),
                fileSizeLabel: cleanStr(r.fileSizeLabel, "", 40) || undefined,
                fileUrl,
              };
            })
            .filter((d): d is NonNullable<typeof d> => d !== null)
        : fb.documents;
      const data: CustomBlockSectionData = {
        variant: cleanEnum(rec.variant, ["cards_grid", "embed_video", "pdf_downloads", "iframe_embed"] as const, fb.variant),
        eyebrow: cleanStr(rec.eyebrow, fb.eyebrow, 80),
        heading: cleanStr(rec.heading, fb.heading, 180),
        subheading: cleanStr(rec.subheading, fb.subheading, 400),
        columns: cleanColumns(rec.columns, [1, 2, 3] as const, fb.columns),
        cards,
        embedUrl: sanitizeEmbedUrl(rec.embedUrl),
        embedAspect: cleanEnum(rec.embedAspect, ["16/9", "4/3", "tall"] as const, fb.embedAspect),
        documents,
      };
      return data;
    }
  }
}

// ─── Full LandingConfig Sanitizer ────────────────────────────────────────────

export function isEmptyLandingConfig(raw: unknown): boolean {
  const rec = asRecord(raw);
  if (!rec) return true;
  if (!Array.isArray(rec.sections) || rec.sections.length === 0) {
    return Object.keys(rec).length === 0 || rec.version === undefined;
  }
  return false;
}

/**
 * Deeply validates, normalizes, and sanitizes an unknown JSONB payload into a guaranteed-safe `LandingConfig` v1.
 * Safe for both server persistence (PATCH API) and public/editor rendering.
 */
export function sanitizeLandingConfig(
  raw: unknown,
  fallbackSeed?: Partial<LandingSeedInput>,
): LandingConfig {
  const seed: LandingSeedInput = {
    name: fallbackSeed?.name?.trim() || "Hội nghị Khoa học 2026",
    description: fallbackSeed?.description ?? null,
    eventDate: fallbackSeed?.eventDate ?? null,
    eventEndDate: fallbackSeed?.eventEndDate ?? null,
    venueName: fallbackSeed?.venueName ?? null,
    primarySurveyId: fallbackSeed?.primarySurveyId ?? null,
    presetId: fallbackSeed?.presetId,
    organizerName: fallbackSeed?.organizerName ?? null,
    contactEmail: fallbackSeed?.contactEmail ?? null,
  };

  if (isEmptyLandingConfig(raw)) {
    return buildDefaultLandingConfig(seed);
  }

  const rec = asRecord(raw) ?? {};
  const presetId: LandingPresetId =
    typeof rec.presetId === "string" && PRESET_SET.has(rec.presetId)
      ? (rec.presetId as LandingPresetId)
      : seed.presetId ?? "medical-cme";

  const preset = getLandingPreset(presetId);
  const base = buildDefaultLandingConfig({ ...seed, presetId });

  // Theme
  const themeRec = asRecord(rec.theme) ?? {};
  const colorsRec = asRecord(themeRec.colors) ?? {};
  const baseColors = preset.theme.colors;
  const primary = sanitizeHexColor(colorsRec.primary, baseColors.primary);
  const accent = sanitizeHexColor(colorsRec.accent, baseColors.accent);
  const theme: LandingTheme = {
    mode: cleanEnum(themeRec.mode, ["light", "dark"] as const, preset.theme.mode),
    colors: {
      primary,
      primaryFg: sanitizeHexColor(colorsRec.primaryFg, pickReadableForeground(primary)),
      accent,
      accentFg: sanitizeHexColor(colorsRec.accentFg, pickReadableForeground(accent)),
      background: sanitizeHexColor(colorsRec.background, baseColors.background),
      surface: sanitizeHexColor(colorsRec.surface, baseColors.surface),
      surfaceAlt: sanitizeHexColor(colorsRec.surfaceAlt, baseColors.surfaceAlt),
      text: sanitizeHexColor(colorsRec.text, baseColors.text),
      muted: sanitizeHexColor(colorsRec.muted, baseColors.muted),
      border: sanitizeHexColor(colorsRec.border, baseColors.border),
    },
    fontPairing:
      typeof themeRec.fontPairing === "string" && FONT_SET.has(themeRec.fontPairing)
        ? (themeRec.fontPairing as LandingFontPairingId)
        : preset.theme.fontPairing,
    radius: cleanEnum<LandingRadiusScale>(
      themeRec.radius,
      ["none", "sm", "md", "lg", "full"] as const,
      preset.theme.radius,
    ),
    density: cleanEnum<LandingDensity>(
      themeRec.density,
      ["compact", "comfortable", "spacious"] as const,
      preset.theme.density,
    ),
    buttonStyle: cleanEnum<LandingButtonStyle>(
      themeRec.buttonStyle,
      ["solid", "outline", "soft", "pill"] as const,
      preset.theme.buttonStyle,
    ),
    animationsEnabled: cleanBool(themeRec.animationsEnabled, preset.theme.animationsEnabled),
  };

  // Navbar
  const navRec = asRecord(rec.navbar) ?? {};
  const navbar: LandingNavbarConfig = {
    enabled: cleanBool(navRec.enabled, base.navbar.enabled),
    sticky: cleanBool(navRec.sticky, base.navbar.sticky),
    transparentOnHero: cleanBool(navRec.transparentOnHero, base.navbar.transparentOnHero),
    brandName: cleanStr(navRec.brandName, base.navbar.brandName, 140),
    logoUrl: sanitizeAssetUrl(navRec.logoUrl),
    secondaryLogoUrl: sanitizeAssetUrl(navRec.secondaryLogoUrl),
    autoSyncNav: cleanBool(navRec.autoSyncNav, base.navbar.autoSyncNav),
    customLinks: cleanNavItems(navRec.customLinks, 10),
    showCta: cleanBool(navRec.showCta, base.navbar.showCta),
    ctaLabel: cleanStr(navRec.ctaLabel, base.navbar.ctaLabel, 60),
    ctaHref: sanitizeUrl(navRec.ctaHref) ?? base.navbar.ctaHref,
  };

  // SEO
  const seoRec = asRecord(rec.seo) ?? {};
  const seo: LandingSeoConfig = {
    title: cleanStr(seoRec.title, base.seo.title, 160),
    description: cleanStr(seoRec.description, base.seo.description, 320),
    ogImageUrl: sanitizeAssetUrl(seoRec.ogImageUrl),
    faviconUrl: sanitizeAssetUrl(seoRec.faviconUrl),
    keywords: cleanStr(seoRec.keywords, base.seo.keywords ?? "", 260) || undefined,
  };

  // Sections
  const rawSections = Array.isArray(rec.sections) ? rec.sections.slice(0, MAX_LANDING_SECTIONS) : null;
  const seenIds = new Set<string>();
  const seenAnchors = new Set<string>();
  const sections: LandingSection[] = [];

  if (rawSections) {
    for (const rawSec of rawSections) {
      const sRec = asRecord(rawSec);
      if (!sRec || typeof sRec.type !== "string" || !SECTION_TYPE_SET.has(sRec.type)) continue;
      const type = sRec.type as LandingSectionType;
      const defaultSec = createDefaultSection(type, { ...seed, presetId });

      let id = cleanStr(sRec.id, defaultSec.id, 64);
      if (!id || seenIds.has(id)) {
        id = createItemId(`sec_${type}`);
      }
      seenIds.add(id);

      const baseAnchor = slugifyAnchor(cleanStr(sRec.anchor, defaultSec.anchor, 64), defaultSec.anchor);
      let anchor = baseAnchor;
      let suffix = 2;
      while (seenAnchors.has(anchor)) {
        anchor = `${baseAnchor}-${suffix}`;
        suffix += 1;
      }
      seenAnchors.add(anchor);

      const section = {
        id,
        type,
        anchor,
        navLabel: cleanStr(sRec.navLabel, defaultSec.navLabel ?? "", 40),
        visible: cleanBool(sRec.visible, true),
        locked: cleanBool(sRec.locked, false) || undefined,
        style: sanitizeSectionStyle(sRec.style, { ...DEFAULT_SECTION_STYLE, ...defaultSec.style }),
        data: sanitizeSectionData(type, sRec.data, defaultSec.data),
      } as LandingSection;

      sections.push(section);
    }
  }

  return {
    version: 1,
    presetId,
    theme,
    navbar,
    seo,
    customCss: sanitizeScopedCss(rec.customCss),
    sections: rawSections ? sections : base.sections,
  };
}
