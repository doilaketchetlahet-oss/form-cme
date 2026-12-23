import type { LandingSurveySummary } from "@/lib/landing/types";
import type { Survey, SurveyQuestion } from "@/lib/surveys";

export type PortalMode = "hscc" | "builder";

export type HsccThemePresetId =
  | "botanical-green"
  | "coastal-blue"
  | "royal-navy"
  | "crimson-gala"
  | "ocean-teal";

export type HsccHeroDisplayMode = "overlay" | "kv_banner";

export type HsccEditableElementId =
  | "navbar-org"
  | "navbar-logos"
  | "navbar-links"
  | "navbar-cta"
  | "hero-image"
  | "hero-eyebrow"
  | "hero-title"
  | "hero-description"
  | "hero-meta"
  | "hero-countdown"
  | "program-header"
  | "speakers-section"
  | "registration-section"
  | "register-header-card"
  | "sponsors-section"
  | "footer-section";

export interface HsccThemeColors {
  pageBg: string;
  navbarBg: string;
  navbarBorder: string;
  primary: string;
  primaryDark: string;
  accentCrimson: string;
  accentBlue: string;
  ctaBg: string;
  ctaHover: string;
  cardBorder: string;
  overviewCellBg: string;
}

export interface HsccThemePreset {
  id: HsccThemePresetId;
  name: string;
  tagline: string;
  swatches: [string, string, string, string];
  colors: HsccThemeColors;
}

export interface HsccSponsorItem {
  id: string;
  name: string;
  tier?: string;
  logoUrl: string;
  websiteUrl?: string;
}

export interface HsccVideoItem {
  id: string;
  title: string;
  description?: string;
  youtubeUrl: string;
}

export interface HsccNewsItem {
  id: string;
  title: string;
  summary: string;
  content: string;
  category?: string;
  publishedAt: string;
  coverImageUrl?: string;
  attachmentUrl?: string;
  attachmentLabel?: string;
  pinned?: boolean;
}

export type HsccRegisterCardLayout =
  | "classic"
  | "banner_top"
  | "cover_overlay"
  | "banner_only";

export type HsccRegisterCardBannerHeight = "auto" | "compact" | "medium" | "tall";

export type HsccRegisterCardAlign = "left" | "center";

export type HsccRegisterCardPillsPosition =
  | "below_subtitle"
  | "above_subtitle"
  | "above_title";

export type HsccRegisterCardPillsLayout =
  | "wrap"
  | "compact_row"
  | "stack"
  | "grid_2";

export type HsccRegisterCardBuiltinPillKey = "date" | "venue" | "hotline" | "email";

export type HsccRegisterCardBadgeIcon =
  | "calendar"
  | "map_pin"
  | "phone"
  | "mail"
  | "award"
  | "clock"
  | "info"
  | "link"
  | "sparkles"
  | "none";

export interface HsccRegisterCardBadge {
  id: string;
  icon: HsccRegisterCardBadgeIcon;
  text: string;
  href?: string;
}

