import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ArrowLeft, Eye } from "lucide-react";
import { getSpeakerAffiliation } from "@/lib/hscc";
import { loadPublicHsccSpeaker } from "@/lib/server/hscc-portal";
import { getCanonicalSiteUrl } from "@/lib/site-url";
import { HsccSpeakerProfile } from "@/components/hscc-portal/HsccSpeakerProfile";

export const dynamic = "force-dynamic";

type SpeakerPageProps = {
  params: Promise<{ slug: string; speakerId: string }>;
  searchParams: Promise<{ preview?: string }>;
};

async function resolvePublicSpeakerContext(slug: string, speakerSlugOrId: string) {
  const hdrs = await headers();
  const customDomain = hdrs.get("x-event-custom-domain")?.trim().toLowerCase() || null;
  const encodedSpeaker = encodeURIComponent(speakerSlugOrId);
  if (customDomain) {
    const origin = `https://${customDomain}`;
    return {
      basePath: "",
      canonicalUrl: `${origin}/speaker/${encodedSpeaker}`,
      origin,
    };
  }
  const origin = getCanonicalSiteUrl().replace(/\/+$/, "");
  const encodedSlug = encodeURIComponent(slug);
  return {
    basePath: `/e/${encodedSlug}`,
    canonicalUrl: `${origin}/e/${encodedSlug}/speaker/${encodedSpeaker}`,
    origin,
  };
}

function toAbsoluteUrl(url: string | null | undefined, origin: string): string | undefined {
  const trimmed = (url ?? "").trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return `${origin}${trimmed}`;
  return undefined;
}

export async function generateMetadata({
  params,
  searchParams,
}: SpeakerPageProps): Promise<Metadata> {
  const [{ slug, speakerId }, query] = await Promise.all([params, searchParams]);
  const decodedSpeakerId = decodeURIComponent(speakerId);
  const result = await loadPublicHsccSpeaker({
    slug,
    speakerIdentifier: decodedSpeakerId,
    previewToken: query.preview ?? null,
  });

  if (!result) {
    return {
      title: "Không tìm thấy báo cáo viên",
      robots: { index: false, follow: false },
    };
  }

  const { portal, speaker } = result;
  const eventSlug = portal.event.slug || slug;
  const ctx = await resolvePublicSpeakerContext(eventSlug, speaker.slug || speaker.id);
  const affiliation = getSpeakerAffiliation(speaker);
  const description = speaker.bio?.trim()
    ? speaker.bio.trim()
    : `${speaker.name}${affiliation ? ` - ${affiliation}` : ""}. Báo cáo viên tại ${portal.event.name}.`;
  const image = toAbsoluteUrl(
    speaker.avatarUrl || portal.config.seo.shareImageUrl,
    ctx.origin,
  );
  const title = `${speaker.name} — ${portal.event.name}`;

  return {
    title,
    description,
    alternates: { canonical: ctx.canonicalUrl },
    openGraph: {
      type: "profile",
      title: speaker.name,
      description,
      url: ctx.canonicalUrl,
      siteName: portal.config.navbar.orgNameLine1 || portal.event.name,
      locale: "vi_VN",
      ...(image ? { images: [{ url: image, alt: speaker.name }] } : {}),
    },
    twitter: {
      card: "summary",
      title: speaker.name,
      description,
      ...(image ? { images: [image] } : {}),
    },
    ...(portal.isPreview ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function PublicHsccSpeakerPage({
  params,
  searchParams,
}: SpeakerPageProps) {
  const [{ slug, speakerId }, query] = await Promise.all([params, searchParams]);
  const decodedSpeakerId = decodeURIComponent(speakerId);
  const result = await loadPublicHsccSpeaker({
    slug,
    speakerIdentifier: decodedSpeakerId,
    previewToken: query.preview ?? null,
  });

  if (!result) {
    notFound();
  }

  const { portal, speaker, assignedSessions, chairedGroups } = result;
  const eventSlug = portal.event.slug || slug;
  const ctx = await resolvePublicSpeakerContext(eventSlug, speaker.slug || speaker.id);

  return (
    <>
      {portal.isPreview ? (
        <div
          data-lp-root="true"
          role="status"
          className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-950"
        >
          <div className="flex items-center gap-2">
            <Eye size={14} className="shrink-0 text-amber-700" aria-hidden />
            <span>
              <strong>Chế độ xem trước bản nháp</strong> — Hồ sơ báo cáo viên.
            </span>
          </div>
          <Link
            href={`/admin/events/${portal.event.id}/portal/speakers`}
            className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 no-underline hover:bg-amber-100"
          >
            <ArrowLeft size={13} aria-hidden />
            Quản lý Diễn giả
          </Link>
        </div>
      ) : null}

      <HsccSpeakerProfile
        eventId={portal.event.id}
        eventName={portal.event.name}
        config={portal.config}
        speaker={speaker}
        chairedGroups={chairedGroups}
        assignedSessions={assignedSessions}
        basePath={ctx.basePath}
        hasPrimarySurvey={Boolean(portal.primarySurvey)}
      />
    </>
  );
}
