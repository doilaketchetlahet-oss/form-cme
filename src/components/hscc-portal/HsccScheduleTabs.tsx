"use client";

import { CalendarDays, Clock3, FileText, MapPin, UsersRound } from "lucide-react";
import Link from "next/link";
import {
  Fragment,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  buildProgramTabs,
  formatOverviewTitle,
  formatVietnamDate,
  formatVietnamDateHeading,
  formatVietnamDateRange,
  getSpeakerAffiliation,
  groupOverviewByDateAndSlot,
  normalizeSearchText,
  parsePdfReportUrl,
  type HsccEditableElementId,
  type HsccOverviewDateTable,
  type HsccSession,
  type HsccSessionGroup,
  type HsccSpeaker,
  type HsccThemeColors,
} from "@/lib/hscc";
import { buildEditableProps, joinPortalPath } from "./edit-utils";
import { HsccPdfViewerModal } from "./HsccPdfViewerModal";

export interface HsccOverviewTablesProps {
  sessions: HsccSession[];
  italicSublines?: boolean;
  /** Section heading; TMH 2027 uses "Chương trình tổng quát". */
  title?: string;
  /** Show overview rows whose title starts with "##" as the heading of their time slot (TMH 2027). */
  slotHeadings?: boolean;
}

const isOverviewSlotHeading = (session: HsccSession) => session.title.trim().startsWith("##");

