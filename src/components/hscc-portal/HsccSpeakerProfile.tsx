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
import { isTmh2027SpeechSession, TMH2027_EVENT_ID } from "@/lib/hscc/program";
import { buildHsccThemeStyle, getNameInitials, normalizeBasePath } from "./edit-utils";
import { HsccNavbar } from "./HsccNavbar";
import { HsccSiteFooter } from "./HsccSiteFooter";

export interface HsccSpeakerProfileProps {
  eventId: string;
  eventName: string;
  config: HsccSiteConfig;
  speaker: HsccSpeaker;
  chairedGroups: HsccSessionGroup[];
  assignedSessions: HsccSession[];
  basePath: string;
  hasPrimarySurvey?: boolean;
}

export function HsccSpeakerProfile({
  eventId,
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
  // TMH 2027 only: ceremonial items (khai mạc, Gala, ký kết, bế mạc) are listed as "Phát biểu".
  const isTmh2027 = eventId === TMH2027_EVENT_ID;
  const speechSessions = isTmh2027 ? assignedSessions.filter(isTmh2027SpeechSession) : [];
  const reportSessions = isTmh2027
    ? assignedSessions.filter((session) => !isTmh2027SpeechSession(session))
    : assignedSessions;
  const sessionSections = [
    ...(speechSessions.length > 0
      ? [{ key: "speech", title: "Phát biểu", items: speechSessions, empty: "" }]
      : []),
    ...(reportSessions.length > 0 || speechSessions.length === 0
      ? [{ key: "report", title: "Báo cáo", items: reportSessions, empty: "Chưa có báo cáo được gán cho chuyên gia này." }]
      : []),
  ];

  return (
    <div
      data-lp-root="true"
      data-hscc-site="true"
      className="@container hscc-site-root flex min-h-screen flex-col"
      style={themeStyle}
    >
      <HsccNavbar
        eventId={eventId}
        config={config}
        basePath={basePath}
        hasPrimarySurvey={hasPrimarySurvey}
        onSubpage
      />

      <main
        id="main-content"
        className="hscc-medical-soft-bg relative z-0 flex-1 px-4 py-6 @2xl:px-6 @2xl:py-8 @5xl:px-8"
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
            className="mt-6 rounded-2xl border bg-white p-5 shadow-sm @2xl:mt-8 @2xl:p-8"
            style={{
              borderColor: "var(--hscc-card-border)",
              color: "var(--hscc-ink)",
            }}
          >
            <div className="grid gap-6 @3xl:grid-cols-[180px_1fr] @3xl:items-center @3xl:gap-8">
              {avatarUrl ? (
                <img
                  className="h-28 w-28 shrink-0 rounded-2xl object-cover object-top ring-8 @2xl:h-44 @2xl:w-44"
                  style={{ ["--tw-ring-color" as string]: "var(--hscc-page-bg)" }}
                  src={avatarUrl}
                  alt={`Ảnh chân dung ${speaker.name}`}
                  decoding="async"
                />
              ) : (
                <div
                  className="flex h-28 w-28 shrink-0 items-center justify-center rounded-2xl text-3xl font-black text-white ring-8 @2xl:h-44 @2xl:w-44 @2xl:text-4xl"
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

              <div className="min-w-0">
                <h1
                  className="text-balance text-2xl font-black uppercase leading-tight @2xl:text-4xl @4xl:text-5xl"
                  style={{ color: "var(--hscc-crimson)" }}
                >
                  {speaker.name}
                </h1>
                <p
                  className="mt-3 text-base font-bold @2xl:mt-4 @2xl:text-lg"
                  style={{ color: "var(--hscc-primary)" }}
                >
                  {getSpeakerAffiliation(speaker)}
                </p>
                {speaker.bio?.trim() ? (
                  <p
                    className="mt-4 whitespace-pre-line text-sm font-medium leading-7 @2xl:text-base"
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
                    className="grid gap-4 rounded-xl border bg-white p-4 @2xl:grid-cols-[200px_1fr] @2xl:p-5"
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

          {sessionSections.map((section) => (
          <section key={section.key} className="mt-8">
            <h2
              className="text-2xl font-black uppercase"
              style={{ color: "var(--hscc-ink)" }}
            >
              {section.title}
            </h2>
            <div className="mt-5 grid gap-4">
              {section.items.length > 0 ? (
                section.items.map((session) => (
                  <article
                    key={session.id}
                    className="grid gap-4 rounded-xl border bg-white p-4 @2xl:grid-cols-[200px_1fr] @2xl:p-5"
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
                  {section.empty}
                </p>
              )}
            </div>
          </section>
          ))}
        </div>
      </main>

      <HsccSiteFooter config={config} eventName={eventName} />
    </div>
  );
}
