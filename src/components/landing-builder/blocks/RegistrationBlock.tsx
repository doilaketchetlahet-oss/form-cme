"use client";

import type { CSSProperties, MouseEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ExternalLink, Loader2, Plus, X } from "lucide-react";
import { PublicSurveyView } from "@/components/survey/PublicSurveyView";
import { LandingIcon } from "@/lib/landing/icons";
import { getContrastRatio, sanitizeUrl } from "@/lib/landing/sanitize";
import type {
  LandingButtonStyle,
  RegistrationSection,
  SectionStyle,
} from "@/lib/landing/types";
import type { LandingRenderContext } from "../renderer/context";

function isPrimaryClashing(style: SectionStyle, primaryHex: string): boolean {
  if (style.backgroundType === "primary") return true;
  if (style.backgroundType === "gradient" && style.gradientFrom) {
    return getContrastRatio(primaryHex, style.gradientFrom) < 2.4;
  }
  if (style.backgroundType === "custom_color" && style.customBg) {
    return getContrastRatio(primaryHex, style.customBg) < 2.4;
  }
  return false;
}

function getActionButtonStyle(
  buttonStyle: LandingButtonStyle,
  invert: boolean,
): CSSProperties {
  const borderRadius = buttonStyle === "pill" ? "9999px" : "var(--lp-radius-btn)";
  if (buttonStyle === "outline") {
    const tone = invert ? "var(--lp-section-fg)" : "var(--lp-primary)";
    return {
      borderRadius,
      backgroundColor: "transparent",
      color: tone,
      border: `1.5px solid ${tone}`,
    };
  }
  if (buttonStyle === "soft") {
    return invert
      ? {
          borderRadius,
          backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 15%, transparent)",
          color: "var(--lp-section-fg)",
          border: "1px solid color-mix(in srgb, var(--lp-section-fg) 26%, transparent)",
        }
      : {
          borderRadius,
          backgroundColor: "color-mix(in srgb, var(--lp-primary) 15%, transparent)",
          color: "var(--lp-primary)",
          border: "1px solid color-mix(in srgb, var(--lp-primary) 28%, transparent)",
        };
  }
  return invert
    ? {
        borderRadius,
        backgroundColor: "var(--lp-primary-fg)",
        color: "var(--lp-primary)",
        border: "1px solid transparent",
      }
    : {
        borderRadius,
        backgroundColor: "var(--lp-primary)",
        color: "var(--lp-primary-fg)",
        border: "1px solid transparent",
      };
}

function formatHotlineHref(hotline: string): string | null {
  const digits = hotline.replace(/[^\d+]/g, "");
  return digits.length >= 6 ? `tel:${digits}` : null;
}