export function HsccOverviewTables({
  sessions,
  italicSublines = false,
  title = "Chương trình tổng thể",
  slotHeadings = false,
}: HsccOverviewTablesProps) {
  const tables: HsccOverviewDateTable[] = useMemo(
    () => groupOverviewByDateAndSlot(sessions),
    [sessions],
  );

  if (tables.length === 0) return null;

  return (
    <section id="program-overview" className="scroll-mt-24 px-4 pt-10 @2xl:px-6 @2xl:pt-16 @5xl:px-8">
      <div className="mx-auto max-w-6xl">
        <div data-hscc-reveal="" className="mx-auto max-w-3xl text-center">
          <h2
            className="hscc-title text-2xl uppercase leading-tight @2xl:text-4xl"
            style={{ color: "var(--hscc-primary-dark)" }}
          >
            {title}
          </h2>
        </div>

        <div className="mx-auto mt-6 grid max-w-5xl gap-6">
          {tables.map((table, tableIdx) => (
            <section
              key={table.date}
              data-hscc-reveal=""
              data-hscc-reveal-delay={tableIdx === 1 ? "1" : tableIdx >= 2 ? "2" : undefined}
              className="overflow-hidden rounded-xl border bg-white"
              style={{ borderColor: "var(--hscc-card-border)" }}
            >
              <h3
                className="px-3 py-2.5 text-center text-sm font-black text-white @2xl:px-4 @2xl:py-3 @2xl:text-base"
                style={{ backgroundColor: "var(--hscc-primary)" }}
              >
                {formatVietnamDateHeading(table.date)}
              </h3>
              <div className="text-left text-sm">
                <div
                  className="flex items-center gap-3 px-3 py-2.5 text-xs font-black uppercase @2xl:grid @2xl:grid-cols-[9rem_1fr] @2xl:px-4 @2xl:py-3"
                  style={{
                    backgroundColor: "var(--hscc-soft-surface)",
                    color: "var(--hscc-primary-dark)",
                  }}
                >
                  <span>Thời gian</span>
                  <span>Chương trình</span>
                </div>
                <div className="divide-y" style={{ borderColor: "var(--hscc-row-border)" }}>
                  {table.groups.map((slot) => (
                    <div
                      key={`${table.date}-${slot.time}`}
                      className="grid gap-2 px-3 py-3 @2xl:grid-cols-[9rem_1fr] @2xl:gap-3 @2xl:px-4"
                      style={{ borderColor: "var(--hscc-row-border)" }}
                    >
                      <div
                        className="whitespace-nowrap font-black tabular-nums"
                        style={{ color: "var(--hscc-crimson)" }}
                      >
                        {slot.time}
                      </div>
                      <div className="min-w-0" style={{ color: "var(--hscc-ink)" }}>
                        {(() => {
                          // TMH 2027: an overview row titled "## ..." is shown as the heading of its time slot.
                          const headings = slotHeadings ? slot.sessions.filter(isOverviewSlotHeading) : [];
                          const cells = headings.length > 0
                            ? slot.sessions.filter((session) => !isOverviewSlotHeading(session))
                            : slot.sessions;
                          return (
                            <>
                              {headings.map((heading) => (
                                <p
                                  key={heading.id}
                                  className={`whitespace-pre-line break-words font-semibold leading-6 ${cells.length > 0 ? "mb-2" : ""}`}
                                >
                                  {heading.title.trim().replace(/^##\s*/, "")}
                                </p>
                              ))}
                              {cells.length === 0 ? null : cells.length > 1 ? (
                                <div
                                  className={`grid gap-2 ${
                                    cells.length === 2
                                      ? "grid-cols-1 @2xl:grid-cols-2"
                                      : cells.length === 3
                                        ? "grid-cols-1 @2xl:grid-cols-3"
                                        : "grid-cols-1 @md:grid-cols-2 @5xl:grid-cols-4"
                                  }`}
                                >
                                  {cells.map((session) => (
                                    <div
                                      key={session.id}
                                      className="flex min-h-full min-w-0 items-center justify-center rounded-lg p-3 text-center font-black leading-5"
                                      style={{
                                        backgroundColor: "var(--hscc-overview-cell)",
                                        color: "var(--hscc-ink)",
                                      }}
                                    >
                                      <p className="whitespace-pre-line break-words">
                                        {formatOverviewTitle(session.title)}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              ) : italicSublines ? (
                                (() => {
                                  const lines = formatOverviewTitle(cells[0].title).split("\n");
                                  if (lines.length <= 1) {
                                    return (
                                      <p className="whitespace-pre-line break-words font-semibold leading-6">
                                        {lines[0] ?? ""}
                                      </p>
                                    );
                                  }
                                  return (
                                    <div className="min-w-0">
                                      <p className="break-words font-semibold leading-6">{lines[0]}</p>
                                      {lines.slice(1).map((subline, subIdx) => (
                                        <p
                                          key={subIdx}
                                          className="mt-0.5 break-words text-[13px] font-normal italic leading-5"
                                          style={{ color: "var(--hscc-ink)" }}
                                        >
                                          {subline}
                                        </p>
                                      ))}
                                    </div>
                                  );
                                })()
                              ) : (
                                <p className="whitespace-pre-line break-words font-semibold leading-6">
                                  {formatOverviewTitle(cells[0].title)}
                                </p>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}

export interface HsccScheduleTabsProps {
  sessions: HsccSession[];
  sessionGroups: HsccSessionGroup[];
  speakers: HsccSpeaker[];
  conferenceStartDate: string;
  conferenceEndDate: string;
  basePath: string;
  editMode?: boolean;
  activeElement?: HsccEditableElementId | null;
  onSelectElement?: (elementId: HsccEditableElementId) => void;
}

const isInlineChairRow = (session: HsccSession) =>
  session.id.includes("-chairs-")
  || normalizeSearchText(session.title).startsWith("chu toa e-poster");

export function HsccScheduleTabs({
  sessions,
  sessionGroups,
  speakers,
  conferenceStartDate,
  conferenceEndDate,
  basePath,
  editMode = false,
  activeElement = null,
  onSelectElement,
}: HsccScheduleTabsProps) {
  const speakersById = useMemo(
    () => new Map(speakers.map((speaker) => [speaker.id, speaker])),
    [speakers],
  );

  const tabs = useMemo(
    () => buildProgramTabs(sessions, sessionGroups, speakersById),
    [sessions, sessionGroups, speakersById],
  );

  const dates = useMemo(
    () => Array.from(new Set(tabs.map((tab) => tab.date))).sort(),
    [tabs],
  );

  const [selectedDate, setSelectedDate] = useState("");
  const activeDate = dates.includes(selectedDate) ? selectedDate : (dates[0] ?? "");
  const visibleTabs = useMemo(
    () => tabs.filter((tab) => tab.date === activeDate),
    [activeDate, tabs],
  );
  const [selectedTabId, setSelectedTabId] = useState("");
  const [activeReport, setActiveReport] = useState<{
    title: string;
    subtitle?: string;
    url: string;
    colors?: Partial<HsccThemeColors>;
  } | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeTab = visibleTabs.find((tab) => tab.id === selectedTabId) ?? visibleTabs[0];

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (visibleTabs.length === 0) return;

    const last = visibleTabs.length - 1;
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = index === last ? 0 : index + 1;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = index === 0 ? last : index - 1;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = last;
    }

    if (nextIndex === null) return;
    event.preventDefault();
    setSelectedTabId(visibleTabs[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  };

  const editOpts = { editMode, activeElement, onSelectElement };
  const dateGridCols =
    dates.length <= 1
      ? "grid-cols-1 max-w-xs"
      : dates.length === 2
        ? "grid-cols-1 @2xl:grid-cols-2 max-w-xl"
        : "grid-cols-1 @2xl:grid-cols-3 max-w-2xl";

  return (
    <section id="schedule" className="scroll-mt-24 px-4 py-10 @2xl:px-6 @2xl:py-16 @5xl:px-8">
      <div className="mx-auto max-w-6xl">
        <div
          {...buildEditableProps("program-header", editOpts)}
          data-hscc-reveal=""
          className="flex flex-col gap-2 border-b pb-5 @2xl:flex-row @2xl:items-end @2xl:justify-between"
          style={{ borderColor: "var(--hscc-card-border)" }}
        >
          <div className="min-w-0">
            <h2
              className="hscc-title text-2xl uppercase leading-tight @2xl:text-4xl"
              style={{ color: "var(--hscc-primary-dark)" }}
            >
              Chương trình chi tiết hội nghị
            </h2>
            <p className="mt-2 text-sm font-bold tabular-nums" style={{ color: "var(--hscc-muted)" }}>
              {formatVietnamDateRange(conferenceStartDate, conferenceEndDate)}
            </p>
          </div>
          <p
            className="shrink-0 whitespace-nowrap text-sm font-bold tabular-nums"
            style={{ color: "var(--hscc-primary-dark)" }}
          >
            {visibleTabs.length} phiên
          </p>
        </div>

        {tabs.length > 0 ? (
          <>
            {/* Date Switcher */}
            {dates.length > 1 ? (
              <div
                className={`mx-auto mt-6 grid gap-2 ${dateGridCols}`}
                role="group"
                aria-label="Chọn ngày hội nghị"
              >
                {dates.map((date) => {
                  const selected = date === activeDate;
                  const count = tabs.filter((tab) => tab.date === date).length;
                  return (
                    <button
                      key={date}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setSelectedDate(date);
                        setSelectedTabId(tabs.find((tab) => tab.date === date)?.id ?? "");
                      }}
                      className="rounded-lg border px-3 py-2.5 text-center text-sm font-black transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2 @2xl:px-5 @2xl:py-3"
                      style={{
                        backgroundColor: selected ? "var(--hscc-primary)" : "#ffffff",
                        borderColor: selected ? "var(--hscc-primary)" : "var(--hscc-card-border)",
                        color: selected ? "#ffffff" : "var(--hscc-primary-dark)",
                      }}
                    >
                      <span className="block tabular-nums">{formatVietnamDate(date)}</span>
                      <span
                        className="mt-0.5 block text-xs"
                        style={{
                          color: selected ? "var(--hscc-selection)" : "var(--hscc-muted)",
                        }}
                      >
                        {count} phiên
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {/* Scrollable WAI-ARIA Tablist */}
            <div
              className="-mx-4 mt-6 overflow-x-auto px-4 pb-2 @2xl:mx-0 @2xl:px-0"
              role="tablist"
              aria-label="Chọn phiên hội nghị"
            >
              <div className="flex min-w-full gap-2">
                {visibleTabs.map((tab, index) => {
                  const selected = tab.id === activeTab?.id;
                  return (
                    <button
                      key={tab.id}
                      ref={(element) => {
                        tabRefs.current[index] = element;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls="hscc-program-panel"
                      id={`hscc-program-tab-${index}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setSelectedTabId(tab.id)}
                      onKeyDown={(event) => handleKeyDown(event, index)}
                      className="flex min-h-24 min-w-[11.5rem] max-w-[15rem] shrink-0 flex-col rounded-xl border px-3.5 py-3 text-left text-sm font-black leading-snug transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2 @2xl:min-h-28 @2xl:min-w-[12.5rem] @2xl:max-w-none @2xl:px-4"
                      style={{
                        backgroundColor: selected ? "var(--hscc-primary)" : "#ffffff",
                        borderColor: selected ? "var(--hscc-primary)" : "var(--hscc-card-border)",
                        color: selected ? "#ffffff" : "var(--hscc-primary-dark)",
                      }}
                    >
                      <span className="block">{tab.label}</span>
                      <span
                        className="mt-1 block text-xs font-bold tabular-nums"
                        style={{
                          color: selected ? "var(--hscc-selection)" : "var(--hscc-muted)",
                        }}
                      >
                        {tab.time || formatVietnamDate(tab.date)}
                      </span>
                      <span
                        className="mt-auto flex items-start gap-1.5 pt-2 text-xs font-bold"
                        style={{
                          color: selected ? "#ffffff" : "var(--hscc-primary-dark)",
                        }}
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                        {tab.hall}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Session Detail Panel */}
            <div
              id="hscc-program-panel"
              role="tabpanel"
              data-hscc-reveal=""
              data-hscc-reveal-delay="1"
              aria-labelledby={`hscc-program-tab-${Math.max(
                0,
                visibleTabs.findIndex((tab) => tab.id === activeTab?.id),
              )}`}
              tabIndex={0}
              className="mt-6 rounded-2xl border bg-white p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2 @2xl:p-6"
              style={{
                borderColor: "var(--hscc-card-border)",
                color: "var(--hscc-ink)",
              }}
            >
              {activeTab ? (
                <div>
                  <div
                    className="grid gap-4 border-b pb-5 @4xl:grid-cols-[1fr_auto] @4xl:items-start"
                    style={{ borderColor: "var(--hscc-row-border)" }}
                  >
                    <div className="min-w-0">
                      <h3
                        className="text-xl font-black uppercase leading-tight @2xl:text-3xl"
                        style={{ color: "var(--hscc-crimson)" }}
                      >
                        {activeTab.label}
                      </h3>
                      {activeTab.chairs.length > 0
                      && !activeTab.sessions.some((s) => isInlineChairRow(s)) ? (
                        <p
                          className="mt-3 flex flex-wrap items-start gap-1.5 text-sm font-semibold leading-6"
                          style={{ color: "var(--hscc-primary-dark)" }}
                        >
                          <UsersRound
                            className="mt-1 h-4 w-4 shrink-0"
                            style={{ color: "var(--hscc-primary)" }}
                            aria-hidden="true"
                          />
                          <span>
                            Chủ tọa:{" "}
                            {activeTab.chairs.map((chair, chairIdx) => (
                              <Fragment key={chair.id}>
                                {chairIdx > 0 ? ", " : null}
                                {editMode ? (
                                  <span className="font-bold">{chair.name}</span>
                                ) : (
                                  <Link
                                    href={joinPortalPath(
                                      basePath,
                                      `/speaker/${encodeURIComponent(chair.slug || chair.id)}`,
                                    )}
                                    className="font-bold underline decoration-dotted underline-offset-4 hover:opacity-80"
                                  >
                                    {chair.name}
                                  </Link>
                                )}
                              </Fragment>
                            ))}
                          </span>
                        </p>
                      ) : null}
                    </div>

                    <div
                      className="grid gap-2 text-sm font-bold"
                      style={{ color: "var(--hscc-primary-dark)" }}
                    >
                      <span className="flex items-center gap-2 tabular-nums">
                        <CalendarDays className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                        {formatVietnamDate(activeTab.date)}
                      </span>
                      {activeTab.time ? (
                        <span className="flex items-center gap-2 tabular-nums">
                          <Clock3 className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                          {activeTab.time}
                        </span>
                      ) : null}
                      <span className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 shrink-0 text-[#ef8b22]" aria-hidden="true" />
                        {activeTab.hall}
                      </span>
                    </div>
                  </div>

                  {activeTab.sessions.length > 0 ? (
                    <ol className="divide-y" style={{ borderColor: "var(--hscc-row-border)" }}>
                      {activeTab.sessions.map((session, index) => {
                        const speaker =
                          session.speaker
                          ?? (session.speakerId ? speakersById.get(session.speakerId) ?? null : null);
                        const hasAffiliation =
                          speaker && (speaker.title.trim() || speaker.hospital.trim());
                        const affiliation = hasAffiliation ? getSpeakerAffiliation(speaker) : "";
                        const sessionHasTime = Boolean(session.time.trim());
                        const isPosterProgram = normalizeSearchText(activeTab.label).includes("poster");
                        const previousPosterSession = activeTab.sessions[index - 1]?.posterSession ?? null;
                        const showPosterHeading =
                          isPosterProgram
                          && session.posterSession !== null
                          && session.posterSession !== previousPosterSession;
                        const reportPdf = session.reportPdfUrl
                          ? parsePdfReportUrl(session.reportPdfUrl)
                          : null;
                        const reportPdfLabel = session.reportPdfLabel?.trim() || "Xem bài báo cáo";

                        if (isInlineChairRow(session)) {
                          return (
                            <Fragment key={session.id}>
                              {showPosterHeading ? (
                                <li
                                  className="border-y px-3 py-2 text-sm font-black uppercase"
                                  style={{
                                    borderColor: "var(--hscc-row-border)",
                                    backgroundColor: "var(--hscc-soft-surface)",
                                    color: "var(--hscc-primary)",
                                  }}
                                >
                                  Phiên poster {session.posterSession}
                                </li>
                              ) : null}
                              <li
                                className="flex items-start gap-3 px-3 py-4"
                                style={{
                                  backgroundColor: "var(--hscc-soft-surface)",
                                  color: "var(--hscc-primary-dark)",
                                }}
                              >
                                <UsersRound
                                  className="mt-0.5 h-5 w-5 shrink-0"
                                  style={{ color: "var(--hscc-primary)" }}
                                  aria-hidden="true"
                                />
                                <h4 className="text-sm font-black leading-6 @2xl:text-base">
                                  {session.title}
                                </h4>
                              </li>
                            </Fragment>
                          );
                        }

                        return (
                          <Fragment key={session.id}>
                            {showPosterHeading ? (
                              <li
                                className="border-y px-3 py-2 text-sm font-black uppercase"
                                style={{
                                  borderColor: "var(--hscc-row-border)",
                                  backgroundColor: "var(--hscc-soft-surface)",
                                  color: "var(--hscc-primary)",
                                }}
                              >
                                Phiên poster {session.posterSession}
                              </li>
                            ) : null}
                            <li
                              className={`grid gap-2 py-4 @2xl:gap-3 @2xl:py-5 ${
                                sessionHasTime ? "@2xl:grid-cols-[8.5rem_1fr]" : ""
                              }`}
                              style={{ borderColor: "var(--hscc-row-border)" }}
                            >
                              {sessionHasTime ? (
                                <time
                                  className="text-sm font-black tabular-nums @2xl:text-base"
                                  style={{ color: "var(--hscc-crimson)" }}
                                >
                                  {session.time.trim()}
                                </time>
                              ) : null}
                              <div className="min-w-0">
                                <h4
                                  className="whitespace-pre-line break-words text-base font-black leading-snug @2xl:text-lg"
                                  style={{ color: "var(--hscc-ink)" }}
                                >
                                  {session.title}
                                </h4>
                                {speaker ? (
                                  <p
                                    className="mt-1 whitespace-pre-line text-sm font-semibold leading-6"
                                    style={{ color: "var(--hscc-muted)" }}
                                  >
                                    {editMode ? (
                                      <span className="font-bold">{speaker.name}</span>
                                    ) : (
                                      <Link
                                        href={joinPortalPath(
                                          basePath,
                                          `/speaker/${encodeURIComponent(speaker.slug || speaker.id)}`,
                                        )}
                                        className="font-bold underline decoration-dotted underline-offset-4 hover:opacity-80"
                                      >
                                        {speaker.name}
                                      </Link>
                                    )}
                                    {affiliation ? ` - ${affiliation}` : ""}
                                  </p>
                                ) : null}
                                {reportPdf ? (
                                  <div className="mt-2.5">
                                    <button
                                      type="button"
                                      data-session-report-btn={session.id}
                                      onClick={(e) => {
                                        if (editMode) {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          return;
                                        }
                                        const siteRoot = e.currentTarget.closest<HTMLElement>(
                                          "[data-hscc-site='true']",
                                        );
                                        const computed = siteRoot ? getComputedStyle(siteRoot) : null;
                                        const resolvedColors: Partial<HsccThemeColors> | undefined =
                                          computed
                                            ? {
                                                pageBg:
                                                  computed.getPropertyValue("--hscc-page-bg").trim()
                                                  || undefined,
                                                primary:
                                                  computed.getPropertyValue("--hscc-primary").trim()
                                                  || undefined,
                                                primaryDark:
                                                  computed
                                                    .getPropertyValue("--hscc-primary-dark")
                                                    .trim() || undefined,
                                                cardBorder:
                                                  computed
                                                    .getPropertyValue("--hscc-card-border")
                                                    .trim() || undefined,
                                                overviewCellBg:
                                                  computed
                                                    .getPropertyValue("--hscc-overview-cell")
                                                    .trim() || undefined,
                                                ctaBg:
                                                  computed.getPropertyValue("--hscc-cta").trim()
                                                  || undefined,
                                              }
                                            : undefined;
                                        setActiveReport({
                                          title: session.title,
                                          subtitle: speaker
                                            ? `${speaker.name}${affiliation ? ` - ${affiliation}` : ""}`
                                            : undefined,
                                          url: reportPdf.rawUrl,
                                          colors: resolvedColors,
                                        });
                                      }}
                                      className="inline-flex min-h-[36px] max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-left text-xs font-extrabold transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef8b22] focus-visible:ring-offset-2"
                                      style={{
                                        backgroundColor: "var(--hscc-soft-surface)",
                                        borderColor: "var(--hscc-card-border)",
                                        color: "var(--hscc-primary)",
                                      }}
                                    >
                                      <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                      <span className="truncate">{reportPdfLabel}</span>
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            </li>
                          </Fragment>
                        );
                      })}
                    </ol>
                  ) : (
                    <p
                      className="py-8 text-center text-sm font-semibold"
                      style={{ color: "var(--hscc-muted)" }}
                    >
                      Chương trình phiên này đang được cập nhật.
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <div
            className="mt-6 rounded-2xl border bg-white p-8 text-center text-sm font-semibold"
            style={{
              borderColor: "var(--hscc-card-border)",
              color: "var(--hscc-muted)",
            }}
          >
            Chương trình chi tiết đang được Ban Tổ chức cập nhật.
          </div>
        )}
      </div>

      <HsccPdfViewerModal
        open={Boolean(activeReport)}
        title={activeReport?.title ?? ""}
        subtitle={activeReport?.subtitle}
        url={activeReport?.url ?? ""}
        colors={activeReport?.colors}
        onClose={() => setActiveReport(null)}
      />
    </section>
  );
}
