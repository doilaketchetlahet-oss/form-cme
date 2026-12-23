import { slugifyVietnamese } from "@/lib/landing/slug";
import {
  buildDefaultHsccConfig,
  buildDefaultHsccRegisterCardConfig,
  HSCC_THEME_PRESETS,
} from "./defaults";
import { parseYouTubeUrl } from "./media";
import { formatVietnamDateRange } from "./program";
import type {
  HsccNewsItem,
  HsccPostTestConfig,
  HsccRegisterCardAlign,
  HsccRegisterCardBadge,
  HsccRegisterCardBadgeIcon,
  HsccRegisterCardBannerHeight,
  HsccRegisterCardBuiltinPillKey,
  HsccRegisterCardConfig,
  HsccRegisterCardLayout,
  HsccRegisterCardPillsLayout,
  HsccRegisterCardPillsPosition,
  HsccSeedInput,
  HsccSiteConfig,
  HsccSponsorItem,
  HsccThemeColors,
  HsccThemePresetId,
  HsccVideoItem,
  HsccWatchOnlineConfig,
} from "./types";

export const MAX_HSCC_CONFIG_BYTES = 256 * 1024;
export const MAX_HSCC_SPONSORS = 40;
export const MAX_HSCC_VIDEOS = 20;
export const MAX_HSCC_NEWS = 40;
export const MAX_HSCC_REGISTER_CARD_BADGES = 8;
export const BUILTIN_REGISTER_PILL_KEYS: readonly HsccRegisterCardBuiltinPillKey[] = [
  "date",
  "venue",
  "hotline",
  "email",
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_PRESETS = new Set<HsccThemePresetId>([
  "botanical-green",
  "coastal-blue",
  "royal-navy",
  "crimson-gala",
  "ocean-teal",
]);
const VALID_CARD_LAYOUTS = new Set<HsccRegisterCardLayout>([
  "classic",
  "banner_top",
  "cover_overlay",
  "banner_only",
]);
const VALID_BANNER_HEIGHTS = new Set<HsccRegisterCardBannerHeight>([
  "auto",
  "compact",
  "medium",
  "tall",
]);
const VALID_CARD_ALIGNS = new Set<HsccRegisterCardAlign>(["left", "center"]);
const VALID_PILLS_POSITIONS = new Set<HsccRegisterCardPillsPosition>([
  "below_subtitle",
  "above_subtitle",
  "above_title",
]);
const VALID_PILLS_LAYOUTS = new Set<HsccRegisterCardPillsLayout>([
  "wrap",
  "compact_row",
  "stack",
  "grid_2",
]);
const VALID_BUILTIN_PILL_KEYS = new Set<string>(BUILTIN_REGISTER_PILL_KEYS);
const VALID_BADGE_ICONS = new Set<HsccRegisterCardBadgeIcon>([
  "calendar",
  "map_pin",
  "phone",
  "mail",
  "award",
  "clock",
  "info",
  "link",
  "sparkles",
  "none",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cleanStr(value: unknown, fallback: string, maxLen = 400): string {
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, maxLen);
}

function cleanMultiline(value: unknown, fallback: string, maxLen = 1200): string {
  if (typeof value !== "string") return fallback;
  return value.replace(/\r\n/g, "\n").trim().slice(0, maxLen);
}

function cleanBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function sanitizeOptionalHexColor(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : "";
}

/**
 * Strictly allows root-relative paths (excluding protocol-relative //),
 * in-page anchors (#...), http(s), mailto, and tel URLs.
 * Blocks javascript:, data:, vbscript:, and malformed schemes.
 */
export function sanitizeHsccUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return "";
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return "";
  if (trimmed.startsWith("#")) return trimmed;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (/^(?:mailto:|tel:)/i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

/**
 * Strictly allows root-relative image paths (excluding //) or http(s) URLs.
 * Blocks data:, javascript:, vbscript: schemes.
 */
export function sanitizeHsccImageUrl(raw: unknown, fallback = ""): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.length > 2048 || /[\u0000-\u001F\u007F]/.test(trimmed)) return fallback;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function slugifySpeakerName(name: string, fallback = "dien-gia"): string {
  const base = slugifyVietnamese(name, fallback);
  return base.slice(0, 100) || fallback;
}

export function isEmptyHsccConfig(raw: unknown): boolean {
  if (!isRecord(raw)) return true;
  if (Object.keys(raw).length === 0) return true;
  return !isRecord(raw.hero) && !isRecord(raw.navbar);
}

function sanitizeColors(
  rawColors: unknown,
  fallbackColors: HsccThemeColors,
): HsccThemeColors {
  const c = isRecord(rawColors) ? rawColors : {};
  return {
    pageBg: sanitizeHexColor(c.pageBg, fallbackColors.pageBg),
    navbarBg: sanitizeHexColor(c.navbarBg, fallbackColors.navbarBg),
    navbarBorder: sanitizeHexColor(c.navbarBorder, fallbackColors.navbarBorder),
    primary: sanitizeHexColor(c.primary, fallbackColors.primary),
    primaryDark: sanitizeHexColor(c.primaryDark, fallbackColors.primaryDark),
    accentCrimson: sanitizeHexColor(c.accentCrimson, fallbackColors.accentCrimson),
    accentBlue: sanitizeHexColor(c.accentBlue, fallbackColors.accentBlue),
    ctaBg: sanitizeHexColor(c.ctaBg, fallbackColors.ctaBg),
    ctaHover: sanitizeHexColor(c.ctaHover, fallbackColors.ctaHover),
    cardBorder: sanitizeHexColor(c.cardBorder, fallbackColors.cardBorder),
    overviewCellBg: sanitizeHexColor(c.overviewCellBg, fallbackColors.overviewCellBg),
  };
}

function sanitizeSponsors(rawItems: unknown): HsccSponsorItem[] {
  if (!Array.isArray(rawItems)) return [];
  const items: HsccSponsorItem[] = [];
  const seenIds = new Set<string>();
  for (let idx = 0; idx < rawItems.length && items.length < MAX_HSCC_SPONSORS; idx++) {
    const entry = rawItems[idx];
    if (!isRecord(entry)) continue;
    const name = cleanStr(entry.name, "", 160);
    const logoUrl = sanitizeHsccImageUrl(entry.logoUrl, "");
    if (!name && !logoUrl) continue;
    const rawId = cleanStr(entry.id, `sponsor-${idx + 1}`, 64).replace(/[^a-zA-Z0-9_-]/g, "");
    let id = rawId || `sponsor-${idx + 1}`;
    if (seenIds.has(id)) id = `${id}-${idx + 1}`;
    seenIds.add(id);
    const tier = cleanStr(entry.tier, "", 60);
    const websiteUrl = sanitizeHsccUrl(entry.websiteUrl);
    items.push({
      id,
      name: name || `Nhà tài trợ ${items.length + 1}`,
      ...(tier ? { tier } : {}),
      logoUrl,
      ...(websiteUrl ? { websiteUrl } : {}),
    });
  }
  return items;
}

function sanitizeVideoItems(rawItems: unknown): HsccVideoItem[] {
  if (!Array.isArray(rawItems)) return [];
  const items: HsccVideoItem[] = [];
  const seenIds = new Set<string>();
  for (let idx = 0; idx < rawItems.length && items.length < MAX_HSCC_VIDEOS; idx++) {
    const entry = rawItems[idx];
    if (!isRecord(entry)) continue;
    const title = cleanStr(entry.title, "", 200);
    const description = cleanMultiline(entry.description, "", 600);
    const rawUrl = typeof entry.youtubeUrl === "string" ? entry.youtubeUrl : "";
    const parsedYt = parseYouTubeUrl(rawUrl);
    const safeRaw = sanitizeHsccUrl(rawUrl);
    const youtubeUrl = parsedYt
      ? (/^https?:\/\//i.test(safeRaw) ? safeRaw : parsedYt.watchUrl)
      : (/^https?:\/\//i.test(safeRaw) ? safeRaw : "");
    if (!title && !youtubeUrl) continue;
    const rawId = cleanStr(entry.id, `video-${idx + 1}`, 64).replace(/[^a-zA-Z0-9_-]/g, "");
    let id = rawId || `video-${idx + 1}`;
    if (seenIds.has(id)) id = `${id}-${idx + 1}`;
    seenIds.add(id);
    items.push({
      id,
      title: title || `Video ${items.length + 1}`,
      ...(description ? { description } : {}),
      youtubeUrl,
    });
  }
  return items;
}

function sanitizeNewsItems(rawItems: unknown): HsccNewsItem[] {
  if (!Array.isArray(rawItems)) return [];
  const items: HsccNewsItem[] = [];
  const seenIds = new Set<string>();
  for (let idx = 0; idx < rawItems.length && items.length < MAX_HSCC_NEWS; idx++) {
    const entry = rawItems[idx];
    if (!isRecord(entry)) continue;
    const title = cleanStr(entry.title, "", 240);
    const summary = cleanMultiline(entry.summary, "", 600);
    const content = cleanMultiline(entry.content, "", 6000);
    if (!title && !summary && !content) continue;
    const rawId = cleanStr(entry.id, `news-${idx + 1}`, 64).replace(/[^a-zA-Z0-9_-]/g, "");
    let id = rawId || `news-${idx + 1}`;
    if (seenIds.has(id)) id = `${id}-${idx + 1}`;
    seenIds.add(id);
    const category = cleanStr(entry.category, "", 60);
    const rawPublishedAt = cleanStr(entry.publishedAt, "", 40);
    const publishedAt =
      ISO_DATE_RE.test(rawPublishedAt) || (rawPublishedAt && !Number.isNaN(Date.parse(rawPublishedAt)))
        ? rawPublishedAt
        : "";
    const coverImageUrl = sanitizeHsccImageUrl(entry.coverImageUrl, "");
    const attachmentUrl = sanitizeHsccUrl(entry.attachmentUrl);
    const attachmentLabel = cleanStr(entry.attachmentLabel, "", 100);
    const pinned = entry.pinned === true;
    items.push({
      id,
      title: title || `Thông báo ${items.length + 1}`,
      summary,
      content,
      ...(category ? { category } : {}),
      publishedAt,
      ...(coverImageUrl ? { coverImageUrl } : {}),
      ...(attachmentUrl ? { attachmentUrl } : {}),
      ...(attachmentLabel ? { attachmentLabel } : {}),
      ...(pinned ? { pinned: true } : {}),
    });
  }
  return items;
}

function sanitizeRegisterCardBadges(rawBadges: unknown): HsccRegisterCardBadge[] {
  if (!Array.isArray(rawBadges)) return [];
  const badges: HsccRegisterCardBadge[] = [];
  const seenIds = new Set<string>();
  for (let idx = 0; idx < rawBadges.length && badges.length < MAX_HSCC_REGISTER_CARD_BADGES; idx++) {
    const entry = rawBadges[idx];
    if (!isRecord(entry)) continue;
    const text = cleanStr(entry.text, "", 120);
    if (!text) continue;
    const rawId = cleanStr(entry.id, `badge-${idx + 1}`, 48).replace(/[^a-zA-Z0-9_-]/g, "");
    let id = rawId || `badge-${idx + 1}`;
    if (seenIds.has(id)) id = `${id}-${idx + 1}`;
    seenIds.add(id);
    const icon: HsccRegisterCardBadgeIcon =
      typeof entry.icon === "string" && VALID_BADGE_ICONS.has(entry.icon as HsccRegisterCardBadgeIcon)
        ? (entry.icon as HsccRegisterCardBadgeIcon)
        : "info";
    const href = sanitizeHsccUrl(entry.href);
    badges.push({
      id,
      icon,
      text,
      ...(href ? { href } : {}),
    });
  }
  return badges;
}

export function resolveRegisterCardPillOrder(
  rawOrder: unknown,
  customBadges: readonly HsccRegisterCardBadge[],
): string[] {
  const validBadgeKeys = new Set(customBadges.map((b) => `badge:${b.id}`));
  const result: string[] = [];
  const seen = new Set<string>();

  if (Array.isArray(rawOrder)) {
    for (const item of rawOrder) {
      if (typeof item !== "string") continue;
      const key = item.trim();
      if (!key || seen.has(key)) continue;
      if (VALID_BUILTIN_PILL_KEYS.has(key) || validBadgeKeys.has(key)) {
        seen.add(key);
        result.push(key);
      }
    }
  }

  for (const key of BUILTIN_REGISTER_PILL_KEYS) {
    if (!seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
  }
  for (const badge of customBadges) {
    const key = `badge:${badge.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
  }
  return result;
}

export function sanitizeHsccRegisterCard(
  rawCard: unknown,
  fallbackCard: HsccRegisterCardConfig = buildDefaultHsccRegisterCardConfig(),
): HsccRegisterCardConfig {
  const c = isRecord(rawCard) ? rawCard : {};
  const layout: HsccRegisterCardLayout =
    typeof c.layout === "string" && VALID_CARD_LAYOUTS.has(c.layout as HsccRegisterCardLayout)
      ? (c.layout as HsccRegisterCardLayout)
      : fallbackCard.layout;
  const bannerHeight: HsccRegisterCardBannerHeight =
    typeof c.bannerHeight === "string" &&
    VALID_BANNER_HEIGHTS.has(c.bannerHeight as HsccRegisterCardBannerHeight)
      ? (c.bannerHeight as HsccRegisterCardBannerHeight)
      : fallbackCard.bannerHeight;
  const align: HsccRegisterCardAlign =
    typeof c.align === "string" && VALID_CARD_ALIGNS.has(c.align as HsccRegisterCardAlign)
      ? (c.align as HsccRegisterCardAlign)
      : fallbackCard.align;
  const pillsPosition: HsccRegisterCardPillsPosition =
    typeof c.pillsPosition === "string" &&
    VALID_PILLS_POSITIONS.has(c.pillsPosition as HsccRegisterCardPillsPosition)
      ? (c.pillsPosition as HsccRegisterCardPillsPosition)
      : fallbackCard.pillsPosition;
  const pillsLayout: HsccRegisterCardPillsLayout =
    typeof c.pillsLayout === "string" &&
    VALID_PILLS_LAYOUTS.has(c.pillsLayout as HsccRegisterCardPillsLayout)
      ? (c.pillsLayout as HsccRegisterCardPillsLayout)
      : fallbackCard.pillsLayout;
  const rawOverlay = Number(c.overlayOpacity);
  const overlayOpacity = Number.isFinite(rawOverlay)
    ? Math.max(20, Math.min(85, Math.round(rawOverlay)))
    : fallbackCard.overlayOpacity;

  const customBadges = sanitizeRegisterCardBadges(c.customBadges);
  const pillOrder = resolveRegisterCardPillOrder(c.pillOrder, customBadges);

  return {
    visible: cleanBool(c.visible, fallbackCard.visible),
    layout,
    bannerImageUrl: sanitizeHsccImageUrl(c.bannerImageUrl, fallbackCard.bannerImageUrl),
    bannerHeight,
    align,
    showAccentBar: cleanBool(c.showAccentBar, fallbackCard.showAccentBar),
    bgColor: sanitizeOptionalHexColor(c.bgColor),
    bgGradientTo: sanitizeOptionalHexColor(c.bgGradientTo),
    borderColor: sanitizeOptionalHexColor(c.borderColor),
    eyebrowColor: sanitizeOptionalHexColor(c.eyebrowColor),
    titleColor: sanitizeOptionalHexColor(c.titleColor),
    subtitleColor: sanitizeOptionalHexColor(c.subtitleColor),
    pillBgColor: sanitizeOptionalHexColor(c.pillBgColor),
    pillTextColor: sanitizeOptionalHexColor(c.pillTextColor),
    overlayOpacity,
    showEyebrow: cleanBool(c.showEyebrow, fallbackCard.showEyebrow),
    eyebrow: cleanMultiline(c.eyebrow, fallbackCard.eyebrow, 200),
    title: cleanMultiline(c.title, fallbackCard.title, 260),
    showSubtitle: cleanBool(c.showSubtitle, fallbackCard.showSubtitle),
    subtitle: cleanMultiline(c.subtitle, fallbackCard.subtitle, 800),
    noticeText: cleanMultiline(c.noticeText, fallbackCard.noticeText, 600),
    showDate: cleanBool(c.showDate, fallbackCard.showDate),
    customDateLabel: cleanStr(c.customDateLabel, fallbackCard.customDateLabel, 140),
    showVenue: cleanBool(c.showVenue, fallbackCard.showVenue),
    customVenueLabel: cleanStr(c.customVenueLabel, fallbackCard.customVenueLabel, 220),
    showHotline: cleanBool(c.showHotline, fallbackCard.showHotline),
    showEmail: cleanBool(c.showEmail, fallbackCard.showEmail),
    showBackButton: cleanBool(c.showBackButton, fallbackCard.showBackButton),
    backButtonLabel: cleanStr(c.backButtonLabel, fallbackCard.backButtonLabel, 60) || "Về trang hội nghị",
    pillsPosition,
    pillsLayout,
    pillOrder,
    customBadges,
  };
}

export function sanitizeHsccConfig(
  raw: unknown,
  seed: HsccSeedInput,
): HsccSiteConfig {
  const defaults = buildDefaultHsccConfig(seed);
  if (!isRecord(raw) || Object.keys(raw).length === 0) {
    return defaults;
  }

  const themePreset: HsccThemePresetId =
    typeof raw.themePreset === "string" && VALID_PRESETS.has(raw.themePreset as HsccThemePresetId)
      ? (raw.themePreset as HsccThemePresetId)
      : defaults.themePreset;

  const presetColors = HSCC_THEME_PRESETS[themePreset]?.colors ?? defaults.colors;
  const colors = sanitizeColors(raw.colors, presetColors);

  const nav = isRecord(raw.navbar) ? raw.navbar : {};
  const hero = isRecord(raw.hero) ? raw.hero : {};
  const sections = isRecord(raw.sections) ? raw.sections : {};
  const reg = isRecord(raw.registration) ? raw.registration : {};
  const sponsors = isRecord(raw.sponsors) ? raw.sponsors : {};
  const footer = isRecord(raw.footer) ? raw.footer : {};
  const seo = isRecord(raw.seo) ? raw.seo : {};
  const stats = isRecord(raw.stats) ? raw.stats : {};
  const videos = isRecord(raw.videos) ? raw.videos : {};
  const news = isRecord(raw.news) ? raw.news : {};
  const defaultVideos = defaults.videos ?? {
    heading: "Video & Clip Hội nghị",
    subtitle: "",
    items: [],
  };
  const defaultNews = defaults.news ?? {
    heading: "Thông tin & Tin tức",
    subtitle: "",
    items: [],
  };
  const rawWatchOnline = isRecord(raw.watchOnline) ? raw.watchOnline : null;
  const watchOnline: HsccWatchOnlineConfig | undefined = rawWatchOnline
    ? {
        enabled: cleanBool(rawWatchOnline.enabled, false),
        label: cleanStr(rawWatchOnline.label, "Trực tuyến", 40) || "Trực tuyến",
        url: sanitizeHsccUrl(rawWatchOnline.url),
        unavailableMessage:
          cleanMultiline(
            rawWatchOnline.unavailableMessage,
            "Chương trình chưa diễn ra. Kênh xem trực tuyến sẽ được mở khi hội nghị bắt đầu.",
            300,
          )
          || "Chương trình chưa diễn ra. Kênh xem trực tuyến sẽ được mở khi hội nghị bắt đầu.",
      }
    : undefined;

  const rawPostTest = isRecord(raw.postTest) ? raw.postTest : null;
  const postTest: HsccPostTestConfig | undefined = rawPostTest
    ? {
        enabled: cleanBool(rawPostTest.enabled, false),
        label: cleanStr(rawPostTest.label, "Post-test", 40) || "Post-test",
        url: sanitizeHsccUrl(rawPostTest.url),
        note: cleanMultiline(rawPostTest.note, "", 400),
        unavailableMessage:
          cleanMultiline(
            rawPostTest.unavailableMessage,
            "Đường link làm bài Post-test đang được Ban Tổ chức cập nhật và sẽ hiển thị tại đây khi mở bài kiểm tra.",
            300,
          )
          || "Đường link làm bài Post-test đang được Ban Tổ chức cập nhật và sẽ hiển thị tại đây khi mở bài kiểm tra.",
      }
    : undefined;

  const startDate =
    typeof hero.startDate === "string" && ISO_DATE_RE.test(hero.startDate.trim())
      ? hero.startDate.trim()
      : defaults.hero.startDate;
  const rawEndDate =
    typeof hero.endDate === "string" && ISO_DATE_RE.test(hero.endDate.trim())
      ? hero.endDate.trim()
      : defaults.hero.endDate;
  const endDate = rawEndDate < startDate ? startDate : rawEndDate;

  const dateLabel =
    cleanStr(hero.dateLabel, "", 120) || formatVietnamDateRange(startDate, endDate);

  const rawCountdown = cleanStr(hero.countdownTargetIso, "", 40);
  const countdownTargetIso =
    rawCountdown && !Number.isNaN(Date.parse(rawCountdown))
      ? rawCountdown
      : `${startDate}T08:00:00+07:00`;

  const totalPostersRaw = Number(stats.totalPosters);
  const totalPosters =
    Number.isFinite(totalPostersRaw) && totalPostersRaw >= 0
      ? Math.min(9999, Math.round(totalPostersRaw))
      : defaults.stats.totalPosters;

  return {
    version: 1,
    themePreset,
    colors,
    navbar: {
      orgNameLine1: cleanStr(nav.orgNameLine1, defaults.navbar.orgNameLine1, 140),
      orgNameLine2: cleanStr(nav.orgNameLine2, defaults.navbar.orgNameLine2, 140),
      leftLogoUrl: sanitizeHsccImageUrl(nav.leftLogoUrl, defaults.navbar.leftLogoUrl),
      rightLogoUrl: sanitizeHsccImageUrl(nav.rightLogoUrl, defaults.navbar.rightLogoUrl),
      programLabel: cleanStr(nav.programLabel, defaults.navbar.programLabel, 50) || "Chương trình",
      proceedingsLabel: cleanStr(nav.proceedingsLabel, defaults.navbar.proceedingsLabel, 50) || "Kỷ yếu",
      proceedingsUrl: sanitizeHsccUrl(nav.proceedingsUrl),
      registerLabel: cleanStr(nav.registerLabel, defaults.navbar.registerLabel, 50) || "Đăng ký",
    },
    hero: {
      displayMode: hero.displayMode === "kv_banner" ? "kv_banner" : "overlay",
      imageUrl: sanitizeHsccImageUrl(hero.imageUrl, defaults.hero.imageUrl),
      eyebrow: cleanStr(hero.eyebrow, defaults.hero.eyebrow, 200),
      titleLine1: cleanStr(hero.titleLine1, defaults.hero.titleLine1, 200),
      titleLine2: cleanStr(hero.titleLine2, defaults.hero.titleLine2, 200),
      description: cleanMultiline(hero.description, defaults.hero.description, 800),
      dateLabel,
      startDate,
      endDate,
      venueName: cleanStr(hero.venueName, defaults.hero.venueName, 220),
      venueCity: cleanStr(hero.venueCity, defaults.hero.venueCity, 120),
      venueAddress: cleanStr(hero.venueAddress, defaults.hero.venueAddress, 260),
      showCountdown: cleanBool(hero.showCountdown, defaults.hero.showCountdown),
      countdownTargetIso,
    },
    sections: {
      showSearch: cleanBool(sections.showSearch, defaults.sections.showSearch),
      showOverview: cleanBool(sections.showOverview, defaults.sections.showOverview),
      showSchedule: cleanBool(sections.showSchedule, defaults.sections.showSchedule),
      showSpeakers: cleanBool(sections.showSpeakers, defaults.sections.showSpeakers),
      showRegistration: cleanBool(sections.showRegistration, defaults.sections.showRegistration),
      showSponsors: cleanBool(sections.showSponsors, defaults.sections.showSponsors),
      showVideos: cleanBool(sections.showVideos, defaults.sections.showVideos ?? true),
      showNews: cleanBool(sections.showNews, defaults.sections.showNews ?? true),
    },
    registration: {
      mode: reg.mode === "external_url" ? "external_url" : "embedded_form",
      externalUrl: sanitizeHsccUrl(reg.externalUrl),
      sectionTitle: cleanStr(reg.sectionTitle, defaults.registration.sectionTitle, 180),
      sectionSubtitle: cleanMultiline(reg.sectionSubtitle, defaults.registration.sectionSubtitle, 600),
      ctaLabel: cleanStr(reg.ctaLabel, defaults.registration.ctaLabel, 60) || "Đăng ký tham dự ngay",
      showInlineForm: cleanBool(reg.showInlineForm, defaults.registration.showInlineForm),
      hotline: cleanStr(reg.hotline, defaults.registration.hotline, 60),
      email: cleanStr(reg.email, defaults.registration.email, 160),
      headerCard: sanitizeHsccRegisterCard(reg.headerCard, defaults.registration.headerCard),
    },
    sponsors: {
      heading: cleanStr(sponsors.heading, defaults.sponsors.heading, 140),
      bannerImageUrl: sanitizeHsccImageUrl(
        sponsors.bannerImageUrl,
        defaults.sponsors.bannerImageUrl,
      ),
      items: sanitizeSponsors(sponsors.items),
    },
    footer: {
      orgTitle: cleanStr(footer.orgTitle, defaults.footer.orgTitle, 200),
      metaLine: cleanMultiline(footer.metaLine, defaults.footer.metaLine, 260),
      contactLine: cleanMultiline(footer.contactLine, defaults.footer.contactLine, 260),
      copyright: cleanStr(footer.copyright, defaults.footer.copyright, 160),
    },
    seo: {
      shareTitle: cleanStr(seo.shareTitle, defaults.seo.shareTitle, 180),
      shareDescription: cleanMultiline(seo.shareDescription, defaults.seo.shareDescription, 400),
      shareImageUrl: sanitizeHsccImageUrl(seo.shareImageUrl, defaults.seo.shareImageUrl),
      faviconUrl: sanitizeHsccImageUrl(seo.faviconUrl, defaults.seo.faviconUrl),
    },
    stats: {
      totalPosters,
    },
    videos: {
      heading: cleanStr(videos.heading, defaultVideos.heading, 160),
      subtitle: cleanMultiline(videos.subtitle, defaultVideos.subtitle ?? "", 400),
      items: sanitizeVideoItems(videos.items),
    },
    news: {
      heading: cleanStr(news.heading, defaultNews.heading, 160),
      subtitle: cleanMultiline(news.subtitle, defaultNews.subtitle ?? "", 400),
      items: sanitizeNewsItems(news.items),
    },
    ...(watchOnline ? { watchOnline } : {}),
    ...(postTest ? { postTest } : {}),
  };
}

export function validateHsccConfigSize(config: HsccSiteConfig): {
  ok: boolean;
  bytes: number;
} {
  const bytes = new TextEncoder().encode(JSON.stringify(config)).length;
  return { ok: bytes <= MAX_HSCC_CONFIG_BYTES, bytes };
}
