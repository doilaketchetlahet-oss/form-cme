import { cleanSpaces, normalizePhone } from "./normalize";
import type { DuplicateCheckConfig } from "./surveys";

export type DuplicateFieldKind = "email" | "phone" | "id_number" | "text";
export type DuplicateMatchStatus = "paid" | "pending" | "registered";

export interface DuplicateCheckQuestionLike {
  id: string;
  type: string;
  text: string;
}

export interface DuplicateCheckSurveyLike {
  form_type?: string | null;
  checkin_theme?: {
    duplicateCheck?: DuplicateCheckConfig | null;
  } | null;
}

export interface NormalizedDuplicateCheckConfig {
  enabled: boolean;
  questionIds: string[];
  excludedQuestionIds: string[];
  autoDetectEmailPhone: boolean;
}

const EMAIL_VALUE_RE =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const EMAIL_TLD_RE = /\.[a-zA-Z]{2,24}$/;
const VN_PHONE_RE = /^0[3-9]\d{8}$/;
const ID_NUMBER_RE = /^[A-Z0-9]{6,32}$/;

function slugifyLabel(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function uniqueIds(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function normalizeDuplicateCheckConfig(
  input: unknown,
): NormalizedDuplicateCheckConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      enabled: true,
      questionIds: [],
      excludedQuestionIds: [],
      autoDetectEmailPhone: true,
    };
  }
  const raw = input as Record<string, unknown>;
  return {
    enabled: raw.enabled !== false,
    questionIds: uniqueIds(raw.questionIds),
    excludedQuestionIds: uniqueIds(raw.excludedQuestionIds),
    autoDetectEmailPhone: raw.autoDetectEmailPhone !== false,
  };
}

export function isCandidateForDuplicateCheck(
  question: Pick<DuplicateCheckQuestionLike, "type">,
): boolean {
  return question.type === "text" || question.type === "phone";
}

export function isEmailQuestion(
  question: Pick<DuplicateCheckQuestionLike, "type" | "text">,
): boolean {
  if (question.type !== "text") return false;
  const slug = slugifyLabel(question.text || "");
  if (/(?:^|_)(?:e_?mail|thu_dien_tu|gmail)(?:_|$)/.test(slug)) return true;
  return /\be-?mail\b/i.test(question.text || "");
}

export function isIdNumberQuestion(
  question: Pick<DuplicateCheckQuestionLike, "type" | "text">,
): boolean {
  if (question.type !== "text") return false;
  const slug = slugifyLabel(question.text || "");
  return /(?:^|_)(?:cccd|cmnd|can_cuoc|chung_minh|cchn|chung_chi_hanh_nghe|so_dinh_danh|ho_chieu|passport|ma_so_hoc_vien|ma_so_sinh_vien|mssv)(?:_|$)/.test(
    slug,
  );
}

export function isAutoDetectedDuplicateQuestion(
  question: Pick<DuplicateCheckQuestionLike, "type" | "text">,
): boolean {
  return question.type === "phone" || isEmailQuestion(question);
}

export function detectDuplicateFieldKind(
  question: Pick<DuplicateCheckQuestionLike, "type" | "text">,
): DuplicateFieldKind {
  if (question.type === "phone") return "phone";
  if (isEmailQuestion(question)) return "email";
  if (isIdNumberQuestion(question)) return "id_number";
  return "text";
}

/**
 * Returns a Map<questionId, DuplicateFieldKind> of all questions in the form
 * that participate in real-time & submit duplicate checking.
 */
export function resolveDuplicateCheckQuestionIds(
  survey: DuplicateCheckSurveyLike | null | undefined,
  questions: DuplicateCheckQuestionLike[],
): Map<string, DuplicateFieldKind> {
  const result = new Map<string, DuplicateFieldKind>();
  if (!survey) return result;
  if (survey.form_type && survey.form_type !== "registration") return result;

  const config = normalizeDuplicateCheckConfig(survey.checkin_theme?.duplicateCheck);
  if (!config.enabled) return result;

  const explicitSet = new Set(config.questionIds);
  const excludedSet = new Set(config.excludedQuestionIds);

  for (const question of questions) {
    if (!question.id || !isCandidateForDuplicateCheck(question)) continue;
    if (excludedSet.has(question.id)) continue;

    if (
      explicitSet.has(question.id)
      || (config.autoDetectEmailPhone && isAutoDetectedDuplicateQuestion(question))
    ) {
      result.set(question.id, detectDuplicateFieldKind(question));
    }
  }

  return result;
}

