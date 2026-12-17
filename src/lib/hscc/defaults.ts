import { formatVietnamDateRange, OVERVIEW_HALL_NAME } from "./program";
import type {
  HsccRegisterCardConfig,
  HsccSeedInput,
  HsccSiteConfig,
  HsccThemePreset,
  HsccThemePresetId,
} from "./types";

export function buildDefaultHsccRegisterCardConfig(): HsccRegisterCardConfig {
  return {
    visible: true,
    layout: "classic",
    bannerImageUrl: "",
    bannerHeight: "medium",
    align: "left",
    showAccentBar: false,
    bgColor: "",
    bgGradientTo: "",
    borderColor: "",
    eyebrowColor: "",
    titleColor: "",
    subtitleColor: "",
    pillBgColor: "",
    pillTextColor: "",
    overlayOpacity: 55,
    showEyebrow: true,
    eyebrow: "",
    title: "",
    showSubtitle: true,
    subtitle: "",
    noticeText: "",
    showDate: true,
    customDateLabel: "",
    showVenue: true,
    customVenueLabel: "",
    showHotline: true,
    showEmail: true,
    showBackButton: true,
    backButtonLabel: "Về trang hội nghị",
    pillsPosition: "below_subtitle",
    pillsLayout: "wrap",
    pillOrder: ["date", "venue", "hotline", "email"],
    customBadges: [],
  };
}

export const HSCC_DEFAULT_ASSETS = {
  heroImage: "/hscc/images/invite-bg.jpg",
  patternBg: "/hscc/images/pattern-bg.png",
  sponsorsBanner: "/hscc/images/sponsors.png",
  shareImage: "/hscc/images/conference-hero.jpg",
  introImage: "/hscc/images/intro-care.jpg",
} as const;

export const HSCC_THEME_PRESETS: Record<HsccThemePresetId, HsccThemePreset> = {
  "botanical-green": {
    id: "botanical-green",
    name: "Thảo mộc Y khoa (HSCC)",
    tagline: "Xanh thảo mộc tươi sáng chuẩn hội nghị HSCC, chữ sắc nét",
    swatches: ["#eef8df", "#8eca7d", "#0b6b35", "#ef2029"],
    colors: {
      pageBg: "#eef8df",
      navbarBg: "#8eca7d",
      navbarBorder: "#6aae52",
      primary: "#0b6b35",
      primaryDark: "#064c27",
      accentCrimson: "#ef2029",
      accentBlue: "#243f91",
      ctaBg: "#c84f0b",
      ctaHover: "#a84007",
      cardBorder: "#b8d98a",
      overviewCellBg: "#a8d18c",
    },
  },
  "coastal-blue": {
    id: "coastal-blue",
    name: "Biển Xanh Hội Nghị (KV)",
    tagline: "Xanh biển trời Phan Thiết kết hợp xanh đậm học thuật & đỏ điểm nhấn",
    swatches: ["#eef7fc", "#cbe7fa", "#1b4b8a", "#c81e2b"],
    colors: {
      pageBg: "#eef7fc",
      navbarBg: "#cbe7fa",
      navbarBorder: "#8ec5ec",
      primary: "#1b4b8a",
      primaryDark: "#10305e",
      accentCrimson: "#c81e2b",
      accentBlue: "#163e7a",
      ctaBg: "#d85116",
      ctaHover: "#b63f0d",
      cardBorder: "#9ecceb",
      overviewCellBg: "#d9eefb",
    },
  },
  "royal-navy": {
    id: "royal-navy",
    name: "Học thuật Xanh Dương",
    tagline: "Trang trọng, tin cậy cho hội nghị chuyên khoa lớn",
    swatches: ["#edf4fc", "#9ec5f0", "#163a70", "#d9262e"],
    colors: {
      pageBg: "#edf4fc",
      navbarBg: "#9ec5f0",
      navbarBorder: "#6ea3df",
      primary: "#163a70",
      primaryDark: "#0f2850",
      accentCrimson: "#d9262e",
      accentBlue: "#1d4ed8",
      ctaBg: "#c2410c",
      ctaHover: "#9a3412",
      cardBorder: "#bcd4f2",
      overviewCellBg: "#b9d5f4",
    },
  },
  "crimson-gala": {
    id: "crimson-gala",
    name: "Đỏ Đô Hội Nghị",
    tagline: "Ấm áp, nổi bật cho đại hội toàn quốc & sự kiện trọng thể",
    swatches: ["#fdf3f2", "#f3b4b0", "#8f1d24", "#b45309"],
    colors: {
      pageBg: "#fdf3f2",
      navbarBg: "#f3b4b0",
      navbarBorder: "#df8883",
      primary: "#8f1d24",
      primaryDark: "#631218",
      accentCrimson: "#c81e2b",
      accentBlue: "#7c2d12",
      ctaBg: "#b45309",
      ctaHover: "#92400e",
      cardBorder: "#ecc5c2",
      overviewCellBg: "#f6c9c6",
    },
  },
  "ocean-teal": {
    id: "ocean-teal",
    name: "Ngọc Lam Lâm Sàng",
    tagline: "Hiện đại, bình tĩnh, tối ưu đọc lịch trình trên di động",
    swatches: ["#e9f8f6", "#8ad6ce", "#0d6660", "#dc2626"],
    colors: {
      pageBg: "#e9f8f6",
      navbarBg: "#8ad6ce",
      navbarBorder: "#5cbab0",
      primary: "#0d6660",
      primaryDark: "#084743",
      accentCrimson: "#dc2626",
      accentBlue: "#155e75",
      ctaBg: "#c84f0b",
      ctaHover: "#a84007",
      cardBorder: "#b4e0db",
      overviewCellBg: "#a8ddd7",
    },
  },
};

