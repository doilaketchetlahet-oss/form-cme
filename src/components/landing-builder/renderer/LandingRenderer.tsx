"use client";

import { useCallback, useMemo, useState } from "react";
import type {
  LandingConfig,
  LandingSurveySummary,
  RegistrationSection,
  TicketSelectionIntent,
} from "@/lib/landing";
import type { LandingRenderContext, PreloadedSurveyBundle } from "./context";
import { LandingThemeRoot } from "./LandingThemeRoot";
import { LandingNavbar } from "./LandingNavbar";
import { SectionFrame } from "./SectionFrame";
import { BlockRenderer } from "./BlockRenderer";
import styles from "./landing.module.css";

export interface LandingRendererProps {
  eventId: string;
  eventSlug: string;
  eventName: string;
  config: LandingConfig;
  primarySurveyId?: string | null;
  surveys?: LandingSurveySummary[];
  preloadedSurveys?: Record<string, PreloadedSurveyBundle>;
  editorMode?: boolean;
  interactivePreview?: boolean;
  selectedSectionId?: string | null;
  onSelectSection?: (sectionId: string) => void;
  onMoveSection?: (sectionId: string, direction: "up" | "down") => void;
  onDuplicateSection?: (sectionId: string) => void;
  onToggleSectionVisibility?: (sectionId: string) => void;
  onDeleteSection?: (sectionId: string) => void;
  onInsertAfter?: (sectionId: string) => void;
  onQuickCreateForm?: () => Promise<void> | void;
  onLinkSurvey?: (surveyId: string) => void;
}

export function LandingRenderer({
  eventId,
  eventSlug,
  eventName,
  config,
  primarySurveyId = null,
  surveys,
  preloadedSurveys,
  editorMode = false,
  interactivePreview = false,
  selectedSectionId = null,
  onSelectSection,
  onMoveSection,
  onDuplicateSection,
  onToggleSectionVisibility,
  onDeleteSection,
  onInsertAfter,
  onQuickCreateForm,
  onLinkSurvey,
}: LandingRendererProps) {
  const [ticketIntent, setTicketIntent] = useState<TicketSelectionIntent | null>(null);
  const [activeSurveyOverride, setActiveSurveyOverride] = useState<string | null>(null);

  const registrationAnchor = useMemo(() => {
    const reg = config.sections.find(
      (section): section is RegistrationSection =>
        section.type === "registration" && section.visible,
    );
    return reg?.anchor ?? "dang-ky";
  }, [config.sections]);

  const handleSelectTicket = useCallback(
    (intent: TicketSelectionIntent) => {
      setTicketIntent(intent);
      if (intent.targetSurveyId) {
        setActiveSurveyOverride(intent.targetSurveyId);
      }
      if (editorMode && !interactivePreview) return;
      const target = document.getElementById(registrationAnchor);
      if (target) {
        const prefersReduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({
          behavior: prefersReduced ? "auto" : "smooth",
          block: "start",
        });
      }
    },
    [editorMode, interactivePreview, registrationAnchor],
  );

  const handleClearTicketIntent = useCallback(() => {
    setTicketIntent(null);
    setActiveSurveyOverride(null);
  }, []);

  const ctx = useMemo<LandingRenderContext>(
    () => ({
      eventId,
      eventSlug,
      eventName,
      config,
      editorMode,
      interactivePreview,
      primarySurveyId,
      surveys,
      preloadedSurveys,
      activeSurveyId: activeSurveyOverride,
      ticketIntent,
      onSelectTicket: handleSelectTicket,
      onClearTicketIntent: handleClearTicketIntent,
      onQuickCreateForm,
      onLinkSurvey,
    }),
    [
      eventId,
      eventSlug,
      eventName,
      config,
      editorMode,
      interactivePreview,
      primarySurveyId,
      surveys,
      preloadedSurveys,
      activeSurveyOverride,
      ticketIntent,
      handleSelectTicket,
      handleClearTicketIntent,
      onQuickCreateForm,
      onLinkSurvey,
    ],
  );

  const totalSections = config.sections.length;

  return (
    <LandingThemeRoot config={config}>
      {!editorMode ? (
        <a href="#lp-main-content" className={styles.skipLink}>
          Chuyển đến nội dung chính
        </a>
      ) : null}

      <LandingNavbar ctx={ctx} />

      <main id={editorMode ? undefined : "lp-main-content"}>
        {config.sections.map((section, index) => (
          <SectionFrame
            key={section.id}
            section={section}
            theme={config.theme}
            editorMode={editorMode}
            interactivePreview={interactivePreview}
            editor={
              editorMode
                ? {
                    index,
                    total: totalSections,
                    selected: selectedSectionId === section.id,
                    onSelect: onSelectSection,
                    onMove: onMoveSection,
                    onDuplicate: onDuplicateSection,
                    onToggleVisibility: onToggleSectionVisibility,
                    onDelete: onDeleteSection,
                    onInsertAfter,
                  }
                : undefined
            }
          >
            <BlockRenderer section={section} ctx={ctx} />
          </SectionFrame>
        ))}
      </main>
    </LandingThemeRoot>
  );
}