export function isQuestionDuplicateChecked(
  survey: DuplicateCheckSurveyLike | null | undefined,
  question: DuplicateCheckQuestionLike,
): boolean {
  if (!question.id || !isCandidateForDuplicateCheck(question)) return false;
  const config = normalizeDuplicateCheckConfig(survey?.checkin_theme?.duplicateCheck);
  if (!config.enabled) return false;
  if (config.excludedQuestionIds.includes(question.id)) return false;
  return (
    config.questionIds.includes(question.id)
    || (config.autoDetectEmailPhone && isAutoDetectedDuplicateQuestion(question))
  );
}

/**
 * Mutates a DuplicateCheckConfig cleanly when an admin toggles duplicate checking
 * on a specific question card in SurveyEditor or PortalRegistrationFieldsManager.
 */
export function toggleQuestionDuplicateCheck(
  current: DuplicateCheckConfig | null | undefined,
  question: DuplicateCheckQuestionLike,
  enable: boolean,
): DuplicateCheckConfig {
  const norm = normalizeDuplicateCheckConfig(current);
  const isAuto = norm.autoDetectEmailPhone && isAutoDetectedDuplicateQuestion(question);

  const nextQuestionIds = new Set(norm.questionIds);
  const nextExcludedIds = new Set(norm.excludedQuestionIds);

  if (enable) {
    nextExcludedIds.delete(question.id);
    if (!isAuto) {
      nextQuestionIds.add(question.id);
    }
  } else {
    nextQuestionIds.delete(question.id);
    if (isAuto) {
      nextExcludedIds.add(question.id);
    }
  }

  return {
    enabled: norm.enabled,
    autoDetectEmailPhone: norm.autoDetectEmailPhone,
    questionIds: [...nextQuestionIds],
    excludedQuestionIds: [...nextExcludedIds],
  };
}

/**
 * Normalizes a raw value for duplicate comparison.
 * Returns `null` when the value is incomplete or invalid format (e.g. while typing).
 */
export function normalizeDuplicateValue(
  raw: unknown,
  kind: DuplicateFieldKind,
): string | null {
  if (raw === null || raw === undefined) return null;
  const str = typeof raw === "string" ? raw : typeof raw === "number" ? String(raw) : "";
  if (!str.trim()) return null;

  if (kind === "email") {
    const email = str.trim().toLowerCase();
    if (!email || email.includes("..") || email.startsWith(".") || email.includes(".@")) {
      return null;
    }
    return EMAIL_VALUE_RE.test(email) && EMAIL_TLD_RE.test(email) ? email : null;
  }

  if (kind === "phone") {
    const digits = normalizePhone(str).replace(/\D/g, "");
    return VN_PHONE_RE.test(digits) ? digits : null;
  }

  if (kind === "id_number") {
    const compact = str.trim().toUpperCase().replace(/[\s.\-_/]/g, "");
    return ID_NUMBER_RE.test(compact) ? compact : null;
  }

  const cleaned = cleanSpaces(str).toLowerCase();
  return cleaned.length >= 3 && cleaned.length <= 160 ? cleaned : null;
}

export function formatDuplicateFieldLabel(
  kind: DuplicateFieldKind,
  questionText?: string | null,
): string {
  if (kind === "email") return "Email";
  if (kind === "phone") return "Số điện thoại";
  if (kind === "id_number") {
    const cleaned = questionText?.trim();
    if (cleaned && cleaned.length <= 40) return cleaned;
    return "Số CCCD/CMND";
  }
  const cleaned = questionText?.trim();
  return cleaned && cleaned.length <= 48 ? cleaned : "Thông tin này";
}

export function buildDuplicateMessage(
  status: DuplicateMatchStatus,
  kind: DuplicateFieldKind,
  questionText?: string | null,
): string {
  const label = formatDuplicateFieldLabel(kind, questionText);
  if (status === "paid") {
    return `${label} này đã đăng ký và hoàn tất thanh toán trước đó. Vui lòng kiểm tra hộp thư (kể cả mục Spam) để xem mã QR check-in hoặc liên hệ Ban tổ chức.`;
  }
  if (status === "pending") {
    return `${label} này đã có đăng ký đang chờ thanh toán / chờ Ban tổ chức xác nhận chuyển khoản. Nếu bạn đã chuyển khoản, vui lòng chờ đối soát hoặc liên hệ Ban tổ chức.`;
  }
  return `${label} này đã đăng ký trước đó. Vui lòng kiểm tra hộp thư đã đăng ký (kể cả mục Spam) hoặc liên hệ Ban tổ chức nếu cần hỗ trợ.`;
}
