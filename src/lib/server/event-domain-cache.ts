export interface ResolvedEventDomain {
  eventId: string;
  slug: string;
}

type CacheEntry = {
  value: ResolvedEventDomain | null;
  expiresAt: number;
};

const POSITIVE_TTL_MS = 60_000;
const NEGATIVE_TTL_MS = 15_000;
const MAX_CACHE_ENTRIES = 500;
const LOOKUP_TIMEOUT_MS = 3_000;

const domainCache = new Map<string, CacheEntry>();

function pruneCache() {
  const now = Date.now();
  for (const [key, entry] of domainCache.entries()) {
    if (entry.expiresAt <= now) domainCache.delete(key);
  }
  while (domainCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = domainCache.keys().next().value;
    if (!oldestKey) break;
    domainCache.delete(oldestKey);
  }
}

export function invalidateEventDomainCache(host?: string | null) {
  if (!host) {
    domainCache.clear();
    return;
  }
  const normalized = host.trim().toLowerCase().replace(/\.$/, "");
  domainCache.delete(normalized);
  if (normalized.startsWith("www.")) {
    domainCache.delete(normalized.slice(4));
  } else {
    domainCache.delete(`www.${normalized}`);
  }
}

async function queryDomainInSupabase(host: string): Promise<ResolvedEventDomain | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey || supabaseUrl.includes("placeholder")) return null;

  const params = new URLSearchParams({
    select: "id,slug",
    custom_domain: `eq.${host}`,
    landing_enabled: "eq.true",
    landing_status: "eq.published",
    limit: "1",
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);

  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/events?${params.toString()}`, {
      method: "GET",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) return null;
    const rows = (await response.json().catch(() => null)) as Array<{ id?: string; slug?: string | null }> | null;
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row?.id || !row.slug) return null;
    return { eventId: row.id, slug: row.slug };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function resolvePublishedEventDomain(
  rawHost: string,
  options?: { bypassCache?: boolean },
): Promise<ResolvedEventDomain | null> {
  const host = rawHost.trim().toLowerCase().replace(/\.$/, "");
  if (!host) return null;

  const now = Date.now();
  if (!options?.bypassCache) {
    const cached = domainCache.get(host);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
  }

  let resolved = await queryDomainInSupabase(host);
  // If user visited www.hoithao.domain.vn while custom_domain is hoithao.domain.vn, also match bare host.
  if (!resolved && host.startsWith("www.")) {
    resolved = await queryDomainInSupabase(host.slice(4));
  }

  pruneCache();
  domainCache.set(host, {
    value: resolved,
    expiresAt: now + (resolved ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS),
  });

  return resolved;
}
