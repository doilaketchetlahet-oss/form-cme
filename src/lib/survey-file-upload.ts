export const SURVEY_UPLOAD_MAX_SIZE_MB = 10;
export const SURVEY_UPLOAD_MAX_BYTES = SURVEY_UPLOAD_MAX_SIZE_MB * 1024 * 1024;
export const SURVEY_UPLOAD_ACCEPT = "image/*,application/pdf,.pdf";

export type SurveyUploadKind = "image" | "pdf";

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif"]);

const SUPPORTED_DIRECT_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function getFileExtension(name: string): string {
  const clean = name.trim().toLowerCase();
  const dot = clean.lastIndexOf(".");
  return dot >= 0 ? clean.slice(dot) : "";
}

export function classifySurveyUploadFile(file: {
  name?: string;
  type?: string;
  size?: number;
}): { kind: SurveyUploadKind; error?: undefined } | { kind: null; error: string } {
  const mime = (file.type || "").trim().toLowerCase();
  const ext = getFileExtension(file.name || "");

  const isPdf = mime === "application/pdf" || ext === ".pdf";
  const isImage = !isPdf && (mime.startsWith("image/") || IMAGE_EXTENSIONS.has(ext));

  if (!isPdf && !isImage) {
    return {
      kind: null,
      error: "Chỉ hỗ trợ file ảnh (JPG, PNG, HEIC) hoặc file PDF",
    };
  }

  if (typeof file.size === "number" && file.size > SURVEY_UPLOAD_MAX_BYTES) {
    return {
      kind: null,
      error: `File quá lớn (tối đa ${SURVEY_UPLOAD_MAX_SIZE_MB}MB)`,
    };
  }

  return { kind: isPdf ? "pdf" : "image" };
}

/**
 * Checks whether the leading bytes contain the standard `%PDF-` header signature.
 * Scans up to the first 1024 bytes per PDF spec allowance for leading bytes/BOM.
 */
export function hasPdfHeaderSignature(input: ArrayBuffer | Uint8Array): boolean {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const limit = Math.min(bytes.length, 1024);
  if (limit < 5) return false;
  for (let i = 0; i <= limit - 5; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

export function sanitizeUploadSlug(filename: string, maxLength = 40): string {
  const stripped = filename.replace(/\.[^/.]+$/, "");
  return stripped
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, maxLength);
}

export function resolveImageUploadMeta(mimeType: string): { contentType: string; ext: string } | null {
  const normalized = mimeType.trim().toLowerCase();
  const ext = SUPPORTED_DIRECT_IMAGE_TYPES[normalized];
  if (!ext) return null;
  return {
    contentType: normalized === "image/jpg" ? "image/jpeg" : normalized,
    ext,
  };
}

export function buildSurveyUploadPath(
  surveyId: string,
  questionId: string,
  kind: SurveyUploadKind,
  options?: {
    originalName?: string;
    ext?: string;
    now?: number;
    rand?: string;
  },
): string {
  const now = options?.now ?? Date.now();
  const rand = (options?.rand ?? Math.random().toString(36).slice(2, 7)).replace(/[^a-zA-Z0-9]/g, "") || "file";
  const ext = kind === "pdf" ? "pdf" : (options?.ext || "jpg").replace(/^\./, "").toLowerCase();
  const slug = kind === "pdf" && options?.originalName ? sanitizeUploadSlug(options.originalName) : "";
  const suffix = slug ? `-${slug}` : "";
  return `${surveyId}/${questionId}/${now}-${rand}${suffix}.${ext}`;
}

export function isPdfUploadUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.pathname.toLowerCase().endsWith(".pdf");
  } catch {
    const withoutQuery = trimmed.split(/[?#]/, 1)[0] ?? "";
    return withoutQuery.toLowerCase().endsWith(".pdf");
  }
}

export function getUploadDisplayName(url: string, fallback = "Tài liệu PDF"): string {
  try {
    const parsed = new URL(url);
    const segment = parsed.pathname.split("/").filter(Boolean).pop() ?? "";
    const decoded = decodeURIComponent(segment);
    if (!decoded) return fallback;
    // Strip generated `<timestamp>-<rand>-` prefix when a readable slug follows
    const stripped = decoded.replace(/^\d{10,}-[a-z0-9]+-(.+)$/i, "$1");
    if (stripped && !/^\d{10,}(?:-[a-z0-9]+)?\.pdf$/i.test(stripped)) {
      return stripped;
    }
    return fallback;
  } catch {
    return fallback;
  }
}
