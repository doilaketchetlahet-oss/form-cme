"use client";

import { CalendarDays, MapPin } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  formatVietnamDateRange,
  HSCC_DEFAULT_ASSETS,
  sanitizeHsccImageUrl,
  type HsccEditableElementId,
  type HsccSiteConfig,
} from "@/lib/hscc";
import { buildEditableProps } from "./edit-utils";

export interface HsccHeroProps {
  config: HsccSiteConfig;
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function computeRemaining(targetTime: number) {
  const diff = Math.max(0, targetTime - Date.now());
  return {
    days: Math.floor(diff / DAY_MS),
    hours: Math.floor((diff % DAY_MS) / HOUR_MS),
    minutes: Math.floor((diff % HOUR_MS) / MINUTE_MS),
    seconds: Math.floor((diff % MINUTE_MS) / SECOND_MS),
  };
}

function HeroCountdown({
  targetIso,
  editMode,
  activeElement,
  onSelectElement,
}: {
  targetIso: string;
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}) {
  const targetTime = useMemo(() => {
    const parsed = Date.parse(targetIso);
    return Number.isNaN(parsed) ? 0 : parsed;
  }, [targetIso]);

  const [remaining, setRemaining] = useState<{
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
  } | null>(null);

  useEffect(() => {
    if (!targetTime) return;
    const tick = () => setRemaining(computeRemaining(targetTime));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [targetTime]);

  if (!targetTime) return null;

  const cells = [
    { label: "Ngày", value: remaining ? String(remaining.days).padStart(2, "0") : "--" },
    { label: "Giờ", value: remaining ? String(remaining.hours).padStart(2, "0") : "--" },
    { label: "Phút", value: remaining ? String(remaining.minutes).padStart(2, "0") : "--" },
    { label: "Giây", value: remaining ? String(remaining.seconds).padStart(2, "0") : "--" },
  ];

  return (
    <div
      {...buildEditableProps("hero-countdown", { editMode, activeElement, onSelectElement })}
      className="mx-auto mt-5 max-w-md rounded-2xl border bg-white/90 px-3 py-3 shadow-sm backdrop-blur-sm @2xl:mt-6 @2xl:px-4 @2xl:py-3.5"
      style={{ borderColor: "var(--hscc-card-border)" }}
    >
      <p
        className="text-[11px] font-black uppercase tracking-wider"
        style={{ color: "var(--hscc-primary)" }}
      >
        Đếm ngược tới ngày khai mạc
      </p>
      <div className="mt-2.5 grid grid-cols-4 gap-1.5 @2xl:gap-2">
        {cells.map((cell) => (
          <div
            key={cell.label}
            className="rounded-xl border px-1.5 py-2 text-center"
            style={{
              backgroundColor: "var(--hscc-soft-surface)",
              borderColor: "var(--hscc-row-border)",
            }}
          >
            <div
              suppressHydrationWarning
              className="text-lg font-black leading-none tabular-nums @md:text-xl @2xl:text-2xl"
              style={{ color: "var(--hscc-crimson)" }}
            >
              {cell.value}
            </div>
            <div
              className="mt-1 text-[10px] font-black uppercase tracking-wide"
              style={{ color: "var(--hscc-primary-dark)" }}
            >
              {cell.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HsccHero({
  config,
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccHeroProps) {
  const editOpts = { editMode, activeElement, onSelectElement };
  const heroBgUrl =
    sanitizeHsccImageUrl(config.hero.imageUrl, HSCC_DEFAULT_ASSETS.heroImage)
    || HSCC_DEFAULT_ASSETS.heroImage;

  const dateLabel =
    config.hero.dateLabel?.trim()
    || formatVietnamDateRange(config.hero.startDate, config.hero.endDate);

  const venuePrimary = [config.hero.venueName?.trim(), config.hero.venueCity?.trim()]
    .filter(Boolean)
    .join(" - ");

  return (
    <section
      {...buildEditableProps("hero-image", editOpts)}
      className="relative isolate overflow-hidden border-b"
      style={{
        backgroundColor: "var(--hscc-page-bg)",
        borderColor: "var(--hscc-navbar-border)",
      }}
    >
      {/* Top Hero Banner Image */}
      <div
        className="absolute inset-x-0 top-0 -z-30 h-[50%] bg-cover bg-center @2xl:h-[60%] @5xl:h-[64%]"
        style={{ backgroundImage: `url("${heroBgUrl.replace(/"/g, "%22")}")` }}
        aria-hidden="true"
      />
      {/* Botanical Translucent Fade Layers */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 -z-20 h-[56%] @2xl:h-[66%]"
        style={{
          background:
            "linear-gradient(180deg, color-mix(in srgb, var(--hscc-navbar-bg) 36%, transparent) 0%, color-mix(in srgb, var(--hscc-navbar-bg) 8%, transparent) 42%, color-mix(in srgb, var(--hscc-page-bg) 86%, transparent) 100%)",
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-[38%] -z-10 h-72"
        style={{
          background:
            "linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--hscc-page-bg) 90%, transparent) 42%, var(--hscc-page-bg) 100%)",
        }}
        aria-hidden="true"
      />
      {/* Signature Angled Decorative Ribbons */}
      <div
        className="pointer-events-none absolute inset-x-0 top-[45%] -z-10 h-20 -rotate-2 bg-white/55 shadow-[0_-10px_28px_rgba(255,255,255,.3)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-[47%] -z-10 h-16 -rotate-3"
        style={{
          backgroundColor: "color-mix(in srgb, var(--hscc-overview-cell) 35%, transparent)",
        }}
        aria-hidden="true"
      />

      {/* Centered Bottom-Anchored Conference Title Block */}
      <div className="mx-auto flex min-h-[480px] max-w-6xl flex-col justify-end px-4 pb-8 pt-40 text-center @2xl:min-h-[640px] @2xl:px-6 @2xl:pb-12 @2xl:pt-[20rem] @5xl:min-h-[780px] @5xl:px-8 @5xl:pb-14 @5xl:pt-[27rem]">
        <div className="mx-auto w-full max-w-5xl">
          {config.hero.eyebrow || editMode ? (
            <p
              {...buildEditableProps("hero-eyebrow", editOpts)}
              className="hscc-title mx-auto mb-3 max-w-4xl text-balance text-[clamp(0.75rem,2.3cqi,1.3rem)] uppercase leading-[1.35] [text-shadow:0_1px_6px_rgba(255,255,255,.95),0_1px_0_rgba(255,255,255,.9)] @2xl:mb-4"
              style={{ color: "var(--hscc-blue)" }}
            >
              {config.hero.eyebrow || "Thêm dòng tiêu đề phụ..."}
            </p>
          ) : null}

          <h1
            {...buildEditableProps("hero-title", editOpts)}
            className="hscc-title text-balance text-[clamp(1.3rem,4.2cqi,3.15rem)] uppercase leading-[1.24] [text-shadow:0_2px_0_rgba(255,255,255,.92)] @2xl:leading-[1.2] @5xl:leading-[1.16]"
            style={{ color: "var(--hscc-crimson)" }}
          >
            <span className="block">{config.hero.titleLine1 || "Hội nghị Khoa học Thường niên"}</span>
            {config.hero.titleLine2 ? (
              <span className="mt-1 block text-[.78em]">{config.hero.titleLine2}</span>
            ) : null}
          </h1>

          {config.hero.description ? (
            <p
              {...buildEditableProps("hero-description", editOpts)}
              className="mx-auto mt-3.5 max-w-3xl whitespace-pre-line text-sm font-medium leading-6 @2xl:mt-4 @2xl:text-base @2xl:leading-7"
              style={{ color: "var(--hscc-ink)" }}
            >
              {config.hero.description}
            </p>
          ) : editMode ? (
            <p
              {...buildEditableProps("hero-description", editOpts)}
              className="mx-auto mt-4 max-w-2xl text-xs font-semibold italic opacity-60"
              style={{ color: "var(--hscc-muted)" }}
            >
              Nhấp để thêm mô tả ngắn cho hội nghị...
            </p>
          ) : null}

          {/* Signature 3-Dot Gold Divider */}
          <div className="mt-5 flex justify-center gap-1.5" aria-hidden="true">
            <span className="h-3 w-3 rounded-full bg-[#f57c20]" />
            <span className="h-3 w-3 rounded-full bg-[#f8b84e]" />
            <span className="h-3 w-3 rounded-full bg-[#f1d680]" />
          </div>

          {/* Date & Venue Metadata */}
          <div
            {...buildEditableProps("hero-meta", editOpts)}
            className="mx-auto mt-5 grid max-w-3xl gap-2.5 text-left @2xl:mt-6 @2xl:gap-3 @2xl:text-center"
            style={{ color: "var(--hscc-primary-dark)" }}
          >
            <p className="flex items-start gap-2.5 text-sm font-semibold leading-snug @2xl:justify-center @2xl:gap-3 @2xl:text-lg @5xl:text-xl">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-[#ef8b22] @2xl:mt-1 @2xl:h-5 @2xl:w-5" aria-hidden="true" />
              <span className="min-w-0 break-words">
                Thời gian: Ngày <strong className="tabular-nums">{dateLabel}</strong>
              </span>
            </p>
            {venuePrimary || config.hero.venueAddress ? (
              <p className="flex items-start gap-2.5 text-sm font-semibold leading-snug @2xl:justify-center @2xl:gap-3 @2xl:text-lg @5xl:text-xl">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#ef8b22] @2xl:mt-1 @2xl:h-5 @2xl:w-5" aria-hidden="true" />
                <span className="min-w-0 break-words">
                  Địa điểm: <strong>{venuePrimary || config.hero.venueAddress}</strong>
                  {venuePrimary && config.hero.venueAddress ? (
                    <>
                      <br />
                      <span className="text-xs font-medium @2xl:text-sm @5xl:text-base">{config.hero.venueAddress}</span>
                    </>
                  ) : null}
                </span>
              </p>
            ) : null}
          </div>

          {/* Optional Live Hydration-Safe Countdown */}
          {config.hero.showCountdown ? (
            <HeroCountdown
              targetIso={config.hero.countdownTargetIso || `${config.hero.startDate}T08:00:00+07:00`}
              editMode={editMode}
              activeElement={activeElement}
              onSelectElement={onSelectElement}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
