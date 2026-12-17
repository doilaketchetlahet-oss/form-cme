import { isEmailQuestion } from "./duplicate-check";

export interface ValidatableQuestionLike {
  id?: string;
  type: string;
  text: string;
  required?: boolean;
}

export interface ParsedDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

const LOCAL_PART_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const DOMAIN_LABEL_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const TLD_RE = /^[a-zA-Z]{2,24}$/;

function slugifyQuestionLabel(text: string): string {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Returns true if the question represents an email address field.
 */
export function isEmailFieldQuestion(question: ValidatableQuestionLike): boolean {
  return isEmailQuestion({ type: question.type, text: question.text });
}

/**
 * Returns true if a text question explicitly requests uppercase input
 * (e.g. "HỌ TÊN (CHỮ IN HOA)", "Họ và tên (viết hoa)", "Full Name (UPPERCASE)").
 */
export function isUppercaseTextFieldQuestion(question: ValidatableQuestionLike): boolean {
  if (question.type !== "text") return false;
  if (isEmailFieldQuestion(question) || isDateFieldQuestion(question)) return false;
  const slug = slugifyQuestionLabel(question.text);
  if (!slug) return false;
  return /(?:^|_)(?:chu_in_hoa|in_hoa|viet_hoa|uppercase|all_caps)(?:_|$)/.test(slug);
}

/**
 * Converts Vietnamese text cleanly to uppercase (đ -> Đ, ă -> Ă, ư -> Ư, etc.).
 */
export function normalizeUppercaseVietnamese(raw: string): string {
  return String(raw ?? "").toLocaleUpperCase("vi-VN");
}

/**
 * Returns a copy of `answers` where string values for uppercase-designated text
 * questions are normalized with Vietnamese uppercase casing.
 */
export function applyUppercaseAnswersNormalization<T extends Record<string, unknown>>(
  answers: T,
  questions: readonly ValidatableQuestionLike[],
): T {
  let changed = false;
  let next: Record<string, unknown> | null = null;
  for (const q of questions) {
    if (!q.id || !isUppercaseTextFieldQuestion(q)) continue;
    const rawVal = answers[q.id];
    if (typeof rawVal !== "string") continue;
    const upper = normalizeUppercaseVietnamese(rawVal);
    if (upper !== rawVal) {
      if (!next) next = { ...answers };
      next[q.id] = upper;
      changed = true;
    }
  }
  return (changed && next ? next : answers) as T;
}

/**
 * Practical RFC-aligned email validator:
 * - Rejects whitespace, missing/multiple `@`, consecutive dots `..`, leading/trailing dot
 * - Requires at least one `.` in domain and valid domain labels + >= 2-letter TLD
 */
export function isValidEmailAddress(raw: string): boolean {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || trimmed.length > 254) return false;
  if (/\s/.test(trimmed)) return false;

  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf("@")) return false;

  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (!local || !domain || local.length > 64 || domain.length > 253) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (!LOCAL_PART_RE.test(local)) return false;

  if (domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) return false;
  const labels = domain.split(".");
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (!DOMAIN_LABEL_RE.test(label)) return false;
  }
  const tld = labels[labels.length - 1];
  if (!TLD_RE.test(tld)) return false;

  return true;
}

/**
 * Returns a localized Vietnamese validation message for an email input, or null if valid.
 */
export function validateEmailField(raw: unknown, required: boolean): string | null {
  const str = typeof raw === "string" ? raw : "";
  const trimmed = str.trim();

  if (!trimmed) {
    return required ? "Vui lòng nhập địa chỉ email" : null;
  }
  if (/\s/.test(trimmed)) {
    return "Địa chỉ email không được chứa khoảng trắng";
  }
  if (!trimmed.includes("@")) {
    return "Email thiếu ký tự @ (VD: ten@gmail.com)";
  }
  const parts = trimmed.split("@");
  if (parts.length > 2 || !parts[0]) {
    return "Email chưa đúng định dạng (VD: ten@gmail.com)";
  }
  if (!parts[1] || !parts[1].includes(".")) {
    return "Tên miền email chưa hợp lệ (VD: @gmail.com, @bv.org.vn)";
  }
  if (!isValidEmailAddress(trimmed)) {
    return "Email chưa đúng định dạng (VD: ten@gmail.com)";
  }
  return null;
}

/**
 * Returns true if the question should render as a hybrid type-or-pick Vietnamese date input.
 * Matches explicit `type === "date"` AND `type === "text"` full-date / date-of-birth questions
 * (such as "NGÀY/THÁNG/NĂM SINH", "Ngày sinh", "Date of birth", "DOB") while excluding
 * single-component fields like "Năm sinh", "Tháng sinh", "Nơi sinh", or "Nơi cấp".
 */
