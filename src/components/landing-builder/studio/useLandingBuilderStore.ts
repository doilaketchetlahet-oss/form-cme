"use client";

import { create } from "zustand";
import {
  applyPresetToConfig,
  createDefaultSection,
  createSectionId,
  MAX_LANDING_SECTIONS,
  slugifyAnchor,
  type LandingAdminPayload,
  type LandingConfig,
  type LandingEventMeta,
  type LandingNavbarConfig,
  type LandingPresetId,
  type LandingSection,
  type LandingSectionType,
  type LandingSeedInput,
  type LandingSeoConfig,
  type LandingSurveySummary,
  type LandingTheme,
  type LandingThemeColors,
} from "@/lib/landing";

export type StudioLeftTab = "layers" | "theme" | "settings";
export type StudioViewport = "desktop" | "tablet" | "mobile";
export type StudioSaveState = "idle" | "dirty" | "saving" | "saved" | "error";

const MAX_HISTORY_STEPS = 50;
const HISTORY_COALESCE_MS = 700;

function cloneConfig<T>(value: T): T {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function buildSeedFromMeta(meta: LandingEventMeta | null, presetId?: LandingPresetId): Partial<LandingSeedInput> {
  if (!meta) return presetId ? { presetId } : {};
  return {
    name: meta.name,
    description: meta.description,
    eventDate: meta.event_date,
    eventEndDate: meta.event_end_date,
    venueName: meta.venue_name,
    primarySurveyId: meta.primary_survey_id,
    presetId,
  };
}

function makeUniqueAnchor(baseAnchor: string, sections: LandingSection[]): string {
  const base = slugifyAnchor(baseAnchor || "section");
  const used = new Set(sections.map((s) => s.anchor));
  if (!used.has(base)) return base;
  let counter = 2;
  while (used.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

export interface LandingBuilderState {
  // Core server-backed entities
  eventId: string | null;
  meta: LandingEventMeta | null;
  surveys: LandingSurveySummary[];
  draft: LandingConfig | null;
  publishedConfig: LandingConfig | null;
  previewToken: string | null;
  previewUrl: string;
  publicUrl: string;
  hasUnpublishedChanges: boolean;

  // Workspace UI state
  selectedSectionId: string | null;
  scrollRequest: { sectionId: string; nonce: number } | null;
  leftTab: StudioLeftTab;
  viewport: StudioViewport;
  interactivePreview: boolean;
  catalogInsertAfterId: string | null;
  isCatalogOpen: boolean;

  // 50-step Undo / Redo history
  past: LandingConfig[];
  future: LandingConfig[];
  _lastHistoryKey: string | null;
  _lastHistoryAt: number;

  // Persistence & revision tracking
  saveState: StudioSaveState;
  saveError: string | null;
  isPublishing: boolean;
  lastSavedAt: string | null;
  revision: number;
  savedRevision: number;

  // Actions
  reset: () => void;
  hydrate: (payload: LandingAdminPayload) => void;
  applyServerAck: (
    payload: LandingAdminPayload,
    ackedRevision: number,
    options?: { replaceDraft?: boolean },
  ) => void;
  setMeta: (patch: Partial<LandingEventMeta>) => void;
  setSurveys: (surveys: LandingSurveySummary[]) => void;

  setSelectedSection: (sectionId: string | null, options?: { scroll?: boolean }) => void;
  setLeftTab: (tab: StudioLeftTab) => void;
  setViewport: (viewport: StudioViewport) => void;
  setInteractivePreview: (enabled: boolean) => void;
  openCatalog: (insertAfterId?: string | null) => void;
  closeCatalog: () => void;

  setSaveState: (state: StudioSaveState, error?: string | null) => void;
  setIsPublishing: (publishing: boolean) => void;

  // Draft config mutations (all tracked in Undo/Redo stack)
  addSection: (type: LandingSectionType, insertAfterId?: string | null) => LandingSection | null;
  updateSection: (
    sectionId: string,
    updater: (prev: LandingSection) => LandingSection,
  ) => void;
  reorderSections: (activeId: string, overId: string) => void;
  moveSection: (sectionId: string, direction: "up" | "down") => void;
  duplicateSection: (sectionId: string) => LandingSection | null;
  deleteSection: (sectionId: string) => void;
  toggleSectionVisibility: (sectionId: string) => void;

  updateTheme: (patch: Partial<LandingTheme>) => void;
  updateThemeColors: (patch: Partial<LandingThemeColors>) => void;
  updateNavbar: (patch: Partial<LandingNavbarConfig>) => void;
  updateSeo: (patch: Partial<LandingSeoConfig>) => void;
  setCustomCss: (css: string) => void;
  applyPreset: (presetId: LandingPresetId, mode: "theme_only" | "full_layout") => void;
  linkSurveyToRegistration: (surveyId: string | null) => void;

  undo: () => void;
  redo: () => void;
}

const INITIAL_STATE = {
  eventId: null as string | null,
  meta: null as LandingEventMeta | null,
  surveys: [] as LandingSurveySummary[],
  draft: null as LandingConfig | null,
  publishedConfig: null as LandingConfig | null,
  previewToken: null as string | null,
  previewUrl: "",
  publicUrl: "",
  hasUnpublishedChanges: false,

  selectedSectionId: null as string | null,
  scrollRequest: null as { sectionId: string; nonce: number } | null,
  leftTab: "layers" as StudioLeftTab,
  viewport: "desktop" as StudioViewport,
  interactivePreview: false,
  catalogInsertAfterId: null as string | null,
  isCatalogOpen: false,

  past: [] as LandingConfig[],
  future: [] as LandingConfig[],
  _lastHistoryKey: null as string | null,
  _lastHistoryAt: 0,

  saveState: "idle" as StudioSaveState,
  saveError: null as string | null,
  isPublishing: false,
  lastSavedAt: null as string | null,
  revision: 0,
  savedRevision: 0,
};

function computeNextHistory(
  state: LandingBuilderState,
  currentDraft: LandingConfig,
  coalesceKey: string | null,
): { past: LandingConfig[]; _lastHistoryKey: string | null; _lastHistoryAt: number } {
  const now = Date.now();
  const shouldCoalesce =
    coalesceKey !== null &&
    state._lastHistoryKey === coalesceKey &&
    now - state._lastHistoryAt <= HISTORY_COALESCE_MS &&
    state.past.length > 0;

  if (shouldCoalesce) {
    return {
      past: state.past,
      _lastHistoryKey: coalesceKey,
      _lastHistoryAt: now,
    };
  }

  const nextPast = [...state.past, cloneConfig(currentDraft)];
  if (nextPast.length > MAX_HISTORY_STEPS) {
    nextPast.splice(0, nextPast.length - MAX_HISTORY_STEPS);
  }
  return {
    past: nextPast,
    _lastHistoryKey: coalesceKey,
    _lastHistoryAt: now,
  };
}

export const useLandingBuilderStore = create<LandingBuilderState>((set, get) => ({
  ...INITIAL_STATE,

  reset: () => set({ ...INITIAL_STATE }),

  hydrate: (payload) =>
    set({
      eventId: payload.event.id,
      meta: payload.event,
      surveys: payload.surveys ?? [],
      draft: cloneConfig(payload.draftConfig),
      publishedConfig: payload.publishedConfig ? cloneConfig(payload.publishedConfig) : null,
      previewToken: payload.previewToken ?? null,
      previewUrl: payload.previewUrl ?? "",
      publicUrl: payload.publicUrl ?? "",
      hasUnpublishedChanges: Boolean(payload.hasUnpublishedChanges),
      selectedSectionId: null,
      scrollRequest: null,
      isCatalogOpen: false,
      catalogInsertAfterId: null,
      interactivePreview: false,
      past: [],
      future: [],
      _lastHistoryKey: null,
      _lastHistoryAt: 0,
      saveState: "idle",
      saveError: null,
      isPublishing: false,
      lastSavedAt: payload.event.landing_updated_at ?? null,
      revision: 0,
      savedRevision: 0,
    }),

  applyServerAck: (payload, ackedRevision, options) =>
    set((state) => {
      const replaceDraft = Boolean(options?.replaceDraft);
      const isUpToDate = replaceDraft || state.revision === ackedRevision;
      const nextDraft = replaceDraft ? cloneConfig(payload.draftConfig) : state.draft;
      const validSelection =
        state.selectedSectionId && nextDraft?.sections.some((s) => s.id === state.selectedSectionId)
          ? state.selectedSectionId
          : null;

      return {
        meta: payload.event,
        surveys: payload.surveys ?? state.surveys,
        publishedConfig: payload.publishedConfig ? cloneConfig(payload.publishedConfig) : null,
        previewToken: payload.previewToken ?? state.previewToken,
        previewUrl: payload.previewUrl ?? state.previewUrl,
        publicUrl: payload.publicUrl ?? state.publicUrl,
        lastSavedAt: payload.event.landing_updated_at ?? new Date().toISOString(),
        draft: nextDraft,
        selectedSectionId: replaceDraft ? validSelection : state.selectedSectionId,
        past: replaceDraft ? [] : state.past,
        future: replaceDraft ? [] : state.future,
        _lastHistoryKey: replaceDraft ? null : state._lastHistoryKey,
        _lastHistoryAt: replaceDraft ? 0 : state._lastHistoryAt,
        revision: replaceDraft ? 0 : state.revision,
        savedRevision: replaceDraft ? 0 : ackedRevision,
        saveState: isUpToDate ? "saved" : "dirty",
        saveError: null,
        hasUnpublishedChanges: isUpToDate ? Boolean(payload.hasUnpublishedChanges) : true,
      };
    }),

  setMeta: (patch) =>
    set((state) => ({
      meta: state.meta ? { ...state.meta, ...patch } : null,
    })),

  setSurveys: (surveys) => set({ surveys }),

  setSelectedSection: (sectionId, options) =>
    set((state) => ({
      selectedSectionId: sectionId,
      scrollRequest:
        sectionId && options?.scroll
          ? { sectionId, nonce: (state.scrollRequest?.nonce ?? 0) + 1 }
          : state.scrollRequest,
    })),

  setLeftTab: (leftTab) => set({ leftTab }),
  setViewport: (viewport) => set({ viewport }),
  setInteractivePreview: (interactivePreview) =>
    set((state) => ({
      interactivePreview,
      selectedSectionId: interactivePreview ? null : state.selectedSectionId,
    })),

  openCatalog: (insertAfterId = null) =>
    set({
      isCatalogOpen: true,
      catalogInsertAfterId: insertAfterId ?? null,
    }),

  closeCatalog: () =>
    set({
      isCatalogOpen: false,
      catalogInsertAfterId: null,
    }),

  setSaveState: (saveState, error = null) =>
    set({
      saveState,
      saveError: error ?? null,
    }),

  setIsPublishing: (isPublishing) => set({ isPublishing }),

  addSection: (type, insertAfterId) => {
    const state = get();
    if (!state.draft) return null;
    if (state.draft.sections.length >= MAX_LANDING_SECTIONS) return null;

    const targetAfterId = insertAfterId !== undefined ? insertAfterId : state.catalogInsertAfterId;
    const seed = buildSeedFromMeta(state.meta, state.draft.presetId);
    const created = createDefaultSection(type, seed);
    const section: LandingSection = {
      ...created,
      anchor: makeUniqueAnchor(created.anchor, state.draft.sections),
    };

    const nextSections = [...state.draft.sections];
    if (targetAfterId) {
      const idx = nextSections.findIndex((s) => s.id === targetAfterId);
      if (idx >= 0) {
        nextSections.splice(idx + 1, 0, section);
      } else {
        nextSections.push(section);
      }
    } else {
      nextSections.push(section);
    }

    const nextDraft: LandingConfig = {
      ...state.draft,
      sections: nextSections,
    };

    const history = computeNextHistory(state, state.draft, null);
    set({
      ...history,
      future: [],
      draft: nextDraft,
      selectedSectionId: section.id,
      scrollRequest: { sectionId: section.id, nonce: (state.scrollRequest?.nonce ?? 0) + 1 },
      isCatalogOpen: false,
      catalogInsertAfterId: null,
      revision: state.revision + 1,
      saveState: "dirty",
      saveError: null,
      hasUnpublishedChanges: true,
    });
    return section;
  },

  updateSection: (sectionId, updater) =>
    set((state) => {
      if (!state.draft) return state;
      const idx = state.draft.sections.findIndex((s) => s.id === sectionId);
      if (idx < 0) return state;

      const prevSection = state.draft.sections[idx];
      const nextSection = updater(prevSection);
      if (nextSection === prevSection) return state;

      const nextSections = [...state.draft.sections];
      nextSections[idx] = nextSection;

      const history = computeNextHistory(state, state.draft, `section:${sectionId}`);
      return {
        ...history,
        future: [],
        draft: { ...state.draft, sections: nextSections },
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  reorderSections: (activeId, overId) =>
    set((state) => {
      if (!state.draft || activeId === overId) return state;
      const oldIndex = state.draft.sections.findIndex((s) => s.id === activeId);
      const newIndex = state.draft.sections.findIndex((s) => s.id === overId);
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return state;

      const nextSections = [...state.draft.sections];
      const [moved] = nextSections.splice(oldIndex, 1);
      nextSections.splice(newIndex, 0, moved);

      const history = computeNextHistory(state, state.draft, null);
      return {
        ...history,
        future: [],
        draft: { ...state.draft, sections: nextSections },
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  moveSection: (sectionId, direction) =>
    set((state) => {
      if (!state.draft) return state;
      const idx = state.draft.sections.findIndex((s) => s.id === sectionId);
      if (idx < 0) return state;
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= state.draft.sections.length) return state;

      const nextSections = [...state.draft.sections];
      const [moved] = nextSections.splice(idx, 1);
      nextSections.splice(targetIdx, 0, moved);

      const history = computeNextHistory(state, state.draft, null);
      return {
        ...history,
        future: [],
        draft: { ...state.draft, sections: nextSections },
        scrollRequest: { sectionId, nonce: (state.scrollRequest?.nonce ?? 0) + 1 },
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  duplicateSection: (sectionId) => {
    const state = get();
    if (!state.draft) return null;
    if (state.draft.sections.length >= MAX_LANDING_SECTIONS) return null;
    const idx = state.draft.sections.findIndex((s) => s.id === sectionId);
    if (idx < 0) return null;

    const source = state.draft.sections[idx];
    const cloned = cloneConfig(source);
    const copy: LandingSection = {
      ...cloned,
      id: createSectionId(source.type),
      anchor: makeUniqueAnchor(source.anchor, state.draft.sections),
      locked: false,
    };

    const nextSections = [...state.draft.sections];
    nextSections.splice(idx + 1, 0, copy);

    const history = computeNextHistory(state, state.draft, null);
    set({
      ...history,
      future: [],
      draft: { ...state.draft, sections: nextSections },
      selectedSectionId: copy.id,
      scrollRequest: { sectionId: copy.id, nonce: (state.scrollRequest?.nonce ?? 0) + 1 },
      revision: state.revision + 1,
      saveState: "dirty",
      saveError: null,
      hasUnpublishedChanges: true,
    });
    return copy;
  },

  deleteSection: (sectionId) =>
    set((state) => {
      if (!state.draft) return state;
      const idx = state.draft.sections.findIndex((s) => s.id === sectionId);
      if (idx < 0) return state;

      const nextSections = state.draft.sections.filter((s) => s.id !== sectionId);
      const nextSelected =
        state.selectedSectionId === sectionId ? null : state.selectedSectionId;

      const history = computeNextHistory(state, state.draft, null);
      return {
        ...history,
        future: [],
        draft: { ...state.draft, sections: nextSections },
        selectedSectionId: nextSelected,
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  toggleSectionVisibility: (sectionId) =>
    set((state) => {
      if (!state.draft) return state;
      const idx = state.draft.sections.findIndex((s) => s.id === sectionId);
      if (idx < 0) return state;

      const nextSections = [...state.draft.sections];
      nextSections[idx] = {
        ...nextSections[idx],
        visible: !nextSections[idx].visible,
      };

      const history = computeNextHistory(state, state.draft, null);
      return {
        ...history,
        future: [],
        draft: { ...state.draft, sections: nextSections },
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  updateTheme: (patch) =>
    set((state) => {
      if (!state.draft) return state;
      const nextTheme: LandingTheme = {
        ...state.draft.theme,
        ...patch,
        colors: patch.colors
          ? { ...state.draft.theme.colors, ...patch.colors }
          : state.draft.theme.colors,
      };
      const history = computeNextHistory(state, state.draft, "theme");
      return {
        ...history,
        future: [],
        draft: { ...state.draft, theme: nextTheme },
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  updateThemeColors: (patch) =>
    set((state) => {
      if (!state.draft) return state;
      const nextTheme: LandingTheme = {
        ...state.draft.theme,
        colors: { ...state.draft.theme.colors, ...patch },
      };
      const history = computeNextHistory(state, state.draft, "theme-colors");
      return {
        ...history,
        future: [],
        draft: { ...state.draft, theme: nextTheme },
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  updateNavbar: (patch) =>
    set((state) => {
      if (!state.draft) return state;
      const history = computeNextHistory(state, state.draft, "navbar");
      return {
        ...history,
        future: [],
        draft: { ...state.draft, navbar: { ...state.draft.navbar, ...patch } },
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  updateSeo: (patch) =>
    set((state) => {
      if (!state.draft) return state;
      const history = computeNextHistory(state, state.draft, "seo");
      return {
        ...history,
        future: [],
        draft: { ...state.draft, seo: { ...state.draft.seo, ...patch } },
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  setCustomCss: (css) =>
    set((state) => {
      if (!state.draft) return state;
      const history = computeNextHistory(state, state.draft, "customCss");
      return {
        ...history,
        future: [],
        draft: { ...state.draft, customCss: css },
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  applyPreset: (presetId, mode) =>
    set((state) => {
      if (!state.draft) return state;
      const seed = buildSeedFromMeta(state.meta, presetId);
      const nextDraft = applyPresetToConfig(state.draft, presetId, mode, seed);
      const keepSelection =
        state.selectedSectionId && nextDraft.sections.some((s) => s.id === state.selectedSectionId)
          ? state.selectedSectionId
          : null;

      const history = computeNextHistory(state, state.draft, null);
      return {
        ...history,
        future: [],
        draft: nextDraft,
        selectedSectionId: keepSelection,
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  linkSurveyToRegistration: (surveyId) =>
    set((state) => {
      if (!state.draft) return state;
      const prevPrimary = state.meta?.primary_survey_id ?? null;
      let changed = false;
      const nextSections = state.draft.sections.map((section) => {
        if (section.type !== "registration") return section;
        if (section.data.surveyId === null || section.data.surveyId === prevPrimary) {
          changed = true;
          return {
            ...section,
            data: { ...section.data, surveyId },
          };
        }
        return section;
      });

      const nextMeta = state.meta ? { ...state.meta, primary_survey_id: surveyId } : null;
      if (!changed) {
        return { meta: nextMeta };
      }

      const history = computeNextHistory(state, state.draft, null);
      return {
        ...history,
        future: [],
        meta: nextMeta,
        draft: { ...state.draft, sections: nextSections },
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  undo: () =>
    set((state) => {
      if (!state.draft || state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const nextPast = state.past.slice(0, -1);
      const nextFuture = [cloneConfig(state.draft), ...state.future].slice(0, MAX_HISTORY_STEPS);
      const validSelection =
        state.selectedSectionId && previous.sections.some((s) => s.id === state.selectedSectionId)
          ? state.selectedSectionId
          : null;

      return {
        draft: cloneConfig(previous),
        past: nextPast,
        future: nextFuture,
        _lastHistoryKey: null,
        _lastHistoryAt: 0,
        selectedSectionId: validSelection,
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),

  redo: () =>
    set((state) => {
      if (!state.draft || state.future.length === 0) return state;
      const [next, ...restFuture] = state.future;
      const nextPast = [...state.past, cloneConfig(state.draft)].slice(-MAX_HISTORY_STEPS);
      const validSelection =
        state.selectedSectionId && next.sections.some((s) => s.id === state.selectedSectionId)
          ? state.selectedSectionId
          : null;

      return {
        draft: cloneConfig(next),
        past: nextPast,
        future: restFuture,
        _lastHistoryKey: null,
        _lastHistoryAt: 0,
        selectedSectionId: validSelection,
        revision: state.revision + 1,
        saveState: "dirty",
        saveError: null,
        hasUnpublishedChanges: true,
      };
    }),
}));