export interface HsccRegisterCardConfig {
  /** Toggle visibility of the entire header card above the registration form. */
  visible: boolean;
  /** Visual layout style of the header card on /dang-ky. */
  layout: HsccRegisterCardLayout;
  /** Optional banner or background cover image URL. */
  bannerImageUrl: string;
  /** Height preset for banner_top / banner_only images. */
  bannerHeight: HsccRegisterCardBannerHeight;
  /** Text alignment inside the card body. */
  align: HsccRegisterCardAlign;
  /** Optional colored accent strip along the top edge of the card. */
  showAccentBar: boolean;
  /** Optional custom colors (empty string inherits from portal theme). */
  bgColor: string;
  bgGradientTo: string;
  borderColor: string;
  eyebrowColor: string;
  titleColor: string;
  subtitleColor: string;
  pillBgColor: string;
  pillTextColor: string;
  /** Dark scrim opacity percentage (20-85) for cover_overlay layout. */
  overlayOpacity: number;
  /** Toggle and optional custom override for eyebrow text (blank inherits hero.eyebrow). */
  showEyebrow: boolean;
  eyebrow: string;
  /** Optional custom title for /dang-ky (blank inherits registration.sectionTitle). */
  title: string;
  /** Toggle and optional custom subtitle (blank inherits registration.sectionSubtitle). */
  showSubtitle: boolean;
  subtitle: string;
  /** Optional highlighted notice / instruction box beneath the subtitle. */
  noticeText: string;
  /** Built-in metadata pill toggles and optional text overrides. */
  showDate: boolean;
  customDateLabel: string;
  showVenue: boolean;
  customVenueLabel: string;
  showHotline: boolean;
  showEmail: boolean;
  /** Back-to-landing button visibility and label above the card. */
  showBackButton: boolean;
  backButtonLabel: string;
  /** Placement of metadata pills relative to title and subtitle. */
  pillsPosition: HsccRegisterCardPillsPosition;
  /** Visual arrangement of metadata pills. */
  pillsLayout: HsccRegisterCardPillsLayout;
  /** Order of built-in pills ("date" | "venue" | "hotline" | "email") and custom badges ("badge:<id>"). */
  pillOrder: string[];
  /** Up to 8 additional custom info badges/pills (with optional link). */
  customBadges: HsccRegisterCardBadge[];
}

export interface HsccWatchOnlineConfig {
  enabled: boolean;
  label: string;
  url: string;
  unavailableMessage: string;
}

export interface HsccPostTestConfig {
  enabled: boolean;
  label: string;
  url: string;
  note?: string;
  unavailableMessage: string;
}

export interface HsccSiteConfig {
  version: 1;
  themePreset: HsccThemePresetId;
  colors: HsccThemeColors;
  navbar: {
    orgNameLine1: string;
    orgNameLine2: string;
    leftLogoUrl: string;
    rightLogoUrl: string;
    programLabel: string;
    proceedingsLabel: string;
    proceedingsUrl: string;
    registerLabel: string;
  };
  hero: {
    displayMode: HsccHeroDisplayMode;
    imageUrl: string;
    eyebrow: string;
    titleLine1: string;
    titleLine2: string;
    description: string;
    dateLabel: string;
    startDate: string;
    endDate: string;
    venueName: string;
    venueCity: string;
    venueAddress: string;
    showCountdown: boolean;
    countdownTargetIso: string;
  };
  sections: {
    showSearch: boolean;
    showOverview: boolean;
    showSchedule: boolean;
    showSpeakers: boolean;
    showRegistration: boolean;
    showSponsors: boolean;
    showVideos?: boolean;
    showNews?: boolean;
  };
  registration: {
    mode: "embedded_form" | "external_url";
    externalUrl: string;
    sectionTitle: string;
    sectionSubtitle: string;
    ctaLabel: string;
    showInlineForm: boolean;
    hotline: string;
    email: string;
    headerCard: HsccRegisterCardConfig;
  };
  sponsors: {
    heading: string;
    bannerImageUrl: string;
    items: HsccSponsorItem[];
  };
  footer: {
    orgTitle: string;
    metaLine: string;
    contactLine: string;
    copyright: string;
  };
  seo: {
    shareTitle: string;
    shareDescription: string;
    shareImageUrl: string;
    faviconUrl: string;
  };
  stats: {
    totalPosters: number;
  };
  videos?: {
    heading: string;
    subtitle?: string;
    items: HsccVideoItem[];
  };
  news?: {
    heading: string;
    subtitle?: string;
    items: HsccNewsItem[];
  };
  watchOnline?: HsccWatchOnlineConfig;
  postTest?: HsccPostTestConfig;
}

export interface HsccSeedInput {
  name: string;
  description?: string | null;
  eventDate?: string | null;
  eventEndDate?: string | null;
  venueName?: string | null;
  organizerName?: string | null;
  contactEmail?: string | null;
  themePreset?: HsccThemePresetId | null;
}

