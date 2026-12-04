export const LANDING_PRESET_IDS = [
  "medical-cme",
  "executive-summit",
  "gala-awards",
  "tech-workshop",
  "minimal-editorial",
] as const;

export type LandingPresetId = (typeof LANDING_PRESET_IDS)[number];

export const LANDING_FONT_PAIRING_IDS = [
  "jakarta-vietnam",
  "playfair-vietnam",
  "merriweather-inter",
  "space-vietnam",
  "vietnam-only",
] as const;

export type LandingFontPairingId = (typeof LANDING_FONT_PAIRING_IDS)[number];

export const LANDING_SECTION_TYPES = [
  "hero",
  "countdown",
  "highlights",
  "about",
  "agenda",
  "speakers",
  "tickets",
  "registration",
  "venue",
  "sponsors",
  "gallery",
  "faq",
  "cta_banner",
  "footer",
  "custom_block",
] as const;

export type LandingSectionType = (typeof LANDING_SECTION_TYPES)[number];

export const LANDING_ICON_NAMES = [
  "award",
  "book-open",
  "building-2",
  "calendar",
  "car",
  "check-circle",
  "clock",
  "compass",
  "credit-card",
  "download",
  "file-text",
  "globe",
  "graduation-cap",
  "heart-pulse",
  "hotel",
  "info",
  "mail",
  "map-pin",
  "mic",
  "phone",
  "qr-code",
  "shield-check",
  "sparkles",
  "star",
  "stethoscope",
  "ticket",
  "train",
  "trophy",
  "users",
  "utensils",
  "video",
  "zap",
] as const;

export type LandingIconName = (typeof LANDING_ICON_NAMES)[number];

export type LandingThemeMode = "light" | "dark";
export type LandingRadiusScale = "none" | "sm" | "md" | "lg" | "full";
export type LandingDensity = "compact" | "comfortable" | "spacious";
export type LandingButtonStyle = "solid" | "outline" | "soft" | "pill";

export interface LandingThemeColors {
  primary: string;
  primaryFg: string;
  accent: string;
  accentFg: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  muted: string;
  border: string;
}

export interface LandingTheme {
  mode: LandingThemeMode;
  colors: LandingThemeColors;
  fontPairing: LandingFontPairingId;
  radius: LandingRadiusScale;
  density: LandingDensity;
  buttonStyle: LandingButtonStyle;
  animationsEnabled: boolean;
}

export interface LandingNavItem {
  id: string;
  label: string;
  href: string;
}

export interface LandingNavbarConfig {
  enabled: boolean;
  sticky: boolean;
  transparentOnHero: boolean;
  brandName: string;
  logoUrl?: string | null;
  secondaryLogoUrl?: string | null;
  autoSyncNav: boolean;
  customLinks: LandingNavItem[];
  showCta: boolean;
  ctaLabel: string;
  ctaHref: string;
}

export interface LandingSeoConfig {
  title: string;
  description: string;
  ogImageUrl?: string | null;
  faviconUrl?: string | null;
  keywords?: string;
}

export type SectionBackgroundType =
  | "inherit"
  | "surface"
  | "surfaceAlt"
  | "primary"
  | "dark"
  | "custom_color"
  | "gradient"
  | "image";

export type SectionPadding = "none" | "sm" | "md" | "lg" | "xl";
export type SectionContainerWidth = "narrow" | "default" | "wide" | "full";
export type SectionAlign = "left" | "center";
export type SectionAnimation = "none" | "fade-up" | "fade-in" | "scale-in";
export type SectionTextTone = "auto" | "light" | "dark";

export interface SectionStyle {
  backgroundType: SectionBackgroundType;
  customBg?: string;
  gradientFrom?: string;
  gradientTo?: string;
  backgroundImageUrl?: string | null;
  overlayOpacity?: number;
  textTone?: SectionTextTone;
  paddingY: SectionPadding;
  containerWidth: SectionContainerWidth;
  align: SectionAlign;
  animation: SectionAnimation;
}

export interface LandingCtaLink {
  label: string;
  href: string;
}

