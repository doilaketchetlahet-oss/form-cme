import type { SupabaseClient } from "@supabase/supabase-js";
import { getConfiguredSiteUrl, getRequestSiteUrl } from "@/lib/site-url";

/**
 * Extract normalized bare hostname (lowercase, no port, no trailing dot) from
 * X-Forwarded-Host or Host headers.
 */
export function normalizeHostHeader(rawHost: string | null | undefined): string {
  if (!rawHost) return "";
  const first = rawHost.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first) return "";
  // IPv6 literal like [::1]:3000
  if (first.startsWith("[")) {
    const closeIdx = first.indexOf("]");
    return closeIdx >= 0 ? first.slice(0, closeIdx + 1) : first;
  }
  const withoutPort = first.replace(/:\d+$/, "");
  return withoutPort.replace(/\.+$/, "");
}

export function extractHostnameFromUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return normalizeHostHeader(new URL(withScheme).hostname);
  } catch {
    return normalizeHostHeader(trimmed);
  }
}

export function getPlatformRootHosts(): Set<string> {
  const hosts = new Set<string>(["localhost", "127.0.0.1", "[::1]", "0.0.0.0"]);

  const addHost = (host: string) => {
    if (!host) return;
    hosts.add(host);
    if (host.startsWith("www.")) {
      hosts.add(host.slice(4));
    } else if (host.includes(".") && !host.endsWith(".localhost")) {
      hosts.add(`www.${host}`);
    }
  };

  addHost(extractHostnameFromUrl(process.env.NEXT_PUBLIC_SITE_URL));
  addHost(extractHostnameFromUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL));
  addHost(extractHostnameFromUrl(process.env.VERCEL_BRANCH_URL));
  addHost(extractHostnameFromUrl(process.env.VERCEL_URL));

  const extra = (process.env.PLATFORM_ROOT_HOSTS || "")
    .split(",")
    .map((item) => extractHostnameFromUrl(item))
    .filter(Boolean);
  for (const host of extra) addHost(host);

  return hosts;
}

/**
 * Returns true if the host belongs to the primary Form CME platform (so Proxy
 * should skip custom-domain rewrites).
 * Note: Subdomains of localhost (e.g. `hoithao.localhost`) return false so local
 * dev and Playwright suites can exercise custom-domain routing natively.
 */
export function isPrimaryPlatformHost(rawHost: string | null | undefined): boolean {
  const host = normalizeHostHeader(rawHost);
  if (!host) return true;

  if (getPlatformRootHosts().has(host)) return true;
  if (host.endsWith(".vercel.app")) return true;

  return false;
}

export function getRequestHostWithPort(request: Request): string {
  const raw = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  return raw.split(",")[0]?.trim().toLowerCase() ?? "";
}

export function getRequestProtocol(request: Request, fallbackProtocol = "https:"): "http" | "https" {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwarded === "http" || forwarded === "https") return forwarded;
  return fallbackProtocol.replace(/:$/, "") === "http" ? "http" : "https";
}

/**
 * Resolve a safe, verified origin for PayOS returnUrl/cancelUrl redirects.
 * Never trusts an unverified Host header (prevents Host-header open redirect).
 * Uses a custom domain origin ONLY if it matches a published `events.custom_domain` row.
 */
export async function resolveSafeRequestOrigin(
  request: Request,
  fallbackOrigin: string,
  supabase: SupabaseClient | null,
): Promise<{ origin: string; customDomain: string | null; eventSlug: string | null }> {
  const hostWithPort = getRequestHostWithPort(request);
  const bareHost = normalizeHostHeader(hostWithPort);
  const proto = getRequestProtocol(request, fallbackOrigin.startsWith("http://") ? "http:" : "https:");

  // If request arrived on a non-primary host, verify it against published events.custom_domain
  if (bareHost && !isPrimaryPlatformHost(bareHost) && supabase) {
    const candidates = bareHost.startsWith("www.") ? [bareHost, bareHost.slice(4)] : [bareHost];
    const { data } = await supabase
      .from("events")
      .select("slug, custom_domain")
      .in("custom_domain", candidates)
      .eq("landing_enabled", true)
      .eq("landing_status", "published")
      .limit(1);

    const matched = data?.[0] as { slug?: string | null; custom_domain?: string | null } | undefined;
    if (matched?.custom_domain && matched.slug) {
      const originHost = bareHost.endsWith(".localhost") ? hostWithPort : matched.custom_domain;
      const safeProto = bareHost.endsWith(".localhost") ? proto : "https";
      return {
        origin: `${safeProto}://${originHost}`,
        customDomain: matched.custom_domain,
        eventSlug: matched.slug,
      };
    }
  }

  // Primary platform host or local dev: prefer configured site URL (or localhost request origin in dev)
  if (bareHost === "localhost" || bareHost === "127.0.0.1") {
    return {
      origin: `${proto}://${hostWithPort || "localhost:3000"}`,
      customDomain: null,
      eventSlug: null,
    };
  }

  return {
    origin: getConfiguredSiteUrl() || getRequestSiteUrl(fallbackOrigin),
    customDomain: null,
    eventSlug: null,
  };
}
