"use client";

import { useRef } from "react";
import { TMH2027_EVENT_ID } from "@/lib/hscc/program";
import type {
  HsccEditableElementId,
  HsccSession,
  HsccSessionGroup,
  HsccSiteConfig,
  HsccSpeaker,
} from "@/lib/hscc";
import type { Survey, SurveyQuestion } from "@/lib/surveys";
import { buildHsccThemeStyle } from "./edit-utils";
import { HsccHero } from "./HsccHero";
import { HsccNavbar } from "./HsccNavbar";
import { HsccNewsSection } from "./HsccNewsSection";
import { HsccPublicProgram } from "./HsccPublicProgram";
import { HsccRegistrationSection } from "./HsccRegistrationSection";
import { HsccSiteFooter } from "./HsccSiteFooter";
import { HsccSponsorsSection } from "./HsccSponsorsSection";
import { HsccVideosSection } from "./HsccVideosSection";
import { useHsccScrollReveal } from "./useHsccScrollReveal";

export interface HsccPublicSiteProps {
  eventId: string;
  eventSlug: string;
  eventName: string;
  config: HsccSiteConfig;
  speakers: HsccSpeaker[];
  sessionGroups: HsccSessionGroup[];
  sessions: HsccSession[];
  basePath: string;
  primarySurvey?: Survey | null;
  primarySurveyQuestions?: SurveyQuestion[];
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

export function HsccPublicSite({
  eventId,
  eventSlug,
  eventName,
  config,
  speakers,
  sessionGroups,
  sessions,
  basePath,
  primarySurvey = null,
  primarySurveyQuestions = [],
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccPublicSiteProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  useHsccScrollReveal(rootRef, editMode);
  const themeStyle = buildHsccThemeStyle(config);
  const isTmh2027 = eventId === TMH2027_EVENT_ID;

  return (
    <div
      ref={rootRef}
      data-lp-root="true"
      data-hscc-site="true"
      data-event-id={eventId}
      className="@container hscc-site-root min-h-screen"
      style={themeStyle}
    >
      {!editMode ? (
        <a
          href="#main-content"
          className="sr-only rounded-full bg-[#10243f] px-5 py-3 text-sm font-black uppercase text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:outline-none focus:ring-2 focus:ring-teal-300 focus:ring-offset-2"
        >
          Bỏ qua tới nội dung chính
        </a>
      ) : null}

      <HsccNavbar
        eventId={eventId}
        config={config}
        basePath={basePath}
        hasPrimarySurvey={Boolean(primarySurvey)}
        editMode={editMode}
        activeElement={activeElement}
        onSelectElement={onSelectElement}
      />

      <main id="main-content" className="relative z-0" style={{ backgroundColor: "var(--hscc-page-bg)" }}>
        <HsccHero
          config={config}
          basePath={basePath}
          isTmh2027={isTmh2027}
          hasPrimarySurvey={Boolean(primarySurvey)}
          editMode={editMode}
          activeElement={activeElement}
          onSelectElement={onSelectElement}
        />

        <HsccPublicProgram
          eventId={eventId}
          config={config}
          speakers={speakers}
          sessionGroups={sessionGroups}
          sessions={sessions}
          basePath={basePath}
          editMode={editMode}
          activeElement={activeElement}
          onSelectElement={onSelectElement}
        />

        <HsccNewsSection config={config} editMode={editMode} />

        <HsccVideosSection config={config} editMode={editMode} />

        <HsccRegistrationSection
          config={config}
          eventSlug={eventSlug}
          isTmh2027={isTmh2027}
          basePath={basePath}
          primarySurvey={primarySurvey}
          primarySurveyQuestions={primarySurveyQuestions}
          editMode={editMode}
          activeElement={activeElement}
          onSelectElement={onSelectElement}
        />

        <HsccSponsorsSection
          config={config}
          editMode={editMode}
          activeElement={activeElement}
          onSelectElement={onSelectElement}
        />
      </main>

      <HsccSiteFooter
        config={config}
        eventName={eventName}
        editMode={editMode}
        activeElement={activeElement}
        onSelectElement={onSelectElement}
      />
    </div>
  );
}
