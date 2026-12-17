"use client";

import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { parsePdfReportUrl } from "@/lib/hscc/media";
import {
  DEFAULT_HALL_PRESETS,
  formatVietnamDate,
  getSpeakerAffiliation,
  normalizeSearchText,
  OVERVIEW_HALL_NAME,
  sortSessionsChronologically,
} from "@/lib/hscc/program";
import type {
  HsccPortalAdminPayload,
  HsccSession,
  HsccSessionGroup,
  HsccSpeaker,
} from "@/lib/hscc/types";
import { useConfirm } from "@/lib/ui/confirm";
import { HsccCombobox, type ComboboxOption } from "./HsccCombobox";
import { portalFetchJson, uploadPortalAsset } from "./portal-api";
import { useEventPortal } from "./PortalContext";

const MAX_REPORT_PDF_BYTES = 10 * 1024 * 1024;

function containsPoster(text: string): boolean {
  return normalizeSearchText(text).includes("poster");
}

function speakerInitials(name: string): string {
  const cleaned = name
    .trim()
    .replace(/^(?:(?:PGS|GS|TS|ThS|BS|CKI|CKII|BSCKI|BSCKII|ĐD|CN|TTND|BSNT)[\s.]+)+/i, "")
    .trim();
  const parts = (cleaned || name.trim()).split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function SmallSpeakerAvatar({ src, name }: { src?: string; name: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = (src ?? "").trim();
  const showImage = Boolean(cleanSrc) && failedSrc !== cleanSrc;

  if (showImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={cleanSrc}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(cleanSrc)}
        className="h-9 w-9 shrink-0 rounded-full border border-slate-200 bg-slate-100 object-cover object-top"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-xs font-extrabold text-emerald-800"
    >
      {speakerInitials(name)}
    </span>
  );
}

function syncPortalSchedule(
  prev: HsccPortalAdminPayload | null,
  nextSessions: HsccSession[],
  createdSpeaker?: HsccSpeaker | null,
  createdGroup?: HsccSessionGroup | null,
): HsccPortalAdminPayload | null {
  if (!prev) return prev;

  const nextSpeakers = createdSpeaker
    ? [...prev.speakers.filter((s) => s.id !== createdSpeaker.id), createdSpeaker].sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, "vi"),
      )
    : prev.speakers;

  const speakerMap = new Map(nextSpeakers.map((s) => [s.id, s]));

  const nextGroups = createdGroup
    ? [
        ...prev.sessionGroups.filter((g) => g.id !== createdGroup.id),
        { ...createdGroup, chairs: createdGroup.chairs ?? [] },
      ].sort(
        (a, b) =>
          a.sessionDate.localeCompare(b.sessionDate) ||
          (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
          a.name.localeCompare(b.name, "vi"),
      )
    : prev.sessionGroups;

  const hydratedSessions = sortSessionsChronologically(
    nextSessions.map((session) => ({
      ...session,
      speaker: session.speakerId ? speakerMap.get(session.speakerId) ?? null : null,
    })),
  );

  return {
    ...prev,
    speakers: nextSpeakers,
    sessionGroups: nextGroups,
    sessions: hydratedSessions,
    stats: {
      ...prev.stats,
      totalSpeakers: nextSpeakers.length,
      landingSpeakers: nextSpeakers.filter((s) => s.showOnLanding).length,
      totalSessionGroups: nextGroups.length,
      totalSessions: hydratedSessions.length,
    },
  };
}

type SaveSessionResponse = {
  ok: true;
  session: HsccSession;
  createdSpeaker?: HsccSpeaker;
  createdGroup?: HsccSessionGroup;
};

