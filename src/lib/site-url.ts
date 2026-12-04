export function getConfiguredSiteUrl() {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;

  // On the server (Vercel production/preview), fall back to Vercel's host env vars
  // when NEXT_PUBLIC_SITE_URL is unset.
  if (typeof window === "undefined") {
    const vercelHost = (
      process.env.VERCEL_PROJECT_PRODUCTION_URL
      || process.env.VERCEL_URL
      || ""
    ).trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (vercelHost) return `https://${vercelHost}`;
  }

  return "";
}

export function getCanonicalSiteUrl(fallbackOrigin = "") {
  return getConfiguredSiteUrl() || fallbackOrigin.trim().replace(/\/+$/, "");
}

export function getBrowserSiteUrl() {
  if (typeof window === "undefined") return getConfiguredSiteUrl();
  return getConfiguredSiteUrl() || window.location.origin;
}

export function buildPublicUrl(path: string) {
  const base = getBrowserSiteUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function getRequestSiteUrl(fallbackOrigin: string) {
  return getConfiguredSiteUrl() || fallbackOrigin.replace(/\/+$/, "");
}
