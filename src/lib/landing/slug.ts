export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 80;
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const RESERVED_SLUGS = new Set<string>([
  "admin",
  "api",
  "login",
  "signup",
  "logout",
  "auth",
  "register",
  "s",
  "e",
  "scan",
  "checkin",
  "attendees",
  "face-checkin",
  "payment",
  "chinh-sach",
  "prize-draw",
  "booth-draw",
  "booth-map",
  "games",
  "studio",
  "flap",
  "wish",
  "wish-preview",
  "_next",
  "_domain-not-found",
  "domain-not-found",
  "favicon",
  "robots",
  "sitemap",
  "www",
  "app",
  "public",
  "static",
  "assets",
  "webhook",
  "webhooks",
  "health",
  "status",
]);

const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_RE = /^[a-z]{2,63}$/;

export function stripVietnameseDiacritics(input: string): string {
  return input
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug.trim().toLowerCase());
}

/**
 * Generates a URL-safe lowercase ASCII slug from Vietnamese or Unicode text.
 * Clamps between 3 and 80 characters and guards against reserved application routes.
 */
export function slugifyVietnamese(input: string, fallbackPrefix = "su-kien"): string {
  const cleaned = stripVietnameseDiacritics(String(input ?? ""))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");

  let slug = cleaned;
  const safePrefix = stripVietnameseDiacritics(fallbackPrefix)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "su-kien";

  if (slug.length < SLUG_MIN_LENGTH) {
    slug = slug ? `${safePrefix}-${slug}` : `${safePrefix}-moi`;
  }

  // Leave room for numeric collision suffixes (e.g. -12) within SLUG_MAX_LENGTH
  if (slug.length > 72) {
    slug = slug.slice(0, 72).replace(/-+$/g, "");
  }

  if (slug.length < SLUG_MIN_LENGTH) {
    slug = `${safePrefix}-moi`;
  }

  if (RESERVED_SLUGS.has(slug)) {
    slug = `${slug}-event`;
  }

  return slug;
}

/**
 * Generates a safe HTML anchor id from a Vietnamese section title.
 */
export function slugifyAnchor(input: string, fallback = "section"): string {
  const cleaned = stripVietnameseDiacritics(String(input ?? ""))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  if (!cleaned) return fallback;
  return /^[a-z]/.test(cleaned) ? cleaned : `s-${cleaned}`;
}

export function isValidSlug(value: string): boolean {
  if (typeof value !== "string") return false;
  const slug = value.trim();
  if (slug.length < SLUG_MIN_LENGTH || slug.length > SLUG_MAX_LENGTH) return false;
  if (slug !== slug.toLowerCase()) return false;
  if (!SLUG_RE.test(slug)) return false;
  if (RESERVED_SLUGS.has(slug)) return false;
  return true;
}

export function validateSlug(
  value: string | null | undefined,
): { ok: true; slug: string } | { ok: false; error: string } {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) {
    return { ok: false, error: "Đường dẫn (slug) không được để trống." };
  }
  if (raw.length < SLUG_MIN_LENGTH) {
    return { ok: false, error: `Đường dẫn phải có ít nhất ${SLUG_MIN_LENGTH} ký tự.` };
  }
  if (raw.length > SLUG_MAX_LENGTH) {
    return { ok: false, error: `Đường dẫn tối đa ${SLUG_MAX_LENGTH} ký tự.` };
  }
  if (!SLUG_RE.test(raw)) {
    return {
      ok: false,
      error: "Đường dẫn chỉ gồm chữ thường không dấu (a-z), số (0-9) và dấu gạch ngang (-).",
    };
  }
  if (RESERVED_SLUGS.has(raw)) {
    return { ok: false, error: `Đường dẫn "${raw}" trùng với đường dẫn hệ thống. Hãy chọn tên khác.` };
  }
  return { ok: true, slug: raw };
}

/**
 * Extracts a lowercase bare hostname from a Host / X-Forwarded-Host header (strips port & trailing dot).
 */
export function normalizeHostHeader(hostHeader: string | null | undefined): string {
  if (!hostHeader) return "";
  const first = hostHeader.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first) return "";
  if (first.startsWith("[")) {
    const close = first.indexOf("]");
    return close > 0 ? first.slice(0, close + 1) : first;
  }
  const colonIdx = first.indexOf(":");
  const withoutPort = colonIdx >= 0 ? first.slice(0, colonIdx) : first;
  return withoutPort.replace(/\.$/, "");
}

