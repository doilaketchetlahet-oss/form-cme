import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CalendarDays, Eye, Mail, MapPin, Phone } from "lucide-react";
import { formatVietnamDateRange, sanitizeHsccUrl } from "@/lib/hscc";
import { loadPublicHsccPortal } from "@/lib/server/hscc-portal";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import { PublicSurveyView } from "@/components/survey/PublicSurveyView";
import { HsccNavbar } from "@/components/hscc-portal/HsccNavbar";
import { HsccSiteFooter } from "@/components/hscc-portal/HsccSiteFooter";
import { buildHsccThemeStyle, normalizeBasePath } from "@/components/hscc-portal/edit-utils";

export const dynamic = "force-dynamic";

type RegisterPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
};

async function resolvePublicRegisterContext(slug: string) {
  const hdrs = await headers();
  const customDomain = hdrs.get("x-event-custom-domain")?.trim().toLowerCase() || null;
  if (customDomain) {
    const origin = `https://${customDomain}`;
    return {
      basePath: "",
      canonicalUrl: `${origin}/dang-ky`,
      origin,
    };
  }
  const origin = getCanonicalSiteUrl().replace(/\/+$/, "");
  const encodedSlug = encodeURIComponent(slug);
  return {
    basePath: `/e/${encodedSlug}`,
    canonicalUrl: `${origin}/e/${encodedSlug}/dang-ky`,
    origin,
  };
}

