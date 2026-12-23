"use client";

import { MicVocal, UsersRound } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import {
  buildSpeakerRolesMap,
  getSpeakerAffiliation,
  sanitizeHsccImageUrl,
  type HsccEditableElementId,
  type HsccSession,
  type HsccSessionGroup,
  type HsccSpeaker,
} from "@/lib/hscc";
import { isTmh2027SpeechSession, OVERVIEW_HALL_NAME, TMH2027_EVENT_ID } from "@/lib/hscc/program";
import { buildEditableProps, getNameInitials, joinPortalPath } from "./edit-utils";

export interface HsccSpeakersGridProps {
  eventId?: string;
  speakers: HsccSpeaker[];
  sessions: HsccSession[];
  sessionGroups: HsccSessionGroup[];
  basePath: string;
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

export function HsccSpeakersGrid({
  eventId,
  speakers,
  sessions,
  sessionGroups,
  basePath,
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccSpeakersGridProps) {
  const visibleSpeakers = useMemo(
    () => speakers.filter((speaker) => speaker.showOnLanding),
    [speakers],
  );

  const rolesMap = useMemo(
    () => buildSpeakerRolesMap(visibleSpeakers, sessions, sessionGroups),
    [visibleSpeakers, sessions, sessionGroups],
  );

  // TMH 2027 only: count ceremonial speeches separately so they are not shown as "báo cáo".
  const speechCountBySpeaker = useMemo(() => {
    const counts = new Map<string, number>();
    if (eventId !== TMH2027_EVENT_ID) return counts;
    for (const session of sessions) {
      if (!session.speakerId || session.hallName === OVERVIEW_HALL_NAME) continue;
      if (!isTmh2027SpeechSession(session)) continue;
      counts.set(session.speakerId, (counts.get(session.speakerId) ?? 0) + 1);
    }
    return counts;
  }, [eventId, sessions]);

  const editOpts = { editMode, activeElement, onSelectElement };

  if (visibleSpeakers.length === 0 && !editMode) {
    return null;
  }

  return (
    <section
      id="speakers"
      {...buildEditableProps("speakers-section", editOpts)}
      className="relative scroll-mt-24 overflow-hidden px-4 py-10 @2xl:px-6 @2xl:py-16 @5xl:px-8"
    >
      <div className="hscc-hex-accent absolute right-3 top-10 h-64 w-52" aria-hidden="true" />
      <div className="relative mx-auto max-w-6xl">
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
              Chủ tọa &amp; Báo cáo viên
            </h2>
            <p className="mt-2 text-sm font-semibold" style={{ color: "var(--hscc-muted)" }}>
              Các chuyên gia tham gia chủ tọa và báo cáo khoa học tại hội nghị.
            </p>
          </div>
          <p
            className="shrink-0 whitespace-nowrap text-sm font-bold tabular-nums"
            style={{ color: "var(--hscc-primary-dark)" }}
          >
            {visibleSpeakers.length} chuyên gia
          </p>
        </div>

        {visibleSpeakers.length > 0 ? (
          <div data-hscc-reveal="" data-hscc-reveal-delay="1" className="mt-8 grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3 @5xl:grid-cols-4">
            {visibleSpeakers.map((speaker) => {
              const avatarUrl = sanitizeHsccImageUrl(speaker.avatarUrl, "");
              const roles = rolesMap.get(speaker.id);
              const href = joinPortalPath(
                basePath,
                `/speaker/${encodeURIComponent(speaker.slug || speaker.id)}`,
              );

              const cardContent = (
                <>
                  {avatarUrl ? (
                    <img
                      className="h-20 w-20 shrink-0 rounded-xl object-cover object-top @xl:mx-auto @xl:h-28 @xl:w-28 @5xl:h-32 @5xl:w-32"
                      src={avatarUrl}
                      alt={`Ảnh chân dung ${speaker.name}`}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <div
                      className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl text-xl font-black text-white @xl:mx-auto @xl:h-28 @xl:w-28 @xl:text-2xl @5xl:h-32 @5xl:w-32 @5xl:text-3xl"
                      style={{
                        background:
                          "linear-gradient(135deg, var(--hscc-primary) 0%, var(--hscc-primary-dark) 100%)",
                      }}
                      aria-hidden="true"
                    >
                      {getNameInitials(speaker.name)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 @xl:mt-3 @xl:w-full">
                    <h3
                      className="text-sm font-black leading-snug"
                      style={{ color: "var(--hscc-ink)" }}
                    >
                      {speaker.name}
                    </h3>
                    <p
                      className="mt-1 line-clamp-3 text-xs font-semibold leading-snug"
                      style={{ color: "var(--hscc-muted)" }}
                    >
                      {getSpeakerAffiliation(speaker)}
                    </p>

                    {roles && (roles.isReporter || roles.chairedGroups.length > 0) ? (
                      <div className="mt-2 flex flex-wrap justify-start gap-1.5 text-[11px] font-bold @xl:mt-3 @xl:justify-center">
                        {roles.chairedGroups.length > 0 ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5"
                            style={{
                              backgroundColor: "var(--hscc-soft-surface)",
                              color: "var(--hscc-primary-dark)",
                            }}
                          >
                            <UsersRound className="h-3 w-3 text-[#ef8b22]" aria-hidden="true" />
                            Chủ tọa
                          </span>
                        ) : null}
                        {(() => {
                          const speechCount = Math.min(speechCountBySpeaker.get(speaker.id) ?? 0, roles.talkCount);
                          const reportCount = roles.talkCount - speechCount;
                          return (
                            <>
                              {reportCount > 0 ? (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full bg-[#fff6dc] px-2.5 py-0.5"
                                  style={{ color: "var(--hscc-crimson)" }}
                                >
                                  <MicVocal className="h-3 w-3" aria-hidden="true" />
                                  {reportCount} báo cáo
                                </span>
                              ) : null}
                              {speechCount > 0 ? (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full bg-[#fff6dc] px-2.5 py-0.5"
                                  style={{ color: "var(--hscc-crimson)" }}
                                >
                                  <MicVocal className="h-3 w-3" aria-hidden="true" />
                                  {speechCount} phát biểu
                                </span>
                              ) : null}
                            </>
                          );
                        })()}
                      </div>
                    ) : null}
                  </div>
                </>
              );

              if (editMode) {
                return (
                  <div
                    key={speaker.id}
                    className="flex items-center gap-3.5 rounded-2xl border bg-white p-3.5 text-left shadow-sm @xl:flex-col @xl:items-center @xl:gap-0 @xl:p-4 @xl:text-center"
                    style={{ borderColor: "var(--hscc-card-border)" }}
                  >
                    {cardContent}
                  </div>
                );
              }

              return (
                <Link
                  key={speaker.id}
                  href={href}
                  className="group flex items-center gap-3.5 rounded-2xl border bg-white p-3.5 text-left shadow-sm transition hover:-translate-y-1 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2 @xl:flex-col @xl:items-center @xl:gap-0 @xl:p-4 @xl:text-center"
                  style={{ borderColor: "var(--hscc-card-border)" }}
                >
                  {cardContent}
                </Link>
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
            Chưa có diễn giả nào được bật hiển thị trên trang chủ. Thêm diễn giả trong mục{" "}
            <strong>Quản lý Diễn giả</strong> của Dashboard sự kiện.
          </div>
        )}
      </div>
    </section>
  );
}