export const HSCC_THEME_PRESET_LIST: HsccThemePreset[] = [
  HSCC_THEME_PRESETS["botanical-green"],
  HSCC_THEME_PRESETS["coastal-blue"],
  HSCC_THEME_PRESETS["royal-navy"],
  HSCC_THEME_PRESETS["crimson-gala"],
  HSCC_THEME_PRESETS["ocean-teal"],
];

function splitTitleTwoLines(name: string): { line1: string; line2: string } {
  const clean = (name || "Hội nghị Khoa học Thường niên").trim();
  if (clean.includes("\n")) {
    const [first, ...rest] = clean.split("\n").map((s) => s.trim()).filter(Boolean);
    return { line1: first || clean, line2: rest.join(" ") };
  }
  const colonIdx = clean.indexOf(":");
  if (colonIdx > 4 && colonIdx < clean.length - 4) {
    return {
      line1: clean.slice(0, colonIdx + 1).trim(),
      line2: clean.slice(colonIdx + 1).trim(),
    };
  }
  const words = clean.split(/\s+/);
  if (words.length <= 5) {
    return { line1: clean, line2: "" };
  }
  const mid = Math.ceil(words.length / 2);
  return {
    line1: words.slice(0, mid).join(" "),
    line2: words.slice(mid).join(" "),
  };
}

function defaultStartDateIso(raw?: string | null): string {
  const trimmed = (raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const future = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000);
  return future.toISOString().slice(0, 10);
}

