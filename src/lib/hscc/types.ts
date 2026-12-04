import type { LandingSurveySummary } from "@/lib/landing/types";
import type { Survey, SurveyQuestion } from "@/lib/surveys";

export type PortalMode = "hscc" | "builder";

export type HsccThemePresetId =
  | "botanical-green"
  | "royal-navy"
  | "crimson-gala"
  | "ocean-teal";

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