export async function generateMetadata({
  params,
  searchParams,
}: RegisterPageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const portal = await loadPublicHsccPortal({
    slug,
    previewToken: query.preview ?? null,
  });

  if (!portal) {
    return {
      title: "Không tìm thấy sự kiện",
      robots: { index: false, follow: false },
    };
  }

  const eventSlug = portal.event.slug || slug;
  const ctx = await resolvePublicRegisterContext(eventSlug);
  const title = `Đăng ký tham dự — ${portal.config.seo.shareTitle || portal.event.name}`;
  const description =
    portal.config.registration.sectionSubtitle?.trim()
    || portal.config.seo.shareDescription?.trim()
    || `Đăng ký tham dự ${portal.event.name}.`;

  return {
    title,
    description,
    alternates: { canonical: ctx.canonicalUrl },
    ...(portal.isPreview ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function PublicHsccRegisterPage({
  params,
  searchParams,
}: RegisterPageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const portal = await loadPublicHsccPortal({
    slug,
    previewToken: query.preview ?? null,
  });

  if (!portal) {
    notFound();
  }

  const eventSlug = portal.event.slug || slug;
  const ctx = await resolvePublicRegisterContext(eventSlug);
  const homeHref = normalizeBasePath(ctx.basePath) || "/";

  // External registration redirect (with self-redirect and open-redirect protection)
  if (portal.config.registration.mode === "external_url") {
    const safeTarget = sanitizeHsccUrl(portal.config.registration.externalUrl);
    const selfPaths = new Set(["/dang-ky", `/e/${eventSlug}/dang-ky`, `/e/${slug}/dang-ky`]);
    if (
      safeTarget
      && !selfPaths.has(safeTarget)
      && (safeTarget.startsWith("http://")
        || safeTarget.startsWith("https://")
        || (safeTarget.startsWith("/") && !safeTarget.startsWith("//")))
    ) {
      redirect(safeTarget);
    }
  }

  const themeStyle = buildHsccThemeStyle(portal.config);
  const dateLabel =
    portal.config.hero.dateLabel?.trim()
    || formatVietnamDateRange(portal.config.hero.startDate, portal.config.hero.endDate);
  const venueLabel = [portal.config.hero.venueName?.trim(), portal.config.hero.venueCity?.trim()]
    .filter(Boolean)
    .join(" - ");

  return (
    <div
      data-lp-root="true"
      data-hscc-site="true"
      className="hscc-site-root flex min-h-screen flex-col"
      style={themeStyle}
    >
      {portal.isPreview ? (
        <div
          role="status"
          className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-950"
        >
          <div className="flex items-center gap-2">
            <Eye size={14} className="shrink-0 text-amber-700" aria-hidden />
            <span>
              <strong>Chế độ xem trước bản nháp</strong> — Trang đăng ký tham dự.
            </span>
          </div>
          <Link
            href={`/admin/events/${portal.event.id}/portal/registrations`}
            className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 no-underline hover:bg-amber-100"
          >
            <ArrowLeft size={13} aria-hidden />
            Quản lý Đăng ký
          </Link>
        </div>
      ) : null}

      <HsccNavbar
        config={portal.config}
        basePath={ctx.basePath}
        hasPrimarySurvey={Boolean(portal.primarySurvey)}
        onSubpage
      />

      <main
        id="main-content"
        className="hscc-medical-soft-bg flex-1 px-4 py-8 sm:px-6 lg:px-8"
      >
        <div className="mx-auto max-w-3xl">
          <Link
            href={homeHref}
            className="inline-flex items-center gap-2 rounded-full border bg-white px-4 py-2 text-sm font-bold shadow-sm transition hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22]"
            style={{
              borderColor: "var(--hscc-card-border)",
              color: "var(--hscc-ink)",
            }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Về trang hội nghị
          </Link>

          {/* Event Summary Banner */}
          <section
            className="mt-6 rounded-2xl border bg-white p-6 shadow-sm sm:p-8"
            style={{ borderColor: "var(--hscc-card-border)" }}
          >
            {portal.config.hero.eyebrow ? (
              <p
                className="hscc-title text-xs uppercase sm:text-sm"
                style={{ color: "var(--hscc-blue)" }}
              >
                {portal.config.hero.eyebrow}
              </p>
            ) : null}
            <h1
              className="hscc-title mt-2 text-2xl uppercase leading-tight sm:text-3xl"
              style={{ color: "var(--hscc-crimson)" }}
            >
              {portal.config.registration.sectionTitle || "Đăng ký tham dự hội nghị"}
            </h1>
            {portal.config.registration.sectionSubtitle ? (
              <p
                className="mt-3 whitespace-pre-line text-sm font-medium leading-6"
                style={{ color: "var(--hscc-ink)" }}
              >
                {portal.config.registration.sectionSubtitle}
              </p>
            ) : null}

            <div
              className="mt-4 flex flex-wrap gap-3 text-xs font-bold sm:text-sm"
              style={{ color: "var(--hscc-primary-dark)" }}
            >
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 tabular-nums"
                style={{ backgroundColor: "var(--hscc-soft-surface)" }}
              >
                <CalendarDays className="h-4 w-4 text-[#ef8b22]" aria-hidden="true" />
                {dateLabel}
              </span>
              {venueLabel ? (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1"
                  style={{ backgroundColor: "var(--hscc-soft-surface)" }}
                >
                  <MapPin className="h-4 w-4 text-[#ef8b22]" aria-hidden="true" />
                  {venueLabel}
                </span>
              ) : null}
              {portal.config.registration.hotline ? (
                <a
                  href={`tel:${portal.config.registration.hotline.replace(/\s+/g, "")}`}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition hover:opacity-80"
                  style={{ backgroundColor: "var(--hscc-soft-surface)" }}
                >
                  <Phone className="h-4 w-4 text-[#ef8b22]" aria-hidden="true" />
                  {portal.config.registration.hotline}
                </a>
              ) : null}
              {portal.config.registration.email ? (
                <a
                  href={`mailto:${portal.config.registration.email}`}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition hover:opacity-80"
                  style={{ backgroundColor: "var(--hscc-soft-surface)" }}
                >
                  <Mail className="h-4 w-4 text-[#ef8b22]" aria-hidden="true" />
                  {portal.config.registration.email}
                </a>
              ) : null}
            </div>
          </section>

          {/* Embedded Registration Form + PayOS Checkout */}
          <section
            className="mt-6 rounded-2xl border bg-white p-5 shadow-sm sm:p-8"
            style={{ borderColor: "var(--hscc-card-border)" }}
          >
            {portal.primarySurvey ? (
              <PublicSurveyView
                surveyId={portal.primarySurvey.id}
                mode="embedded"
                initialSurvey={portal.primarySurvey}
                initialQuestions={portal.primarySurveyQuestions}
                eventSlug={eventSlug}
                accentOverride={portal.config.colors.primary}
                surfaceTone="light"
                hideHeader
                preview={portal.isPreview}
              />
            ) : (
              <div className="py-8 text-center">
                <p
                  className="text-base font-bold"
                  style={{ color: "var(--hscc-ink)" }}
                >
                  Biểu mẫu đăng ký trực tuyến đang được Ban Tổ chức cập nhật.
                </p>
                <p
                  className="mt-2 text-sm font-medium"
                  style={{ color: "var(--hscc-muted)" }}
                >
                  Vui lòng quay lại sau hoặc liên hệ Ban Tổ chức để được hỗ trợ đăng ký.
                </p>
                <Link
                  href={homeHref}
                  className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-full px-6 text-sm font-black uppercase text-white transition hover:brightness-95"
                  style={{ backgroundColor: "var(--hscc-primary)" }}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Về trang hội nghị
                </Link>
              </div>
            )}
          </section>
        </div>
      </main>

      <HsccSiteFooter config={portal.config} eventName={portal.event.name} />
    </div>
  );
}
