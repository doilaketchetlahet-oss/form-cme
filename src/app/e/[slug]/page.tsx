import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ArrowLeft, Eye } from "lucide-react";
import { loadPublicEventLanding } from "@/lib/server/event-landing";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import { LandingRenderer } from "@/components/landing-builder/renderer/LandingRenderer";
import type { PreloadedSurveyBundle } from "@/components/landing-builder/renderer/context";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
};

async function buildCanonicalEventUrl(slug: string): Promise<string> {
  const hdrs = await headers();
  const customDomain = hdrs.get("x-event-custom-domain")?.trim().toLowerCase();
  if (customDomain) {
    return `https://${customDomain}`;
  }
  const base = getCanonicalSiteUrl().replace(/\/+$/, "");
  return `${base}/e/${encodeURIComponent(slug)}`;
}

export async function generateMetadata({
  params,
  searchParams,
}: PageProps): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const payload = await loadPublicEventLanding({
    slug,
    previewToken: query.preview ?? null,
  });

  if (!payload) {
    return {
      title: "Không tìm thấy sự kiện",
      robots: { index: false, follow: false },
    };
  }

  const { event, config, isPreview } = payload;
  const canonicalUrl = await buildCanonicalEventUrl(event.slug);
  const title = config.seo.title?.trim() || event.name;
  const description =
    config.seo.description?.trim() ||
    event.description?.trim() ||
    `Thông tin chính thức và đăng ký tham dự ${event.name}.`;
  const ogImage = config.seo.ogImageUrl || undefined;
  const favicon = config.seo.faviconUrl || undefined;

  return {
    title,
    description,
    keywords: config.seo.keywords || undefined,
    alternates: {
      canonical: canonicalUrl,
    },
    ...(favicon ? { icons: { icon: favicon, shortcut: favicon } } : {}),
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: config.navbar.brandName || event.name,
      locale: "vi_VN",
      type: "website",
      ...(ogImage ? { images: [{ url: ogImage, width: 1200, height: 630, alt: title }] } : {}),
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title,
      description,
      ...(ogImage ? { images: [ogImage] } : {}),
    },
    ...(isPreview ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function PublicEventLandingPage({
  params,
  searchParams,
}: PageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const payload = await loadPublicEventLanding({
    slug,
    previewToken: query.preview ?? null,
  });

  if (!payload) {
    notFound();
  }

  const preloadedSurveys: Record<string, PreloadedSurveyBundle> = {};
  if (payload.primarySurvey) {
    preloadedSurveys[payload.primarySurvey.id] = {
      survey: payload.primarySurvey,
      questions: payload.primarySurveyQuestions,
    };
  }

  return (
    <>
      {payload.isPreview ? (
        <div
          role="status"
          className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-950"
        >
          <div className="flex items-center gap-2">
            <Eye size={14} className="shrink-0 text-amber-700" aria-hidden />
            <span>
              <strong>Chế độ xem trước bản nháp</strong> — Trang này chưa công khai hoặc đang hiển thị các thay đổi chưa xuất bản.
            </span>
          </div>
          <Link
            href={`/admin/events/${payload.event.id}/landing`}
            className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 no-underline hover:bg-amber-100"
          >
            <ArrowLeft size={13} aria-hidden />
            Quay lại Trình thiết kế
          </Link>
        </div>
      ) : null}

      <LandingRenderer
        eventId={payload.event.id}
        eventSlug={payload.event.slug}
        eventName={payload.event.name}
        config={payload.config}
        primarySurveyId={payload.event.primary_survey_id}
        preloadedSurveys={preloadedSurveys}
      />
    </>
  );
}
