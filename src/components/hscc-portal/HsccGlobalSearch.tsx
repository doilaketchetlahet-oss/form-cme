"use client";

import { LoaderCircle, MapPin, MicVocal, Search, UsersRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  buildSpeakerRolesMap,
  getSpeakerAffiliation,
  normalizeSearchText,
  sanitizeHsccImageUrl,
  type HsccSession,
  type HsccSessionGroup,
  type HsccSpeaker,
} from "@/lib/hscc";
import { getNameInitials, joinPortalPath } from "./edit-utils";

export interface HsccGlobalSearchProps {
  speakers: HsccSpeaker[];
  sessions: HsccSession[];
  sessionGroups: HsccSessionGroup[];
  basePath: string;
  editMode?: boolean;
}

export function HsccGlobalSearch({
  speakers,
  sessions,
  sessionGroups,
  basePath,
  editMode = false,
}: HsccGlobalSearchProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [pendingSpeakerId, setPendingSpeakerId] = useState<string | null>(null);

  const rolesMap = useMemo(
    () => buildSpeakerRolesMap(speakers, sessions, sessionGroups),
    [speakers, sessions, sessionGroups],
  );

  const results = useMemo(() => {
    const normalized = normalizeSearchText(query);
    if (!normalized) return [];

    return speakers
      .filter((speaker) => {
        const role = rolesMap.get(speaker.id);
        const chairedText = (role?.chairedGroups ?? []).map((g) => `${g.name} ${g.hallName}`).join(" ");
        return normalizeSearchText(
          `${speaker.name} ${getSpeakerAffiliation(speaker)} ${chairedText}`,
        ).includes(normalized);
      })
      .slice(0, 6)
      .map((speaker) => {
        const summary = rolesMap.get(speaker.id);
        return {
          speaker,
          isReporter: summary?.isReporter ?? false,
          chairedGroups: summary?.chairedGroups ?? [],
        };
      });
  }, [query, rolesMap, speakers]);

  const openSpeaker = (speaker: HsccSpeaker) => {
    if (editMode || pendingSpeakerId) return;
    setPendingSpeakerId(speaker.id);
    router.push(joinPortalPath(basePath, `/speaker/${encodeURIComponent(speaker.slug || speaker.id)}`));
  };

  return (
    <section className="px-4 pt-8 @2xl:px-6 @2xl:pt-10 @5xl:px-8">
      <div className="mx-auto max-w-2xl text-center">
        <label
          className="block text-sm font-black uppercase"
          style={{ color: "var(--hscc-primary-dark)" }}
          htmlFor="hscc-speaker-search"
        >
          Tìm chủ tọa và báo cáo viên
        </label>
        <div className="relative mt-3">
          {pendingSpeakerId ? (
            <LoaderCircle
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin @2xl:left-4 @2xl:h-5 @2xl:w-5"
              style={{ color: "var(--hscc-primary)" }}
              aria-hidden="true"
            />
          ) : (
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 @2xl:left-4 @2xl:h-5 @2xl:w-5"
              style={{ color: "var(--hscc-primary)" }}
              aria-hidden="true"
            />
          )}
          <input
            id="hscc-speaker-search"
            aria-label="Tìm tên chủ tọa hoặc báo cáo viên"
            aria-busy={Boolean(pendingSpeakerId)}
            className={`h-12 w-full rounded-2xl border bg-white pl-10 ${pendingSpeakerId ? "pr-24" : "pr-4"} text-sm font-bold shadow-sm outline-none transition focus:ring-2 focus:ring-[#ef8b22]/30 disabled:cursor-wait @2xl:h-14 @2xl:pl-12 @2xl:text-base`}
            style={{
              borderColor: "var(--hscc-card-border)",
              color: "var(--hscc-ink)",
            }}
            placeholder="Nhập tên chủ tọa / báo cáo viên..."
            value={query}
            disabled={Boolean(pendingSpeakerId)}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" && results.length > 0) {
                event.preventDefault();
                setActiveIndex((idx) => (idx + 1) % results.length);
              } else if (event.key === "ArrowUp" && results.length > 0) {
                event.preventDefault();
                setActiveIndex((idx) => (idx - 1 + results.length) % results.length);
              } else if (event.key === "Escape") {
                setQuery("");
                setActiveIndex(0);
              } else if (event.key === "Enter" && results[activeIndex]) {
                event.preventDefault();
                openSpeaker(results[activeIndex].speaker);
              }
            }}
          />
          {pendingSpeakerId ? (
            <span
              className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-black"
              style={{ color: "var(--hscc-primary)" }}
              role="status"
            >
              Đang mở...
            </span>
          ) : null}
        </div>

        {query.trim() ? (
          <div
            className="mt-3 overflow-hidden rounded-2xl border bg-white text-left shadow-sm"
            style={{ borderColor: "var(--hscc-card-border)" }}
          >
            {results.length > 0 ? (
              <ul className="divide-y" style={{ borderColor: "var(--hscc-row-border)" }}>
                {results.map(({ speaker, isReporter, chairedGroups }, idx) => {
                  const avatarUrl = sanitizeHsccImageUrl(speaker.avatarUrl, "");
                  const isHighlighted = idx === activeIndex;
                  return (
                    <li key={speaker.id} style={{ borderColor: "var(--hscc-row-border)" }}>
                      <button
                        type="button"
                        disabled={Boolean(pendingSpeakerId)}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left transition focus:outline-none disabled:cursor-wait disabled:opacity-60"
                        style={{
                          backgroundColor: isHighlighted ? "var(--hscc-hover-surface)" : "#ffffff",
                        }}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => openSpeaker(speaker)}
                      >
                        {avatarUrl ? (
                          <img
                            className="mt-0.5 h-10 w-10 shrink-0 rounded-full object-cover object-top"
                            src={avatarUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <span
                            className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-black text-white"
                            style={{ backgroundColor: "var(--hscc-primary)" }}
                            aria-hidden="true"
                          >
                            {getNameInitials(speaker.name)}
                          </span>
                        )}

                        <span className="min-w-0 flex-1">
                          <span
                            className="block text-sm font-black leading-snug"
                            style={{ color: "var(--hscc-ink)" }}
                          >
                            {speaker.name}
                          </span>
                          <span
                            className="block text-xs font-semibold leading-snug"
                            style={{ color: "var(--hscc-muted)" }}
                          >
                            {getSpeakerAffiliation(speaker)}
                          </span>

                          {isReporter || chairedGroups.length > 0 ? (
                            <span
                              className="mt-2 grid gap-1.5 text-xs font-bold leading-5"
                              style={{ color: "var(--hscc-primary-dark)" }}
                            >
                              {isReporter ? (
                                <span className="flex items-center gap-1.5">
                                  <MicVocal className="h-3.5 w-3.5 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                                  Báo cáo viên
                                </span>
                              ) : null}
                              {chairedGroups.map((group) => (
                                <span key={group.id} className="grid gap-0.5">
                                  <span className="flex items-start gap-1.5">
                                    <UsersRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                                    <span>Chủ tọa: {group.name}</span>
                                  </span>
                                  <span
                                    className="ml-5 flex items-center gap-1.5"
                                    style={{ color: "var(--hscc-muted)" }}
                                  >
                                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                                    {group.hallName}
                                  </span>
                                </span>
                              ))}
                            </span>
                          ) : null}
                        </span>

                        {pendingSpeakerId === speaker.id ? (
                          <LoaderCircle
                            className="ml-auto h-5 w-5 shrink-0 animate-spin"
                            style={{ color: "var(--hscc-primary)" }}
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="px-4 py-4 text-sm font-semibold" style={{ color: "var(--hscc-muted)" }}>
                Không tìm thấy chủ tọa hoặc báo cáo viên phù hợp.
              </p>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