function addDaysIso(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function buildDefaultHsccConfig(seed: HsccSeedInput): HsccSiteConfig {
  const eventName = seed.name?.trim() || "Hội nghị Khoa học Thường niên";
  const description =
    seed.description?.trim()
    || "Cập nhật kiến thức chuyên môn mới nhất, trao đổi thực hành lâm sàng cùng các chuyên gia đầu ngành và cấp chứng chỉ đào tạo liên tục (CME).";
  const startDate = defaultStartDateIso(seed.eventDate);
  const endDate =
    seed.eventEndDate && /^\d{4}-\d{2}-\d{2}$/.test(seed.eventEndDate.trim())
      ? seed.eventEndDate.trim()
      : startDate;
  const dateLabel = formatVietnamDateRange(startDate, endDate);
  const venueName = seed.venueName?.trim() || "Trung tâm Hội nghị Quốc tế";
  const organizer = seed.organizerName?.trim() || "Ban Tổ chức Hội nghị";
  const { line1, line2 } = splitTitleTwoLines(eventName);
  const preset =
    (seed.themePreset && HSCC_THEME_PRESETS[seed.themePreset])
    || HSCC_THEME_PRESETS["botanical-green"];

  return {
    version: 1,
    themePreset: preset.id,
    colors: { ...preset.colors },
    navbar: {
      orgNameLine1: organizer,
      orgNameLine2: "Hội nghị Khoa học & CME",
      leftLogoUrl: "",
      rightLogoUrl: "",
      programLabel: "Chương trình",
      proceedingsLabel: "Kỷ yếu",
      proceedingsUrl: "",
      registerLabel: "Đăng ký",
    },
    hero: {
      displayMode: "overlay",
      imageUrl: HSCC_DEFAULT_ASSETS.heroImage,
      eyebrow: `Hội nghị Khoa học Thường niên · ${organizer}`,
      titleLine1: line1,
      titleLine2: line2,
      description,
      dateLabel,
      startDate,
      endDate,
      venueName,
      venueCity: "TP. Hồ Chí Minh",
      venueAddress: "",
      showCountdown: true,
      countdownTargetIso: `${startDate}T08:00:00+07:00`,
    },
    sections: {
      showSearch: true,
      showOverview: true,
      showSchedule: true,
      showSpeakers: true,
      showRegistration: true,
      showSponsors: true,
      showVideos: true,
      showNews: true,
    },
    registration: {
      mode: "embedded_form",
      externalUrl: "",
      sectionTitle: "Đăng ký tham dự hội nghị",
      sectionSubtitle:
        "Điền thông tin đăng ký trực tuyến để giữ chỗ, hoàn tất thanh toán (nếu có) và nhận mã QR check-in tự động qua email.",
      ctaLabel: "Đăng ký tham dự ngay",
      showInlineForm: false,
      hotline: "",
      email: seed.contactEmail?.trim() || "",
      headerCard: buildDefaultHsccRegisterCardConfig(),
    },
    sponsors: {
      heading: "Đơn vị đồng hành & Tài trợ",
      bannerImageUrl: HSCC_DEFAULT_ASSETS.sponsorsBanner,
      items: [],
    },
    footer: {
      orgTitle: eventName,
      metaLine: `${dateLabel} · ${venueName}`,
      contactLine: seed.contactEmail?.trim()
        ? `Liên hệ Ban Tổ chức: ${seed.contactEmail.trim()}`
        : "Ban Tổ chức Hội nghị Khoa học",
      copyright: `© ${startDate.slice(0, 4)} ${organizer}`,
    },
    seo: {
      shareTitle: eventName,
      shareDescription: description,
      shareImageUrl: HSCC_DEFAULT_ASSETS.shareImage,
      faviconUrl: "",
    },
    stats: {
      totalPosters: 12,
    },
    videos: {
      heading: "Video & Clip Hội nghị",
      subtitle: "",
      items: [],
    },
    news: {
      heading: "Thông tin & Tin tức",
      subtitle: "",
      items: [],
    },
  };
}

export interface HsccSampleSpeakerInput {
  slug: string;
  name: string;
  title: string;
  hospital: string;
  avatarUrl: string;
  bio: string;
  showOnLanding: boolean;
  sortOrder: number;
}

export interface HsccSampleGroupInput {
  key: string;
  name: string;
  sessionDate: string;
  hallName: string;
  time: string;
  chairSlugs: string[];
  sortOrder: number;
}

export interface HsccSampleSessionInput {
  title: string;
  time: string;
  sessionDate: string;
  hallName: string;
  speakerSlug: string | null;
  groupKey: string | null;
  posterSession: 1 | 2 | null;
  sortOrder: number;
}

export function buildHsccSampleSeed(seed: HsccSeedInput): {
  speakers: HsccSampleSpeakerInput[];
  sessionGroups: HsccSampleGroupInput[];
  sessions: HsccSampleSessionInput[];
} {
  const day1 = defaultStartDateIso(seed.eventDate);
  const day2 =
    seed.eventEndDate
    && /^\d{4}-\d{2}-\d{2}$/.test(seed.eventEndDate.trim())
    && seed.eventEndDate.trim() > day1
      ? seed.eventEndDate.trim()
      : addDaysIso(day1, 1);

  const speakers: HsccSampleSpeakerInput[] = [
    {
      slug: "pgs-ts-bs-nguyen-minh-tuan",
      name: "PGS.TS.BS. Nguyễn Minh Tuấn",
      title: "Chủ tịch Hội đồng Khoa học",
      hospital: "Bệnh viện Đa khoa Trung ương",
      avatarUrl: "",
      bio: "Hơn 25 năm kinh nghiệm nghiên cứu và giảng dạy chuyên ngành hồi sức, cấp cứu và quản lý chất lượng lâm sàng.",
      showOnLanding: true,
      sortOrder: 1,
    },
    {
      slug: "ts-bs-tran-thi-lan-anh",
      name: "TS.BS. Trần Thị Lan Anh",
      title: "Trưởng khoa Hồi sức Tích cực",
      hospital: "Bệnh viện Đại học Y Dược",
      avatarUrl: "",
      bio: "Chuyên gia về kiểm soát nhiễm khuẩn bệnh viện, kháng sinh dự phòng và thở máy bảo vệ phổi.",
      showOnLanding: true,
      sortOrder: 2,
    },
    {
      slug: "bs-ckii-le-quoc-huy",
      name: "BS.CKII. Lê Quốc Huy",
      title: "Phó Giám đốc Chuyên môn",
      hospital: "Bệnh viện Nhân dân Thành phố",
      avatarUrl: "",
      bio: "Báo cáo viên chính về siêu âm tại giường (POCUS) và tối ưu hóa huyết động ở bệnh nhân nặng.",
      showOnLanding: true,
      sortOrder: 3,
    },
    {
      slug: "ths-bs-pham-hoang-nam",
      name: "ThS.BS. Phạm Hoàng Nam",
      title: "Phó Trưởng khoa Cấp cứu",
      hospital: "Trung tâm Y khoa Chuyên sâu",
      avatarUrl: "",
      bio: "Nghiên cứu sâu về quy trình cấp cứu đột quỵ, chấn thương nặng và hồi sinh tim phổi nâng cao.",
      showOnLanding: true,
      sortOrder: 4,
    },
    {
      slug: "ts-bs-vo-thanh-thao",
      name: "TS.BS. Võ Thanh Thảo",
      title: "Giảng viên Cao cấp Bộ môn Nội",
      hospital: "Trường Đại học Y khoa",
      avatarUrl: "",
      bio: "Điều phối nhiều chương trình đào tạo liên tục CME và hướng dẫn thực hành lâm sàng đa trung tâm.",
      showOnLanding: true,
      sortOrder: 5,
    },
    {
      slug: "ths-dd-hoang-thu-ha",
      name: "ThS.ĐD. Hoàng Thu Hà",
      title: "Điều dưỡng Trưởng khối Lâm sàng",
      hospital: "Bệnh viện Đa khoa Khu vực",
      avatarUrl: "",
      bio: "Chuyên gia về an toàn người bệnh, chăm sóc tích cực toàn diện và phòng ngừa biến chứng nằm viện.",
      showOnLanding: true,
      sortOrder: 6,
    },
  ];

  const sessionGroups: HsccSampleGroupInput[] = [
    {
      key: "preconf",
      name: "Tiền hội nghị: Thực hành lâm sàng nâng cao",
      sessionDate: day1,
      hallName: "Tiền hội nghị",
      time: "13:30 - 17:00",
      chairSlugs: ["bs-ckii-le-quoc-huy", "ths-bs-pham-hoang-nam"],
      sortOrder: 1,
    },
    {
      key: "plenary",
      name: "Phiên toàn thể: Cập nhật phác đồ 2026",
      sessionDate: day2,
      hallName: "Phiên toàn thể",
      time: "08:00 - 10:15",
      chairSlugs: ["pgs-ts-bs-nguyen-minh-tuan", "ts-bs-tran-thi-lan-anh"],
      sortOrder: 2,
    },
    {
      key: "track-1a",
      name: "Phiên 1A: Hồi sức tích cực & Nhiễm khuẩn nặng",
      sessionDate: day2,
      hallName: "Hội trường 1",
      time: "10:30 - 12:00",
      chairSlugs: ["ts-bs-tran-thi-lan-anh", "ts-bs-vo-thanh-thao"],
      sortOrder: 3,
    },
    {
      key: "eposter",
      name: "Phiên E-Poster & Nghiên cứu trẻ",
      sessionDate: day2,
      hallName: "Phiên E-Poster",
      time: "13:30 - 15:30",
      chairSlugs: ["pgs-ts-bs-nguyen-minh-tuan", "ths-dd-hoang-thu-ha"],
      sortOrder: 4,
    },
  ];

  const sessions: HsccSampleSessionInput[] = [
    // Overview table rows ("Chương trình tổng thể")
    {
      title: "Đón tiếp đại biểu & Workshop Tiền hội nghị (Hội trường 1)",
      time: "13:30 - 17:00",
      sessionDate: day1,
      hallName: OVERVIEW_HALL_NAME,
      speakerSlug: null,
      groupKey: null,
      posterSession: null,
      sortOrder: 1,
    },
    {
      title: "Đón tiếp đại biểu & Lễ Khai mạc Hội nghị",
      time: "07:30 - 08:30",
      sessionDate: day2,
      hallName: OVERVIEW_HALL_NAME,
      speakerSlug: null,
      groupKey: null,
      posterSession: null,
      sortOrder: 2,
    },
    {
      title: "Phiên Toàn thể — Cập nhật khuyến cáo thực hành lâm sàng 2026",
      time: "08:30 - 10:15",
      sessionDate: day2,
      hallName: OVERVIEW_HALL_NAME,
      speakerSlug: null,
      groupKey: null,
      posterSession: null,
      sortOrder: 3,
    },
    {
      title: "Phiên 1A: Hồi sức & Nhiễm khuẩn (Hội trường 1)",
      time: "10:30 - 12:00",
      sessionDate: day2,
      hallName: OVERVIEW_HALL_NAME,
      speakerSlug: null,
      groupKey: null,
      posterSession: null,
      sortOrder: 4,
    },
    {
      title: "Phiên 1B: Cấp cứu & Điều dưỡng lâm sàng (Hội trường 2)",
      time: "10:30 - 12:00",
      sessionDate: day2,
      hallName: OVERVIEW_HALL_NAME,
      speakerSlug: null,
      groupKey: null,
      posterSession: null,
      sortOrder: 5,
    },
    {
      title: "Báo cáo E-Poster, Tổng kết & Bế mạc cấp chứng chỉ CME",
      time: "13:30 - 16:30",
      sessionDate: day2,
      hallName: OVERVIEW_HALL_NAME,
      speakerSlug: null,
      groupKey: null,
      posterSession: null,
      sortOrder: 6,
    },

    // Detailed sessions inside groups
    {
      title: "Siêu âm tại giường (POCUS) đánh giá huyết động nhanh tại khoa Cấp cứu",
      time: "13:30 - 15:00",
      sessionDate: day1,
      hallName: "Tiền hội nghị",
      speakerSlug: "bs-ckii-le-quoc-huy",
      groupKey: "preconf",
      posterSession: null,
      sortOrder: 1,
    },
    {
      title: "Thực hành ca lâm sàng: Xử trí suy hô hấp cấp & thông khí bảo vệ phổi",
      time: "15:15 - 17:00",
      sessionDate: day1,
      hallName: "Tiền hội nghị",
      speakerSlug: "ths-bs-pham-hoang-nam",
      groupKey: "preconf",
      posterSession: null,
      sortOrder: 2,
    },
    {
      title: "Phát biểu khai mạc & Định hướng phát triển chuyên ngành giai đoạn 2026–2030",
      time: "08:00 - 08:40",
      sessionDate: day2,
      hallName: "Phiên toàn thể",
      speakerSlug: "pgs-ts-bs-nguyen-minh-tuan",
      groupKey: "plenary",
      posterSession: null,
      sortOrder: 1,
    },
    {
      title: "Chiến lược tối ưu hóa kháng sinh theo PK/PD ở bệnh nhân sốc nhiễm khuẩn",
      time: "08:40 - 09:25",
      sessionDate: day2,
      hallName: "Phiên toàn thể",
      speakerSlug: "ts-bs-tran-thi-lan-anh",
      groupKey: "plenary",
      posterSession: null,
      sortOrder: 2,
    },
    {
      title: "Thảo luận chung & Giải lao tham quan gian hàng",
      time: "09:25 - 10:15",
      sessionDate: day2,
      hallName: "Phiên toàn thể",
      speakerSlug: null,
      groupKey: "plenary",
      posterSession: null,
      sortOrder: 3,
    },
    {
      title: "Tiếp cận cá thể hóa trong điều trị suy đa tạng tại đơn vị ICU",
      time: "10:30 - 11:10",
      sessionDate: day2,
      hallName: "Hội trường 1",
      speakerSlug: "ts-bs-vo-thanh-thao",
      groupKey: "track-1a",
      posterSession: null,
      sortOrder: 1,
    },
    {
      title: "Quy trình phối hợp bác sĩ — điều dưỡng nhằm giảm viêm phổi thở máy",
      time: "11:10 - 11:50",
      sessionDate: day2,
      hallName: "Hội trường 1",
      speakerSlug: "ths-dd-hoang-thu-ha",
      groupKey: "track-1a",
      posterSession: null,
      sortOrder: 2,
    },
    {
      title: "Đánh giá hiệu quả bảng kiểm bàn giao người bệnh nặng tại khoa Cấp cứu",
      time: "13:30 - 14:20",
      sessionDate: day2,
      hallName: "Phiên E-Poster",
      speakerSlug: "ths-bs-pham-hoang-nam",
      groupKey: "eposter",
      posterSession: 1,
      sortOrder: 1,
    },
    {
      title: "Cải tiến quy trình phòng ngừa loét tỳ đè trên bệnh nhân hồi sức dài ngày",
      time: "14:30 - 15:20",
      sessionDate: day2,
      hallName: "Phiên E-Poster",
      speakerSlug: "ths-dd-hoang-thu-ha",
      groupKey: "eposter",
      posterSession: 2,
      sortOrder: 2,
    },
  ];

  return { speakers, sessionGroups, sessions };
}