export interface LandingSectionBase<T extends LandingSectionType, D> {
  id: string;
  type: T;
  anchor: string;
  navLabel?: string;
  visible: boolean;
  locked?: boolean;
  style: SectionStyle;
  data: D;
}

// ─── 15 Modular Block Data Interfaces ────────────────────────────────────────

export interface HeroSectionData {
  variant: "split" | "centered" | "fullbleed" | "editorial";
  badge: string;
  headline: string;
  subheadline: string;
  eventDateLabel: string;
  eventTimeLabel: string;
  venueLabel: string;
  showCountdown: boolean;
  countdownTargetIso: string | null;
  primaryCta: LandingCtaLink;
  secondaryCta: LandingCtaLink | null;
  mediaType: "image" | "video" | "card" | "none";
  mediaUrl: string | null;
  mediaAlt: string;
  videoPosterUrl: string | null;
  highlightChips: string[];
}

export interface CountdownSectionData {
  variant: "bar" | "cards" | "minimal";
  title: string;
  subtitle: string;
  targetIso: string | null;
  expiredMessage: string;
  ctaLabel?: string;
  ctaHref?: string;
}

export interface HighlightStatItem {
  id: string;
  value: string;
  suffix?: string;
  label: string;
}

export interface HighlightFeatureItem {
  id: string;
  icon: LandingIconName;
  title: string;
  description: string;
}

export interface HighlightsSectionData {
  variant: "stats_only" | "cards_only" | "stats_and_cards";
  eyebrow: string;
  heading: string;
  subheading: string;
  stats: HighlightStatItem[];
  features: HighlightFeatureItem[];
  columns: 2 | 3 | 4;
}

export interface AboutCallout {
  enabled: boolean;
  badge: string;
  title: string;
  body: string;
}

export interface AboutSectionData {
  variant: "split_image_right" | "split_image_left" | "single_column" | "editorial_callout";
  eyebrow: string;
  heading: string;
  paragraphs: string[];
  bullets: string[];
  imageUrl: string | null;
  imageCaption: string;
  callout: AboutCallout;
  cta: LandingCtaLink | null;
}

export type AgendaSessionTag = "keynote" | "session" | "break" | "gala" | "registration";

export interface AgendaItem {
  id: string;
  startTime: string;
  endTime: string;
  title: string;
  hall?: string;
  track?: string;
  speakerNames?: string;
  description?: string;
  tag?: AgendaSessionTag;
}

export interface AgendaDay {
  id: string;
  label: string;
  dateLabel: string;
  tracks: string[];
  items: AgendaItem[];
}

export interface AgendaSectionData {
  variant: "timeline" | "cards" | "compact_table";
  eyebrow: string;
  heading: string;
  subheading: string;
  brochurePdfUrl?: string | null;
  days: AgendaDay[];
}

export interface SpeakerItem {
  id: string;
  name: string;
  academicTitle: string;
  role: string;
  organization: string;
  topic?: string;
  bio?: string;
  avatarUrl?: string | null;
  featured?: boolean;
}

export interface SpeakersSectionData {
  variant: "grid" | "featured_keynotes" | "compact_list";
  eyebrow: string;
  heading: string;
  subheading: string;
  columns: 2 | 3 | 4;
  showBioModal: boolean;
  items: SpeakerItem[];
}

export type TicketActionType = "scroll_registration" | "switch_form" | "external_url";

export interface TicketTierItem {
  id: string;
  name: string;
  badge?: string;
  priceLabel: string;
  originalPriceLabel?: string;
  description: string;
  features: string[];
  highlighted: boolean;
  soldOut?: boolean;
  ctaLabel: string;
  actionType: TicketActionType;
  targetSurveyId?: string | null;
  prefillQuestionId?: string | null;
  prefillOptionValue?: string | null;
  externalUrl?: string | null;
}

export interface TicketsSectionData {
  variant: "cards" | "comparison_strip";
  eyebrow: string;
  heading: string;
  subheading: string;
  currency: string;
  footnote: string;
  tiers: TicketTierItem[];
}

export interface RegistrationSectionData {
  variant: "split" | "centered_card" | "modal_trigger";
  eyebrow: string;
  heading: string;
  subheading: string;
  surveyId: string | null;
  hideFormHeader: boolean;
  trustBadges: string[];
  paymentNote: string;
  supportHotline: string;
  supportEmail: string;
  supportZaloUrl?: string | null;
  modalButtonLabel?: string;
}

