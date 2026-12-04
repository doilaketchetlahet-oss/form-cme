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
import { buildEditableProps, getNameInitials, joinPortalPath } from "./edit-utils";

export interface HsccSpeakersGridProps {
  speakers: HsccSpeaker[];
  sessions: HsccSession[];
  sessionGroups: HsccSessionGroup[];
  basePath: string;
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

export function HsccSpeakersGrid({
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

  const editOpts = { editMode, activeElement, onSelectElement };

  if (visibleSpeakers.length === 0 && !editMode) {
    return null;
  }

  return (
    <section
      id="speakers"
      {...buildEditableProps("speakers-section", editOpts)}
      className="relative scroll-mt-24 overflow-hidden px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
    >
      <div className="hscc-hex-accent absolute right-3 top-10 h-64 w-52" aria-hidden="true" />
      <div className="relative mx-auto max-w-6xl">
        <div
          className="flex flex-col gap-2 border-b pb-5 sm:flex-row sm:items-end sm:justify-between"
          style={{ borderColor: "var(--hscc-card-border)" }}
        >
          <div>
            <h2
              className="hscc-title text-2xl uppercase leading-tight sm:text-4xl"
              style={{ color: "var(--hscc-primary-dark)" }}
            >
              Chủ tọa &amp; Báo cáo viên
            </h2>
            <p className="mt-2 text-sm font-semibold" style={{ color: "var(--hscc-muted)" }}>
              Các chuyên gia tham gia chủ tọa và báo cáo khoa học tại hội nghị.
            </p>
          </div>
          <p className="text-sm font-bold tabular-nums" style={{ color: "var(--hscc-primary-dark)" }}>
            {visibleSpeakers.length} chuyên gia
          </p>
        </div>

        {visibleSpeakers.length > 0 ? (
          <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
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
                      className="mx-auto h-40 w-full rounded-xl object-cover object-top sm:h-44"
                      src={avatarUrl}
                      alt={`Ảnh chân dung ${speaker.name}`}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <div
                      className="mx-auto flex h-40 w-full items-center justify-center rounded-xl text-3xl font-black text-white sm:h-44"
                      style={{
                        background:
                          "linear-gradient(135deg, var(--hscc-primary) 0%, var(--hscc-primary-dark) 100%)",
                      }}
                      aria-hidden="true"
                    >
                      {getNameInitials(speaker.name)}
                    </div>
                  )}

                  <h3
                    className="mt-3 text-sm font-black leading-snug"
                    style={{ color: "var(--hscc-ink)" }}
                  >
                    {speaker.name}
                  </h3>
                  <p
                    className="mt-1 line-clamp-2 text-xs font-semibold leading-snug"
                    style={{ color: "var(--hscc-muted)" }}
                  >
                    {getSpeakerAffiliation(speaker)}
                  </p>

                  {roles && (roles.isReporter || roles.chairedGroups.length > 0) ? (
                    <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-[11px] font-bold">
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
                      {roles.isReporter ? (
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-[#fff6dc] px-2.5 py-0.5"
                          style={{ color: "var(--hscc-crimson)" }}
                        >
                          <MicVocal className="h-3 w-3" aria-hidden="true" />
                          {roles.talkCount} báo cáo
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </>
              );

              if (editMode) {
                return (
                  <div
                    key={speaker.id}
                    className="rounded-2xl border bg-white p-3.5 text-center shadow-sm"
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
                  className="group rounded-2xl border bg-white p-3.5 text-center shadow-sm transition hover:-translate-y-1 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2"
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