export interface HsccSpeaker {
  id: string;
  eventId: string;
  slug: string;
  name: string;
  title: string;
  hospital: string;
  avatarUrl: string;
  bio: string;
  showOnLanding: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface HsccSessionGroup {
  id: string;
  eventId: string;
  name: string;
  sessionDate: string;
  hallName: string;
  time: string;
  chairIds: string[];
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
  chairs?: HsccSpeaker[];
}

export interface HsccSession {
  id: string;
  eventId: string;
  title: string;
  time: string;
  sessionDate: string;
  hallName: string;
  speakerId: string | null;
  groupId: string | null;
  posterSession: 1 | 2 | null;
  reportPdfUrl?: string;
  reportPdfLabel?: string;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
  speaker?: HsccSpeaker | null;
}

export interface HsccPortalSummary {
  totalSpeakers: number;
  landingSpeakers: number;
  totalSessionGroups: number;
  totalSessions: number;
  totalPosters: number;
  totalRegistrations: number;
  totalCheckins: number;
  checkinRate: number;
  paidCount: number;
  pendingPayments: number;
  revenue: number;
}

export interface HsccRecentRegistration {
  id: string;
  name: string;
  role: string;
  hospital: string;
  email: string | null;
  submittedAt: string;
  paymentStatus: string | null;
  paymentAmount: number | null;
  checkedIn: boolean;
}

export interface HsccPortalEventMeta {
  id: string;
  name: string;
  description: string | null;
  event_date: string | null;
  event_end_date: string | null;
  venue_name: string | null;
  slug: string | null;
  custom_domain: string | null;
  portal_mode: PortalMode;
  landing_enabled: boolean;
  landing_status: "draft" | "published";
  primary_survey_id: string | null;
  form_ids: string[];
  landing_published_at: string | null;
  landing_updated_at: string | null;
}

export type HsccEventMemberRole = "manager" | "viewer";

export interface HsccEventMember {
  id: string;
  eventId: string;
  email: string;
  role: HsccEventMemberRole;
  active: boolean;
  grantedBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface HsccPortalPermissions {
  eventRole: "owner" | "admin" | "manager" | "viewer";
  isGlobalAdmin: boolean;
  canWriteContent: boolean;
  canManageFormsPayos: boolean;
  canReconcilePayments: boolean;
  canManageMembers: boolean;
}

export interface HsccPortalAdminPayload {
  ok: true;
  event: HsccPortalEventMeta;
  draftConfig: HsccSiteConfig;
  publishedConfig: HsccSiteConfig | null;
  hasUnpublishedChanges: boolean;
  previewToken: string;
  previewUrl: string;
  publicUrl: string;
  stats: HsccPortalSummary;
  recentRegistrations: HsccRecentRegistration[];
  speakers: HsccSpeaker[];
  sessionGroups: HsccSessionGroup[];
  sessions: HsccSession[];
  primarySurveySummary: LandingSurveySummary | null;
  surveys: LandingSurveySummary[];
  permissions?: HsccPortalPermissions;
  migrationRequired?: boolean;
}

export interface HsccPublicPayload {
  isPreview: boolean;
  portalMode: PortalMode;
  event: HsccPortalEventMeta;
  config: HsccSiteConfig;
  speakers: HsccSpeaker[];
  sessionGroups: HsccSessionGroup[];
  sessions: HsccSession[];
  primarySurvey: Survey | null;
  primarySurveyQuestions: SurveyQuestion[];
}

export type HsccPortalPatchAction =
  | "save_draft"
  | "publish"
  | "unpublish"
  | "revert_to_published"
  | "update_meta";

export interface HsccPortalPatchPayload {
  action?: HsccPortalPatchAction;
  config?: HsccSiteConfig;
  name?: string;
  description?: string | null;
  event_date?: string | null;
  event_end_date?: string | null;
  venue_name?: string | null;
  slug?: string;
  custom_domain?: string | null;
  landing_enabled?: boolean;
  primary_survey_id?: string | null;
  portal_mode?: PortalMode;
  expected_updated_at?: string | null;
}