export function PortalScheduleManager() {
  const { eventId, data, loading, error, canWrite, refresh, setData } = useEventPortal();
  const confirm = useConfirm();

  const [query, setQuery] = useState("");
  const [hallFilter, setHallFilter] = useState<string>("all");
  const [editingSession, setEditingSession] = useState<HsccSession | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const speakers = useMemo(() => data?.speakers ?? [], [data?.speakers]);
  const groups = useMemo(() => data?.sessionGroups ?? [], [data?.sessionGroups]);
  const sessions = useMemo(() => data?.sessions ?? [], [data?.sessions]);

  const speakerMap = useMemo(
    () => new Map(speakers.map((speaker) => [speaker.id, speaker])),
    [speakers],
  );
  const groupMap = useMemo(
    () => new Map(groups.map((group) => [group.id, group])),
    [groups],
  );

  // Always offer standard presets (even with 0 rows), then any custom hall present in event data.
  const hallFilterOptions = useMemo(() => {
    const presetList: string[] = [...DEFAULT_HALL_PRESETS];
    const presetSet = new Set(presetList);
    const custom = new Set<string>();
    for (const s of sessions) {
      const h = s.hallName?.trim();
      if (h && !presetSet.has(h)) custom.add(h);
    }
    for (const g of groups) {
      const h = g.hallName?.trim();
      if (h && !presetSet.has(h)) custom.add(h);
    }
    return [
      ...presetList,
      ...Array.from(custom).sort((a, b) => a.localeCompare(b, "vi")),
    ];
  }, [sessions, groups]);

  const countByHall = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      map.set(s.hallName, (map.get(s.hallName) ?? 0) + 1);
    }
    return map;
  }, [sessions]);

  const overviewCount = countByHall.get(OVERVIEW_HALL_NAME) ?? 0;

  const filteredSessions = useMemo(() => {
    const q = normalizeSearchText(query);
    const matched = sessions.filter((session) => {
      if (hallFilter !== "all" && session.hallName !== hallFilter) return false;
      if (!q) return true;
      const groupName = session.groupId ? groupMap.get(session.groupId)?.name ?? "" : "";
      const speaker =
        session.speaker ?? (session.speakerId ? speakerMap.get(session.speakerId) ?? null : null);
      const speakerText = speaker ? `${speaker.name} ${getSpeakerAffiliation(speaker)}` : "";
      return normalizeSearchText(
        `${session.sessionDate} ${formatVietnamDate(session.sessionDate)} ${session.time} ${session.hallName} ${groupName} ${session.title} ${speakerText}`,
      ).includes(q);
    });
    return sortSessionsChronologically(matched);
  }, [sessions, hallFilter, query, groupMap, speakerMap]);

  const defaultSessionDate = useMemo(() => {
    return (
      data?.draftConfig?.hero?.startDate ||
      data?.event?.event_date ||
      new Date().toISOString().slice(0, 10)
    );
  }, [data?.draftConfig?.hero?.startDate, data?.event?.event_date]);

  const openCreateModal = () => {
    if (!canWrite) return;
    setActionError(null);
    setEditingSession(null);
    setIsModalOpen(true);
  };

  const openEditModal = (session: HsccSession) => {
    if (!canWrite) return;
    setActionError(null);
    setEditingSession(session);
    setIsModalOpen(true);
  };

  const handleDelete = async (session: HsccSession) => {
    if (!canWrite || deletingId) return;
    setActionError(null);

    const accepted = await confirm({
      title: "Xóa mục lịch trình này?",
      description: `"${session.title}" (${session.time || "chưa rõ giờ"} · ${formatVietnamDate(session.sessionDate)}) sẽ bị xóa khỏi chương trình.`,
      confirmText: "Xóa mục",
      cancelText: "Hủy",
      destructive: true,
    });
    if (!accepted) return;

    setDeletingId(session.id);
    try {
      await portalFetchJson<{ ok: true; id: string }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/sessions?id=${encodeURIComponent(session.id)}`,
        { method: "DELETE" },
      );
      setData((prev) => {
        if (!prev) return prev;
        return syncPortalSchedule(
          prev,
          prev.sessions.filter((item) => item.id !== session.id),
        );
      });
      toast.success("Đã xóa mục lịch trình.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể xóa mục lịch trình.";
      setActionError(msg);
      toast.error(msg);
    } finally {
      setDeletingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-sm text-slate-600 shadow-sm">
        <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-blue-700" aria-hidden="true" />
        Đang tải lịch trình chương trình hội nghị...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
        <p className="font-bold">Không thể tải dữ liệu lịch trình</p>
        <p className="mt-1 text-rose-700">{error}</p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-800"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Thử lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3.5 text-sm text-emerald-950 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <div>
            <p className="font-bold text-emerald-950">
              Mẹo tạo Bảng Chương trình Tổng thể (Overview Table) màu xanh ngoài trang chủ
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-emerald-900/90">
              Mọi dòng lịch trình thuộc hội trường{" "}
              <strong className="rounded bg-emerald-100 px-1.5 py-0.5 font-extrabold text-emerald-950">
                {OVERVIEW_HALL_NAME}
              </strong>{" "}
              sẽ tự động gom theo ngày & khung giờ thành bảng đa cột song song màu xanh ở đầu mục
              Chương trình (hiện có <strong className="tabular-nums">{overviewCount}</strong> dòng).
              Các hội trường còn lại hiển thị trong các tab lịch trình chi tiết.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            setHallFilter((curr) => (curr === OVERVIEW_HALL_NAME ? "all" : OVERVIEW_HALL_NAME))
          }
          className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100"
        >
          {hallFilter === OVERVIEW_HALL_NAME ? "Hiện tất cả hội trường" : "Lọc bảng Tổng thể"}
        </button>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-black text-slate-950">Quản lý Lịch trình</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
                <CalendarClock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {sessions.length} bài / hoạt động
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Các mốc giờ, bài báo cáo và phiên trình bày ở đây sẽ hiển thị trực tiếp trên timeline
              trang chủ hội nghị.
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative block">
              <span className="sr-only">Tìm lịch trình</span>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 sm:w-60"
                placeholder="Tìm giờ, hội trường, bài báo cáo, BCV..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <button
              type="button"
              disabled={!canWrite}
              title={canWrite ? undefined : "Bạn chỉ có quyền xem"}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-blue-800 px-4 text-sm font-black text-white transition hover:bg-blue-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={openCreateModal}
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              Thêm báo cáo / mục mới
            </button>
          </div>
        </div>

        {!canWrite ? (
          <div className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs font-medium text-amber-900">
            Chế độ chỉ xem: bạn không có quyền thêm, sửa hoặc xóa lịch trình.
          </div>
        ) : null}

        {data?.migrationRequired ? (
          <div className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
            Database chưa chạy migration HSCC Portal (<code className="font-mono text-xs">supabase/hscc-portal.sql</code>). Hãy chạy migration để quản lý lịch trình.
          </div>
        ) : null}

        {actionError ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 border-b border-rose-200 bg-rose-50 px-5 py-3 text-sm text-rose-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <p className="font-medium">{actionError}</p>
            </div>
            <button
              type="button"
              aria-label="Đóng thông báo lỗi"
              onClick={() => setActionError(null)}
              className="rounded-md p-1 text-rose-700 hover:bg-rose-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        <div
          className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 px-5 py-3"
          role="group"
          aria-label="Lọc theo hội trường"
        >
          <span className="mr-1 shrink-0 text-xs font-bold uppercase tracking-wide text-slate-500">
            Hội trường:
          </span>
          <FilterPill
            label="Tất cả"
            count={sessions.length}
            active={hallFilter === "all"}
            onClick={() => setHallFilter("all")}
          />
          {hallFilterOptions.map((hall) => (
            <FilterPill
              key={hall}
              label={hall}
              count={countByHall.get(hall) ?? 0}
              active={hallFilter === hall}
              highlight={hall === OVERVIEW_HALL_NAME}
              onClick={() => setHallFilter(hall)}
            />
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Thời gian</th>
                <th className="px-5 py-3">Ngày</th>
                <th className="px-5 py-3">Hội trường</th>
                <th className="px-5 py-3">Thuộc phiên</th>
                <th className="px-5 py-3">Chủ đề báo cáo</th>
                <th className="px-5 py-3">Báo cáo viên</th>
                <th className="px-5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSessions.map((session) => {
                const group = session.groupId ? groupMap.get(session.groupId) : null;
                const speaker =
                  session.speaker ??
                  (session.speakerId ? speakerMap.get(session.speakerId) ?? null : null);
                const isOverview = session.hallName === OVERVIEW_HALL_NAME;
                const isDeleting = deletingId === session.id;

                return (
                  <tr key={session.id} className="bg-white transition-colors hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-4 font-bold tabular-nums text-blue-900">
                      {session.time || <span className="font-normal text-slate-400">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 font-semibold tabular-nums text-slate-700">
                      {formatVietnamDate(session.sessionDate)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          isOverview
                            ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                            : "border-slate-200 bg-slate-50 text-slate-700"
                        }`}
                      >
                        {session.hallName}
                      </span>
                    </td>
                    <td className="min-w-[230px] px-5 py-4 text-sm font-semibold text-slate-700">
                      {session.groupId ? (
                        <>
                          <span className="block">
                            {group?.name ?? "Phiên đã xóa / chưa tải"}
                          </span>
                          {session.posterSession ? (
                            <span className="mt-1 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-extrabold text-emerald-700">
                              Phiên poster {session.posterSession}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <>
                          <span className="italic font-normal text-slate-400">Chưa gán phiên</span>
                          {session.posterSession ? (
                            <span className="mt-1 block text-xs font-extrabold text-emerald-700">
                              Phiên poster {session.posterSession}
                            </span>
                          ) : null}
                        </>
                      )}
                    </td>
                    <td className="min-w-[320px] px-5 py-4 font-semibold text-slate-950">
                      <div className="flex flex-wrap items-start gap-2">
                        <span className="min-w-0 flex-1">{session.title}</span>
                        {session.reportPdfUrl?.trim() ? (
                          <span
                            title={
                              session.reportPdfLabel?.trim() ||
                              "Có bài báo cáo PDF đính kèm"
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-extrabold text-sky-700"
                          >
                            <FileText className="h-3 w-3" aria-hidden="true" />
                            PDF
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="min-w-[250px] px-5 py-4">
                      {speaker ? (
                        <div className="flex items-center gap-3">
                          <SmallSpeakerAvatar src={speaker.avatarUrl} name={speaker.name} />
                          <div className="min-w-0">
                            <p className="truncate font-bold text-slate-900">{speaker.name}</p>
                            <p className="truncate text-xs text-slate-600">
                              {getSpeakerAffiliation(speaker)}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs italic text-slate-400">
                          Không có báo cáo viên
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={!canWrite || isDeleting}
                          title={canWrite ? `Sửa ${session.title}` : "Chỉ xem"}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-blue-50 hover:text-blue-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                          aria-label={`Sửa ${session.title}`}
                          onClick={() => openEditModal(session)}
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite || isDeleting}
                          title={canWrite ? `Xóa ${session.title}` : "Chỉ xem"}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                          aria-label={`Xóa ${session.title}`}
                          onClick={() => void handleDelete(session)}
                        >
                          {isDeleting ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-medium text-slate-600">
              {hallFilter !== "all" && !query.trim()
                ? `Chưa có mục lịch trình nào ở "${hallFilter}".`
                : query.trim()
                  ? "Không tìm thấy mục lịch trình phù hợp với từ khóa."
                  : "Chưa có mục lịch trình nào. Nhấn \"Thêm báo cáo / mục mới\" để tạo."}
            </p>
          </div>
        ) : null}
      </section>

      {isModalOpen ? (
        <ScheduleModal
          eventId={eventId}
          session={editingSession}
          speakers={speakers}
          groups={groups}
          hallSuggestions={hallFilterOptions}
          defaultDate={defaultSessionDate}
          initialHallFilter={hallFilter !== "all" ? hallFilter : ""}
          defaultSortOrder={
            editingSession
              ? editingSession.sortOrder
              : sessions.length > 0
                ? Math.max(...sessions.map((s) => s.sortOrder ?? 0)) + 1
                : 1
          }
          onClose={() => setIsModalOpen(false)}
          onSaved={({ session: savedSession, createdSpeaker, createdGroup }) => {
            setData((prev) => {
              if (!prev) return prev;
              const nextSessions = editingSession
                ? prev.sessions.map((item) => (item.id === savedSession.id ? savedSession : item))
                : [...prev.sessions, savedSession];
              return syncPortalSchedule(prev, nextSessions, createdSpeaker, createdGroup);
            });
            setIsModalOpen(false);
            const autoParts: string[] = [];
            if (createdGroup) autoParts.push(`tự tạo phiên "${createdGroup.name}"`);
            if (createdSpeaker) autoParts.push(`tự tạo diễn giả "${createdSpeaker.name}"`);
            toast.success(
              autoParts.length > 0
                ? `${editingSession ? "Đã cập nhật" : "Đã thêm"} lịch trình (${autoParts.join(", ")}).`
                : editingSession
                  ? "Đã cập nhật mục lịch trình."
                  : "Đã thêm mục lịch trình mới.",
            );
          }}
        />
      ) : null}
    </div>
  );
}

type ScheduleModalProps = {
  eventId: string;
  session: HsccSession | null;
  speakers: HsccSpeaker[];
  groups: HsccSessionGroup[];
  hallSuggestions: string[];
  defaultDate: string;
  initialHallFilter: string;
  defaultSortOrder: number;
  onClose: () => void;
  onSaved: (result: SaveSessionResponse) => void;
};

function ScheduleModal({
  eventId,
  session,
  speakers,
  groups,
  hallSuggestions,
  defaultDate,
  initialHallFilter,
  defaultSortOrder,
  onClose,
  onSaved,
}: ScheduleModalProps) {
  const defaultHall = session?.hallName ?? initialHallFilter;
  const [groupValue, setGroupValue] = useState(session?.groupId ?? "");
  const [sessionDate, setSessionDate] = useState(session?.sessionDate ?? defaultDate);
  const [time, setTime] = useState(session?.time ?? "09:00 - 09:20");
  const [hallName, setHallName] = useState(defaultHall);
  const [title, setTitle] = useState(session?.title ?? "");
  const [noSpeaker, setNoSpeaker] = useState(
    session ? !session.speakerId : defaultHall === OVERVIEW_HALL_NAME,
  );
  const [speakerValue, setSpeakerValue] = useState(session?.speakerId ?? "");
  const [posterSession, setPosterSession] = useState<"" | "1" | "2">(
    session?.posterSession === 1 ? "1" : session?.posterSession === 2 ? "2" : "",
  );
  const [reportPdfUrl, setReportPdfUrl] = useState(session?.reportPdfUrl ?? "");
  const [reportPdfLabel, setReportPdfLabel] = useState(session?.reportPdfLabel ?? "");
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const [sortOrder, setSortOrder] = useState(String(session?.sortOrder ?? defaultSortOrder));

  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<{
    sessionDate?: string;
    time?: string;
    hallName?: string;
    title?: string;
    speaker?: string;
    reportPdfUrl?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);

  const isOverviewHall = hallName.trim() === OVERVIEW_HALL_NAME;
  const parsedPdfReport = useMemo(
    () => (reportPdfUrl.trim() ? parsePdfReportUrl(reportPdfUrl) : null),
    [reportPdfUrl],
  );

  const selectedGroup = useMemo(() => {
    const trimmed = groupValue.trim();
    if (!trimmed) return null;
    return (
      groups.find((g) => g.id === trimmed) ??
      groups.find((g) => normalizeSearchText(g.name) === normalizeSearchText(trimmed)) ??
      null
    );
  }, [groups, groupValue]);

  const selectedSpeaker = useMemo(() => {
    const trimmed = speakerValue.trim();
    if (!trimmed) return null;
    return (
      speakers.find((s) => s.id === trimmed) ??
      speakers.find((s) => normalizeSearchText(s.name) === normalizeSearchText(trimmed)) ??
      null
    );
  }, [speakers, speakerValue]);

  const isNewGroupTyped = Boolean(groupValue.trim()) && !selectedGroup;
  const isNewSpeakerTyped = !noSpeaker && Boolean(speakerValue.trim()) && !selectedSpeaker;

  const showPosterSelector = useMemo(() => {
    const groupText = selectedGroup ? selectedGroup.name : groupValue;
    return containsPoster(groupText) || containsPoster(hallName);
  }, [selectedGroup, groupValue, hallName]);

  const groupOptions: ComboboxOption[] = useMemo(
    () =>
      groups.map((group) => ({
        value: group.id,
        label: group.name,
        description: `${group.hallName} · ${formatVietnamDate(group.sessionDate)}${group.time ? ` · ${group.time}` : ""}`,
      })),
    [groups],
  );

  const hallOptions: ComboboxOption[] = useMemo(
    () => hallSuggestions.map((hall) => ({ value: hall, label: hall })),
    [hallSuggestions],
  );

  const speakerOptions: ComboboxOption[] = useMemo(
    () =>
      speakers.map((speaker) => ({
        value: speaker.id,
        label: speaker.name,
        description: getSpeakerAffiliation(speaker),
      })),
    [speakers],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || submitting || uploadingPdf) return;
      const active = document.activeElement;
      if (active?.getAttribute("role") === "combobox" && active.getAttribute("aria-expanded") === "true") {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting, uploadingPdf]);

  const handlePdfFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || submitting || uploadingPdf) return;

    const isPdfFile =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdfFile) {
      toast.error("Chỉ hỗ trợ tệp định dạng PDF (.pdf).");
      return;
    }
    if (file.size > MAX_REPORT_PDF_BYTES) {
      toast.error(
        "Tệp PDF vượt quá 10MB. Vui lòng tải lên Google Drive và dán link chia sẻ.",
      );
      return;
    }

    setUploadingPdf(true);
    try {
      const uploadedUrl = await uploadPortalAsset(eventId, file, "report_pdf");
      setReportPdfUrl(uploadedUrl);
      if (errors.reportPdfUrl) {
        setErrors((prev) => ({ ...prev, reportPdfUrl: undefined }));
      }
      toast.success("Đã tải tệp PDF báo cáo lên thành công.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Tải tệp PDF lên thất bại.",
      );
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleGroupChange = (nextVal: string) => {
    setGroupValue(nextVal);
    const matched = groups.find((g) => g.id === nextVal);
    if (matched) {
      setHallName(matched.hallName);
      setSessionDate(matched.sessionDate);
      if (errors.hallName || errors.sessionDate) {
        setErrors((prev) => ({ ...prev, hallName: undefined, sessionDate: undefined }));
      }
      if (!containsPoster(matched.name) && !containsPoster(matched.hallName)) {
        setPosterSession("");
      }
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: {
      sessionDate?: string;
      time?: string;
      hallName?: string;
      title?: string;
      speaker?: string;
      reportPdfUrl?: string;
    } = {};

    if (!sessionDate.trim()) nextErrors.sessionDate = "Vui lòng chọn ngày.";
    if (!time.trim()) nextErrors.time = "Vui lòng nhập thời gian.";
    if (!hallName.trim()) nextErrors.hallName = "Vui lòng chọn hoặc nhập hội trường.";
    if (!title.trim()) nextErrors.title = "Vui lòng nhập chủ đề báo cáo / hoạt động.";
    if (!noSpeaker && !speakerValue.trim()) {
      nextErrors.speaker = "Vui lòng chọn hoặc nhập báo cáo viên (hoặc chọn không có báo cáo viên).";
    }
    if (!isOverviewHall && reportPdfUrl.trim() && !parsePdfReportUrl(reportPdfUrl)) {
      nextErrors.reportPdfUrl =
        "Link bài báo cáo chưa hợp lệ. Hãy dán link Google Drive hoặc đường dẫn https://... hợp lệ.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setFormError(null);
    setSubmitting(true);

    const trimmedGroup = groupValue.trim();
    const trimmedSpeaker = speakerValue.trim();
    const parsedOrder = Number(sortOrder);

    const payload: Record<string, unknown> = {
      ...(session ? { id: session.id } : {}),
      title: title.trim(),
      time: time.trim(),
      session_date: sessionDate.trim(),
      hall_name: hallName.trim(),
      poster_session:
        showPosterSelector && (posterSession === "1" || posterSession === "2")
          ? Number(posterSession)
          : null,
      reportPdfUrl: isOverviewHall ? "" : reportPdfUrl.trim(),
      reportPdfLabel: isOverviewHall ? "" : reportPdfLabel.trim(),
      sort_order: Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : 0,
    };

    if (noSpeaker || !trimmedSpeaker) {
      payload.speaker_id = null;
    } else if (selectedSpeaker) {
      payload.speaker_id = selectedSpeaker.id;
    } else {
      payload.speaker_id = null;
      payload.newSpeakerName = trimmedSpeaker;
    }

    if (!trimmedGroup) {
      payload.group_id = null;
    } else if (selectedGroup) {
      payload.group_id = selectedGroup.id;
    } else {
      payload.group_id = null;
      payload.newGroupName = trimmedGroup;
    }

    try {
      const res = await portalFetchJson<SaveSessionResponse>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/sessions`,
        {
          method: session ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
      onSaved(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể lưu mục lịch trình. Vui lòng thử lại.";
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 px-4 py-6"
      role="presentation"
      onMouseDown={() => {
        if (!submitting && !uploadingPdf) onClose();
      }}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            <h3 id="schedule-modal-title" className="text-xl font-black text-slate-950">
              {session ? "Cập nhật mục lịch trình" : "Thêm mục lịch trình"}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Thời gian, hội trường, phiên chuyên đề và báo cáo viên.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            disabled={submitting || uploadingPdf}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50"
            onClick={onClose}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form className="grid gap-5 px-6 py-6" onSubmit={(e) => void handleSubmit(e)}>
          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <Field label="Thuộc phiên (tùy chọn)">
            <HsccCombobox
              options={groupOptions}
              value={groupValue}
              onChange={handleGroupChange}
              allowCustom
              clearable
              placeholder="Chọn phiên có sẵn hoặc gõ tên phiên mới..."
              emptyText="Gõ tên phiên rồi nhấn Lưu để tự tạo phiên mới."
            />
            {isNewGroupTyped ? (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-900">
                <Sparkles className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                Sẽ tự động tạo phiên mới: &ldquo;{groupValue.trim()}&rdquo; khi lưu.
              </p>
            ) : (
              <span className="mt-2 block text-xs text-slate-500">
                Chọn phiên có sẵn (tự điền hội trường & ngày) hoặc gõ tên phiên mới để tạo tự
                động. Để trống nếu thuộc &ldquo;{OVERVIEW_HALL_NAME}&rdquo; hoặc không thuộc phiên
                nào.
              </span>
            )}
          </Field>

          {showPosterSelector ? (
            <Field label="Phiên poster">
              <select
                value={posterSession}
                onChange={(event) => setPosterSession(event.target.value as "" | "1" | "2")}
                className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
              >
                <option value="">Chưa chọn phiên poster</option>
                <option value="1">Phiên poster 1</option>
                <option value="2">Phiên poster 2</option>
              </select>
            </Field>
          ) : null}

          <div className="grid gap-5 sm:grid-cols-3">
            <Field label="Ngày *" error={errors.sessionDate}>
              <input
                type="date"
                value={sessionDate}
                onChange={(event) => {
                  setSessionDate(event.target.value);
                  if (errors.sessionDate) {
                    setErrors((prev) => ({ ...prev, sessionDate: undefined }));
                  }
                }}
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
              />
            </Field>
            <Field label="Thời gian *" error={errors.time}>
              <input
                type="text"
                value={time}
                onChange={(event) => {
                  setTime(event.target.value);
                  if (errors.time) setErrors((prev) => ({ ...prev, time: undefined }));
                }}
                placeholder="09:00 - 09:20"
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
              />
            </Field>
            <Field label="Hội trường *" error={errors.hallName}>
              <HsccCombobox
                options={hallOptions}
                value={hallName}
                onChange={(val) => {
                  setHallName(val);
                  if (errors.hallName) setErrors((prev) => ({ ...prev, hallName: undefined }));
                }}
                allowCustom
                clearable
                placeholder="Chọn hoặc nhập hội trường..."
                ariaInvalid={Boolean(errors.hallName)}
              />
            </Field>
          </div>

          <Field label="Chủ đề báo cáo / Nội dung *" error={errors.title}>
            <textarea
              rows={3}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
              }}
              placeholder="VD: Chiến lược tối ưu hóa kháng sinh theo PK/PD ở bệnh nhân sốc nhiễm khuẩn"
              className="min-h-24 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <input
                type="checkbox"
                checked={noSpeaker}
                onChange={(event) => {
                  setNoSpeaker(event.target.checked);
                  if (event.target.checked && errors.speaker) {
                    setErrors((prev) => ({ ...prev, speaker: undefined }));
                  }
                }}
                className="h-5 w-5 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-2 focus:ring-blue-700/30"
              />
              <span className="text-sm font-bold text-slate-900">
                Mục này không có báo cáo viên (vd: giải lao, khai mạc, thảo luận)
              </span>
            </label>

            <Field label="Thứ tự">
              <input
                type="number"
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
              />
            </Field>
          </div>

          {!noSpeaker ? (
            <Field label="Báo cáo viên *" error={errors.speaker}>
              <HsccCombobox
                options={speakerOptions}
                value={speakerValue}
                onChange={(val) => {
                  setSpeakerValue(val);
                  if (errors.speaker) setErrors((prev) => ({ ...prev, speaker: undefined }));
                }}
                allowCustom
                clearable
                placeholder="Chọn diễn giả có sẵn hoặc gõ tên mới..."
                emptyText="Gõ tên rồi nhấn Lưu để tự tạo diễn giả mới."
                ariaInvalid={Boolean(errors.speaker)}
              />
              {isNewSpeakerTyped ? (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-900">
                  <Sparkles className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                  Sẽ tự động tạo diễn giả mới: &ldquo;{speakerValue.trim()}&rdquo; khi lưu (có thể
                  bổ sung ảnh/đơn vị sau ở Quản lý Báo cáo viên).
                </p>
              ) : (
                <span className="mt-2 block text-xs text-slate-500">
                  Chọn từ danh sách diễn giả, hoặc gõ tên mới — diễn giả sẽ được tạo tự động khi
                  lưu.
                </span>
              )}
            </Field>
          ) : null}

          {!isOverviewHall ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/75 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-sky-700" aria-hidden="true" />
                  <span className="text-sm font-bold text-slate-900">
                    Bài báo cáo PDF (Tùy chọn)
                  </span>
                </div>
                {reportPdfUrl.trim() ? (
                  parsedPdfReport?.kind === "gdrive" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Google Drive (tự động xem trước)
                    </span>
                  ) : parsedPdfReport?.kind === "direct_pdf" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      File PDF trực tiếp
                    </span>
                  ) : parsedPdfReport?.kind === "external" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                      <CheckCircle2 className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                      Liên kết tài liệu hợp lệ
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      Link chưa hợp lệ
                    </span>
                  )
                ) : null}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={reportPdfUrl}
                  disabled={submitting || uploadingPdf}
                  onChange={(event) => {
                    setReportPdfUrl(event.target.value);
                    if (errors.reportPdfUrl) {
                      setErrors((prev) => ({ ...prev, reportPdfUrl: undefined }));
                    }
                  }}
                  placeholder="Dán link Google Drive hoặc link PDF trực tiếp..."
                  className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 disabled:opacity-60"
                />
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => void handlePdfFileChange(e)}
                />
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={submitting || uploadingPdf}
                    onClick={() => pdfInputRef.current?.click()}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 text-xs font-bold text-sky-800 transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {uploadingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{uploadingPdf ? "Đang tải..." : "Tải file PDF (≤ 10MB)"}</span>
                  </button>
                  {parsedPdfReport ? (
                    <a
                      href={parsedPdfReport.openUrl}
                      target="_blank"
                      rel="noreferrer"
                      title="Mở thử tài liệu"
                      aria-label="Mở thử tài liệu"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </a>
                  ) : null}
                  {reportPdfUrl.trim() ? (
                    <button
                      type="button"
                      disabled={submitting || uploadingPdf}
                      onClick={() => {
                        setReportPdfUrl("");
                        if (errors.reportPdfUrl) {
                          setErrors((prev) => ({ ...prev, reportPdfUrl: undefined }));
                        }
                      }}
                      title="Xóa đường dẫn PDF"
                      aria-label="Xóa đường dẫn PDF"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>

              {errors.reportPdfUrl ? (
                <p className="text-xs font-semibold text-rose-700">{errors.reportPdfUrl}</p>
              ) : null}

              <p className="text-xs leading-relaxed text-slate-600">
                Khuyên dùng link Google Drive (chế độ Bất kỳ ai có liên kết đều xem được) cho file
                nặng &gt; 10MB; hoặc tải trực tiếp PDF ≤ 10MB lên web.
              </p>

              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-700">
                  Nhãn nút xem báo cáo (tùy chọn)
                </span>
                <input
                  type="text"
                  maxLength={80}
                  value={reportPdfLabel}
                  disabled={submitting || uploadingPdf}
                  onChange={(event) => setReportPdfLabel(event.target.value)}
                  placeholder="Xem bài báo cáo"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 disabled:opacity-60"
                />
              </label>
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={submitting || uploadingPdf}
              className="inline-flex h-11 items-center justify-center rounded-lg border border-slate-200 px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              onClick={onClose}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 text-sm font-black text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-70"
              disabled={submitting || uploadingPdf}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Lưu
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-bold text-slate-900">{label}</span>
      {children}
      {error ? <span className="mt-1.5 block text-xs font-semibold text-rose-700">{error}</span> : null}
    </label>
  );
}

function FilterPill({
  label,
  count,
  active,
  highlight = false,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  highlight?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:text-sm ${
        active
          ? highlight
            ? "bg-emerald-700 text-white"
            : "bg-blue-800 text-white"
          : highlight
            ? "bg-emerald-50 text-emerald-900 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100"
            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
      }`}
    >
      <span>{label}</span>
      <span
        className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
          active ? "bg-white/20 text-white" : "bg-white text-slate-600"
        }`}
      >
        {count}
      </span>
    </button>
  );
}
