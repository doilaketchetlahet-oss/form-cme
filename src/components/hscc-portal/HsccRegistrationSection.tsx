"use client";

import { ArrowRight, CheckCircle2, Mail, Phone } from "lucide-react";
import Link from "next/link";
import type { HsccEditableElementId, HsccSiteConfig } from "@/lib/hscc";
import type { Survey, SurveyQuestion } from "@/lib/surveys";
import { PublicSurveyView } from "@/components/survey/PublicSurveyView";
import { buildEditableProps, joinPortalPath, resolveRegistrationLink } from "./edit-utils";

export interface HsccRegistrationSectionProps {
  config: HsccSiteConfig;
  eventSlug: string;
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
  basePath,
  primarySurvey = null,
  primarySurveyQuestions = [],
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccRegistrationSectionProps) {
  if (!config.sections.showRegistration) {
    return null;
  }

  const editOpts = { editMode, activeElement, onSelectElement };
  const isInlineEmbedded =
    config.registration.mode === "embedded_form"
    && config.registration.showInlineForm
    && Boolean(primarySurvey);

  const regLink = resolveRegistrationLink(config, basePath, Boolean(primarySurvey));
  const ctaHref =
    regLink.href === "#dang-ky"
      ? joinPortalPath(basePath, "/dang-ky")
      : regLink.href;

  return (
    <section
      id="dang-ky"
      {...buildEditableProps("registration-section", editOpts)}
      className="scroll-mt-24 px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
      style={{ backgroundColor: "var(--hscc-soft-surface)" }}
    >
      <div className="mx-auto max-w-6xl">
        <div
          className="rounded-3xl border bg-white p-6 shadow-sm sm:p-8 lg:p-10"
          style={{ borderColor: "var(--hscc-card-border)" }}
        >
          <div className={isInlineEmbedded ? "max-w-3xl" : "grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center"}>
            <div>
              <p
                className="text-xs font-black uppercase tracking-wider"
                style={{ color: "var(--hscc-primary)" }}
              >
                Đăng ký tham dự
              </p>
              <h2
                className="hscc-title mt-2 text-balance text-2xl uppercase leading-tight sm:text-3xl"
                style={{ color: "var(--hscc-primary-dark)" }}
              >
                {config.registration.sectionTitle || "Đăng ký tham dự hội nghị"}
              </h2>
              {config.registration.sectionSubtitle ? (
                <p
                  className="mt-3 max-w-2xl whitespace-pre-line text-sm font-medium leading-7 sm:text-base"
                  style={{ color: "var(--hscc-ink)" }}
                >
                  {config.registration.sectionSubtitle}
                </p>
              ) : null}

              <div
                className="mt-5 flex flex-col gap-2.5 text-sm font-semibold sm:flex-row sm:flex-wrap sm:gap-x-5"
                style={{ color: "var(--hscc-muted)" }}
              >
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                  Điền thông tin trực tuyến nhanh gọn
                </span>
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                  Tự động gửi mã QR check-in qua email
                </span>
                {primarySurvey?.payment_config?.enabled ? (
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                    Thanh toán trực tuyến PayOS xác nhận tức thì
                  </span>
                ) : null}
              </div>

              {config.registration.hotline || config.registration.email ? (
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
                  {config.registration.email ? (
                    <a
                      href={`mailto:${config.registration.email}`}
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
                      <Mail className="h-3.5 w-3.5 text-[#ef8b22]" aria-hidden="true" />
                      {config.registration.email}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>

            {!isInlineEmbedded ? (
              <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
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
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-full px-7 text-sm font-black uppercase text-white shadow-sm transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2"
                      style={{ backgroundColor: "var(--hscc-cta)" }}
                    >
                      {config.registration.ctaLabel || "Đăng ký tham dự ngay"}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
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
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-full px-7 text-sm font-black uppercase text-white shadow-sm transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2"
                      style={{ backgroundColor: "var(--hscc-cta)" }}
                    >
                      {config.registration.ctaLabel || "Đăng ký tham dự ngay"}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )
                ) : (
                  <span
                    className="inline-flex h-12 cursor-not-allowed items-center justify-center gap-2 rounded-full px-7 text-sm font-black uppercase text-white opacity-60"
                    style={{ backgroundColor: "var(--hscc-cta)" }}
                  >
                    {config.registration.ctaLabel || "Đăng ký tham dự ngay"}
                  </span>
                )}
              </div>
            ) : null}
          </div>

          {isInlineEmbedded && primarySurvey ? (
            <div
              className="mt-8 border-t pt-6"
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
