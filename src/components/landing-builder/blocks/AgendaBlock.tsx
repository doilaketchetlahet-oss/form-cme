"use client";

import type { CSSProperties, MouseEvent } from "react";
import { Fragment, useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import { LandingIcon } from "@/lib/landing/icons";
import { getContrastRatio, sanitizeAssetUrl } from "@/lib/landing/sanitize";
import type {
  AgendaItem,
  AgendaSection,
  AgendaSessionTag,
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

const TAG_LABELS: Record<AgendaSessionTag, string> = {
  keynote: "Phiên toàn thể",
  session: "Chuyên đề",
  registration: "Đón tiếp",
  break: "Giải lao",
  gala: "Gala Dinner",
};

function getTagStyle(tag: AgendaSessionTag, clash: boolean): CSSProperties {
  switch (tag) {
    case "keynote":
      return {
        backgroundColor: "color-mix(in srgb, var(--lp-accent) 18%, transparent)",
        color: clash ? "var(--lp-section-fg)" : "var(--lp-accent)",
        border: "1px solid color-mix(in srgb, var(--lp-accent) 34%, transparent)",
      };
    case "gala":
      return {
        backgroundColor: "color-mix(in srgb, var(--lp-accent) 22%, transparent)",
        color: clash ? "var(--lp-section-fg)" : "var(--lp-accent)",
        border: "1px solid color-mix(in srgb, var(--lp-accent) 42%, transparent)",
      };
    case "session":
      return clash
        ? {
            backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 14%, transparent)",
            color: "var(--lp-section-fg)",
            border: "1px solid color-mix(in srgb, var(--lp-section-fg) 26%, transparent)",
          }
        : {
            backgroundColor: "color-mix(in srgb, var(--lp-primary) 13%, transparent)",
            color: "var(--lp-primary)",
            border: "1px solid color-mix(in srgb, var(--lp-primary) 26%, transparent)",
          };
    case "registration":
    case "break":
    default:
      return {
        backgroundColor: "color-mix(in srgb, var(--lp-section-fg) 8%, transparent)",
        color: "var(--lp-section-muted)",
        border: "1px solid var(--lp-section-border)",
      };
  }
}

function formatTimeRange(startTime: string, endTime: string): string {
  const s = startTime.trim();
  const e = endTime.trim();
  if (s && e) return `${s} – ${e}`;
  return s || e || "";
}

export function AgendaBlock({
  section,
  ctx,
}: {
  section: AgendaSection;
  ctx: LandingRenderContext;
}) {
  const { data, style } = section;
  const alignCenter = style.align === "center";
  const isStaticEditor = Boolean(ctx.editorMode && !ctx.interactivePreview);
  const clash = isPrimaryClashing(style, ctx.config.theme.colors.primary);
  const accentColor = clash ? "var(--lp-accent)" : "var(--lp-primary)";

  const [selectedDayId, setSelectedDayId] = useState<string>(data.days[0]?.id ?? "");
  const [trackByDay, setTrackByDay] = useState<Record<string, string>>({});
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const activeDay =
    data.days.find((d) => d.id === selectedDayId) ?? data.days[0] ?? null;

  const availableTracks: string[] = [];
  if (activeDay) {
    const seen = new Set<string>();
    const addTrack = (val?: string) => {
      const cleaned = val?.trim();
      if (cleaned && !seen.has(cleaned)) {
        seen.add(cleaned);
        availableTracks.push(cleaned);
      }
    };
    activeDay.tracks.forEach(addTrack);
    activeDay.items.forEach((it) => {
      if (it.track) addTrack(it.track);
      else if (it.hall) addTrack(it.hall);
    });
  }

  const rawSelectedTrack = activeDay ? trackByDay[activeDay.id] ?? "__all__" : "__all__";
  const activeTrack =
    rawSelectedTrack !== "__all__" && availableTracks.includes(rawSelectedTrack)
      ? rawSelectedTrack
      : "__all__";

  const filteredItems: AgendaItem[] = activeDay
    ? activeTrack === "__all__"
      ? activeDay.items
      : activeDay.items.filter(
          (it) =>
            it.track?.trim() === activeTrack || it.hall?.trim() === activeTrack,
        )
    : [];

  const safeBrochureUrl = sanitizeAssetUrl(data.brochurePdfUrl);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleBrochureClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (isStaticEditor) {
      e.preventDefault();
    }
  };

  const renderTagBadge = (tag?: AgendaSessionTag) => {
    if (!tag) return null;
    return (
      <span
        className="inline-flex shrink-0 items-center px-2.5 py-0.5 text-[11px] font-semibold"
        style={{
          borderRadius: "9999px",
          ...getTagStyle(tag, clash),
        }}
      >
        {TAG_LABELS[tag]}
      </span>
    );
  };

  return (
    <div className="space-y-7 @sm:space-y-9">
      {/* Header + Brochure CTA */}
      <div
        className={`flex flex-col gap-5 ${
          alignCenter
            ? "items-center text-center"
            : "@2xl:flex-row @2xl:items-end @2xl:justify-between"
        }`}
      >
        <div className={`space-y-2.5 ${alignCenter ? "max-w-3xl" : "max-w-2xl"}`}>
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

        {safeBrochureUrl ? (
          <a
            href={safeBrochureUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleBrochureClick}
            className="inline-flex shrink-0 items-center gap-2 px-4 py-2.5 text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{
              borderRadius:
                ctx.config.theme.buttonStyle === "pill"
                  ? "9999px"
                  : "var(--lp-radius-btn)",
              backgroundColor: "var(--lp-section-surface)",
              color: "var(--lp-section-fg)",
              border: "1px solid var(--lp-section-border)",
            }}
          >
            <Download size={16} aria-hidden="true" />
            <span>Tải chương trình (PDF)</span>
          </a>
        ) : null}
      </div>

      {/* Day Tabs & Track Filter Bar */}
      {activeDay ? (
        <div className="space-y-4">
          {data.days.length > 1 ? (
            <div
              role="tablist"
              aria-label="Chọn ngày chương trình"
              className={`flex flex-wrap gap-2 ${alignCenter ? "justify-center" : ""}`}
            >
              {data.days.map((day) => {
                const isActive = day.id === activeDay.id;
                return (
                  <button
                    key={day.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setSelectedDayId(day.id)}
                    className="flex flex-col items-start px-4 py-2.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 cursor-pointer"
                    style={{
                      borderRadius: "var(--lp-radius-md)",
                      backgroundColor: isActive
                        ? clash
                          ? "var(--lp-primary-fg)"
                          : "var(--lp-primary)"
                        : "var(--lp-section-surface)",
                      color: isActive
                        ? clash
                          ? "var(--lp-primary)"
                          : "var(--lp-primary-fg)"
                        : "var(--lp-section-fg)",
                      border: `1px solid ${
                        isActive ? "transparent" : "var(--lp-section-border)"
                      }`,
                    }}
                  >
                    <span className="text-sm font-bold leading-snug">{day.label}</span>
                    {day.dateLabel ? (
                      <span
                        className="mt-0.5 text-xs tabular-nums"
                        style={{
                          opacity: isActive ? 0.85 : 0.72,
                        }}
                      >
                        {day.dateLabel}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : activeDay.label || activeDay.dateLabel ? (
            <div
              className={`flex flex-wrap items-center gap-2.5 text-sm font-semibold ${
                alignCenter ? "justify-center" : ""
              }`}
              style={{ color: "var(--lp-section-fg)" }}
            >
              <LandingIcon name="calendar" size={16} />
              <span>{activeDay.label}</span>
              {activeDay.dateLabel ? (
                <span
                  className="tabular-nums font-medium"
                  style={{ color: "var(--lp-section-muted)" }}
                >
                  · {activeDay.dateLabel}
                </span>
              ) : null}
            </div>
          ) : null}

          {availableTracks.length > 1 ? (
            <div
              className={`flex flex-wrap items-center gap-2 ${
                alignCenter ? "justify-center" : ""
              }`}
              role="group"
              aria-label="Lọc theo hội trường hoặc chuyên đề"
            >
              <button
                type="button"
                aria-pressed={activeTrack === "__all__"}
                onClick={() =>
                  setTrackByDay((prev) => ({ ...prev, [activeDay.id]: "__all__" }))
                }
                className="px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  borderRadius: "9999px",
                  backgroundColor:
                    activeTrack === "__all__"
                      ? clash
                        ? "color-mix(in srgb, var(--lp-section-fg) 20%, transparent)"
                        : "color-mix(in srgb, var(--lp-primary) 15%, transparent)"
                      : "transparent",
                  color:
                    activeTrack === "__all__"
                      ? clash
                        ? "var(--lp-section-fg)"
                        : "var(--lp-primary)"
                      : "var(--lp-section-muted)",
                  border: `1px solid ${
                    activeTrack === "__all__"
                      ? clash
                        ? "color-mix(in srgb, var(--lp-section-fg) 35%, transparent)"
                        : "color-mix(in srgb, var(--lp-primary) 38%, transparent)"
                      : "var(--lp-section-border)"
                  }`,
                }}
              >
                Tất cả ({activeDay.items.length})
              </button>
              {availableTracks.map((track) => {
                const selected = activeTrack === track;
                return (
                  <button
                    key={track}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      setTrackByDay((prev) => ({ ...prev, [activeDay.id]: track }))
                    }
                    className="px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                    style={{
                      borderRadius: "9999px",
                      backgroundColor: selected
                        ? clash
                          ? "color-mix(in srgb, var(--lp-section-fg) 20%, transparent)"
                          : "color-mix(in srgb, var(--lp-primary) 15%, transparent)"
                        : "transparent",
                      color: selected
                        ? clash
                          ? "var(--lp-section-fg)"
                          : "var(--lp-primary)"
                        : "var(--lp-section-muted)",
                      border: `1px solid ${
                        selected
                          ? clash
                            ? "color-mix(in srgb, var(--lp-section-fg) 35%, transparent)"
                            : "color-mix(in srgb, var(--lp-primary) 38%, transparent)"
                          : "var(--lp-section-border)"
                      }`,
                    }}
                  >
                    {track}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Schedule Content */}
      {!activeDay || filteredItems.length === 0 ? (
        <div
          className="p-8 text-center text-sm"
          style={{
            borderRadius: "var(--lp-radius-lg)",
            border: "1.5px dashed var(--lp-section-border)",
            color: "var(--lp-section-muted)",
          }}
        >
          Chưa có phiên báo cáo nào trong mục này.
        </div>
      ) : data.variant === "cards" ? (
        <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2">
          {filteredItems.map((item) => {
            const isExpanded = Boolean(expandedIds[item.id]);
            const timeLabel = formatTimeRange(item.startTime, item.endTime);
            return (
              <article
                key={item.id}
                className="flex flex-col justify-between p-5 @sm:p-6"
                style={{
                  borderRadius: "var(--lp-radius-lg)",
                  backgroundColor: "var(--lp-section-surface)",
                  border: "1px solid var(--lp-section-border)",
                }}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold tabular-nums"
                      style={{
                        borderRadius: "var(--lp-radius-sm)",
                        backgroundColor:
                          "color-mix(in srgb, var(--lp-section-fg) 7%, transparent)",
                        color: "var(--lp-section-fg)",
                      }}
                    >
                      <LandingIcon name="clock" size={13} />
                      <span>{timeLabel}</span>
                    </span>
                    {renderTagBadge(item.tag)}
                  </div>

                  <h3
                    className="text-base @sm:text-lg font-bold leading-snug"
                    style={{
                      fontFamily: "var(--lp-font-display)",
                      color: "var(--lp-section-fg)",
                    }}
                  >
                    {item.title}
                  </h3>

                  {(item.hall || item.speakerNames) && (
                    <div
                      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs @sm:text-sm"
                      style={{ color: "var(--lp-section-muted)" }}
                    >
                      {item.hall ? (
                        <span className="inline-flex items-center gap-1.5">
                          <LandingIcon name="building-2" size={14} />
                          <span>{item.hall}</span>
                        </span>
                      ) : null}
                      {item.speakerNames ? (
                        <span className="inline-flex items-center gap-1.5">
                          <LandingIcon name="mic" size={14} />
                          <span>{item.speakerNames}</span>
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>

                {item.description ? (
                  <div className="mt-4 pt-3" style={{ borderTop: "1px solid var(--lp-section-border)" }}>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpanded(item.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                      style={{ color: accentColor }}
                    >
                      <span>{isExpanded ? "Thu gọn mô tả" : "Xem chi tiết phiên"}</span>
                      <ChevronDown
                        size={14}
                        aria-hidden="true"
                        className={`transition-transform duration-200 ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isExpanded ? (
                      <p
                        className="mt-2.5 text-sm leading-relaxed"
                        style={{ color: "var(--lp-section-muted)" }}
                      >
                        {item.description}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : data.variant === "compact_table" ? (
        <div
          className="overflow-x-auto"
          style={{
            borderRadius: "var(--lp-radius-lg)",
            backgroundColor: "var(--lp-section-surface)",
            border: "1px solid var(--lp-section-border)",
          }}
        >
          <table className="w-full min-w-[580px] border-collapse text-left text-sm">
            <thead>
              <tr
                style={{
                  borderBottom: "1px solid var(--lp-section-border)",
                  backgroundColor:
                    "color-mix(in srgb, var(--lp-section-fg) 4%, transparent)",
                }}
              >
                <th
                  className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--lp-section-muted)" }}
                >
                  Thời gian
                </th>
                <th
                  className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--lp-section-muted)" }}
                >
                  Nội dung phiên & Báo cáo viên
                </th>
                <th
                  className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--lp-section-muted)" }}
                >
                  Hội trường
                </th>
                <th
                  className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--lp-section-muted)" }}
                >
                  Phân loại
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item, idx) => {
                const isExpanded = Boolean(expandedIds[item.id]);
                const timeLabel = formatTimeRange(item.startTime, item.endTime);
                return (
                  <Fragment key={item.id}>
                    <tr
                      style={{
                        borderTop:
                          idx === 0 ? undefined : "1px solid var(--lp-section-border)",
                      }}
                    >
                      <td
                        className="whitespace-nowrap px-4 py-4 align-top font-semibold tabular-nums"
                        style={{ color: "var(--lp-section-fg)" }}
                      >
                        {timeLabel}
                      </td>
                      <td className="px-4 py-4 align-top">
                        <div className="space-y-1">
                          <p
                            className="font-semibold leading-snug"
                            style={{ color: "var(--lp-section-fg)" }}
                          >
                            {item.title}
                          </p>
                          {item.speakerNames ? (
                            <p
                              className="text-xs"
                              style={{ color: "var(--lp-section-muted)" }}
                            >
                              {item.speakerNames}
                            </p>
                          ) : null}
                          {item.description ? (
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => toggleExpanded(item.id)}
                              className="mt-1 inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
                              style={{ color: accentColor }}
                            >
                              <span>{isExpanded ? "Thu gọn" : "Chi tiết"}</span>
                              <ChevronDown
                                size={13}
                                aria-hidden="true"
                                className={`transition-transform duration-200 ${
                                  isExpanded ? "rotate-180" : ""
                                }`}
                              />
                            </button>
                          ) : null}
                        </div>
                      </td>
                      <td
                        className="whitespace-nowrap px-4 py-4 align-top text-xs @sm:text-sm"
                        style={{ color: "var(--lp-section-muted)" }}
                      >
                        {item.hall || item.track || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 align-top">
                        {renderTagBadge(item.tag)}
                      </td>
                    </tr>
                    {item.description && isExpanded ? (
                      <tr
                        style={{
                          backgroundColor:
                            "color-mix(in srgb, var(--lp-section-fg) 3%, transparent)",
                        }}
                      >
                        <td
                          colSpan={4}
                          className="px-4 py-3 text-xs @sm:text-sm leading-relaxed"
                          style={{ color: "var(--lp-section-muted)" }}
                        >
                          {item.description}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Variant: Timeline (Default Conference Schedule) */
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const isExpanded = Boolean(expandedIds[item.id]);
            const timeLabel = formatTimeRange(item.startTime, item.endTime);
            return (
              <article
                key={item.id}
                className="grid grid-cols-1 gap-3 p-5 @sm:p-6 @2xl:grid-cols-[10rem_1fr] @2xl:gap-6"
                style={{
                  borderRadius: "var(--lp-radius-lg)",
                  backgroundColor: "var(--lp-section-surface)",
                  border: "1px solid var(--lp-section-border)",
                }}
              >
                <div className="flex items-center justify-between gap-2 @2xl:flex-col @2xl:items-start @2xl:justify-start">
                  <span
                    className="inline-flex items-center gap-1.5 text-sm @sm:text-base font-bold tabular-nums"
                    style={{
                      fontFamily: "var(--lp-font-display)",
                      color: accentColor,
                    }}
                  >
                    <LandingIcon name="clock" size={15} className="shrink-0" />
                    <span>{timeLabel}</span>
                  </span>
                  <div className="@2xl:mt-2">{renderTagBadge(item.tag)}</div>
                </div>

                <div
                  className="space-y-2.5 @2xl:border-l @2xl:pl-6"
                  style={{
                    borderColor: "var(--lp-section-border)",
                  }}
                >
                  <h3
                    className="text-base @sm:text-lg font-bold leading-snug"
                    style={{
                      fontFamily: "var(--lp-font-display)",
                      color: "var(--lp-section-fg)",
                    }}
                  >
                    {item.title}
                  </h3>

                  {(item.hall || item.track || item.speakerNames) && (
                    <div
                      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs @sm:text-sm"
                      style={{ color: "var(--lp-section-muted)" }}
                    >
                      {item.hall ? (
                        <span className="inline-flex items-center gap-1.5">
                          <LandingIcon name="building-2" size={14} className="shrink-0" />
                          <span>{item.hall}</span>
                        </span>
                      ) : null}
                      {item.track && item.track !== item.hall ? (
                        <span className="inline-flex items-center gap-1.5">
                          <LandingIcon name="info" size={14} className="shrink-0" />
                          <span>{item.track}</span>
                        </span>
                      ) : null}
                      {item.speakerNames ? (
                        <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: "var(--lp-section-fg)" }}>
                          <LandingIcon name="mic" size={14} className="shrink-0 opacity-75" />
                          <span>{item.speakerNames}</span>
                        </span>
                      ) : null}
                    </div>
                  )}

                  {item.description ? (
                    <div className="pt-1">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpanded(item.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                        style={{ color: accentColor }}
                      >
                        <span>{isExpanded ? "Thu gọn chi tiết" : "Xem chi tiết"}</span>
                        <ChevronDown
                          size={14}
                          aria-hidden="true"
                          className={`transition-transform duration-200 ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                      {isExpanded ? (
                        <p
                          className="mt-2 text-sm leading-relaxed"
                          style={{ color: "var(--lp-section-muted)" }}
                        >
                          {item.description}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