function formatVndCompact(amount: number | null | undefined): string | null {
  if (!amount || amount <= 0) return null;
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function RegistrationBlock({
  section,
  ctx,
}: {
  section: RegistrationSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const alignCenter = style.align === "center";
  const isStaticEditor = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const clash = isPrimaryClashing(style, ctx.config.theme.colors.primary);
  const accentColor = clash ? "var(--lp-accent)" : "var(--lp-primary)";

  const resolvedSurveyId =
    ctx.activeSurveyId || data.surveyId || ctx.primarySurveyId || null;

  const preloaded = resolvedSurveyId
    ? ctx.preloadedSurveys?.[resolvedSurveyId]
    : undefined;

  const matchedSurveySummary = resolvedSurveyId
    ? ctx.surveys?.find((s) => s.id === resolvedSurveyId)
    : undefined;

  const prefillAnswers = useMemo(() => {
    if (ctx.ticketIntent?.prefillQuestionId && ctx.ticketIntent?.prefillOptionValue) {
      return {
        [ctx.ticketIntent.prefillQuestionId]: ctx.ticketIntent.prefillOptionValue,
      };
    }
    return undefined;
  }, [ctx.ticketIntent]);

  const [creatingForm, setCreatingForm] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const closeModalBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    closeModalBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const hotlineHref = data.supportHotline ? formatHotlineHref(data.supportHotline) : null;
  const emailHref = data.supportEmail?.trim() ? `mailto:${data.supportEmail.trim()}` : null;
  const safeZaloUrl = sanitizeUrl(data.supportZaloUrl);
  const hasSupport = Boolean(data.supportHotline || data.supportEmail || safeZaloUrl);

  const handleQuickCreate = async () => {
    if (!ctx.onQuickCreateForm || creatingForm) return;
    setCreatingForm(true);
    setCreateError(null);
    try {
      await ctx.onQuickCreateForm();
    } catch (err) {
      setCreateError(
        err instanceof Error
          ? err.message
          : "Không thể tạo nhanh biểu mẫu đăng ký. Vui lòng thử lại.",
      );
    } finally {
      setCreatingForm(false);
    }
  };

  const handleContactLinkClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (isStaticEditor) {
      e.preventDefault();
    }
  };

  const renderTrustBadges = (centered = false) => {
    if (!data.trustBadges?.length) return null;
    return (
      <ul
        className={
          centered
            ? "flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5"
            : "space-y-3"
        }
      >
        {data.trustBadges.map((badge, idx) => (
          <li
            key={idx}
            className="flex items-start gap-2.5 text-sm leading-snug"
            style={{ color: "var(--lp-section-fg)" }}
          >
            <span
              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center"
              style={{
                borderRadius: "9999px",
                backgroundColor: clash
                  ? "color-mix(in srgb, var(--lp-section-fg) 14%, transparent)"
                  : "color-mix(in srgb, var(--lp-primary) 13%, transparent)",
                color: clash ? "var(--lp-section-fg)" : "var(--lp-primary)",
              }}
            >
              <LandingIcon name="shield-check" size={13} />
            </span>
            <span>{badge}</span>
          </li>
        ))}
      </ul>
    );
  };

  const renderPaymentNote = () => {
    if (!data.paymentNote) return null;
    return (
      <div
        className="flex items-start gap-3 p-4 text-xs @sm:text-sm leading-relaxed"
        style={{
          borderRadius: "var(--lp-radius-md)",
          backgroundColor: "var(--lp-section-surface)",
          border: "1px solid var(--lp-section-border)",
          color: "var(--lp-section-muted)",
        }}
      >
        <span
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center"
          style={{
            borderRadius: "var(--lp-radius-sm)",
            backgroundColor: "color-mix(in srgb, var(--lp-accent) 16%, transparent)",
            color: clash ? "var(--lp-section-fg)" : "var(--lp-accent)",
          }}
        >
          <LandingIcon name="credit-card" size={16} />
        </span>
        <div className="space-y-1">
          <p className="font-semibold" style={{ color: "var(--lp-section-fg)" }}>
            Thanh toán & Xác nhận tự động
          </p>
          <p>{data.paymentNote}</p>
        </div>
      </div>
    );
  };

  const renderSupportCard = (inline = false) => {
    if (!hasSupport) return null;
    return (
      <div
        className={`p-4 @sm:p-5 ${
          inline ? "flex flex-wrap items-center justify-between gap-4" : "space-y-3"
        }`}
        style={{
          borderRadius: "var(--lp-radius-md)",
          backgroundColor: "var(--lp-section-surface)",
          border: "1px solid var(--lp-section-border)",
        }}
      >
        <p
          className="text-xs font-semibold uppercase tracking-[0.14em]"
          style={{ color: "var(--lp-section-muted)" }}
        >
          Hỗ trợ Ban Tổ chức
        </p>

        <div className={`flex flex-wrap items-center gap-3 ${inline ? "" : "flex-col items-start"}`}>
          {data.supportHotline ? (
            hotlineHref ? (
              <a
                href={hotlineHref}
                onClick={handleContactLinkClick}
                className="inline-flex items-center gap-2 text-sm font-semibold tabular-nums hover:opacity-80"
                style={{ color: "var(--lp-section-fg)" }}
              >
                <LandingIcon name="phone" size={15} />
                <span>{data.supportHotline}</span>
              </a>
            ) : (
              <span
                className="inline-flex items-center gap-2 text-sm font-semibold tabular-nums"
                style={{ color: "var(--lp-section-fg)" }}
              >
                <LandingIcon name="phone" size={15} />
                <span>{data.supportHotline}</span>
              </span>
            )
          ) : null}

          {data.supportEmail ? (
            emailHref ? (
              <a
                href={emailHref}
                onClick={handleContactLinkClick}
                className="inline-flex items-center gap-2 text-sm font-medium break-all hover:opacity-80"
                style={{ color: "var(--lp-section-fg)" }}
              >
                <LandingIcon name="mail" size={15} />
                <span>{data.supportEmail}</span>
              </a>
            ) : null
          ) : null}

          {safeZaloUrl ? (
            <a
              href={safeZaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleContactLinkClick}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-85"
              style={{
                borderRadius: "var(--lp-radius-sm)",
                backgroundColor: clash
                  ? "color-mix(in srgb, var(--lp-section-fg) 12%, transparent)"
                  : "color-mix(in srgb, var(--lp-primary) 12%, transparent)",
                color: clash ? "var(--lp-section-fg)" : "var(--lp-primary)",
              }}
            >
              <span>Nhắn Zalo hỗ trợ</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </div>
    );
  };

  const renderTicketIntentBanner = () => {
    if (!ctx.ticketIntent) return null;
    return (
      <div
        className="mb-4 flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
        style={{
          borderRadius: "var(--lp-radius-md)",
          backgroundColor: "color-mix(in srgb, var(--lp-primary) 10%, var(--lp-surface))",
          border: "1px solid color-mix(in srgb, var(--lp-primary) 28%, var(--lp-border))",
          color: "var(--lp-text)",
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <LandingIcon name="ticket" size={16} className="shrink-0" />
          <span className="truncate">
            Gói đã chọn: <strong>{ctx.ticketIntent.tierName}</strong>
            {ctx.ticketIntent.priceLabel ? (
              <span className="ml-1.5 font-semibold tabular-nums">
                ({ctx.ticketIntent.priceLabel})
              </span>
            ) : null}
          </span>
        </div>
        {ctx.onClearTicketIntent ? (
          <button
            type="button"
            onClick={ctx.onClearTicketIntent}
            className="text-xs font-semibold underline-offset-2 hover:underline cursor-pointer"
            style={{ color: "var(--lp-primary)" }}
          >
            Đổi gói
          </button>
        ) : null}
      </div>
    );
  };

  const renderUnlinkedState = () => {
    if (ctx.editorMode) {
      const availableSurveys = ctx.surveys ?? [];
      return (
        <div
          className="space-y-5 p-6 @sm:p-8"
          style={{
            borderRadius: "var(--lp-radius-lg)",
            backgroundColor: "var(--lp-surface)",
            color: "var(--lp-text)",
            border: "1.5px dashed var(--lp-border)",
          }}
        >
          <div className="flex items-start gap-3.5">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center"
              style={{
                borderRadius: "var(--lp-radius-md)",
                backgroundColor:
                  "color-mix(in srgb, var(--lp-primary) 12%, var(--lp-surface))",
                color: "var(--lp-primary)",
              }}
            >
              <LandingIcon name="credit-card" size={22} />
            </span>
            <div className="space-y-1">
              <h3
                className="text-base @sm:text-lg font-bold"
                style={{
                  fontFamily: "var(--lp-font-display)",
                  color: "var(--lp-text)",
                }}
              >
                Chưa liên kết Biểu mẫu Đăng ký
              </h3>
              <p className="text-sm leading-relaxed" style={{ color: "var(--lp-muted)" }}>
                Chọn nhanh một biểu mẫu có sẵn bên dưới hoặc tạo mới ngay Form Đăng ký
                kèm thanh toán VietQR / PayOS cho sự kiện này.
              </p>
            </div>
          </div>

          {availableSurveys.length > 0 && ctx.onLinkSurvey ? (
            <div className="space-y-1.5">
              <label
                htmlFor={`lp-survey-picker-${section.id}`}
                className="block text-xs font-semibold uppercase tracking-wider"
                style={{ color: "var(--lp-muted)" }}
              >
                Chọn biểu mẫu có sẵn
              </label>
              <select
                id={`lp-survey-picker-${section.id}`}
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) ctx.onLinkSurvey?.(val);
                }}
                className="w-full px-3.5 py-2.5 text-sm font-medium outline-none"
                style={{
                  borderRadius: "var(--lp-radius-md)",
                  backgroundColor: "var(--lp-surface-alt)",
                  color: "var(--lp-text)",
                  border: "1px solid var(--lp-border)",
                }}
              >
                <option value="">-- Chọn biểu mẫu để gắn vào trang này --</option>
                {availableSurveys.map((s) => {
                  const fee = formatVndCompact(s.paymentAmount);
                  const paymentLabel = s.paymentEnabled
                    ? fee
                      ? ` · PayOS ${fee}`
                      : " · PayOS"
                    : " · Miễn phí";
                  return (
                    <option key={s.id} value={s.id}>
                      {s.title}
                      {paymentLabel}
                    </option>
                  );
                })}
              </select>
            </div>
          ) : null}

          {ctx.onQuickCreateForm ? (
            <div className="space-y-2">
              <button
                type="button"
                disabled={creatingForm}
                onClick={handleQuickCreate}
                className="inline-flex w-full items-center justify-center gap-2 px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                style={{
                  borderRadius: "var(--lp-radius-btn)",
                  backgroundColor: "var(--lp-primary)",
                  color: "var(--lp-primary-fg)",
                }}
              >
                {creatingForm ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Plus size={16} aria-hidden="true" />
                )}
                <span>
                  {creatingForm
                    ? "Đang khởi tạo biểu mẫu..."
                    : "Tạo nhanh Form Đăng ký + PayOS"}
                </span>
              </button>
              {createError ? (
                <p className="text-xs font-medium" style={{ color: "#DC2626" }}>
                  {createError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      );
    }

    // Public site fallback when organizer hasn't linked a survey yet
    return (
      <div
        className="space-y-5 p-6 @sm:p-8 text-center"
        style={{
          borderRadius: "var(--lp-radius-lg)",
          backgroundColor: "var(--lp-surface)",
          color: "var(--lp-text)",
          border: "1px solid var(--lp-border)",
        }}
      >
        <span
          className="mx-auto flex h-12 w-12 items-center justify-center"
          style={{
            borderRadius: "9999px",
            backgroundColor: "color-mix(in srgb, var(--lp-primary) 12%, var(--lp-surface))",
            color: "var(--lp-primary)",
          }}
        >
          <LandingIcon name="mail" size={22} />
        </span>
        <div className="space-y-1.5">
          <h3
            className="text-lg font-bold"
            style={{
              fontFamily: "var(--lp-font-display)",
              color: "var(--lp-text)",
            }}
          >
            Biểu mẫu đăng ký đang được mở chuẩn bị
          </h3>
          <p
            className="mx-auto max-w-md text-sm leading-relaxed"
            style={{ color: "var(--lp-muted)" }}
          >
            Quý đại biểu vui lòng liên hệ trực tiếp Ban Tổ chức qua thông tin bên dưới để
            được hỗ trợ giữ chỗ và xác nhận tham dự sớm nhất.
          </p>
        </div>

        {hasSupport ? (
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {hotlineHref ? (
              <a
                href={hotlineHref}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold tabular-nums"
                style={{
                  borderRadius: "var(--lp-radius-btn)",
                  backgroundColor: "var(--lp-primary)",
                  color: "var(--lp-primary-fg)",
                }}
              >
                <LandingIcon name="phone" size={15} />
                <span>Gọi {data.supportHotline}</span>
              </a>
            ) : null}
            {emailHref ? (
              <a
                href={emailHref}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold"
                style={{
                  borderRadius: "var(--lp-radius-btn)",
                  backgroundColor: "var(--lp-surface-alt)",
                  color: "var(--lp-text)",
                  border: "1px solid var(--lp-border)",
                }}
              >
                <LandingIcon name="mail" size={15} />
                <span>{data.supportEmail}</span>
              </a>
            ) : null}
            {safeZaloUrl ? (
              <a
                href={safeZaloUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold"
                style={{
                  borderRadius: "var(--lp-radius-btn)",
                  backgroundColor: "var(--lp-surface-alt)",
                  color: "var(--lp-text)",
                  border: "1px solid var(--lp-border)",
                }}
              >
                <span>Liên hệ Zalo</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  const renderFormSurface = () => {
    if (!resolvedSurveyId) {
      return renderUnlinkedState();
    }

    const linkedTitle = matchedSurveySummary?.title || preloaded?.survey?.title;
    const payosFee = formatVndCompact(matchedSurveySummary?.paymentAmount);

    return (
      <div
        className="overflow-hidden p-4 @sm:p-6 @md:p-7"
        style={{
          borderRadius: "var(--lp-radius-lg)",
          backgroundColor: "var(--lp-surface)",
          color: "var(--lp-text)",
          border: "1px solid var(--lp-border)",
          boxShadow: "0 18px 42px -28px rgba(15, 23, 42, 0.28)",
        }}
      >
        {ctx.editorMode && linkedTitle ? (
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs"
            style={{
              borderRadius: "var(--lp-radius-sm)",
              backgroundColor: "var(--lp-surface-alt)",
              border: "1px solid var(--lp-border)",
              color: "var(--lp-muted)",
            }}
          >
            <span className="truncate font-medium" style={{ color: "var(--lp-text)" }}>
              Form đang nhúng: <strong>{linkedTitle}</strong>
            </span>
            {matchedSurveySummary?.paymentEnabled ? (
              <span
                className="shrink-0 px-2 py-0.5 font-semibold tabular-nums"
                style={{
                  borderRadius: "9999px",
                  backgroundColor:
                    "color-mix(in srgb, var(--lp-accent) 16%, transparent)",
                  color: "var(--lp-accent)",
                }}
              >
                PayOS{payosFee ? ` · ${payosFee}` : ""}
              </span>
            ) : null}
          </div>
        ) : null}

        {renderTicketIntentBanner()}

        <PublicSurveyView
          key={resolvedSurveyId}
          surveyId={resolvedSurveyId}
          mode="embedded"
          initialSurvey={preloaded?.survey ?? null}
          initialQuestions={preloaded?.questions}
          eventSlug={ctx.eventSlug}
          accentOverride={ctx.config.theme.colors.primary}
          surfaceTone={ctx.config.theme.mode}
          hideHeader={data.hideFormHeader}
          prefillAnswers={prefillAnswers}
          preview={isStaticEditor}
        />
      </div>
    );
  };

  // ─── Variant: Modal Trigger ───────────────────────────────────────────────
  if (data.variant === "modal_trigger") {
    const triggerBtnStyle = getActionButtonStyle(ctx.config.theme.buttonStyle, clash);
    return (
      <div data-lp-registration="true" className="space-y-6">
        <div
          className={`mx-auto max-w-4xl space-y-6 p-7 @sm:p-10 ${
            alignCenter ? "text-center" : "text-left"
          }`}
          style={{
            borderRadius: "var(--lp-radius-lg)",
            backgroundColor: "var(--lp-section-surface)",
            border: "1px solid var(--lp-section-border)",
          }}
        >
          <div className={`space-y-3 ${alignCenter ? "mx-auto max-w-2xl" : "max-w-2xl"}`}>
            {data.eyebrow ? (
              <p
                className="text-xs font-semibold uppercase tracking-[0.16em]"
                style={{ color: accentColor }}
              >
                {data.eyebrow}
              </p>
            ) : null}
            {data.heading ? (
              <h2
                className="text-2xl @sm:text-3xl @lg:text-4xl font-bold tracking-[-0.02em] leading-[1.18]"
                style={{
                  fontFamily: "var(--lp-font-display)",
                  color: "var(--lp-section-fg)",
                }}
              >
                {data.heading}
              </h2>
            ) : null}
            {data.subheading ? (
              <p
                className="text-sm @sm:text-base leading-relaxed"
                style={{ color: "var(--lp-section-muted)" }}
              >
                {data.subheading}
              </p>
            ) : null}
          </div>

          {renderTrustBadges(alignCenter)}

          {ctx.ticketIntent ? (
            <div className={alignCenter ? "mx-auto max-w-md text-left" : "max-w-md"}>
              {renderTicketIntentBanner()}
            </div>
          ) : null}

          {!resolvedSurveyId ? (
            <div className="pt-2 text-left">{renderUnlinkedState()}</div>
          ) : (
            <div className={`pt-2 ${alignCenter ? "flex justify-center" : ""}`}>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-7 py-3.5 text-sm @sm:text-base font-semibold transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 cursor-pointer"
                style={triggerBtnStyle}
              >
                <span>{data.modalButtonLabel || "Mở biểu mẫu đăng ký"}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          )}

          {data.paymentNote || hasSupport ? (
            <div
              className={`grid grid-cols-1 gap-4 pt-2 text-left ${
                data.paymentNote && hasSupport ? "@2xl:grid-cols-2" : ""
              }`}
            >
              {renderPaymentNote()}
              {renderSupportCard(false)}
            </div>
          ) : null}
        </div>

        {/* Registration Modal Dialog */}
        {modalOpen && resolvedSurveyId ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`reg-modal-title-${section.id}`}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 @sm:p-6"
            style={{ backgroundColor: "rgba(9, 15, 26, 0.7)" }}
            onClick={() => setModalOpen(false)}
          >
            <div
              className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden shadow-2xl"
              style={{
                borderRadius: "var(--lp-radius-lg)",
                backgroundColor: "var(--lp-surface)",
                color: "var(--lp-text)",
                border: "1px solid var(--lp-border)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="flex items-center justify-between gap-3 px-5 py-4"
                style={{
                  borderBottom: "1px solid var(--lp-border)",
                  backgroundColor: "var(--lp-surface-alt)",
                }}
              >
                <h3
                  id={`reg-modal-title-${section.id}`}
                  className="truncate text-base @sm:text-lg font-bold"
                  style={{
                    fontFamily: "var(--lp-font-display)",
                    color: "var(--lp-text)",
                  }}
                >
                  {data.heading || "Đăng ký tham dự"}
                </h3>
                <button
                  ref={closeModalBtnRef}
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Đóng biểu mẫu đăng ký"
                  className="flex h-9 w-9 shrink-0 items-center justify-center transition-opacity hover:opacity-75 cursor-pointer"
                  style={{
                    borderRadius: "var(--lp-radius-sm)",
                    backgroundColor: "var(--lp-surface)",
                    color: "var(--lp-text)",
                    border: "1px solid var(--lp-border)",
                  }}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              <div className="overflow-y-auto p-4 @sm:p-6">
                {renderTicketIntentBanner()}
                <PublicSurveyView
                  key={resolvedSurveyId}
                  surveyId={resolvedSurveyId}
                  mode="embedded"
                  initialSurvey={preloaded?.survey ?? null}
                  initialQuestions={preloaded?.questions}
                  eventSlug={ctx.eventSlug}
                  accentOverride={ctx.config.theme.colors.primary}
                  surfaceTone={ctx.config.theme.mode}
                  hideHeader={data.hideFormHeader}
                  prefillAnswers={prefillAnswers}
                  preview={isStaticEditor}
                />
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  // ─── Variant: Centered Card ───────────────────────────────────────────────
  if (data.variant === "centered_card") {
    return (
      <div data-lp-registration="true" className="mx-auto max-w-3xl space-y-7">
        <div className="space-y-3 text-center">
          {data.eyebrow ? (
            <p
              className="text-xs font-semibold uppercase tracking-[0.16em]"
              style={{ color: accentColor }}
            >
              {data.eyebrow}
            </p>
          ) : null}
          {data.heading ? (
            <h2
              className="text-2xl @sm:text-3xl @lg:text-4xl font-bold tracking-[-0.02em] leading-[1.18]"
              style={{
                fontFamily: "var(--lp-font-display)",
                color: "var(--lp-section-fg)",
              }}
            >
              {data.heading}
            </h2>
          ) : null}
          {data.subheading ? (
            <p
              className="mx-auto max-w-2xl text-sm @sm:text-base leading-relaxed"
              style={{ color: "var(--lp-section-muted)" }}
            >
              {data.subheading}
            </p>
          ) : null}
        </div>

        {renderTrustBadges(true)}
        {renderFormSurface()}

        {(data.paymentNote || hasSupport) && (
          <div className="space-y-4">
            {renderPaymentNote()}
            {renderSupportCard(true)}
          </div>
        )}
      </div>
    );
  }

  // ─── Variant: Split (Default Conference Registration Layout) ──────────────
  return (
    <div
      data-lp-registration="true"
      className="grid grid-cols-1 items-start gap-8 @4xl:grid-cols-12 @4xl:gap-10"
    >
      <div className="space-y-6 @4xl:col-span-5">
        <div className="space-y-3">
          {data.eyebrow ? (
            <p
              className="text-xs font-semibold uppercase tracking-[0.16em]"
              style={{ color: accentColor }}
            >
              {data.eyebrow}
            </p>
          ) : null}
          {data.heading ? (
            <h2
              className="text-2xl @sm:text-3xl @lg:text-4xl font-bold tracking-[-0.02em] leading-[1.18]"
              style={{
                fontFamily: "var(--lp-font-display)",
                color: "var(--lp-section-fg)",
              }}
            >
              {data.heading}
            </h2>
          ) : null}
          {data.subheading ? (
            <p
              className="text-sm @sm:text-base leading-relaxed"
              style={{ color: "var(--lp-section-muted)" }}
            >
              {data.subheading}
            </p>
          ) : null}
        </div>

        {renderTrustBadges(false)}
        {renderPaymentNote()}
        {renderSupportCard(false)}
      </div>

      <div className="@4xl:col-span-7">{renderFormSurface()}</div>
    </div>
  );
}