export function isDateFieldQuestion(question: ValidatableQuestionLike): boolean {
  if (question.type === "date") return true;
  if (question.type !== "text") return false;

  const slug = slugifyQuestionLabel(question.text);
  if (!slug) return false;

  // Exclude non-date / single-component labels
  if (
    /(?:^|_)(?:noi_sinh|que_quan|noi_cap|dia_chi|chi_nhap_ngay|chi_nhap_thang|chi_nhap_nam)(?:_|$)/.test(
      slug,
    )
  ) {
    return false;
  }

  // Full date / birth date patterns
  if (
    /(?:^|_)(?:ngay_thang_nam_sinh|ngay_thang_nam|ngay_sinh|date_of_birth|dob|birthday|birth_date|ngay_cap)(?:_|$)/.test(
      slug,
    )
  ) {
    // Avoid catching "Số và ngày cấp" or "Nơi cấp / Ngày cấp" mixed text fields
    if (/(?:^|_)(?:so_va_ngay|noi_cap|so_cccd|so_cmnd|so_cchn)(?:_|$)/.test(slug)) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * Returns true when the date question represents a birth date (so future dates are disallowed).
 */
export function isBirthDateQuestion(question: ValidatableQuestionLike): boolean {
  const slug = slugifyQuestionLabel(question.text);
  return /(?:^|_)(?:ngay_sinh|ngay_thang_nam_sinh|sinh_nhat|date_of_birth|dob|birthday|birth_date)(?:_|$)/.test(
    slug,
  );
}

/**
 * Parses a date string in Vietnamese `dd/mm/yyyy` (also accepting `-` or `.` separators and
 * single-digit day/month) OR ISO `yyyy-mm-dd` format, verifying it is a real calendar date.
 */
export function parseDateInput(raw: string): ParsedDateParts | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return null;

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else {
    const vnMatch = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(trimmed);
    if (!vnMatch) return null;
    day = Number(vnMatch[1]);
    month = Number(vnMatch[2]);
    year = Number(vnMatch[3]);
  }

  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const check = new Date(year, month - 1, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

export function formatDateVn(parts: ParsedDateParts): string {
  const dd = String(parts.day).padStart(2, "0");
  const mm = String(parts.month).padStart(2, "0");
  const yyyy = String(parts.year).padStart(4, "0");
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateIso(parts: ParsedDateParts): string {
  const dd = String(parts.day).padStart(2, "0");
  const mm = String(parts.month).padStart(2, "0");
  const yyyy = String(parts.year).padStart(4, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Smoothly formats typed Vietnamese date input (`dd/mm/yyyy`) without fighting Backspace:
 * - Typing pure digits like "15081985" auto-inserts slashes -> "15/08/1985"
 * - Pasting ISO "1985-08-15" converts straight to "15/08/1985"
 * - Manual slashes/dots/dashes like "5/8/1985" are respected cleanly
 */
export function autoMaskVnDateInput(nextRaw: string, prevRaw: string): string {
  const trimmed = nextRaw.trim();
  const isoPaste = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoPaste) {
    return `${isoPaste[3]}/${isoPaste[2]}/${isoPaste[1]}`;
  }

  // Keep only digits and date separators, normalize `-` and `.` to `/`
  const cleaned = nextRaw.replace(/[-.]/g, "/").replace(/[^\d/]/g, "");
  const isDeleting = nextRaw.length < prevRaw.length;

  // If user already typed explicit slashes, preserve segments (clamping lengths cleanly)
  if (cleaned.includes("/")) {
    const parts = cleaned.split("/").slice(0, 3);
    const d = (parts[0] ?? "").slice(0, 2);
    const m = (parts[1] ?? "").slice(0, 2);
    const y = (parts[2] ?? "").slice(0, 4);
    if (parts.length === 2) {
      if (!isDeleting && m.length === 2 && prevRaw.length < nextRaw.length) {
        return `${d}/${m}/`;
      }
      return `${d}/${m}`;
    }
    return `${d}/${m}/${y}`;
  }

  // Pure digit entry: auto-insert slashes as the user types
  const digits = cleaned.slice(0, 8);
  if (digits.length <= 2) {
    if (!isDeleting && digits.length === 2) return `${digits}/`;
    return digits;
  }
  if (digits.length <= 4) {
    const head = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    if (!isDeleting && digits.length === 4) return `${head}/`;
    return head;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
}

export function validateDateField(
  raw: unknown,
  opts: {
    required: boolean;
    disallowFuture?: boolean;
    minYear?: number;
    maxYear?: number;
    today?: Date;
  },
): string | null {
  const str = typeof raw === "string" ? raw.trim() : "";
  if (!str) {
    return opts.required ? "Vui lòng nhập hoặc chọn ngày (dd/mm/yyyy)" : null;
  }

  const parsed = parseDateInput(str);
  if (!parsed) {
    return "Ngày không hợp lệ — nhập dạng dd/mm/yyyy (VD: 15/08/1985) hoặc bấm lịch để chọn";
  }

  const now = opts.today ?? new Date();
  const minYear = opts.minYear ?? 1900;
  const maxYear = opts.maxYear ?? (opts.disallowFuture ? now.getFullYear() : 2100);

  if (parsed.year < minYear || parsed.year > maxYear) {
    return `Năm không hợp lệ (chấp nhận từ ${minYear} đến ${maxYear})`;
  }

  if (opts.disallowFuture) {
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const entered = new Date(parsed.year, parsed.month - 1, parsed.day);
    if (entered.getTime() > todayEnd.getTime()) {
      return "Ngày sinh không thể lớn hơn ngày hôm nay";
    }
  }

  return null;
}
