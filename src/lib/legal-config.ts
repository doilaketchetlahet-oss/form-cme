/**
 * Cấu hình pháp lý trung tâm phục vụ Thông báo / Đăng ký Website với Bộ Công Thương
 * (online.gov.vn) theo Nghị định 52/2013/NĐ-CP & Nghị định 85/2021/NĐ-CP và hồ sơ cổng thanh toán (PayOS / VNPay).
 *
 * HƯỚNG DẪN CẬP NHẬT THÔNG TIN THẬT:
 * 1. Sửa trực tiếp các trường trong `DEFAULT_SITE_LEGAL_CONFIG` bên dưới theo đúng Giấy chứng nhận ĐKKD,
 *    HOẶC cấu hình các biến môi trường `NEXT_PUBLIC_LEGAL_*` trên Vercel.
 * 2. Sau khi Bộ Công Thương phê duyệt hồ sơ và cấp đường dẫn xác nhận trên `online.gov.vn`,
 *    điền đường dẫn vào `moitNotificationUrl` (hoặc `NEXT_PUBLIC_MOIT_NOTIFICATION_URL`) để tự động hiện logo chứng nhận.
 *    (Lưu ý: giữ trống trước khi được duyệt để tránh bị BCT từ chối hồ sơ do gắn logo trước phê duyệt.)
 */

export type MoitBadgeType = "notify" | "register";

export interface SiteLegalConfig {
  /** Tên thương hiệu / nền tảng hiển thị */
  brandName: string;
  /** Tên đơn vị sở hữu / chủ quản đúng theo Giấy chứng nhận ĐKKD */
  ownerName: string;
  /** Số Giấy chứng nhận ĐKKD / Mã số doanh nghiệp / Mã số thuế */
  businessRegNumber: string;
  /** Ngày cấp Giấy chứng nhận ĐKKD (VD: 15/03/2024) */
  businessRegIssuedDate: string;
  /** Cơ quan cấp Giấy chứng nhận ĐKKD (VD: Sở Kế hoạch và Đầu tư TP. Hồ Chí Minh) */
  businessRegIssuedBy: string;
  /** Địa chỉ trụ sở chính đúng theo Giấy chứng nhận ĐKKD */
  address: string;
  /** Họ và tên Người đại diện pháp luật / Chịu trách nhiệm nội dung */
  representative: string;
  /** Số điện thoại / Hotline hỗ trợ khách hàng */
  hotline: string;
  /** Email liên hệ chính thức */
  email: string;
  /** Website doanh nghiệp chủ quản (VD: www.philao.com) */
  companyWebsite: string;
  /** Trang Facebook chính thức (VD: https://facebook.com/philao.com) */
  facebookUrl: string;
  /** Tên miền chính thức */
  websiteDomain: string;
  /** Giờ làm việc / tiếp nhận hỗ trợ */
  workingHours: string;
  /** Năm bản quyền hiển thị ở footer */
  copyrightYear: string;
  /** Ngày cập nhật bộ chính sách */
  policiesUpdatedAt: string;
  /**
   * Link xác nhận hồ sơ do Bộ Công Thương cấp sau khi duyệt
   * (VD: "http://online.gov.vn/Home/WebDetails/123456").
   * Để trống "" khi chưa được duyệt — badge sẽ tự động ẩn.
   */
  moitNotificationUrl: string;
  /** "notify" = Đã thông báo BCT (website TMĐT bán hàng/dịch vụ); "register" = Đã đăng ký BCT (sàn TMĐT) */
  moitBadgeType: MoitBadgeType;
  /** Tùy chọn URL ảnh logo BCT chính thức (để trống sẽ dùng badge vector chuẩn khi có moitNotificationUrl) */
  moitBadgeImageUrl: string;
}

export interface LegalPolicyLink {
  slug: LegalPolicySlug;
  href: `/chinh-sach/${LegalPolicySlug}`;
  label: string;
  shortLabel: string;
  summary: string;
}

export type LegalPolicySlug =
  | "dieu-kien-giao-dich"
  | "thanh-toan"
  | "giao-nhan"
  | "hoan-huy"
  | "bao-mat";

