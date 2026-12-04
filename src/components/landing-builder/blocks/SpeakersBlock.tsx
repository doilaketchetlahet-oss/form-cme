"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import { LandingIcon } from "@/lib/landing/icons";
import { getContrastRatio, sanitizeAssetUrl } from "@/lib/landing/sanitize";
import type { SectionStyle, SpeakerItem, SpeakersSection } from "@/lib/landing/types";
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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "DG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const first = parts[0].charAt(0);
  const last = parts[parts.length - 1].charAt(0);
  return `${first}${last}`.toUpperCase();
}

function getGridClass(columns: 2 | 3 | 4): string {
  switch (columns) {
    case 2:
      return "grid-cols-1 @xl:grid-cols-2";
    case 4:
      return "grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-4";
    case 3:
    default:
      return "grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3";
  }
}

function SpeakerAvatar({
  speaker,
  sizeClass,
  textClass,
  clash,
}: {
  speaker: SpeakerItem;
  sizeClass: string;
  textClass: string;
  clash: boolean;
}) {
  const safeAvatar = sanitizeAssetUrl(speaker.avatarUrl);
  if (safeAvatar) {
    return (
      <div
        className={`shrink-0 overflow-hidden ${sizeClass}`}
        style={{
          borderRadius: "var(--lp-radius-md)",
          border: "1px solid var(--lp-section-border)",
          backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 6%, transparent)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={safeAvatar}
          alt={speaker.academicTitle ? `${speaker.academicTitle} ${speaker.name}` : speaker.name}
          className="h-full w-full object-cover object-top"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center font-bold tracking-tight ${sizeClass} ${textClass}`}
      style={{
        borderRadius: "var(--lp-radius-md)",
        fontFamily: "var(--lp-font-display)",
        backgroundColor: clash
          ? "color-mix(in srgb, var(--lp-section-fg) 14%, transparent)"
          : "color-mix(in srgb, var(--lp-primary) 13%, var(--lp-section-surface))",
        color: clash ? "var(--lp-section-fg)" : "var(--lp-primary)",
        border: "1px solid var(--lp-section-border)",
      }}
    >
      {getInitials(speaker.name)}
    </div>
  );
}

export function SpeakersBlock({
  section,
  ctx,
}: {
  section: SpeakersSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const alignCenter = style.align === "center";
  const clash = isPrimaryClashing(style, ctx.config.theme.colors.primary);
  const accentColor = clash ? "var(--lp-accent)" : "var(--lp-primary)";

  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const activeSpeaker =
    data.showBioModal && activeSpeakerId
      ? data.items.find((s) => s.id === activeSpeakerId) ?? null
      : null;

  useEffect(() => {
    if (!activeSpeaker) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveSpeakerId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeSpeaker]);

  const canOpenModal = (speaker: SpeakerItem) =>
    Boolean(data.showBioModal && (speaker.bio || speaker.topic || speaker.organization));

  const renderGridCard = (speaker: SpeakerItem) => {
    const clickable = canOpenModal(speaker);
    return (
      <article
        key={speaker.id}
        className="flex flex-col justify-between p-5 @sm:p-6 transition-transform duration-200 hover:-translate-y-0.5"
        style={{
          borderRadius: "var(--lp-radius-lg)",
          backgroundColor: "var(--lp-section-surface)",
          border: "1px solid var(--lp-section-border)",
        }}
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <SpeakerAvatar
              speaker={speaker}
              sizeClass="h-20 w-20 @sm:h-24 @sm:w-24"
              textClass="text-xl @sm:text-2xl"
              clash={clash}
            />
            {speaker.featured ? (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold"
                style={{
                  borderRadius: "9999px",
                  backgroundColor: "color-mix(in srgb, var(--lp-accent) 16%, transparent)",
                  color: clash ? "var(--lp-section-fg)" : "var(--lp-accent)",
                }}
              >
                <LandingIcon name="star" size={12} />
                <span>Chính</span>
              </span>
            ) : null}
          </div>

          <div className="space-y-1">
            {speaker.academicTitle ? (
              <p
                className="text-xs font-bold uppercase tracking-[0.12em]"
                style={{ color: accentColor }}
              >
                {speaker.academicTitle}
              </p>
            ) : null}
            <h3
              className="text-lg font-bold leading-snug"
              style={{
                fontFamily: "var(--lp-font-display)",
                color: "var(--lp-section-fg)",
              }}
            >
              {speaker.name}
            </h3>
            {speaker.role ? (
              <p
                className="text-sm font-medium"
                style={{ color: "var(--lp-section-fg)" }}
              >
                {speaker.role}
              </p>
            ) : null}
            {speaker.organization ? (
              <p
                className="text-xs @sm:text-sm leading-snug"
                style={{ color: "var(--lp-section-muted)" }}
              >
                {speaker.organization}
              </p>
            ) : null}
          </div>

          {speaker.topic ? (
            <div
              className="px-3.5 py-2.5 text-xs @sm:text-sm leading-snug"
              style={{
                borderRadius: "var(--lp-radius-sm)",
                backgroundColor:
                  "color-mix(in srgb, var(--lp-section-fg) 5%, transparent)",
                borderLeft: `2px solid ${accentColor}`,
                color: "var(--lp-section-fg)",
              }}
            >
              <span
                className="block text-[10px] font-semibold uppercase tracking-wider mb-0.5"
                style={{ color: "var(--lp-section-muted)" }}
              >
                Chuyên đề báo cáo
              </span>
              {speaker.topic}
            </div>
          ) : null}
        </div>

        {clickable ? (
          <div className="mt-4 pt-3" style={{ borderTop: "1px solid var(--lp-section-border)" }}>
            <button
              type="button"
              onClick={() => setActiveSpeakerId(speaker.id)}
              className="inline-flex items-center gap-1 text-xs font-semibold transition-opacity hover:opacity-80 cursor-pointer"
              style={{ color: accentColor }}
            >
              <span>Xem tiểu sử</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </article>
    );
  };

  // Partition for featured_keynotes variant
  const explicitFeatured = data.items.filter((s) => s.featured);
  const keynotes =
    data.variant === "featured_keynotes"
      ? explicitFeatured.length > 0
        ? explicitFeatured
        : data.items.slice(0, 2)
      : [];
  const keynoteIds = new Set(keynotes.map((k) => k.id));
  const remainingSpeakers =
    data.variant === "featured_keynotes"
      ? data.items.filter((s) => !keynoteIds.has(s.id))
      : data.items;

  return (
    <div className="space-y-8 @sm:space-y-10">
      {(data.eyebrow || data.heading || data.subheading) && (
        <div
          className={`space-y-3 ${
            alignCenter ? "mx-auto max-w-3xl text-center" : "max-w-3xl text-left"
          }`}
        >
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
      )}

      {data.items.length === 0 ? (
        ctx.editorMode ? (
          <div
            className="p-8 text-center text-sm"
            style={{
              borderRadius: "var(--lp-radius-lg)",
              border: "1.5px dashed var(--lp-section-border)",
              color: "var(--lp-section-muted)",
            }}
          >
            Thêm báo cáo viên / ban chủ tọa trong bảng chỉnh sửa bên phải.
          </div>
        ) : null
      ) : data.variant === "compact_list" ? (
        <div className="grid grid-cols-1 gap-3.5 @3xl:grid-cols-2">
          {data.items.map((speaker) => {
            const clickable = canOpenModal(speaker);
            return (
              <article
                key={speaker.id}
                className="flex items-start gap-4 p-4 @sm:p-5"
                style={{
                  borderRadius: "var(--lp-radius-lg)",
                  backgroundColor: "var(--lp-section-surface)",
                  border: "1px solid var(--lp-section-border)",
                }}
              >
                <SpeakerAvatar
                  speaker={speaker}
                  sizeClass="h-14 w-14 @sm:h-16 @sm:w-16"
                  textClass="text-base @sm:text-lg"
                  clash={clash}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {speaker.academicTitle ? (
                        <span
                          className="block text-[11px] font-bold uppercase tracking-[0.12em]"
                          style={{ color: accentColor }}
                        >
                          {speaker.academicTitle}
                        </span>
                      ) : null}
                      <h3
                        className="text-base font-bold leading-snug"
                        style={{
                          fontFamily: "var(--lp-font-display)",
                          color: "var(--lp-section-fg)",
                        }}
                      >
                        {speaker.name}
                      </h3>
                    </div>
                    {clickable ? (
                      <button
                        type="button"
                        onClick={() => setActiveSpeakerId(speaker.id)}
                        aria-label={`Xem tiểu sử ${speaker.name}`}
                        className="shrink-0 p-1.5 transition-opacity hover:opacity-75 cursor-pointer"
                        style={{
                          borderRadius: "var(--lp-radius-sm)",
                          backgroundColor:
                            "color-mix(in srgb, var(--lp-section-fg) 7%, transparent)",
                          color: "var(--lp-section-fg)",
                        }}
                      >
                        <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                  {(speaker.role || speaker.organization) && (
                    <p
                      className="text-xs @sm:text-sm leading-snug"
                      style={{ color: "var(--lp-section-muted)" }}
                    >
                      {[speaker.role, speaker.organization].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {speaker.topic ? (
                    <p
                      className="pt-1 text-xs font-medium leading-snug"
                      style={{ color: "var(--lp-section-fg)" }}
                    >
                      Chuyên đề: {speaker.topic}
                    </p>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : data.variant === "featured_keynotes" ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-5 @4xl:grid-cols-2">
            {keynotes.map((speaker) => {
              const clickable = canOpenModal(speaker);
              return (
                <article
                  key={speaker.id}
                  className="relative overflow-hidden flex flex-col gap-5 p-6 @xl:flex-row @xl:items-start"
                  style={{
                    borderRadius: "var(--lp-radius-lg)",
                    backgroundColor: "var(--lp-section-surface)",
                    border: "1px solid var(--lp-section-border)",
                  }}
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-1"
                    style={{ backgroundColor: "var(--lp-accent)" }}
                  />
                  <SpeakerAvatar
                    speaker={speaker}
                    sizeClass="h-24 w-24 @sm:h-28 @sm:w-28"
                    textClass="text-2xl"
                    clash={clash}
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider"
                      style={{
                        borderRadius: "9999px",
                        backgroundColor:
                          "color-mix(in srgb, var(--lp-accent) 16%, transparent)",
                        color: clash ? "var(--lp-section-fg)" : "var(--lp-accent)",
                      }}
                    >
                      <LandingIcon name="star" size={12} />
                      <span>Diễn giả chính</span>
                    </span>
                    <div>
                      {speaker.academicTitle ? (
                        <p
                          className="text-xs font-bold uppercase tracking-[0.12em]"
                          style={{ color: accentColor }}
                        >
                          {speaker.academicTitle}
                        </p>
                      ) : null}
                      <h3
                        className="text-xl font-bold leading-snug"
                        style={{
                          fontFamily: "var(--lp-font-display)",
                          color: "var(--lp-section-fg)",
                        }}
                      >
                        {speaker.name}
                      </h3>
                    </div>
                    {(speaker.role || speaker.organization) && (
                      <p
                        className="text-sm leading-snug"
                        style={{ color: "var(--lp-section-muted)" }}
                      >
                        {[speaker.role, speaker.organization].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    {speaker.topic ? (
                      <p
                        className="text-sm font-medium leading-snug"
                        style={{ color: "var(--lp-section-fg)" }}
                      >
                        Chuyên đề: {speaker.topic}
                      </p>
                    ) : null}
                    {speaker.bio ? (
                      <p
                        className="line-clamp-3 text-xs @sm:text-sm leading-relaxed"
                        style={{ color: "var(--lp-section-muted)" }}
                      >
                        {speaker.bio}
                      </p>
                    ) : null}
                    {clickable ? (
                      <button
                        type="button"
                        onClick={() => setActiveSpeakerId(speaker.id)}
                        className="pt-1 inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
                        style={{ color: accentColor }}
                      >
                        <span>Xem đầy đủ tiểu sử</span>
                        <ChevronRight size={14} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>

          {remainingSpeakers.length > 0 ? (
            <div className={`grid gap-4 @sm:gap-5 ${getGridClass(data.columns)}`}>
              {remainingSpeakers.map((speaker) => renderGridCard(speaker))}
            </div>
          ) : null}
        </div>
      ) : (
        /* Variant: Grid (Default) */
        <div className={`grid gap-4 @sm:gap-5 ${getGridClass(data.columns)}`}>
          {data.items.map((speaker) => renderGridCard(speaker))}
        </div>
      )}

      {/* Accessible Speaker Bio Modal */}
      {activeSpeaker ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`speaker-modal-title-${section.id}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(9, 15, 26, 0.68)" }}
          onClick={() => setActiveSpeakerId(null)}
        >
          <div
            className="relative max-h-[85vh] w-full max-w-lg overflow-y-auto p-6 @sm:p-7 shadow-2xl"
            style={{
              borderRadius: "var(--lp-radius-lg)",
              backgroundColor: "var(--lp-surface)",
              color: "var(--lp-text)",
              border: "1px solid var(--lp-border)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => setActiveSpeakerId(null)}
              aria-label="Đóng thông tin diễn giả"
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center transition-opacity hover:opacity-75 cursor-pointer"
              style={{
                borderRadius: "var(--lp-radius-sm)",
                backgroundColor: "var(--lp-surface-alt)",
                color: "var(--lp-text)",
                border: "1px solid var(--lp-border)",
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>

            <div className="flex items-start gap-4 pr-10">
              <SpeakerAvatar
                speaker={activeSpeaker}
                sizeClass="h-20 w-20"
                textClass="text-2xl"
                clash={false}
              />
              <div className="space-y-1">
                {activeSpeaker.academicTitle ? (
                  <p
                    className="text-xs font-bold uppercase tracking-[0.12em]"
                    style={{ color: "var(--lp-primary)" }}
                  >
                    {activeSpeaker.academicTitle}
                  </p>
                ) : null}
                <h3
                  id={`speaker-modal-title-${section.id}`}
                  className="text-xl font-bold leading-snug"
                  style={{
                    fontFamily: "var(--lp-font-display)",
                    color: "var(--lp-text)",
                  }}
                >
                  {activeSpeaker.name}
                </h3>
                {activeSpeaker.role ? (
                  <p className="text-sm font-medium" style={{ color: "var(--lp-text)" }}>
                    {activeSpeaker.role}
                  </p>
                ) : null}
                {activeSpeaker.organization ? (
                  <p className="text-sm" style={{ color: "var(--lp-muted)" }}>
                    {activeSpeaker.organization}
                  </p>
                ) : null}
              </div>
            </div>

            {activeSpeaker.topic ? (
              <div
                className="mt-5 p-4 text-sm"
                style={{
                  borderRadius: "var(--lp-radius-md)",
                  backgroundColor: "var(--lp-surface-alt)",
                  borderLeft: "3px solid var(--lp-primary)",
                }}
              >
                <p
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--lp-muted)" }}
                >
                  Chuyên đề báo cáo
                </p>
                <p className="mt-1 font-semibold" style={{ color: "var(--lp-text)" }}>
                  {activeSpeaker.topic}
                </p>
              </div>
            ) : null}

            {activeSpeaker.bio ? (
              <div className="mt-5 space-y-2">
                <p
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--lp-muted)" }}
                >
                  Tiểu sử chuyên môn
                </p>
                <p
                  className="whitespace-pre-line text-sm leading-relaxed"
                  style={{ color: "var(--lp-text)" }}
                >
                  {activeSpeaker.bio}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
