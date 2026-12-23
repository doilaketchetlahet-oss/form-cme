"use client";

import { useState } from "react";
import { ArrowRight, CheckCircle2, Mail, Phone, QrCode, Sparkles } from "lucide-react";
import Link from "next/link";
import type { HsccEditableElementId, HsccSiteConfig } from "@/lib/hscc";
import type { Survey, SurveyQuestion } from "@/lib/surveys";
import {
  formatEarlyBirdDeadlineDate,
  formatVnd,
  getTierPricingInfo,
  isEarlyBirdActive,
  normalizePaymentConfig,
  type TierPricingInfo,
} from "@/lib/payment-pricing";
import { PublicSurveyView } from "@/components/survey/PublicSurveyView";
import { buildEditableProps, joinPortalPath, resolveRegistrationLink } from "./edit-utils";

export interface HsccRegistrationSectionProps {
  config: HsccSiteConfig;
  eventSlug: string;
  isTmh2027?: boolean;
  basePath: string;
  primarySurvey?: Survey | null;
  primarySurveyQuestions?: SurveyQuestion[];
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

export function HsccRegistrationSection({
  config,
  eventSlug,
  isTmh2027 = false,
  basePath,
  primarySurvey = null,
  primarySurveyQuestions = [],
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccRegistrationSectionProps) {
  const [nowMs] = useState<number>(() => Date.now());

  if (!config.sections.showRegistration) {
    return null;
  }

  const editOpts = { editMode, activeElement, onSelectElement };
  const contactEmail = isTmh2027 ? "" : config.registration.email;
  const isInlineEmbedded =
    config.registration.mode === "embedded_form"
    && config.registration.showInlineForm
    && Boolean(primarySurvey);

  const regLink = resolveRegistrationLink(config, basePath, Boolean(primarySurvey));
  const ctaHref =
    regLink.href === "#dang-ky"
      ? joinPortalPath(basePath, "/dang-ky")
      : regLink.href;

  const paymentConfig = normalizePaymentConfig(primarySurvey?.payment_config);
  const isBankTransfer = paymentConfig?.paymentMethod === "bank_transfer";
  const isTieredPricing = paymentConfig?.pricingMode === "by_choice";
  const earlyBirdActive = paymentConfig ? isEarlyBirdActive(paymentConfig, nowMs) : false;
  const deadlineDateStr = formatEarlyBirdDeadlineDate(paymentConfig?.earlyBirdDeadline);
  const deadlineLabel =
    paymentConfig?.earlyBirdLabel || (deadlineDateStr ? `Trước ngày ${deadlineDateStr}` : null);
  // "Ưu đãi đăng ký sớm (Trước ngày 01/02/2027)" -> "01/02/2027" (TMH line under the CTA).
  const earlyBirdDateInLabel = deadlineLabel?.match(/trước ngày\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)?.[1] ?? null;

  const tierHighlights: TierPricingInfo[] = (() => {
    if (!paymentConfig || !isTieredPricing || !paymentConfig.tierQuestionId) return [];
    const tierQ = primarySurveyQuestions.find((q) => q.id === paymentConfig.tierQuestionId);
    const keys = [
      ...new Set([
        ...Object.keys(paymentConfig.tierAmounts),
        ...Object.keys(paymentConfig.tierAfterDeadlineAmounts),
      ]),
    ].sort((a, b) => Number(a) - Number(b));

    const out: TierPricingInfo[] = [];
    for (const key of keys) {
      const idx = Number(key);
      const fallbackLabel =
        Number.isInteger(idx) && tierQ?.options?.[idx] ? tierQ.options[idx] : null;
      const info = getTierPricingInfo(paymentConfig, key, nowMs, fallbackLabel);
      if (info) out.push(info);
    }
    return out;
  })();

  const hasAnyEarlyBirdDiff =
    (isTieredPricing && tierHighlights.some((tier) => tier.hasEarlyBirdDiff))
    || Boolean(
      paymentConfig &&
        !isTieredPricing &&
        paymentConfig.earlyBirdDeadline &&
        paymentConfig.afterDeadlineAmount !== null &&
        paymentConfig.afterDeadlineAmount !== paymentConfig.amount,
    );
  const showEarlyBirdPill = earlyBirdActive && hasAnyEarlyBirdDiff;

  const showEmailPill = Boolean(
    config.registration.email
      && !config.registration.sectionSubtitle?.toLowerCase().includes(config.registration.email.toLowerCase()),
  );

  return (
    <section
      id="dang-ky"
      {...buildEditableProps("registration-section", editOpts)}
      className="scroll-mt-24 px-4 py-10 @2xl:px-6 @2xl:py-16 @5xl:px-8"
      style={{ backgroundColor: "var(--hscc-soft-surface)" }}
    >
      <div className="mx-auto max-w-6xl">
        <div
          data-hscc-reveal=""
          className="rounded-2xl border bg-white p-5 shadow-sm @2xl:rounded-3xl @2xl:p-8 @4xl:p-10"
          style={{ borderColor: "var(--hscc-card-border)" }}
        >
          <div className="flex flex-col gap-6">
            <div className="min-w-0">
              <p
                className="text-xs font-black uppercase tracking-wider"
                style={{ color: "var(--hscc-primary)" }}
              >
                Đăng ký tham dự
              </p>
              <h2
                className={`hscc-title mt-2 text-balance text-2xl uppercase leading-tight ${isTmh2027 ? "@4xl:whitespace-nowrap @4xl:text-[clamp(1.125rem,2.2cqi,1.75rem)]" : "@2xl:text-3xl"}`}
                style={{ color: "var(--hscc-primary-dark)" }}
              >
                {config.registration.sectionTitle || "Đăng ký tham dự hội nghị"}
              </h2>
              {config.registration.sectionSubtitle ? (
                <p
                  className={`mt-3 whitespace-pre-line text-sm font-medium leading-6 @2xl:text-base @2xl:leading-7 ${isTmh2027 ? "" : "max-w-3xl"}`}
                  style={{ color: "var(--hscc-ink)" }}
                >
                  {config.registration.sectionSubtitle}
                </p>
              ) : null}

              <div
                className="mt-5 flex flex-col gap-2.5 text-sm font-semibold @2xl:flex-row @2xl:flex-wrap @2xl:gap-x-5"
                style={{ color: "var(--hscc-muted)" }}
              >
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                  Điền thông tin trực tuyến nhanh gọn
                </span>
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                  {isBankTransfer
                    ? "Gửi mã QR check-in qua email sau khi xác nhận chuyển khoản"
                    : "Tự động gửi mã QR check-in qua email"}
                </span>
                {paymentConfig ? (
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                    {isBankTransfer
                      ? "Chuyển khoản ngân hàng qua mã VietQR, tự điền số tiền & nội dung"
                      : paymentConfig.paymentMethod === "vnpay"
                        ? "Thanh toán trực tuyến VNPAY-QR (QR Ngân hàng / Thẻ ATM / Thẻ quốc tế)"
                        : "Thanh toán trực tuyến PayOS xác nhận tức thì"}
                  </span>
                ) : null}
                {isTmh2027 && paymentConfig && paymentConfig.paymentMethod === "vnpay" ? (
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                    Cần xuất hóa đơn: chọn &quot;Có xuất hóa đơn&quot; trong form, thanh toán qua mã QR PayOS
                  </span>
                ) : null}
              </div>

              {paymentConfig && (showEarlyBirdPill || tierHighlights.length > 0 || isBankTransfer) ? (
                <div
                  className="mt-4 rounded-2xl border p-3.5 @2xl:p-4"
                  style={{
                    borderColor: "var(--hscc-card-border)",
                    backgroundColor: "var(--hscc-soft-surface)",
                  }}
                >
                  {showEarlyBirdPill || isBankTransfer ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {showEarlyBirdPill ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
                          style={{
                            backgroundColor: "#d1fae5",
                            color: "#065f46",
                          }}
                        >
                          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {deadlineLabel && /ưu đãi đăng ký sớm/i.test(deadlineLabel)
                            ? deadlineLabel
                            : `Ưu đãi đăng ký sớm${deadlineLabel ? ` · ${deadlineLabel}` : ""}`}
                        </span>
                      ) : null}
                      {isBankTransfer ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
                          style={{
                            backgroundColor: "#e0f2fe",
                            color: "#0369a1",
                          }}
                        >
                          <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Hỗ trợ mã VietQR 24/7
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {tierHighlights.length > 0 ? (
                    <div
                      className={`${showEarlyBirdPill || isBankTransfer ? "mt-3 " : ""}grid grid-cols-1 gap-2.5 @2xl:grid-cols-2 @4xl:grid-cols-4`}
                    >
                      {tierHighlights.slice(0, 4).map((tier) => (
                        <div
                          key={tier.optionKey}
                          className="min-w-0 rounded-xl border bg-white px-3.5 py-2.5"
                          style={{ borderColor: "var(--hscc-card-border)" }}
                        >
                          <div
                            className="line-clamp-2 text-xs font-bold leading-snug"
                            style={{ color: "var(--hscc-ink)" }}
                            title={tier.name}
                          >
                            {tier.name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                            <span
                              className="text-sm font-black tabular-nums"
                              style={{ color: "var(--hscc-primary-dark)" }}
                            >
                              {tier.activeAmount === 0 ? "Miễn phí" : formatVnd(tier.activeAmount)}
                            </span>
                            {tier.hasEarlyBirdDiff &&
                            tier.isEarlyBirdActive &&
                            tier.afterDeadlineAmount > tier.activeAmount ? (
                              <span
                                className="text-[11px] font-semibold line-through tabular-nums"
                                style={{ color: "var(--hscc-muted)" }}
                              >
                                {formatVnd(tier.afterDeadlineAmount)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {config.registration.hotline || (showEmailPill && contactEmail) ? (
                <div className="mt-5 flex flex-wrap gap-3 text-xs font-bold">
                  {config.registration.hotline ? (
                    <a
                      href={`tel:${config.registration.hotline.replace(/\s+/g, "")}`}
                      onClick={(e) => {
                        if (editMode) {
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectElement?.("registration-section");
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 transition hover:opacity-80"
                      style={{
                        borderColor: "var(--hscc-card-border)",
                        backgroundColor: "var(--hscc-soft-surface)",
                        color: "var(--hscc-primary-dark)",
                      }}
                    >
                      <Phone className="h-3.5 w-3.5 text-[#ef8b22]" aria-hidden="true" />
                      Hotline: {config.registration.hotline}
                    </a>
                  ) : null}
                  {showEmailPill && contactEmail ? (
                    <a
                      href={`mailto:${contactEmail}`}
                      onClick={(e) => {
                        if (editMode) {
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectElement?.("registration-section");
                        }
                      }}
                      className="inline-flex max-w-full items-center gap-1.5 break-all rounded-full border px-3.5 py-1.5 transition hover:opacity-80"
                      style={{
                        borderColor: "var(--hscc-card-border)",
                        backgroundColor: "var(--hscc-soft-surface)",
                        color: "var(--hscc-primary-dark)",
                      }}
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                      {contactEmail}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>

            {!isInlineEmbedded ? (
              <div className={`flex flex-col gap-2 pt-1 ${isTmh2027 ? "items-center" : "items-start"}`}>
                {ctaHref ? (
                  regLink.isExternal ? (
                    <a
                      href={ctaHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (editMode) {
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectElement?.("registration-section");
                        }
                      }}
                      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-center text-sm font-black uppercase text-white shadow-sm transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2 @2xl:w-auto @2xl:px-8"
                      style={{ backgroundColor: "var(--hscc-cta)" }}
                    >
                      {config.registration.ctaLabel || "Đăng ký tham dự ngay"}
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <Link
                      href={ctaHref}
                      onClick={(e) => {
                        if (editMode) {
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectElement?.("registration-section");
                        }
                      }}
                      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-center text-sm font-black uppercase text-white shadow-sm transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2 @2xl:w-auto @2xl:px-8"
                      style={{ backgroundColor: "var(--hscc-cta)" }}
                    >
                      {config.registration.ctaLabel || "Đăng ký tham dự ngay"}
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </Link>
                  )
                ) : (
                  <span
                    className="inline-flex h-12 w-full cursor-not-allowed items-center justify-center gap-2 rounded-full px-6 text-center text-sm font-black uppercase text-white opacity-60 @2xl:w-auto @2xl:px-8"
                    style={{ backgroundColor: "var(--hscc-cta)" }}
                  >
                    {config.registration.ctaLabel || "Đăng ký tham dự ngay"}
                  </span>
                )}
                {paymentConfig && (isBankTransfer || showEarlyBirdPill) ? (
                  <p
                    className={`text-xs font-semibold ${isTmh2027 ? "text-center" : ""}`}
                    style={{ color: "var(--hscc-muted)" }}
                  >
                    {showEarlyBirdPill && deadlineLabel
                      ? (isTmh2027 && earlyBirdDateInLabel
                          ? `Mức phí ưu đãi áp dụng khi đăng ký trước ngày ${earlyBirdDateInLabel}`
                          : /ưu đãi/i.test(deadlineLabel) ? deadlineLabel : isTmh2027 ? `Mức phí ưu đãi ${deadlineLabel}` : `Mức phí ưu đãi · ${deadlineLabel}`)
                      : "Chọn hạng phí & nhận mã VietQR ngay trong biểu mẫu"}
                    {showEarlyBirdPill && isBankTransfer ? " · Chuyển khoản VietQR" : ""}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {isInlineEmbedded && primarySurvey ? (
            <div
              className="mt-6 min-w-0 overflow-x-clip border-t pt-5 @2xl:mt-8 @2xl:pt-6"
              style={{ borderColor: "var(--hscc-row-border)" }}
              onClick={(e) => {
                if (editMode) {
                  e.stopPropagation();
                  onSelectElement?.("registration-section");
                }
              }}
            >
              <PublicSurveyView
                surveyId={primarySurvey.id}
                mode="embedded"
                initialSurvey={primarySurvey}
                initialQuestions={primarySurveyQuestions}
                eventSlug={eventSlug}
                accentOverride={config.colors.primary}
                surfaceTone="light"
                hideHeader
                preview={editMode}
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
