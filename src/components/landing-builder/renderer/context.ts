import type {
  LandingConfig,
  LandingSurveySummary,
  TicketSelectionIntent,
} from "@/lib/landing";
import type { Survey, SurveyQuestion } from "@/lib/surveys";

export interface PreloadedSurveyBundle {
  survey: Survey;
  questions: SurveyQuestion[];
}

export interface LandingRenderContext {
  eventId: string;
  eventSlug: string;
  eventName: string;
  config: LandingConfig;
  editorMode?: boolean;
  interactivePreview?: boolean;
  primarySurveyId?: string | null;
  surveys?: LandingSurveySummary[];
  preloadedSurveys?: Record<string, PreloadedSurveyBundle>;
  activeSurveyId?: string | null;
  ticketIntent?: TicketSelectionIntent | null;
  onSelectTicket?: (intent: TicketSelectionIntent) => void;
  onClearTicketIntent?: () => void;
  onQuickCreateForm?: () => Promise<void> | void;
  onLinkSurvey?: (surveyId: string) => void;
}