export interface VenueTravelNote {
  id: string;
  icon: LandingIconName;
  title: string;
  detail: string;
}

export interface VenueSectionData {
  variant: "split_map" | "stacked_map" | "cards";
  eyebrow: string;
  heading: string;
  venueName: string;
  address: string;
  dateTimeSummary: string;
  mapsEmbedUrl: string | null;
  directionsUrl: string | null;
  travelNotes: VenueTravelNote[];
  galleryUrls: string[];
}

export interface SponsorLogoItem {
  id: string;
  name: string;
  logoUrl: string;
  websiteUrl?: string | null;
}

export interface SponsorTier {
  id: string;
  tierName: string;
  size: "lg" | "md" | "sm";
  items: SponsorLogoItem[];
}

export interface SponsorsSectionData {
  variant: "tiered" | "unified_grid" | "marquee";
  eyebrow: string;
  heading: string;
  subheading: string;
  grayscale: boolean;
  tiers: SponsorTier[];
}

export interface GalleryMediaItem {
  id: string;
  mediaType: "image" | "youtube";
  url: string;
  caption?: string;
  alt?: string;
}

export interface GallerySectionData {
  variant: "masonry_grid" | "uniform_grid" | "carousel";
  eyebrow: string;
  heading: string;
  subheading: string;
  columns: 2 | 3 | 4;
  items: GalleryMediaItem[];
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface FaqSectionData {
  variant: "accordion" | "two_column";
  eyebrow: string;
  heading: string;
  subheading: string;
  items: FaqItem[];
}

export interface CtaBannerSectionData {
  variant: "centered" | "split" | "floating_card";
  eyebrow: string;
  heading: string;
  subheading: string;
  primaryCta: LandingCtaLink;
  secondaryCta: LandingCtaLink | null;
}

export interface FooterSectionData {
  variant: "columns" | "minimal_centered";
  organizerName: string;
  organizerDescription: string;
  logoUrl: string | null;
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  zaloUrl: string | null;
  facebookUrl: string | null;
  websiteUrl: string | null;
  quickLinks: LandingNavItem[];
  copyright: string;
  showPoweredBy: boolean;
}

export interface CustomCardItem {
  id: string;
  title: string;
  body: string;
  imageUrl?: string | null;
  linkLabel?: string;
  linkUrl?: string | null;
}

export interface CustomDocumentItem {
  id: string;
  title: string;
  fileSizeLabel?: string;
  fileUrl: string;
}

export interface CustomBlockSectionData {
  variant: "cards_grid" | "embed_video" | "pdf_downloads" | "iframe_embed";
  eyebrow: string;
  heading: string;
  subheading: string;
  columns: 1 | 2 | 3;
  cards: CustomCardItem[];
  embedUrl: string | null;
  embedAspect: "16/9" | "4/3" | "tall";
  documents: CustomDocumentItem[];
}

// ─── Discriminated Section Union ─────────────────────────────────────────────

export type HeroSection = LandingSectionBase<"hero", HeroSectionData>;
export type CountdownSection = LandingSectionBase<"countdown", CountdownSectionData>;
export type HighlightsSection = LandingSectionBase<"highlights", HighlightsSectionData>;
export type AboutSection = LandingSectionBase<"about", AboutSectionData>;
export type AgendaSection = LandingSectionBase<"agenda", AgendaSectionData>;
export type SpeakersSection = LandingSectionBase<"speakers", SpeakersSectionData>;
export type TicketsSection = LandingSectionBase<"tickets", TicketsSectionData>;
export type RegistrationSection = LandingSectionBase<"registration", RegistrationSectionData>;
export type VenueSection = LandingSectionBase<"venue", VenueSectionData>;
export type SponsorsSection = LandingSectionBase<"sponsors", SponsorsSectionData>;
export type GallerySection = LandingSectionBase<"gallery", GallerySectionData>;
export type FaqSection = LandingSectionBase<"faq", FaqSectionData>;
export type CtaBannerSection = LandingSectionBase<"cta_banner", CtaBannerSectionData>;
export type FooterSection = LandingSectionBase<"footer", FooterSectionData>;
export type CustomBlockSection = LandingSectionBase<"custom_block", CustomBlockSectionData>;

export type LandingSection =
  | HeroSection
  | CountdownSection
  | HighlightsSection
  | AboutSection
  | AgendaSection
  | SpeakersSection
  | TicketsSection
  | RegistrationSection
  | VenueSection
  | SponsorsSection
  | GallerySection
  | FaqSection
  | CtaBannerSection
  | FooterSection
  | CustomBlockSection;

export type LandingSectionDataByType<T extends LandingSectionType> = Extract<
  LandingSection,
  { type: T }
>["data"];

// ─── Top-Level Landing Config ────────────────────────────────────────────────

export interface LandingConfig {
  version: 1;
  presetId: LandingPresetId;
  theme: LandingTheme;
  navbar: LandingNavbarConfig;
  seo: LandingSeoConfig;
  customCss?: string;
  sections: LandingSection[];
}

// ─── Seed, Preset, Catalog & API Contract Types ──────────────────────────────

export type LandingStatus = "draft" | "published";

export interface LandingSeedInput {
  name: string;
  description?: string | null;
  eventDate?: string | null;
  eventEndDate?: string | null;
  venueName?: string | null;
  primarySurveyId?: string | null;
  presetId?: LandingPresetId;
  organizerName?: string | null;
  contactEmail?: string | null;
}

export interface LandingFontPairingMeta {
  id: LandingFontPairingId;
  label: string;
  description: string;
  headingLabel: string;
  bodyLabel: string;
  headingStack: string;
  bodyStack: string;
  sampleHeadline: string;
}

export interface LandingPreset {
  id: LandingPresetId;
  name: string;
  tagline: string;
  description: string;
  previewSwatches: [string, string, string, string];
  theme: LandingTheme;
  defaultSectionOrder: LandingSectionType[];
}

export type BlockCategoryId = "opening" | "program" | "conversion" | "trust";

export interface BlockCatalogItem {
  type: LandingSectionType;
  category: BlockCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  defaultAnchor: string;
  defaultNavLabel: string;
  icon: LandingIconName;
}

export interface LandingSurveySummary {
  id: string;
  title: string;
  formType: "registration" | "poster_scoring" | "feedback";
  isClosed: boolean;
  closeAt: string | null;
  paymentEnabled: boolean;
  paymentAmount: number | null;
  paymentItemName: string | null;
  pricingMode?: "fixed" | "by_choice";
  tierQuestionId?: string | null;
  tierAmounts?: Record<string, number> | null;
  tierNames?: Record<string, string> | null;
}

export interface LandingEventMeta {
  id: string;
  name: string;
  description: string | null;
  event_date: string | null;
  event_end_date: string | null;
  venue_name: string | null;
  slug: string | null;
  custom_domain: string | null;
  landing_enabled: boolean;
  landing_status: LandingStatus;
  primary_survey_id: string | null;
  form_ids?: string[];
  landing_published_at: string | null;
  landing_updated_at: string | null;
}

export interface LandingAdminPayload {
  ok: true;
  event: LandingEventMeta;
  draftConfig: LandingConfig;
  publishedConfig: LandingConfig | null;
  hasUnpublishedChanges: boolean;
  previewToken: string;
  previewUrl: string;
  publicUrl: string;
  surveys: LandingSurveySummary[];
}

export type LandingSaveAction =
  | "save_draft"
  | "publish"
  | "unpublish"
  | "revert_to_published";

export interface LandingPatchPayload {
  action: LandingSaveAction;
  config?: LandingConfig;
  slug?: string;
  custom_domain?: string | null;
  primary_survey_id?: string | null;
  landing_enabled?: boolean;
  expected_updated_at?: string | null;
  name?: string;
  description?: string | null;
  event_date?: string | null;
  event_end_date?: string | null;
  venue_name?: string | null;
}

export interface TicketSelectionIntent {
  tierId: string;
  tierName: string;
  priceLabel: string;
  targetSurveyId?: string | null;
  prefillQuestionId?: string | null;
  prefillOptionValue?: string | null;
}
