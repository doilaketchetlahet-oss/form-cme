"use client";

import { ArrowLeft, CalendarClock, CalendarDays, MapPinned } from "lucide-react";
import Link from "next/link";
import {
  formatVietnamDate,
  getSpeakerAffiliation,
  sanitizeHsccImageUrl,
  type HsccSession,
  type HsccSessionGroup,
  type HsccSiteConfig,
  type HsccSpeaker,
} from "@/lib/hscc";
import { buildHsccThemeStyle, getNameInitials, normalizeBasePath } from "./edit-utils";
import { HsccNavbar } from "./HsccNavbar";
import { HsccSiteFooter } from "./HsccSiteFooter";

export interface HsccSpeakerProfileProps {
  eventName: string;
  config: HsccSiteConfig;
  speaker: HsccSpeaker;
  chairedGroups: HsccSessionGroup[];
  assignedSessions: HsccSession[];
  basePath: string;
  hasPrimarySurvey?: boolean;
}

export function HsccSpeakerProfile({
  eventName,
  config,
  speaker,
  chairedGroups,
  assignedSessions,
  basePath,
  hasPrimarySurvey = false,
}: HsccSpeakerProfileProps) {
  const themeStyle = buildHsccThemeStyle(config);
  const homeHref = normalizeBasePath(basePath) || "/";
  const backToScheduleHref = `${homeHref}#schedule`;
  const avatarUrl = sanitizeHsccImageUrl(speaker.avatarUrl, "");

  return (
    <div
      data-lp-root="true"
      data-hscc-site="true"
      className="hscc-site-root flex min-h-screen flex-col"
      style={themeStyle}
    >
      <HsccNavbar
        config={config}
        basePath={basePath}
        hasPrimarySurvey={hasPrimarySurvey}
        onSubpage
      />

      <main
        id="main-content"
        className="hscc-medical-soft-bg flex-1 px-4 py-8 sm:px-6 lg:px-8"
      >
        <div className="mx-auto max-w-5xl">
          <Link
            href={backToScheduleHref}
            className="inline-flex items-center gap-2 rounded-full border bg-white px-4 py-2 text-sm font-bold shadow-sm transition hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22]"
            style={{
              borderColor: "var(--hscc-card-border)",
              color: "var(--hscc-ink)",
            }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Về chương trình
          </Link>

          <section
            className="mt-8 rounded-2xl border bg-white p-6 shadow-sm sm:p-8"
            style={{
              borderColor: "var(--hscc-card-border)",
              color: "var(--hscc-ink)",
            }}
          >
            <div className="grid gap-8 md:grid-cols-[180px_1fr] md:items-center">
              {avatarUrl ? (
                <img
                  className="h-36 w-36 rounded-2xl object-cover object-top ring-8 sm:h-44 sm:w-44"
                  style={{ ["--tw-ring-color" as string]: "var(--hscc-page-bg)" }}
                  src={avatarUrl}
                  alt={`Ảnh chân dung ${speaker.name}`}
                  decoding="async"
                />
              ) : (
                <div
                  className="flex h-36 w-36 items-center justify-center rounded-2xl text-4xl font-black text-white ring-8 sm:h-44 sm:w-44"
                  style={{
                    background:
                      "linear-gradient(135deg, var(--hscc-primary) 0%, var(--hscc-primary-dark) 100%)",
                    ["--tw-ring-color" as string]: "var(--hscc-page-bg)",
                  }}
                  aria-hidden="true"
                >
                  {getNameInitials(speaker.name)}
                </div>
              )}

              <div>
                <h1
                  className="text-balance text-3xl font-black uppercase leading-tight sm:text-5xl"
                  style={{ color: "var(--hscc-crimson)" }}
                >
                  {speaker.name}
                </h1>
                <p
                  className="mt-4 text-lg font-bold"
                  style={{ color: "var(--hscc-primary)" }}
                >
                  {getSpeakerAffiliation(speaker)}
                </p>
                {speaker.bio?.trim() ? (
                  <p
                    className="mt-4 whitespace-pre-line text-sm font-medium leading-7 sm:text-base"
                    style={{ color: "var(--hscc-ink)" }}
                  >
                    {speaker.bio.trim()}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          {chairedGroups.length > 0 ? (
            <section className="mt-8">
              <h2
                className="text-2xl font-black uppercase"
                style={{ color: "var(--hscc-ink)" }}
              >
                Phiên chủ tọa
              </h2>
              <div className="mt-5 grid gap-4">
                {chairedGroups.map((group) => (
                  <article
                    key={group.id}
                    className="grid gap-4 rounded-xl border bg-white p-5 sm:grid-cols-[200px_1fr]"
                    style={{ borderColor: "var(--hscc-row-border)" }}
                  >
                    <div className="flex flex-wrap content-start gap-2 text-sm">
                      {group.sessionDate ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tabular-nums"
                          style={{
                            backgroundColor: "var(--hscc-soft-surface)",
                            color: "var(--hscc-primary-dark)",
                          }}
                        >
                          <CalendarDays className="h-3.5 w-3.5 text-[#ef8b22]" aria-hidden="true" />
                          {formatVietnamDate(group.sessionDate)}
                        </span>
                      ) : null}
                      {group.time ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#fff6dc] px-3 py-1 font-black tabular-nums"
                          style={{ color: "var(--hscc-crimson)" }}
                        >
                          <CalendarClock className="h-4 w-4" aria-hidden="true" />
                          {group.time}
                        </span>
                      ) : null}
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-black"
                        style={{
                          backgroundColor: "var(--hscc-page-bg)",
                          color: "var(--hscc-primary)",
                        }}
                      >
                        <MapPinned className="h-4 w-4" aria-hidden="true" />
                        {group.hallName}
                      </span>
                    </div>
                    <h3
                      className="text-lg font-black leading-snug"
                      style={{ color: "var(--hscc-ink)" }}
                    >
                      {group.name}
                    </h3>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <section className="mt-8">
            <h2
              className="text-2xl font-black uppercase"
              style={{ color: "var(--hscc-ink)" }}
            >
              Báo cáo
            </h2>
            <div className="mt-5 grid gap-4">
              {assignedSessions.length > 0 ? (
                assignedSessions.map((session) => (
                  <article
                    key={session.id}
                    className="grid gap-4 rounded-xl border bg-white p-5 sm:grid-cols-[200px_1fr]"
                    style={{ borderColor: "var(--hscc-row-border)" }}
                  >
                    <div className="flex flex-wrap content-start gap-2 text-sm">
                      {session.sessionDate ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tabular-nums"
                          style={{
                            backgroundColor: "var(--hscc-soft-surface)",
                            color: "var(--hscc-primary-dark)",
                          }}
                        >
                          <CalendarDays className="h-3.5 w-3.5 text-[#ef8b22]" aria-hidden="true" />
                          {formatVietnamDate(session.sessionDate)}
                        </span>
                      ) : null}
                      {session.time.trim() ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#fff6dc] px-3 py-1 font-black tabular-nums"
                          style={{ color: "var(--hscc-crimson)" }}
                        >
                          <CalendarClock className="h-4 w-4" aria-hidden="true" />
                          {session.time.trim()}
                        </span>
                      ) : null}
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-black"
                        style={{
                          backgroundColor: "var(--hscc-page-bg)",
                          color: "var(--hscc-primary)",
                        }}
                      >
                        <MapPinned className="h-4 w-4" aria-hidden="true" />
                        {session.hallName}
                      </span>
                    </div>
                    <h3
                      className="whitespace-pre-line text-lg font-black leading-snug"
                      style={{ color: "var(--hscc-ink)" }}
                    >
                      {session.title}
                    </h3>
                  </article>
                ))
              ) : (
                <p
                  className="rounded-xl border bg-white p-5 text-sm font-semibold"
                  style={{
                    borderColor: "var(--hscc-row-border)",
                    color: "var(--hscc-muted)",
                  }}
                >
                  Chưa có báo cáo được gán cho chuyên gia này.
                </p>
              )}
            </div>
          </section>
        </div>
      </main>

      <HsccSiteFooter config={config} eventName={eventName} />
    </div>
  );
}