export const LEGAL_POLICY_LINKS: readonly LegalPolicyLink[] = [
  {
    slug: "dieu-kien-giao-dich",
    href: "/chinh-sach/dieu-kien-giao-dich",
    label: "Điều kiện giao dịch chung",
    shortLabel: "Điều kiện giao dịch",
    summary: "Quy định đăng ký tham dự hội nghị, quyền và nghĩa vụ của đại biểu và đơn vị vận hành.",
  },
  {
    slug: "thanh-toan",
    href: "/chinh-sach/thanh-toan",
    label: "Chính sách thanh toán",
    shortLabel: "Thanh toán",
    summary: "Các hình thức thanh toán trực tuyến (PayOS, VNPay, chuyển khoản VietQR), xác nhận giao dịch và hóa đơn.",
  },
  {
    slug: "giao-nhan",
    href: "/chinh-sach/giao-nhan",
    label: "Chính sách cung cấp dịch vụ & giao nhận",
    shortLabel: "Cung cấp dịch vụ & giao nhận",
    summary: "Cấp vé điện tử QR check-in tự động qua email, xác nhận tham dự và bàn giao chứng chỉ CME.",
  },
  {
    slug: "hoan-huy",
    href: "/chinh-sach/hoan-huy",
    label: "Chính sách hoàn hủy & giải quyết khiếu nại",
    shortLabel: "Hoàn hủy & khiếu nại",
    summary: "Điều kiện đổi thông tin đại biểu, hoàn hủy lệ phí, tra soát giao dịch và quy trình khiếu nại.",
  },
  {
    slug: "bao-mat",
    href: "/chinh-sach/bao-mat",
    label: "Chính sách bảo mật thông tin cá nhân",
    shortLabel: "Bảo mật thông tin",
    summary: "Mục đích thu thập, phạm vi sử dụng, lưu trữ và bảo vệ dữ liệu cá nhân theo NĐ 52/2013 & NĐ 13/2023.",
  },
] as const;

export const DEFAULT_SITE_LEGAL_CONFIG: SiteLegalConfig = {
  brandName: "I-solution Manager",
  ownerName: "CÔNG TY TNHH THIẾT KẾ MỸ THUẬT - DỊCH VỤ QUẢNG CÁO PHI LAO",
  businessRegNumber: "0303746573",
  businessRegIssuedDate: "07/04/2005",
  businessRegIssuedBy: "Sở Kế hoạch và Đầu tư Thành phố Hồ Chí Minh",
  address: "1262 Trường Sa, Phường Phú Nhuận, Thành phố Hồ Chí Minh, Việt Nam",
  representative: "PHAN NGỌC HỒNG",
  hotline: "0903 873 896",
  email: "sales@philao.com",
  companyWebsite: "www.philao.com",
  facebookUrl: "https://facebook.com/philao.com",
  websiteDomain: "tmh2027.philao.vn",
  workingHours: "08:00 – 17:30 (Thứ 2 – Thứ 6, trừ ngày lễ)",
  copyrightYear: "2026",
  policiesUpdatedAt: "17/12/2026",
  moitNotificationUrl: "",
  moitBadgeType: "notify",
  moitBadgeImageUrl: "",
};

