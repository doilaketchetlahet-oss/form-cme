"use client";

import type {
  HsccEditableElementId,
  HsccSession,
  HsccSessionGroup,
  HsccSiteConfig,
  HsccSpeaker,
} from "@/lib/hscc";
import { HsccGlobalSearch } from "./HsccGlobalSearch";
import { HsccOverviewTables, HsccScheduleTabs } from "./HsccScheduleTabs";
import { HsccSpeakersGrid } from "./HsccSpeakersGrid";

export interface HsccPublicProgramProps {
  config: HsccSiteConfig;
  speakers: HsccSpeaker[];
  sessionGroups: HsccSessionGroup[];
  sessions: HsccSession[];
  basePath: string;
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

export function HsccPublicProgram({
  config,
  speakers,
  sessionGroups,
  sessions,
  basePath,
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccPublicProgramProps) {
  const { showSearch, showOverview, showSchedule, showSpeakers } = config.sections;
  const hasAnyProgramSection = showSearch || showOverview || showSchedule || showSpeakers;

  if (!hasAnyProgramSection) {
    return null;
  }

  return (
    <div className="hscc-program-pattern-bg">
      {showSearch && (speakers.length > 0 || editMode) ? (
        <HsccGlobalSearch
          speakers={speakers}
          sessions={sessions}
          sessionGroups={sessionGroups}
          basePath={basePath}
          editMode={editMode}
        />
      ) : null}

      {showOverview ? <HsccOverviewTables sessions={sessions} /> : null}

      {showSchedule ? (
        <HsccScheduleTabs
          sessions={sessions}
          sessionGroups={sessionGroups}
          speakers={speakers}
          conferenceStartDate={config.hero.startDate}
          conferenceEndDate={config.hero.endDate}
          basePath={basePath}
          editMode={editMode}
          activeElement={activeElement}
          onSelectElement={onSelectElement}
        />
      ) : null}

      {showSpeakers ? (
        <HsccSpeakersGrid
          speakers={speakers}
          sessions={sessions}
          sessionGroups={sessionGroups}
          basePath={basePath}
          editMode={editMode}
          activeElement={activeElement}
          onSelectElement={onSelectElement}
        />
      ) : null}
    </div>
  );
}
