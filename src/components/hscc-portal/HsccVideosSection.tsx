"use client";

import { Play, Video } from "lucide-react";
import { useMemo, useState } from "react";
import {
  getYouTubeThumbnailCandidates,
  parseYouTubeUrl,
  type HsccSiteConfig,
  type HsccVideoItem,
  type ParsedYouTubeVideo,
} from "@/lib/hscc";

export interface HsccVideosSectionProps {
  config: HsccSiteConfig;
  editMode?: boolean;
}

interface ValidVideoEntry {
  item: HsccVideoItem;
  parsed: ParsedYouTubeVideo;
}

function YouTubeThumbnailImage({
  videoId,
  alt,
  className,
}: {
  videoId: string;
  alt: string;
  className: string;
}) {
  const candidates = useMemo(() => getYouTubeThumbnailCandidates(videoId), [videoId]);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const src = candidates[candidateIndex] ?? candidates[candidates.length - 1] ?? "";

  const advanceFallback = () => {
    setCandidateIndex((prev) => (prev + 1 < candidates.length ? prev + 1 : prev));
  };

  if (!src) return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={advanceFallback}
      onLoad={(e) => {
        // YouTube returns a 120x90 gray placeholder when maxresdefault/sddefault is missing
        if (e.currentTarget.naturalWidth <= 120 && candidateIndex + 1 < candidates.length) {
          advanceFallback();
        }
      }}
      className={className}
    />
  );
}

export function HsccVideosSection({
  config,
  editMode = false,
}: HsccVideosSectionProps) {
  const [playingIds, setPlayingIds] = useState<Record<string, boolean>>({});

  const validVideos = useMemo<ValidVideoEntry[]>(() => {
    const rawItems = config.videos?.items ?? [];
    const entries: ValidVideoEntry[] = [];
    for (const item of rawItems) {
      const parsed = parseYouTubeUrl(item.youtubeUrl);
      if (parsed) {
        entries.push({ item, parsed });
      }
    }
    return entries;
  }, [config.videos]);

  if (config.sections.showVideos === false) {
    return null;
  }

  if (validVideos.length === 0 && !editMode) {
    return null;
  }

  const heading = config.videos?.heading?.trim() || "Video & Clip Hội nghị";
  const subtitle = config.videos?.subtitle?.trim() || "";
  const isSingle = validVideos.length === 1;

  return (
    <section
      id="videos"
      className="scroll-mt-24 border-t px-4 py-10 @2xl:px-6 @2xl:py-16 @5xl:px-8"
      style={{
        backgroundColor: "var(--hscc-page-bg)",
        borderColor: "var(--hscc-row-border)",
      }}
    >
      <div className="mx-auto max-w-6xl">
        <div
          data-hscc-reveal=""
          className="flex flex-col gap-2 border-b pb-5 @xl:flex-row @xl:items-end @xl:justify-between"
          style={{ borderColor: "var(--hscc-card-border)" }}
        >
          <div className="min-w-0">
            <h2
              className="hscc-title text-2xl uppercase leading-tight @2xl:text-4xl"
              style={{ color: "var(--hscc-primary-dark)" }}
            >
              {heading}
            </h2>
            {subtitle ? (
              <p className="mt-2 text-sm font-semibold" style={{ color: "var(--hscc-muted)" }}>
                {subtitle}
              </p>
            ) : null}
          </div>
          {validVideos.length > 0 ? (
            <p
              className="shrink-0 whitespace-nowrap text-sm font-bold tabular-nums"
              style={{ color: "var(--hscc-primary-dark)" }}
            >
              {validVideos.length} video
            </p>
          ) : null}
        </div>

        {validVideos.length > 0 ? (
          <div
            className={
              isSingle
                ? "mx-auto mt-8 max-w-4xl"
                : "mt-8 grid grid-cols-1 gap-5 @2xl:grid-cols-2 @2xl:gap-6"
            }
          >
            {validVideos.map(({ item, parsed }) => {
              const isPlaying = !editMode && Boolean(playingIds[item.id]);
              const displayTitle = item.title?.trim() || "Video hội nghị";
              const description = item.description?.trim() || "";

              return (
                <article
                  key={item.id}
                  data-video-card={item.id}
                  className="flex flex-col rounded-2xl border bg-white shadow-sm transition hover:shadow-md"
                  style={{ borderColor: "var(--hscc-card-border)" }}
                >
                  <div
                    className="relative w-full rounded-t-2xl bg-slate-950"
                    style={{ height: 0, paddingBottom: "56.25%" }}
                  >
                    {isPlaying ? (
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${parsed.videoId}?autoplay=1&rel=0&playsinline=1&modestbranding=1`}
                        title={displayTitle}
                        className="absolute inset-0 block h-full w-full rounded-t-2xl border-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allowFullScreen
                      />
                    ) : (
                      <button
                        type="button"
                        data-video-play={item.id}
                        aria-label={`Phát video: ${displayTitle}`}
                        onClick={(e) => {
                          if (editMode) {
                            e.preventDefault();
                            e.stopPropagation();
                            return;
                          }
                          setPlayingIds((prev) => ({ ...prev, [item.id]: true }));
                        }}
                        className="group absolute inset-0 block h-full w-full cursor-pointer overflow-hidden rounded-t-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#ef8b22]"
                      >
                        <YouTubeThumbnailImage
                          key={parsed.videoId}
                          videoId={parsed.videoId}
                          alt={displayTitle}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                        <div
                          className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-950/15 to-transparent transition group-hover:from-slate-950/50"
                          aria-hidden="true"
                        />
                        <span
                          className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white shadow-xl ring-4 ring-white/35 transition duration-200 group-hover:scale-105 group-hover:ring-white/55 @2xl:h-18 @2xl:w-18"
                          style={{ backgroundColor: "var(--hscc-cta)" }}
                          aria-hidden="true"
                        >
                          <Play className="ml-1 h-7 w-7 fill-current @2xl:h-8 @2xl:w-8" />
                        </span>
                        <span
                          className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-xs"
                          aria-hidden="true"
                        >
                          <Video className="h-3.5 w-3.5 text-[#ef8b22]" />
                          Nhấn để phát trên YouTube
                        </span>
                      </button>
                    )}
                  </div>

                  {displayTitle || description ? (
                    <div className="flex flex-1 flex-col rounded-b-2xl p-4 @2xl:p-5">
                      <h3
                        className="text-base font-black leading-snug @2xl:text-lg"
                        style={{ color: "var(--hscc-ink)" }}
                      >
                        {displayTitle}
                      </h3>
                      {description ? (
                        <p
                          className="mt-2 whitespace-pre-line text-sm font-medium leading-6"
                          style={{ color: "var(--hscc-muted)" }}
                        >
                          {description}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <div
            className="mt-6 rounded-2xl border border-dashed bg-white/80 p-8 text-center text-sm font-semibold"
            style={{
              borderColor: "var(--hscc-card-border)",
              color: "var(--hscc-muted)",
            }}
          >
            Chưa có video YouTube nào. Thêm clip giới thiệu hoặc phóng sự hội nghị trong mục{" "}
            <strong>Tin tức &amp; Video</strong> của Dashboard sự kiện.
          </div>
        )}
      </div>
    </section>
  );
}
