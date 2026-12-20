import { buildPublicUrl } from "@/lib/site-url";

/** Default dedicated short-URL domain for Event Mini-games (override via NEXT_PUBLIC_EVENT_GAMES_URL). */
export const DEFAULT_EVENT_GAMES_SHORT_HOST = "game.philao.com";

const BARE_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const LOCAL_SHORT_HOST_RE = /^[a-z0-9-]+\.localhost$/i;

/**
 * Strips protocol/port/trailing dots from a host header or URL hostname.
 */
export function normalizeBareHost(raw: string | null | undefined): string {
  if (!raw) return "";
  const first = raw.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first) return "";
  const withoutScheme = first.replace(/^https?:\/\//i, "").split("/")[0] ?? "";
  if (withoutScheme.startsWith("[")) {
    const closeIdx = withoutScheme.indexOf("]");
    return closeIdx >= 0 ? withoutScheme.slice(0, closeIdx + 1) : withoutScheme;
  }
  return withoutScheme.replace(/:\d+$/, "").replace(/\.+$/, "");
}

/**
 * Normalizes a custom Event Games base URL or domain (e.g. "game.philao.com" or
 * "https://game.philao.com" or "http://game.localhost:3114") into an origin with
 * no trailing slash. Returns "" if empty or invalid.
 */
export function normalizeEventGamesOrigin(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return "";
  if (/[\s@\\?#]/.test(trimmed)) return "";
  const hasScheme = /^https?:\/\//i.test(trimmed);
  if (!hasScheme && trimmed.includes("://")) return "";
  const candidate = hasScheme
    ? trimmed
    : /^([a-z0-9-]+\.)?localhost(:\d+)?$/i.test(trimmed)
      ? `http://${trimmed}`
      : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    if (parsed.username || parsed.password) return "";
    if (parsed.pathname && parsed.pathname !== "/") return "";
    const host = parsed.hostname.toLowerCase();
    const isLocalShort = LOCAL_SHORT_HOST_RE.test(host);
    const isValidDomain = BARE_HOST_RE.test(host) || isLocalShort;
    if (!isValidDomain) return "";
    if (!isLocalShort && parsed.protocol !== "https:") {
      return `https://${parsed.host.toLowerCase()}`;
    }
    return `${parsed.protocol}//${parsed.host.toLowerCase()}`;
  } catch {
    return "";
  }
}

/**
 * Returns the globally configured dedicated Event Games origin from
 * `NEXT_PUBLIC_EVENT_GAMES_URL` (e.g. "https://game.philao.com"), or "".
 */
export function getConfiguredEventGamesOrigin(): string {
  return normalizeEventGamesOrigin(process.env.NEXT_PUBLIC_EVENT_GAMES_URL);
}

/**
 * Bare hostnames treated as dedicated short-link Event Games domains.
 * Always includes `game.philao.com` and `game.localhost` (local dev/E2E),
 * plus any host configured via `NEXT_PUBLIC_EVENT_GAMES_URL` or `EVENT_GAMES_DOMAINS`.
 */
export function getEventGamesShortHosts(): Set<string> {
  const hosts = new Set<string>([DEFAULT_EVENT_GAMES_SHORT_HOST, "game.localhost"]);

  const add = (value: string | null | undefined) => {
    const host = normalizeBareHost(value);
    if (!host) return;
    hosts.add(host);
    if (host.startsWith("www.")) hosts.add(host.slice(4));
  };

  add(process.env.NEXT_PUBLIC_EVENT_GAMES_URL);

  const extra = (process.env.EVENT_GAMES_DOMAINS || "").split(",");
  for (const item of extra) add(item);

  return hosts;
}

/**
 * Returns true if `rawHost` is a dedicated Event Games short-URL host
 * (e.g. `game.philao.com` or `game.localhost`), excluding the main platform host.
 */
export function isDedicatedEventGamesHost(rawHost: string | null | undefined): boolean {
  const host = normalizeBareHost(rawHost);
  if (!host) return false;
  const primary = normalizeBareHost(process.env.NEXT_PUBLIC_SITE_URL);
  if (primary && host === primary) return false;
  return getEventGamesShortHosts().has(host);
}

function normalizeSuffix(suffix: string): string {
  if (!suffix) return "";
  return suffix.startsWith("/") ? suffix : `/${suffix}`;
}

/**
 * Builds the canonical public URL for QR codes & share buttons.
 *
 * Priority:
 * 1. Explicit per-campaign `customDomain` (short path: `https://game.philao.com/YEP-2027`)
 * 2. Global `NEXT_PUBLIC_EVENT_GAMES_URL` (short path: `https://game.philao.com/YEP-2027`)
 * 3. Current browser origin if already on a dedicated short-link host (`game.philao.com`)
 * 4. Platform default (`https://dangky.hoithaotructuyen.net/event-games/YEP-2027`)
 */
export function buildEventGamePublicUrl(
  code: string,
  suffix = "",
  options?: { customDomain?: string | null },
): string {
  const encodedCode = encodeURIComponent(code.trim().toUpperCase());
  const tail = normalizeSuffix(suffix);

  const customOrigin = normalizeEventGamesOrigin(options?.customDomain);
  if (customOrigin) {
    return `${customOrigin}/${encodedCode}${tail}`;
  }

  const configuredOrigin = getConfiguredEventGamesOrigin();
  if (configuredOrigin) {
    return `${configuredOrigin}/${encodedCode}${tail}`;
  }

  if (typeof window !== "undefined" && isDedicatedEventGamesHost(window.location.hostname)) {
    return `${window.location.origin}/${encodedCode}${tail}`;
  }

  return buildPublicUrl(`/event-games/${encodedCode}${tail}`);
}

/**
 * Builds internal navigation hrefs (`<Link href=...>`):
 * short paths (`/<CODE>...`) on dedicated Event Games domains,
 * or `/event-games/<CODE>...` on the primary platform domain.
 */
export function buildEventGameInternalHref(code: string, suffix = "", useShortPath = false): string {
  const encodedCode = encodeURIComponent(code.trim().toUpperCase());
  const tail = normalizeSuffix(suffix);
  return useShortPath ? `/${encodedCode}${tail}` : `/event-games/${encodedCode}${tail}`;
}
