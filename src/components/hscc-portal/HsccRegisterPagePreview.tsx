"use client";

import type {
  HsccEditableElementId,
  HsccRegisterCardConfig,
  HsccSiteConfig,
} from "@/lib/hscc";
import type { Survey, SurveyQuestion } from "@/lib/surveys";
import { buildHsccThemeStyle, normalizeBasePath } from "./edit-utils";
import { HsccNavbar } from "./HsccNavbar";
import { HsccRegisterHeaderCard } from "./HsccRegisterHeaderCard";
import { HsccSiteFooter } from "./HsccSiteFooter";

export interface HsccRegisterPagePreviewProps {
  eventId: string;
  eventName: string;
  config: HsccSiteConfig;
  basePath: string;
  primarySurvey?: Survey | null;
  primarySurveyQuestions?: SurveyQuestion[];
  canWrite?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
  onUpdateRegisterCard?: (
    updater: (current: HsccRegisterCardConfig) => HsccRegisterCardConfig,
  ) => void;
}

export function HsccRegisterPagePreview({
  eventId,
  eventName,
  config,
  basePath,
  primarySurvey = null,
  primarySurveyQuestions = [],
  canWrite = false,
  activeElement = null,
  onSelectElement,
  onUpdateRegisterCard,
}: HsccRegisterPagePreviewProps) {
  const themeStyle = buildHsccThemeStyle(config);
  const homeHref = normalizeBasePath(basePath) || "/";
  const headerCard = config.registration.headerCard;
  const hasTopHeaderContent = headerCard.visible || headerCard.showBackButton;

  const sampleQuestions = primarySurveyQuestions
    .filter((q) => q.type !== "section")
    .slice(0, 3);
  const totalQuestions = Math.max(
    1,
    primarySurveyQuestions.filter((q) => q.type !== "section").length || 6,
  );

  return (
    <div
      data-lp-root="true"
      data-hscc-site="true"
      data-event-id={eventId}
      className="@container hscc-site-root flex min-h-full flex-col"
      style={themeStyle}
    >
      <HsccNavbar
        eventId={eventId}
        config={config}
        basePath={basePath}
        hasPrimarySurvey={Boolean(primarySurvey)}
        onSubpage
        editMode
        activeElement={activeElement}
        onSelectElement={onSelectElement}
      />

      <main className="hscc-medical-soft-bg flex-1 px-4 py-6 @2xl:px-6 @2xl:py-8">
        <div className="mx-auto max-w-3xl">
          <HsccRegisterHeaderCard
            config={config}
            homeHref={homeHref}
            editMode
            canEditInline={canWrite}
            activeElement={activeElement}
            onSelectElement={onSelectElement}
            onUpdateCard={onUpdateRegisterCard}
          />

          {/* Compact preview of the embedded form underneath */}
          <section
            className={`${hasTopHeaderContent ? "mt-6" : ""} rounded-2xl border bg-white p-5 shadow-sm @2xl:p-7`}
            style={{ borderColor: "var(--hscc-card-border)" }}
          >
            <div className="mb-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Tiến độ hoàn thành</span>
                <span className="tabular-nums font-bold" style={{ color: "var(--hscc-primary)" }}>
                  0 / {totalQuestions}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full w-1/4 rounded-full opacity-70"
                  style={{ backgroundColor: "var(--hscc-primary)" }}
                />
              </div>
            </div>

            <div className="space-y-3">
              {sampleQuestions.length > 0 ? (
                sampleQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3.5"
                  >
                    <p className="text-xs font-bold text-slate-800">
                      {q.text}
                      {q.required ? <span className="ml-1 text-red-500">*</span> : null}
                    </p>
                    <div className="mt-2 h-9 rounded-lg border border-slate-200 bg-white px-3 flex items-center text-[11px] text-slate-400">
                      {q.type === "choice" || q.type === "province"
                        ? "Chọn một mục..."
                        : "Nhập câu trả lời của bạn..."}
                    </div>
                  </div>
                ))
              ) : (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 text-center text-xs text-slate-500">
                  Biểu mẫu đăng ký & thanh toán PayOS sẽ hiển thị ngay bên dưới card này.
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      <HsccSiteFooter
        config={config}
        eventName={eventName}
        editMode
        activeElement={activeElement}
        onSelectElement={onSelectElement}
      />
    </div>
  );
}
