"use client";

import { useEffect, useRef } from "react";
import { Plus, Smartphone, Tablet } from "lucide-react";
import type {
  LandingConfig,
  LandingEventMeta,
  LandingSurveySummary,
} from "@/lib/landing";
import { LandingRenderer } from "../renderer/LandingRenderer";
import type { StudioViewport } from "./useLandingBuilderStore";

export interface StudioCanvasProps {
  meta: LandingEventMeta;
  config: LandingConfig;
  surveys: LandingSurveySummary[];
  viewport: StudioViewport;
  interactivePreview: boolean;
  readOnly: boolean;
  selectedSectionId: string | null;
  scrollRequest: { sectionId: string; nonce: number } | null;
  onSelectSection: (sectionId: string | null) => void;
  onMoveSection: (sectionId: string, direction: "up" | "down") => void;
  onDuplicateSection: (sectionId: string) => void;
  onToggleSectionVisibility: (sectionId: string) => void;
  onDeleteSection: (sectionId: string) => void;
  onInsertAfter: (sectionId: string) => void;
  onOpenCatalogAtEnd: () => void;
  onQuickCreateForm?: () => Promise<void> | void;
  onLinkSurvey?: (surveyId: string) => void;
}

export function StudioCanvas({
  meta,
  config,
  surveys,
  viewport,
  interactivePreview,
  readOnly,
  selectedSectionId,
  scrollRequest,
  onSelectSection,
  onMoveSection,
  onDuplicateSection,
  onToggleSectionVisibility,
  onDeleteSection,
  onInsertAfter,
  onOpenCatalogAtEnd,
  onQuickCreateForm,
  onLinkSurvey,
}: StudioCanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!scrollRequest?.sectionId || !stageRef.current) return;
    const escaped =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(scrollRequest.sectionId)
        : scrollRequest.sectionId.replace(/"/g, '\\"');
    const el = stageRef.current.querySelector<HTMLElement>(
      `[data-lp-section-id="${escaped}"]`,
    );
    if (!el) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "center",
    });
  }, [scrollRequest]);

  const isFramed = viewport !== "desktop";
  const frameWidth =
    viewport === "mobile" ? "390px" : viewport === "tablet" ? "768px" : "100%";

  const handleBackgroundClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      onSelectSection(null);
    }
  };

  return (
    <div
      ref={stageRef}
      onClick={handleBackgroundClick}
      className="relative flex-1 overflow-y-auto overflow-x-hidden"
      style={{
        backgroundColor: "#f1f5f9",
        backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)",
        backgroundSize: "16px 16px",
      }}
    >
      {/* Subtle interactive test banner */}
      {interactivePreview && (
        <div className="sticky top-0 z-30 flex items-center justify-center border-b border-sky-200 bg-sky-50/95 px-3 py-1.5 text-xs font-medium text-sky-900 backdrop-blur-xs">
          Chế độ thử tương tác — Các nút, tab chương trình, đếm ngược và biểu mẫu đang hoạt động như trang thật.
        </div>
      )}

      <div
        onClick={handleBackgroundClick}
        className={`mx-auto flex min-h-full flex-col items-center transition-[padding] duration-200 ${
          isFramed ? "px-4 py-6" : "p-3 sm:p-5"
        }`}
      >
        {/* Viewport Frame */}
        <div
          style={{ width: frameWidth, maxWidth: "100%" }}
          className={`flex flex-col overflow-hidden bg-white transition-[width,border-radius,box-shadow] duration-200 ${
            isFramed
              ? "rounded-[24px] border-[6px] border-slate-800/90 shadow-2xl ring-1 ring-slate-900/10"
              : "rounded-xl border border-slate-200/90 shadow-md"
          }`}
        >
          {/* Optional device header bar for tablet/mobile */}
          {isFramed && (
            <div className="flex h-8 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-4 text-[11px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                {viewport === "mobile" ? <Smartphone size={12} /> : <Tablet size={12} />}
                {viewport === "mobile" ? "Điện thoại · 390px" : "Tablet · 768px"}
              </span>
              <span className="truncate font-mono text-[10px] text-slate-400">
                {meta.custom_domain || (meta.slug ? `/e/${meta.slug}` : "Bản nháp")}
              </span>
            </div>
          )}

          {/* Live Rendered Event Landing Page */}
          {config.sections.length === 0 ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center px-6 py-16 text-center">
              <p className="text-base font-semibold text-slate-900">Trang sự kiện đang trống</p>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                Thêm các khối module như Hero, Chương trình, Diễn giả, Gói phí và Đăng ký PayOS để hoàn thiện trang.
              </p>
              {!readOnly && (
                <button
                  type="button"
                  onClick={onOpenCatalogAtEnd}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-on-brand shadow-xs transition-colors hover:bg-sky-700"
                >
                  <Plus size={16} />
                  Thêm khối đầu tiên
                </button>
              )}
            </div>
          ) : (
            <LandingRenderer
              eventId={meta.id}
              eventSlug={meta.slug ?? ""}
              eventName={meta.name}
              config={config}
              primarySurveyId={meta.primary_survey_id}
              surveys={surveys}
              editorMode={!readOnly}
              interactivePreview={interactivePreview || readOnly}
              selectedSectionId={selectedSectionId}
              onSelectSection={readOnly ? undefined : (id) => onSelectSection(id)}
              onMoveSection={readOnly ? undefined : onMoveSection}
              onDuplicateSection={readOnly ? undefined : onDuplicateSection}
              onToggleSectionVisibility={readOnly ? undefined : onToggleSectionVisibility}
              onDeleteSection={readOnly ? undefined : onDeleteSection}
              onInsertAfter={readOnly ? undefined : onInsertAfter}
              onQuickCreateForm={readOnly ? undefined : onQuickCreateForm}
              onLinkSurvey={readOnly ? undefined : onLinkSurvey}
            />
          )}
        </div>

        {/* Bottom quick-add bar below canvas */}
        {!readOnly && !interactivePreview && config.sections.length > 0 && (
          <button
            type="button"
            onClick={onOpenCatalogAtEnd}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white/90 px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:border-sky-400 hover:bg-sky-50 hover:text-sky-800"
          >
            <Plus size={14} />
            Thêm khối vào cuối trang
          </button>
        )}
      </div>
    </div>
  );
}