function extractHostFromUrlLike(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return normalizeHostHeader(new URL(withScheme).host);
  } catch {
    return normalizeHostHeader(trimmed);
  }
}

export interface NormalizeCustomDomainOptions {
  /** Platform hostnames (e.g. NEXT_PUBLIC_SITE_URL host) that cannot be claimed as an event custom domain. */
  platformHosts?: string[];
  /** Allow *.localhost domains strictly for local development/testing. Default false. */
  allowLocalhostSubdomain?: boolean;
}

/**
 * Validates and normalizes an event custom domain / subdomain (e.g. `hoithao.philao.vn`).
 * Rejects schemes, paths, ports, IP literals, localhost, *.local, *.vercel.app, *.supabase.co, and platform root hosts.
 */
export function normalizeCustomDomain(
  raw: string | null | undefined,
  options?: NormalizeCustomDomainOptions,
): { ok: true; domain: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) {
    return { ok: true, domain: null };
  }
  const trimmed = String(raw).trim();
  if (!trimmed) {
    return { ok: true, domain: null };
  }

  if (/\s/.test(trimmed)) {
    return { ok: false, error: "Tên miền không được chứa khoảng trắng." };
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    return {
      ok: false,
      error: "Chỉ nhập tên miền thuần (ví dụ: hoithao.tenmien.vn), không nhập https://.",
    };
  }
  if (/[/?#@\\]/.test(trimmed)) {
    return { ok: false, error: "Tên miền không được chứa đường dẫn (/), tham số hoặc ký tự đặc biệt." };
  }
  if (trimmed.includes(":") || trimmed.includes("[") || trimmed.includes("]")) {
    return { ok: false, error: "Tên miền không được chứa cổng (:port) hoặc địa chỉ IPv6." };
  }

  const domain = trimmed.toLowerCase().replace(/\.$/, "");
  if (domain.length === 0 || domain.length > 253) {
    return { ok: false, error: "Độ dài tên miền không hợp lệ (tối đa 253 ký tự)." };
  }
  if (domain.includes("..")) {
    return { ok: false, error: "Tên miền không hợp lệ (chứa dấu chấm liên tiếp)." };
  }
  if (IPV4_RE.test(domain)) {
    return { ok: false, error: "Không hỗ trợ địa chỉ IP làm tên miền tùy chỉnh." };
  }

  const allowLocalSub = Boolean(options?.allowLocalhostSubdomain);
  if (
    domain === "localhost" ||
    domain.endsWith(".local") ||
    domain.endsWith(".internal") ||
    (!allowLocalSub && domain.endsWith(".localhost"))
  ) {
    return { ok: false, error: "Không thể dùng tên miền nội bộ (localhost / .local)." };
  }
  if (domain.endsWith(".vercel.app") || domain === "vercel.app" || domain.endsWith(".supabase.co")) {
    return { ok: false, error: "Không thể dùng tên miền hệ thống (*.vercel.app / *.supabase.co)." };
  }

  const labels = domain.split(".");
  if (labels.length < 2) {
    return { ok: false, error: "Tên miền phải có ít nhất 2 phần (ví dụ: hoithao.tenmien.vn)." };
  }
  for (const label of labels) {
    if (!DOMAIN_LABEL_RE.test(label)) {
      return {
        ok: false,
        error: "Tên miền chỉ gồm chữ thường (a-z), số (0-9) và dấu gạch ngang ở giữa mỗi phần.",
      };
    }
  }
  const tld = labels[labels.length - 1];
  if (!allowLocalSub || tld !== "localhost") {
    if (!TLD_RE.test(tld)) {
      return { ok: false, error: "Phần đuôi tên miền (TLD) không hợp lệ." };
    }
  }

  const blockedHosts = new Set<string>();
  for (const candidate of options?.platformHosts ?? []) {
    const h = extractHostFromUrlLike(candidate);
    if (h) {
      blockedHosts.add(h);
      blockedHosts.add(h.startsWith("www.") ? h.slice(4) : `www.${h}`);
    }
  }
  if (blockedHosts.has(domain)) {
    return { ok: false, error: "Không thể gán tên miền chính của hệ thống làm tên miền sự kiện." };
  }

  return { ok: true, domain };
}

export function isValidCustomDomain(
  raw: string,
  options?: NormalizeCustomDomainOptions,
): boolean {
  const res = normalizeCustomDomain(raw, options);
  return res.ok && res.domain !== null;
}
