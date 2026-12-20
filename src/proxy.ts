import { NextResponse, type NextRequest } from "next/server";
import { getConfiguredSiteUrl } from "@/lib/site-url";
import { isDedicatedEventGamesHost } from "@/lib/event-games/urls";
import { resolvePublishedEventDomain } from "@/lib/server/event-domain-cache";
import { isPrimaryPlatformHost, normalizeHostHeader } from "@/lib/server/event-origin";

const CUSTOM_DOMAIN_PASSTHROUGH_PREFIXES = [
  "/api/",
  "/payment/",
  "/checkin/",
  "/chinh-sach/",
  "/s/",
  "/e/",
  "/event-games/",
  "/_next/",
];

const CUSTOM_DOMAIN_PASSTHROUGH_EXACT = new Set([
  "/api",
  "/payment",
  "/checkin",
  "/chinh-sach",
  "/s",
  "/e",
  "/event-games",
]);

const PLATFORM_REDIRECT_PREFIXES = [
  "/admin",
  "/login",
  "/signup",
  "/scan",
  "/face-checkin",
  "/attendees",
];

const RESERVED_SHORT_GAME_SEGMENTS = new Set([
  "api",
  "admin",
  "login",
  "signup",
  "scan",
  "face-checkin",
  "attendees",
  "event-games",
  "checkin",
  "payment",
  "chinh-sach",
  "games",
  "studio",
  "wish",
  "wish-preview",
  "flap",
  "prize-draw",
  "booth-draw",
  "booth-map",
  "e",
  "s",
]);

function matchesPrefix(pathname: string, prefixes: string[]) {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function proxy(request: NextRequest) {
  const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const host = normalizeHostHeader(rawHost);
  const isEventGamesHost = isDedicatedEventGamesHost(host);

  // Primary platform hosts & Vercel preview URLs bypass custom-domain routing with zero DB calls.
  // Dedicated Event Games short-link hosts (e.g. game.philao.com) always run short-link routing
  // even if Vercel sets VERCEL_PROJECT_PRODUCTION_URL to that shortest custom domain.
  if (!isEventGamesHost && isPrimaryPlatformHost(host)) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;

  // Let API, PayOS return pages, QR check-in pages, and direct survey/event paths pass through.
  if (
    CUSTOM_DOMAIN_PASSTHROUGH_EXACT.has(pathname)
    || CUSTOM_DOMAIN_PASSTHROUGH_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  ) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-event-custom-domain", host);
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  // Isolate platform admin/auth/scanner routes away from tenant custom domains.
  if (matchesPrefix(pathname, PLATFORM_REDIRECT_PREFIXES)) {
    const primaryUrl = getConfiguredSiteUrl();
    const primaryHost = primaryUrl
      ? normalizeHostHeader(primaryUrl.replace(/^https?:\/\//i, "").split("/")[0])
      : "";
    if (primaryUrl && primaryHost && primaryHost !== host) {
      return NextResponse.redirect(`${primaryUrl}${pathname}${search}`, 307);
    }
    return NextResponse.rewrite(new URL("/e/domain-not-found", request.url));
  }

  // Dedicated short-link Event Games host (e.g. game.philao.com/YEP-2027, .../game-1, .../board).
  // Rewrites transparently to /event-games/** with zero DB queries.
  if (isEventGamesHost) {
    const rewriteGame = (targetPathname: string) => {
      const rewriteUrl = request.nextUrl.clone();
      rewriteUrl.pathname = targetPathname;
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set("x-event-games-short-host", host);
      return NextResponse.rewrite(rewriteUrl, {
        request: { headers: requestHeaders },
      });
    };

    if (pathname === "/" || pathname === "") {
      return rewriteGame("/event-games");
    }

    const hubMatch = /^\/([a-zA-Z0-9-]{3,24})\/?$/.exec(pathname);
    if (hubMatch) {
      const seg = hubMatch[1];
      if (!RESERVED_SHORT_GAME_SEGMENTS.has(seg.toLowerCase())) {
        return rewriteGame(`/event-games/${seg.toUpperCase()}`);
      }
    }

    const boardMatch = /^\/([a-zA-Z0-9-]{3,24})\/board\/?$/i.exec(pathname);
    if (boardMatch && !RESERVED_SHORT_GAME_SEGMENTS.has(boardMatch[1].toLowerCase())) {
      return rewriteGame(`/event-games/${boardMatch[1].toUpperCase()}/board`);
    }

    const stationMatch = /^\/([a-zA-Z0-9-]{3,24})\/([a-zA-Z0-9][a-zA-Z0-9-]{0,59})\/?$/.exec(pathname);
    if (stationMatch && !RESERVED_SHORT_GAME_SEGMENTS.has(stationMatch[1].toLowerCase())) {
      return rewriteGame(`/event-games/${stationMatch[1].toUpperCase()}/${stationMatch[2].toLowerCase()}`);
    }

    return rewriteGame("/event-games");
  }

  // Resolve custom domain -> published event slug (in-memory TTL cache + PostgREST service query).
  const bypassCache = request.nextUrl.searchParams.has("preview");
  const matched = await resolvePublishedEventDomain(host, { bypassCache });

  if (!matched) {
    return NextResponse.rewrite(new URL("/e/domain-not-found", request.url));
  }

  // Convenience shortcut: /register on custom domain jumps to the registration section.
  if (pathname === "/register" || pathname === "/register/") {
    const target = new URL(`/#dang-ky`, request.url);
    return NextResponse.redirect(target, 307);
  }

  const buildRewrite = (targetPathname: string) => {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = targetPathname;

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-event-custom-domain", host);
    requestHeaders.set("x-event-slug", matched.slug);

    return NextResponse.rewrite(rewriteUrl, {
      request: { headers: requestHeaders },
    });
  };

  // Root of custom domain serves the event landing page transparently.
  if (pathname === "/" || pathname === "") {
    return buildRewrite(`/e/${matched.slug}`);
  }

  // Allowlisted HSCC micro-site sub-pages on custom domains.
  if (pathname === "/dang-ky" || pathname === "/dang-ky/") {
    return buildRewrite(`/e/${matched.slug}/dang-ky`);
  }

  const speakerMatch = /^\/speaker\/([a-zA-Z0-9_-]{1,120})\/?$/.exec(pathname);
  if (speakerMatch) {
    return buildRewrite(`/e/${matched.slug}/speaker/${speakerMatch[1]}`);
  }

  // Unknown sub-paths on a custom domain return a clean event domain 404 (never the platform homepage).
  return NextResponse.rewrite(new URL("/e/domain-not-found", request.url));
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|apple-icon\\.png|robots\\.txt|sitemap\\.xml|data/|fonts/|hscc/|models/|landing/|games/|prize-draw/|.*\\.(?:svg|png|jpg|jpeg|webp|gif|ico|css|js|mjs|woff2?|ttf|otf|mp4|webm|mp3)$).*)",
  ],
};
