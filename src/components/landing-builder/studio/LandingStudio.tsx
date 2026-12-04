"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Layers,
  Loader2,
  Palette,
  RefreshCw,
  Settings,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  getBlockCatalogItem,
  type LandingAdminPayload,
  type LandingPatchPayload,
  type LandingSection,
  type LandingSectionType,
  type LandingSurveySummary,
} from "@/lib/landing";
import { supabase } from "@/lib/supabase";
import { useAdminAccess } from "@/components/auth/AdminAccessProvider";
import { InspectorPanel } from "../inspector/InspectorPanel";
import { BlockCatalogModal } from "./BlockCatalogModal";
import { LayersPanel } from "./LayersPanel";
import { SettingsPanel, type DomainVerifyResult } from "./SettingsPanel";
import { StudioCanvas } from "./StudioCanvas";
import { StudioTopBar } from "./StudioTopBar";
import { ThemePanel } from "./ThemePanel";
import {
  useLandingBuilderStore,
  type StudioLeftTab,
} from "./useLandingBuilderStore";

const AUTOSAVE_DEBOUNCE_MS = 1200;

export interface LandingStudioProps {
  eventId: string;
}

async function getBearerToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  }
  return token;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

export function LandingStudio({ eventId }: LandingStudioProps) {
  const { canManageForms } = useAdminAccess();
  const readOnly = !canManageForms;

  const meta = useLandingBuilderStore((s) => s.meta);
  const draft = useLandingBuilderStore((s) => s.draft);
  const surveys = useLandingBuilderStore((s) => s.surveys);
  const publicUrl = useLandingBuilderStore((s) => s.publicUrl);
  const selectedSectionId = useLandingBuilderStore((s) => s.selectedSectionId);
  const scrollRequest = useLandingBuilderStore((s) => s.scrollRequest);
  const leftTab = useLandingBuilderStore((s) => s.leftTab);
  const viewport = useLandingBuilderStore((s) => s.viewport);
  const interactivePreview = useLandingBuilderStore((s) => s.interactivePreview);
  const isCatalogOpen = useLandingBuilderStore((s) => s.isCatalogOpen);
  const catalogInsertAfterId = useLandingBuilderStore((s) => s.catalogInsertAfterId);
  const saveState = useLandingBuilderStore((s) => s.saveState);
  const revision = useLandingBuilderStore((s) => s.revision);
  const savedRevision = useLandingBuilderStore((s) => s.savedRevision);

  const hydrate = useLandingBuilderStore((s) => s.hydrate);
  const reset = useLandingBuilderStore((s) => s.reset);
  const applyServerAck = useLandingBuilderStore((s) => s.applyServerAck);
  const setSelectedSection = useLandingBuilderStore((s) => s.setSelectedSection);
  const setLeftTab = useLandingBuilderStore((s) => s.setLeftTab);
  const openCatalog = useLandingBuilderStore((s) => s.openCatalog);
  const closeCatalog = useLandingBuilderStore((s) => s.closeCatalog);
  const setSaveState = useLandingBuilderStore((s) => s.setSaveState);
  const setIsPublishing = useLandingBuilderStore((s) => s.setIsPublishing);
  const setSurveys = useLandingBuilderStore((s) => s.setSurveys);
  const setMeta = useLandingBuilderStore((s) => s.setMeta);

  const addSection = useLandingBuilderStore((s) => s.addSection);
  const updateSection = useLandingBuilderStore((s) => s.updateSection);
  const reorderSections = useLandingBuilderStore((s) => s.reorderSections);
  const moveSection = useLandingBuilderStore((s) => s.moveSection);
  const duplicateSection = useLandingBuilderStore((s) => s.duplicateSection);
  const deleteSection = useLandingBuilderStore((s) => s.deleteSection);
  const toggleSectionVisibility = useLandingBuilderStore((s) => s.toggleSectionVisibility);
  const updateTheme = useLandingBuilderStore((s) => s.updateTheme);
  const updateThemeColors = useLandingBuilderStore((s) => s.updateThemeColors);
  const updateNavbar = useLandingBuilderStore((s) => s.updateNavbar);
  const updateSeo = useLandingBuilderStore((s) => s.updateSeo);
  const setCustomCss = useLandingBuilderStore((s) => s.setCustomCss);
  const applyPreset = useLandingBuilderStore((s) => s.applyPreset);
  const linkSurveyToRegistration = useLandingBuilderStore((s) => s.linkSurveyToRegistration);
  const undo = useLandingBuilderStore((s) => s.undo);
  const redo = useLandingBuilderStore((s) => s.redo);

  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string>("");
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);

  const expectedUpdatedAtRef = useRef<string | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightPromiseRef = useRef<Promise<boolean> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  // ── 1. Authenticated Event Landing Loader ───────────────────────────────────
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const load = async () => {
      reset();
      expectedUpdatedAtRef.current = null;
      setLoadState("loading");
      setLoadError("");
      setMigrationRequired(false);

      try {
        const token = await getBearerToken();
        const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}/landing`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          cache: "no-store",
        });

        const json = (await res.json().catch(() => null)) as
          | (LandingAdminPayload & { error?: string; migrationRequired?: boolean })
          | { ok: false; error?: string; migrationRequired?: boolean }
          | null;

        if (!active) return;

        if (!res.ok || !json || !json.ok) {
          setMigrationRequired(Boolean(json?.migrationRequired));
          setLoadError(json?.error || `Không tải được cấu hình Landing Page (HTTP ${res.status}).`);
          setLoadState("error");
          return;
        }

        expectedUpdatedAtRef.current = json.event.landing_updated_at ?? null;
        hydrate(json);
        setLoadState("ready");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setLoadError(err instanceof Error ? err.message : "Lỗi kết nối khi tải Landing Page.");
        setLoadState("error");
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [eventId, reloadNonce, hydrate, reset]);

  // ── 2. Serialized Draft Save & Patch Queue ──────────────────────────────────
  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const executeSerializedPatch = useCallback(
    async (
      payloadBuilder: () => {
        body: LandingPatchPayload;
        targetRevision: number;
      } | null,
      options?: {
        replaceDraft?: boolean;
        markSaving?: boolean;
        onSuccessToast?: string;
        showErrorToast?: boolean;
      },
    ): Promise<boolean> => {
      if (readOnly) return false;
      clearDebounce();

      // Wait for any in-flight save so expected_updated_at never races
      if (inFlightPromiseRef.current) {
        await inFlightPromiseRef.current.catch(() => false);
      }

      const task = (async (): Promise<boolean> => {
        const built = payloadBuilder();
        if (!built) return false;

        if (options?.markSaving !== false) {
          setSaveState("saving", null);
        }

        try {
          const token = await getBearerToken();
          const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}/landing`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              ...built.body,
              expected_updated_at: expectedUpdatedAtRef.current,
            }),
          });

          const json = (await res.json().catch(() => null)) as
            | (LandingAdminPayload & { error?: string; code?: string })
            | { ok: false; error?: string; code?: string }
            | null;

          if (!mountedRef.current) return false;

          if (!res.ok || !json || !json.ok) {
            const errMsg = json?.error || `Lưu thất bại (HTTP ${res.status}).`;
            setSaveState("error", errMsg);
            if (options?.showErrorToast !== false) {
              toast.error(errMsg);
            }
            return false;
          }

          expectedUpdatedAtRef.current = json.event.landing_updated_at ?? null;
          applyServerAck(json, built.targetRevision, {
            replaceDraft: options?.replaceDraft,
          });

          if (options?.onSuccessToast) {
            toast.success(options.onSuccessToast);
          }
          return true;
        } catch (err) {
          if (!mountedRef.current) return false;
          const errMsg = err instanceof Error ? err.message : "Lỗi mạng khi lưu bản nháp.";
          setSaveState("error", errMsg);
          if (options?.showErrorToast !== false) {
            toast.error(errMsg);
          }
          return false;
        }
      })();

      inFlightPromiseRef.current = task;
      const ok = await task;
      if (inFlightPromiseRef.current === task) {
        inFlightPromiseRef.current = null;
      }

      return ok;
    },
    [applyServerAck, clearDebounce, eventId, readOnly, setSaveState],
  );

  const flushDraftSave = useCallback(
    async (opts?: { showToast?: boolean }): Promise<boolean> => {
      return executeSerializedPatch(
        () => {
          const state = useLandingBuilderStore.getState();
          if (!state.draft) return null;
          return {
            targetRevision: state.revision,
            body: {
              action: "save_draft",
              config: state.draft,
            },
          };
        },
        {
          onSuccessToast: opts?.showToast ? "Đã lưu bản nháp." : undefined,
          showErrorToast: Boolean(opts?.showToast),
        },
      );
    },
    [executeSerializedPatch],
  );

  // Trigger 1.2s debounced autosave whenever user mutates draft (never on initial hydration)
  useEffect(() => {
    if (readOnly || loadState !== "ready") return;
    if (revision === 0 || revision <= savedRevision) return;

    clearDebounce();
    debounceTimerRef.current = setTimeout(() => {
      void flushDraftSave();
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      clearDebounce();
    };
  }, [revision, savedRevision, readOnly, loadState, clearDebounce, flushDraftSave]);

  // ── 3. Unload Protection while Dirty / Saving / Error ───────────────────────
  useEffect(() => {
    if (readOnly) return;
    const isUnsaved =
      saveState === "dirty" || saveState === "saving" || saveState === "error";
    if (!isUnsaved) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [readOnly, saveState]);

  // ── 4. Explicit Publish / Unpublish / Revert / Settings Patch ──────────────
  const handlePublish = useCallback(async () => {
    if (readOnly) return;
    setIsPublishing(true);
    try {
      await executeSerializedPatch(
        () => {
          const state = useLandingBuilderStore.getState();
          if (!state.draft) return null;
          return {
            targetRevision: state.revision,
            body: {
              action: "publish",
              config: state.draft,
            },
          };
        },
        {
          onSuccessToast: "Đã xuất bản Landing Page thành công!",
          showErrorToast: true,
        },
      );
    } finally {
      setIsPublishing(false);
    }
  }, [executeSerializedPatch, readOnly, setIsPublishing]);

  const handleUnpublish = useCallback(async () => {
    if (readOnly) return;
    setIsPublishing(true);
    try {
      await executeSerializedPatch(
        () => {
          const state = useLandingBuilderStore.getState();
          return {
            targetRevision: state.revision,
            body: {
              action: "unpublish",
              config: state.draft ?? undefined,
            },
          };
        },
        {
          onSuccessToast: "Đã chuyển Landing Page về trạng thái Bản nháp.",
          showErrorToast: true,
        },
      );
    } finally {
      setIsPublishing(false);
    }
  }, [executeSerializedPatch, readOnly, setIsPublishing]);

  const handleRevertToPublished = useCallback(async () => {
    if (readOnly) return;
    setIsPublishing(true);
    try {
      await executeSerializedPatch(
        () => ({
          targetRevision: 0,
          body: {
            action: "revert_to_published",
          },
        }),
        {
          replaceDraft: true,
          onSuccessToast: "Đã khôi phục bản nháp về phiên bản đang live.",
          showErrorToast: true,
        },
      );
    } finally {
      setIsPublishing(false);
    }
  }, [executeSerializedPatch, readOnly, setIsPublishing]);

  const handleSaveSettingsPatch = useCallback(
    async (patch: {
      slug?: string;
      custom_domain?: string | null;
      primary_survey_id?: string | null;
      landing_enabled?: boolean;
    }): Promise<boolean> => {
      if (readOnly) return false;
      // Sync registration blocks locally if primary_survey_id changed
      if (patch.primary_survey_id !== undefined) {
        linkSurveyToRegistration(patch.primary_survey_id);
      }

      return executeSerializedPatch(
        () => {
          const state = useLandingBuilderStore.getState();
          return {
            targetRevision: state.revision,
            body: {
              action: "save_draft",
              config: state.draft ?? undefined,
              ...patch,
            },
          };
        },
        {
          onSuccessToast: "Đã lưu cài đặt trang sự kiện.",
          showErrorToast: true,
        },
      );
    },
    [executeSerializedPatch, linkSurveyToRegistration, readOnly],
  );

  // ── 5. Domain Verification, Asset Upload & Quick-Create Form ───────────────
  const handleVerifyDomain = useCallback(
    async (domain: string): Promise<DomainVerifyResult> => {
      try {
        const token = await getBearerToken();
        const res = await fetch(
          `/api/admin/events/${encodeURIComponent(eventId)}/landing/verify-domain`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ domain }),
          },
        );
        const json = (await res.json().catch(() => null)) as DomainVerifyResult | null;
        if (!res.ok || !json) {
          return {
            ok: false,
            error: json?.error || `Kiểm tra DNS thất bại (HTTP ${res.status}).`,
          };
        }
        return json;
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Lỗi kết nối khi kiểm tra DNS.",
        };
      }
    },
    [eventId],
  );

  const handleUploadAsset = useCallback(
    async (file: File, slot = "section"): Promise<string> => {
      if (readOnly) {
        throw new Error("Tài khoản ở chế độ chỉ xem, không thể tải tệp lên.");
      }
      const token = await getBearerToken();
      const formData = new FormData();
      formData.append("file", file);
      formData.append("slot", slot);

      const res = await fetch(
        `/api/admin/events/${encodeURIComponent(eventId)}/landing/assets`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        },
      );
      const json = (await res.json().catch(() => null)) as
        | { ok: true; url: string }
        | { ok: false; error?: string }
        | null;

      if (!res.ok || !json || !json.ok || !json.url) {
        throw new Error(
          (json && "error" in json && json.error) || `Tải tệp lên thất bại (HTTP ${res.status}).`,
        );
      }
      return json.url;
    },
    [eventId, readOnly],
  );

  const handleQuickCreateForm = useCallback(
    async (options?: {
      enablePayment?: boolean;
      paymentAmount?: number;
      includeTicketTierQuestion?: boolean;
    }) => {
      if (readOnly) return;
      try {
        const token = await getBearerToken();
        const res = await fetch(
          `/api/admin/events/${encodeURIComponent(eventId)}/create-form`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              enablePayment: Boolean(options?.enablePayment),
              paymentAmount: options?.paymentAmount,
              includeTicketTierQuestion: Boolean(options?.includeTicketTierQuestion),
            }),
          },
        );
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          surveyId?: string;
          title?: string;
          paymentEnabled?: boolean;
          tierQuestionId?: string | null;
          formIds?: string[];
          error?: string;
        } | null;

        if (!res.ok || !json?.ok || !json.surveyId) {
          toast.error(json?.error || "Không tạo được Form Đăng ký.");
          return;
        }

        const currentEventName = useLandingBuilderStore.getState().meta?.name ?? "";
        const newSummary: LandingSurveySummary = {
          id: json.surveyId,
          title: json.title || `Đăng ký tham dự — ${currentEventName}`,
          formType: "registration",
          isClosed: false,
          closeAt: null,
          paymentEnabled: Boolean(json.paymentEnabled),
          paymentAmount: json.paymentEnabled ? (options?.paymentAmount ?? 500_000) : null,
          paymentItemName: null,
          pricingMode: options?.includeTicketTierQuestion ? "by_choice" : "fixed",
          tierQuestionId: json.tierQuestionId ?? null,
        };

        const existingSurveys = useLandingBuilderStore.getState().surveys;
        setSurveys([newSummary, ...existingSurveys.filter((s) => s.id !== newSummary.id)]);
        setMeta({
          primary_survey_id: json.surveyId,
          ...(json.formIds ? { form_ids: json.formIds } : {}),
        });
        linkSurveyToRegistration(json.surveyId);
        toast.success("Đã tạo Form Đăng ký và tự động gắn vào Landing Page!");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Lỗi khi tạo Form Đăng ký.");
      }
    },
    [eventId, linkSurveyToRegistration, readOnly, setMeta, setSurveys],
  );

  const handleLinkSurveyFromCanvas = useCallback(
    (surveyId: string) => {
      if (readOnly) return;
      void handleSaveSettingsPatch({ primary_survey_id: surveyId || null });
    },
    [handleSaveSettingsPatch, readOnly],
  );

  // ── 6. Global Keyboard Shortcuts (Ctrl+Z / Ctrl+Shift+Z / Ctrl+S / Esc) ────
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && key === "s") {
        event.preventDefault();
        if (!readOnly) {
          void flushDraftSave({ showToast: true });
        }
        return;
      }

      if (key === "escape") {
        if (isCatalogOpen) {
          closeCatalog();
        } else if (leftDrawerOpen || rightDrawerOpen) {
          setLeftDrawerOpen(false);
          setRightDrawerOpen(false);
        } else if (!isEditableElement(event.target)) {
          setSelectedSection(null);
        }
        return;
      }

      if (readOnly || isEditableElement(event.target)) return;

      if (mod && key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((mod && key === "z" && event.shiftKey) || (mod && key === "y")) {
        event.preventDefault();
        redo();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    closeCatalog,
    flushDraftSave,
    isCatalogOpen,
    leftDrawerOpen,
    readOnly,
    redo,
    rightDrawerOpen,
    setSelectedSection,
    undo,
  ]);

  // ── Derived Selection & Catalog Helpers ─────────────────────────────────────
  const selectedSection: LandingSection | null = useMemo(() => {
    if (!draft || !selectedSectionId) return null;
    return draft.sections.find((s) => s.id === selectedSectionId) ?? null;
  }, [draft, selectedSectionId]);

  const insertAfterLabel = useMemo(() => {
    if (!draft || !catalogInsertAfterId) return null;
    const target = draft.sections.find((s) => s.id === catalogInsertAfterId);
    return target ? getBlockCatalogItem(target.type).label : null;
  }, [draft, catalogInsertAfterId]);

  const handleSelectSectionFromLayers = useCallback(
    (sectionId: string) => {
      setSelectedSection(sectionId, { scroll: true });
      setLeftDrawerOpen(false);
      if (typeof window !== "undefined" && window.innerWidth < 1280) {
        setRightDrawerOpen(true);
      }
    },
    [setSelectedSection],
  );

  const handleSelectSectionFromCanvas = useCallback(
    (sectionId: string | null) => {
      setSelectedSection(sectionId, { scroll: false });
      if (sectionId && typeof window !== "undefined" && window.innerWidth < 1280) {
        setRightDrawerOpen(true);
      }
    },
    [setSelectedSection],
  );

  const handleAddBlock = useCallback(
    (type: LandingSectionType) => {
      if (readOnly) return;
      const created = addSection(type);
      if (!created) {
        toast.error("Đã đạt giới hạn tối đa số khối trên một trang.");
        return;
      }
      setLeftDrawerOpen(false);
      if (typeof window !== "undefined" && window.innerWidth < 1280) {
        setRightDrawerOpen(true);
      }
    },
    [addSection, readOnly],
  );

  // ── Loading & Error States ──────────────────────────────────────────────────
  if (loadState === "loading") {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center bg-slate-50 px-4">
        <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-8 py-8 shadow-sm">
          <Loader2 size={26} className="animate-spin text-sky-600" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            Đang mở trình thiết kế Landing Page...
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Đang đồng bộ bố cục, giao diện và biểu mẫu đăng ký của sự kiện.
          </p>
        </div>
      </div>
    );
  }

  if (loadState === "error" || !meta || !draft) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600">
            <AlertCircle size={22} />
          </div>
          <h1 className="mt-4 text-base font-bold text-slate-900">
            {migrationRequired
              ? "Cần nâng cấp cơ sở dữ liệu Event Landing Page"
              : "Không thể tải trình thiết kế Landing Page"}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            {loadError || "Đã xảy ra lỗi không xác định khi đọc cấu hình sự kiện."}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-on-brand hover:bg-sky-700"
            >
              <RefreshCw size={14} />
              Thử tải lại
            </button>
            <Link
              href="/admin/events"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft size={14} />
              Quay về danh sách sự kiện
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const leftTabs: { id: StudioLeftTab; label: string; icon: React.ReactNode }[] = [
    { id: "layers", label: "Bố cục", icon: <Layers size={14} /> },
    { id: "theme", label: "Giao diện", icon: <Palette size={14} /> },
    { id: "settings", label: "Cài đặt", icon: <Settings size={14} /> },
  ];

  const leftRailContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-2 py-2">
        <div
          className="grid flex-1 grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5"
          role="tablist"
          aria-label="Công cụ thiết kế"
        >
          {leftTabs.map((tab) => {
            const active = leftTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setLeftTab(tab.id)}
                className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? "bg-white text-sky-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setLeftDrawerOpen(false)}
          aria-label="Đóng bảng bên trái"
          className="ml-1.5 flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
        >
          <X size={15} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {leftTab === "layers" && (
          <LayersPanel
            sections={draft.sections}
            selectedSectionId={selectedSectionId}
            readOnly={readOnly}
            onSelectSection={handleSelectSectionFromLayers}
            onReorderSections={reorderSections}
            onMoveSection={moveSection}
            onDuplicateSection={(id) => {
              const copy = duplicateSection(id);
              if (!copy) toast.error("Đã đạt giới hạn tối đa số khối.");
            }}
            onDeleteSection={deleteSection}
            onToggleVisibility={toggleSectionVisibility}
            onOpenCatalog={() => openCatalog(null)}
          />
        )}
        {leftTab === "theme" && (
          <ThemePanel
            config={draft}
            readOnly={readOnly}
            onApplyPreset={applyPreset}
            onUpdateTheme={updateTheme}
            onUpdateThemeColors={updateThemeColors}
            onUpdateNavbar={updateNavbar}
            onSetCustomCss={setCustomCss}
            onUploadAsset={handleUploadAsset}
          />
        )}
        {leftTab === "settings" && (
          <SettingsPanel
            key={meta.id}
            eventId={eventId}
            meta={meta}
            config={draft}
            surveys={surveys}
            publicUrl={publicUrl}
            readOnly={readOnly}
            onUpdateSeo={updateSeo}
            onSaveSettingsPatch={handleSaveSettingsPatch}
            onVerifyDomain={handleVerifyDomain}
            onQuickCreateForm={(opts) => handleQuickCreateForm(opts)}
            onUploadAsset={handleUploadAsset}
          />
        )}
      </div>
    </div>
  );

  const rightInspectorContent = (
    <div className="flex h-full flex-col bg-white">
      {readOnly && (
        <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">
          Bạn đang xem ở chế độ Chỉ xem (Viewer) — các thay đổi thuộc tính đã được khóa.
        </div>
      )}
      <div className={`min-h-0 flex-1 overflow-hidden ${readOnly ? "pointer-events-none opacity-75" : ""}`}>
        <InspectorPanel
          eventId={eventId}
          section={selectedSection}
          surveys={surveys}
          primarySurveyId={meta.primary_survey_id}
          onUpdateSection={readOnly ? () => {} : updateSection}
          onDuplicateSection={
            readOnly
              ? () => {}
              : (id) => {
                  const copy = duplicateSection(id);
                  if (!copy) toast.error("Đã đạt giới hạn tối đa số khối.");
                }
          }
          onDeleteSection={readOnly ? () => {} : deleteSection}
          onToggleVisibility={readOnly ? () => {} : toggleSectionVisibility}
          onUploadAsset={handleUploadAsset}
          onQuickCreateForm={readOnly ? undefined : () => handleQuickCreateForm()}
          onCloseMobile={() => setRightDrawerOpen(false)}
        />
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-slate-100 text-slate-900">
      {/* 56px Light Studio Top Bar */}
      <StudioTopBar
        readOnly={readOnly}
        onRetrySave={() => void flushDraftSave({ showToast: true })}
        onPublish={handlePublish}
        onUnpublish={handleUnpublish}
        onRevertToPublished={handleRevertToPublished}
        onToggleLeftDrawer={() => {
          setRightDrawerOpen(false);
          setLeftDrawerOpen((v) => !v);
        }}
        onToggleRightDrawer={() => {
          setLeftDrawerOpen(false);
          setRightDrawerOpen((v) => !v);
        }}
      />

      {/* Responsive 3-Pane Workspace */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Left Rail (280px) */}
        <aside className="hidden w-[280px] shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
          {leftRailContent}
        </aside>

        {/* Mobile/Tablet Left Drawer (<1024px) */}
        {leftDrawerOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
              onClick={() => setLeftDrawerOpen(false)}
            />
            <aside className="relative z-10 flex h-full w-[300px] max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-2xl">
              {leftRailContent}
            </aside>
          </div>
        )}

        {/* Center Responsive Live Canvas */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <StudioCanvas
            meta={meta}
            config={draft}
            surveys={surveys}
            viewport={viewport}
            interactivePreview={interactivePreview}
            readOnly={readOnly}
            selectedSectionId={selectedSectionId}
            scrollRequest={scrollRequest}
            onSelectSection={handleSelectSectionFromCanvas}
            onMoveSection={moveSection}
            onDuplicateSection={(id) => {
              const copy = duplicateSection(id);
              if (!copy) toast.error("Đã đạt giới hạn tối đa số khối.");
            }}
            onToggleSectionVisibility={toggleSectionVisibility}
            onDeleteSection={deleteSection}
            onInsertAfter={(id) => openCatalog(id)}
            onOpenCatalogAtEnd={() => openCatalog(null)}
            onQuickCreateForm={readOnly ? undefined : () => handleQuickCreateForm()}
            onLinkSurvey={handleLinkSurveyFromCanvas}
          />
        </main>

        {/* Desktop Right Inspector (340px) */}
        <aside className="hidden w-[340px] shrink-0 flex-col border-l border-slate-200 bg-white xl:flex">
          {rightInspectorContent}
        </aside>

        {/* Tablet/Mobile Right Drawer (<1280px) */}
        {rightDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end xl:hidden">
            <div
              className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
              onClick={() => setRightDrawerOpen(false)}
            />
            <aside className="relative z-10 flex h-full w-[360px] max-w-[90vw] flex-col border-l border-slate-200 bg-white shadow-2xl">
              {rightInspectorContent}
            </aside>
          </div>
        )}
      </div>

      {/* Block Catalog Modal */}
      <BlockCatalogModal
        open={isCatalogOpen}
        onClose={closeCatalog}
        onSelectBlock={handleAddBlock}
        currentCount={draft.sections.length}
        insertAfterLabel={insertAfterLabel}
      />
    </div>
  );
}
