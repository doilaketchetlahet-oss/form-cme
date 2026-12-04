/**
 * SSRF-safe server-side asset fetcher.
 * Only fetches from our configured Supabase Storage or application site origins,
 * refuses redirects, enforces timeouts, and bounds response bytes while streaming.
 */

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15_000;

function parseOrigin(raw: string | undefined): URL | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url;
  } catch {
    return null;
  }
}

function getAllowedOrigins(): URL[] {
  const candidates = [
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ];
  const seen = new Set<string>();
  const origins: URL[] = [];
  for (const candidate of candidates) {
    const parsed = parseOrigin(candidate);
    if (parsed && !seen.has(parsed.origin)) {
      seen.add(parsed.origin);
      origins.push(parsed);
    }
  }
  return origins;
}

export function assertAllowedAssetUrl(rawUrl: string, label = "tệp"): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`URL ${label} không hợp lệ.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`URL ${label} không hợp lệ.`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`URL ${label} phải sử dụng HTTPS.`);
  }

  const allowed = getAllowedOrigins();
  if (allowed.length === 0) {
    throw new Error("Thiếu cấu hình nguồn lưu trữ cho phép tải tệp.");
  }

  const match = allowed.find((origin) => origin.origin === parsed.origin);
  if (!match) {
    throw new Error(`Nguồn ${label} không nằm trong danh sách cho phép của dự án.`);
  }
  // Allow http only when the explicitly configured origin itself is http (e.g. local dev).
  if (parsed.protocol !== "https:" && match.protocol !== "http:") {
    throw new Error(`URL ${label} phải sử dụng HTTPS.`);
  }

  return parsed;
}

export type SafeFetchOptions = {
  maxBytes?: number;
  timeoutMs?: number;
  label?: string;
  sizeErrorMessage?: string;
  fetchErrorMessage?: string;
};

export async function fetchSafeAssetBuffer(rawUrl: string, options: SafeFetchOptions = {}): Promise<Buffer> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const label = options.label ?? "tệp";
  const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
  const sizeError = options.sizeErrorMessage ?? `Dung lượng ${label} vượt quá ${maxMb}MB.`;
  const fetchError = options.fetchErrorMessage ?? `Không tải được ${label}.`;

  const parsed = assertAllowedAssetUrl(rawUrl, label);

  let response: Response;
  try {
    response = await fetch(parsed, {
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new Error(fetchError);
  }

  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(fetchError);
  }

  const announced = Number(response.headers.get("content-length") || 0);
  if (Number.isFinite(announced) && announced > maxBytes) {
    await response.body?.cancel().catch(() => {});
    throw new Error(sizeError);
  }

  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new Error(sizeError);
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) {
        throw new Error(sizeError);
      }
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  return Buffer.concat(chunks, total);
}