function readEnv(
  env: Record<string, string | undefined>,
  key: string,
  fallback: string,
): string {
  const raw = env[key];
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * Xác thực đường dẫn chứng nhận Bộ Công Thương: chỉ chấp nhận tên miền chính thức `online.gov.vn`.
 */
export function normalizeMoitNotificationUrl(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    const host = parsed.hostname.toLowerCase();
    if (host === "online.gov.vn" || host.endsWith(".online.gov.vn")) {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

export function normalizeSafeImageUrl(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

export function getLegalConfig(
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): SiteLegalConfig {
  const rawBadgeType = readEnv(env, "NEXT_PUBLIC_MOIT_BADGE_TYPE", DEFAULT_SITE_LEGAL_CONFIG.moitBadgeType);
  const moitBadgeType: MoitBadgeType = rawBadgeType === "register" ? "register" : "notify";

  return {
    brandName: readEnv(env, "NEXT_PUBLIC_LEGAL_BRAND_NAME", DEFAULT_SITE_LEGAL_CONFIG.brandName),
    ownerName: readEnv(env, "NEXT_PUBLIC_LEGAL_OWNER_NAME", DEFAULT_SITE_LEGAL_CONFIG.ownerName),
    businessRegNumber: readEnv(
      env,
      "NEXT_PUBLIC_LEGAL_BUSINESS_REG_NUMBER",
      DEFAULT_SITE_LEGAL_CONFIG.businessRegNumber,
    ),
    businessRegIssuedDate: readEnv(
      env,
      "NEXT_PUBLIC_LEGAL_BUSINESS_REG_DATE",
      DEFAULT_SITE_LEGAL_CONFIG.businessRegIssuedDate,
    ),
    businessRegIssuedBy: readEnv(
      env,
      "NEXT_PUBLIC_LEGAL_BUSINESS_REG_ISSUED_BY",
      DEFAULT_SITE_LEGAL_CONFIG.businessRegIssuedBy,
    ),
    address: readEnv(env, "NEXT_PUBLIC_LEGAL_ADDRESS", DEFAULT_SITE_LEGAL_CONFIG.address),
    representative: readEnv(
      env,
      "NEXT_PUBLIC_LEGAL_REPRESENTATIVE",
      DEFAULT_SITE_LEGAL_CONFIG.representative,
    ),
    hotline: readEnv(env, "NEXT_PUBLIC_LEGAL_HOTLINE", DEFAULT_SITE_LEGAL_CONFIG.hotline),
    email: readEnv(env, "NEXT_PUBLIC_LEGAL_EMAIL", DEFAULT_SITE_LEGAL_CONFIG.email),
    companyWebsite: readEnv(
      env,
      "NEXT_PUBLIC_LEGAL_COMPANY_WEBSITE",
      DEFAULT_SITE_LEGAL_CONFIG.companyWebsite,
    ),
    facebookUrl: readEnv(
      env,
      "NEXT_PUBLIC_LEGAL_FACEBOOK_URL",
      DEFAULT_SITE_LEGAL_CONFIG.facebookUrl,
    ),
    websiteDomain: readEnv(env, "NEXT_PUBLIC_LEGAL_DOMAIN", DEFAULT_SITE_LEGAL_CONFIG.websiteDomain),
    workingHours: readEnv(env, "NEXT_PUBLIC_LEGAL_WORKING_HOURS", DEFAULT_SITE_LEGAL_CONFIG.workingHours),
    copyrightYear: readEnv(env, "NEXT_PUBLIC_LEGAL_COPYRIGHT_YEAR", DEFAULT_SITE_LEGAL_CONFIG.copyrightYear),
    policiesUpdatedAt: readEnv(
      env,
      "NEXT_PUBLIC_LEGAL_POLICIES_UPDATED_AT",
      DEFAULT_SITE_LEGAL_CONFIG.policiesUpdatedAt,
    ),
    moitNotificationUrl: normalizeMoitNotificationUrl(
      readEnv(env, "NEXT_PUBLIC_MOIT_NOTIFICATION_URL", DEFAULT_SITE_LEGAL_CONFIG.moitNotificationUrl),
    ),
    moitBadgeType,
    moitBadgeImageUrl: normalizeSafeImageUrl(
      readEnv(env, "NEXT_PUBLIC_MOIT_BADGE_IMAGE_URL", DEFAULT_SITE_LEGAL_CONFIG.moitBadgeImageUrl),
    ),
  };
}

export function formatHotlineHref(hotline: string): string | null {
  const digits = hotline.replace(/[^\d+]/g, "");
  if (digits.replace(/\D/g, "").length < 8) return null;
  return `tel:${digits}`;
}

export function formatBusinessRegLine(config: SiteLegalConfig): string {
  return `GCN ĐKKD / MST: ${config.businessRegNumber} · Ngày cấp: ${config.businessRegIssuedDate} · Nơi cấp: ${config.businessRegIssuedBy}`;
}

export function normalizeWebsiteDomain(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  return trimmed || DEFAULT_SITE_LEGAL_CONFIG.websiteDomain;
}

export function formatWebsiteUrl(domain: string | null | undefined): string {
  return `https://${normalizeWebsiteDomain(domain)}/`;
}
