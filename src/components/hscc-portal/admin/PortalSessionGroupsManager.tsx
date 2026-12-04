"use client";

import {
  AlertCircle,
  Calendar,
  Edit3,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  DEFAULT_HALL_PRESETS,
  formatVietnamDate,
  formatVietnamDateHeading,
  getSpeakerAffiliation,
  normalizeSearchText,
  parseFirstMinute,
} from "@/lib/hscc/program";
import type {
  HsccPortalAdminPayload,
  HsccSessionGroup,
  HsccSpeaker,
} from "@/lib/hscc/types";
import { useConfirm } from "@/lib/ui/confirm";
import { HsccCombobox, type ComboboxOption } from "./HsccCombobox";
import { portalFetchJson } from "./portal-api";
import { useEventPortal } from "./PortalContext";

function sortSessionGroups(groups: HsccSessionGroup[]): HsccSessionGroup[] {
  return [...groups].sort(
    (a, b) =>
      a.sessionDate.localeCompare(b.sessionDate) ||
      (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
      parseFirstMinute(a.time) - parseFirstMinute(b.time) ||
      a.name.localeCompare(b.name, "vi"),
  );
}

function hydrateGroupChairs(
  group: HsccSessionGroup,
  speakerMap: Map<string, HsccSpeaker>,
): HsccSessionGroup {
  return {
    ...group,
    chairs: (group.chairIds ?? [])
      .map((cid) => speakerMap.get(cid))
      .filter((s): s is HsccSpeaker => Boolean(s)),
  };
}

function syncPortalSessionGroups(
  prev: HsccPortalAdminPayload | null,
  nextGroups: HsccSessionGroup[],
  deletedGroupId?: string,
): HsccPortalAdminPayload | null {
  if (!prev) return prev;
  const speakerMap = new Map(prev.speakers.map((s) => [s.id, s]));
  const sorted = sortSessionGroups(nextGroups).map((g) =>
    hydrateGroupChairs(g, speakerMap),
  );
  const nextSessions = deletedGroupId
    ? prev.sessions.map((s) =>
        s.groupId === deletedGroupId ? { ...s, groupId: null } : s,
      )
    : prev.sessions;

  return {
    ...prev,
    sessionGroups: sorted,
    sessions: nextSessions,
    stats: {
      ...prev.stats,
      totalSessionGroups: sorted.length,
    },
  };
}

export function PortalSessionGroupsManager() {
  const { eventId, data, loading, error, canWrite, refresh, setData } = useEventPortal();
  const confirm = useConfirm();

  const [query, setQuery] = useState("");
  const [editingGroup, setEditingGroup] = useState<HsccSessionGroup | null>(null);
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

  const talkCountByGroup = useMemo(() => {
    const counts = new Map<string, number>();
    for (const session of sessions) {
      if (!session.groupId) continue;
      counts.set(session.groupId, (counts.get(session.groupId) ?? 0) + 1);
    }
    return counts;
  }, [sessions]);

  const hallSuggestions = useMemo(() => {
    const set = new Set<string>(DEFAULT_HALL_PRESETS);
    for (const g of groups) {
      if (g.hallName?.trim()) set.add(g.hallName.trim());
    }
    for (const s of sessions) {
      if (s.hallName?.trim()) set.add(s.hallName.trim());
    }
    return Array.from(set);
  }, [groups, sessions]);

  const filteredGroups = useMemo(() => {
    const q = normalizeSearchText(query);
    const ordered = sortSessionGroups(groups);
    if (!q) return ordered;
    return ordered.filter((group) => {
      const chairs =
        group.chairs && group.chairs.length > 0
          ? group.chairs
          : (group.chairIds ?? [])
              .map((cid) => speakerMap.get(cid))
              .filter((s): s is HsccSpeaker => Boolean(s));
      const chairNames = chairs.map((c) => c.name).join(" ");
      return normalizeSearchText(
        `${group.name} ${group.hallName} ${group.time} ${group.sessionDate} ${formatVietnamDate(group.sessionDate)} ${chairNames}`,
      ).includes(q);
    });
  }, [groups, query, speakerMap]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, HsccSessionGroup[]>();
    for (const group of filteredGroups) {
      const key = group.sessionDate || "Chưa rõ ngày";
      const list = map.get(key) ?? [];
      list.push(group);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredGroups]);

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
    setEditingGroup(null);
    setIsModalOpen(true);
  };

  const openEditModal = (group: HsccSessionGroup) => {
    if (!canWrite) return;
    setActionError(null);
    setEditingGroup(group);
    setIsModalOpen(true);
  };

  const handleDelete = async (group: HsccSessionGroup) => {
    if (!canWrite || deletingId) return;
    setActionError(null);

    const talkCount = talkCountByGroup.get(group.id) ?? 0;
    const talkNote =
      talkCount > 0
        ? ` ${talkCount} bài báo cáo đang thuộc phiên này sẽ không bị xóa nhưng sẽ chuyển về trạng thái chưa gán phiên.`
        : " Các báo cáo thuộc phiên này (nếu có) sẽ chuyển về trạng thái chưa gán phiên.";

    const accepted = await confirm({
      title: `Xóa phiên "${group.name}"?`,
      description: `Khối phiên sẽ bị xóa khỏi chương trình.${talkNote}`,
      confirmText: "Xóa phiên",
      cancelText: "Hủy",
      destructive: true,
    });
    if (!accepted) return;

    setDeletingId(group.id);
    try {
      await portalFetchJson<{ ok: true; id: string }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/session-groups?id=${encodeURIComponent(group.id)}`,
        { method: "DELETE" },
      );
      setData((prev) => {
        if (!prev) return prev;
        return syncPortalSessionGroups(
          prev,
          prev.sessionGroups.filter((item) => item.id !== group.id),
          group.id,
        );
      });
      toast.success(`Đã xóa phiên "${group.name}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể xóa phiên.";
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
        Đang tải danh sách phiên chuyên đề...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
        <p className="font-bold">Không thể tải dữ liệu phiên chuyên đề</p>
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
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-black text-slate-950">Quản lý Phiên</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
              <Layers className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              {groups.length} phiên
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Tạo phiên (tên phiên, hội trường, khung giờ & chủ tọa) một lần, sau đó gán bài báo cáo
            vào phiên ở mục Lịch trình.
          </p>
        </div>

        <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative block">
            <span className="sr-only">Tìm phiên chuyên đề</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 sm:w-60"
              placeholder="Tìm tên phiên, hội trường, chủ tọa..."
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
            Thêm phiên
          </button>
        </div>
      </div>

      {!canWrite ? (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs font-medium text-amber-900">
          Chế độ chỉ xem: bạn không có quyền thêm, sửa hoặc xóa phiên chuyên đề.
        </div>
      ) : null}

      {data?.migrationRequired ? (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
          Database chưa chạy migration HSCC Portal (<code className="font-mono text-xs">supabase/hscc-portal.sql</code>). Hãy chạy migration để quản lý phiên.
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

      {groupedByDate.length > 0 ? (
        <div className="divide-y divide-slate-200">
          {groupedByDate.map(([dateKey, dateGroups]) => (
            <div key={dateKey}>
              <div className="flex items-center justify-between gap-3 bg-slate-50/90 px-5 py-2.5 border-b border-slate-200">
                <div className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
                  <Calendar className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <span>{formatVietnamDateHeading(dateKey)}</span>
                </div>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-slate-600 border border-slate-200 tabular-nums">
                  {dateGroups.length} phiên
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-white text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="w-20 px-5 py-3">Thứ tự</th>
                      <th className="px-5 py-3">Tên phiên</th>
                      <th className="px-5 py-3">Thời gian</th>
                      <th className="px-5 py-3">Hội trường</th>
                      <th className="px-5 py-3">Chủ tọa</th>
                      <th className="px-5 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dateGroups.map((group) => {
                      const chairs =
                        group.chairs && group.chairs.length > 0
                          ? group.chairs
                          : (group.chairIds ?? [])
                              .map((cid) => speakerMap.get(cid))
                              .filter((s): s is HsccSpeaker => Boolean(s));
                      const talkCount = talkCountByGroup.get(group.id) ?? 0;
                      const isDeleting = deletingId === group.id;

                      return (
                        <tr key={group.id} className="bg-white transition-colors hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-5 py-4">
                            <span className="inline-flex min-w-[2.25rem] justify-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold text-slate-600 tabular-nums">
                              #{group.sortOrder}
                            </span>
                          </td>
                          <td className="min-w-[260px] px-5 py-4">
                            <p className="font-bold text-slate-950">{group.name}</p>
                            <p className="mt-1 text-xs text-slate-500 tabular-nums">
                              {formatVietnamDate(group.sessionDate)} · {talkCount} bài báo cáo
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 font-semibold tabular-nums text-blue-900">
                            {group.time || <span className="font-normal text-slate-400">—</span>}
                          </td>
                          <td className="whitespace-nowrap px-5 py-4">
                            <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-900">
                              {group.hallName}
                            </span>
                          </td>
                          <td className="min-w-[240px] px-5 py-4">
                            {chairs.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {chairs.map((chair) => (
                                  <span
                                    key={chair.id}
                                    className="inline-flex items-center rounded-full border border-blue-100 bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-900"
                                  >
                                    {chair.name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs italic text-slate-400">Chưa gán chủ tọa</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-5 py-4">
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                disabled={!canWrite || isDeleting}
                                title={canWrite ? `Sửa ${group.name}` : "Chỉ xem"}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-blue-50 hover:text-blue-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                                aria-label={`Sửa ${group.name}`}
                                onClick={() => openEditModal(group)}
                              >
                                <Edit3 className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={!canWrite || isDeleting}
                                title={canWrite ? `Xóa ${group.name}` : "Chỉ xem"}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                                aria-label={`Xóa ${group.name}`}
                                onClick={() => void handleDelete(group)}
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
            </div>
          ))}
        </div>
      ) : (
        <div className="px-5 py-12 text-center">
          <p className="text-sm font-medium text-slate-600">
            {query.trim()
              ? "Không tìm thấy phiên nào phù hợp với từ khóa."
              : "Chưa có phiên nào. Nhấn \"Thêm phiên\" để tạo khối phiên đầu tiên."}
          </p>
        </div>
      )}

      {isModalOpen ? (
        <GroupModal
          eventId={eventId}
          group={editingGroup}
          speakers={speakers}
          hallSuggestions={hallSuggestions}
          defaultDate={defaultSessionDate}
          defaultSortOrder={
            editingGroup
              ? editingGroup.sortOrder
              : groups.length > 0
                ? Math.max(...groups.map((g) => g.sortOrder ?? 0)) + 1
                : 1
          }
          onClose={() => setIsModalOpen(false)}
          onSaved={(saved) => {
            setData((prev) => {
              if (!prev) return prev;
              const nextList = editingGroup
                ? prev.sessionGroups.map((item) => (item.id === saved.id ? saved : item))
                : [...prev.sessionGroups, saved];
              return syncPortalSessionGroups(prev, nextList);
            });
            setIsModalOpen(false);
            toast.success(
              editingGroup
                ? `Đã cập nhật phiên "${saved.name}".`
                : `Đã tạo phiên "${saved.name}".`,
            );
          }}
        />
      ) : null}
    </section>
  );
}

type GroupModalProps = {
  eventId: string;
  group: HsccSessionGroup | null;
  speakers: HsccSpeaker[];
  hallSuggestions: string[];
  defaultDate: string;
  defaultSortOrder: number;
  onClose: () => void;
  onSaved: (group: HsccSessionGroup) => void;
};

function GroupModal({
  eventId,
  group,
  speakers,
  hallSuggestions,
  defaultDate,
  defaultSortOrder,
  onClose,
  onSaved,
}: GroupModalProps) {
  const [name, setName] = useState(group?.name ?? "");
  const [sessionDate, setSessionDate] = useState(group?.sessionDate ?? defaultDate);
  const [time, setTime] = useState(group?.time ?? "");
  const [hallName, setHallName] = useState(group?.hallName ?? "");
  const [sortOrder, setSortOrder] = useState(String(group?.sortOrder ?? defaultSortOrder));
  const [chairIds, setChairIds] = useState<string[]>(group?.chairIds ?? []);

  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<{
    name?: string;
    sessionDate?: string;
    hallName?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);

  const speakerMap = useMemo(
    () => new Map(speakers.map((speaker) => [speaker.id, speaker])),
    [speakers],
  );

  const chairPickerOptions: ComboboxOption[] = useMemo(
    () =>
      speakers
        .filter((speaker) => !chairIds.includes(speaker.id))
        .map((speaker) => ({
          value: speaker.id,
          label: speaker.name,
          description: getSpeakerAffiliation(speaker),
        })),
    [speakers, chairIds],
  );

  const hallOptions: ComboboxOption[] = useMemo(
    () => hallSuggestions.map((hall) => ({ value: hall, label: hall })),
    [hallSuggestions],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || submitting) return;
      const active = document.activeElement;
      if (active?.getAttribute("role") === "combobox" && active.getAttribute("aria-expanded") === "true") {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: { name?: string; sessionDate?: string; hallName?: string } = {};
    if (!name.trim()) nextErrors.name = "Vui lòng nhập tên phiên.";
    if (!sessionDate.trim()) nextErrors.sessionDate = "Vui lòng chọn ngày diễn ra phiên.";
    if (!hallName.trim()) nextErrors.hallName = "Vui lòng chọn hoặc nhập tên hội trường.";

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setFormError(null);
    setSubmitting(true);

    const parsedOrder = Number(sortOrder);
    const payload = {
      ...(group ? { id: group.id } : {}),
      name: name.trim(),
      session_date: sessionDate.trim(),
      hall_name: hallName.trim(),
      time: time.trim(),
      chair_ids: chairIds,
      sort_order: Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : 0,
    };

    try {
      const res = await portalFetchJson<{ ok: true; sessionGroup: HsccSessionGroup }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/session-groups`,
        {
          method: group ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
      onSaved(res.sessionGroup);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể lưu phiên. Vui lòng thử lại.";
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
        if (!submitting) onClose();
      }}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            <h3 id="group-modal-title" className="text-xl font-black text-slate-950">
              {group ? "Cập nhật phiên" : "Thêm phiên mới"}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Cấu hình tên khối phiên, ngày, hội trường và danh sách chủ tọa.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            disabled={submitting}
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

          <Field label="Tên phiên *" error={errors.name}>
            <textarea
              rows={2}
              autoFocus
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              placeholder="VD: PHIÊN 2A: ARDS VÀ THÔNG KHÍ CƠ HỌC"
              className="min-h-16 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-3">
            <Field label="Ngày *" error={errors.sessionDate}>
              <input
                type="date"
                value={sessionDate}
                onChange={(event) => {
                  setSessionDate(event.target.value);
                  if (errors.sessionDate) setErrors((prev) => ({ ...prev, sessionDate: undefined }));
                }}
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
              />
            </Field>
            <Field label="Thời gian">
              <input
                type="text"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                placeholder="VD: 10:30 - 12:00"
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
              />
            </Field>
            <Field label="Thứ tự sắp xếp">
              <input
                type="number"
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
              />
            </Field>
          </div>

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
              placeholder="Chọn hoặc nhập tên hội trường..."
              ariaInvalid={Boolean(errors.hallName)}
            />
          </Field>

          <div>
            <span className="mb-2 block text-sm font-bold text-slate-900">
              Chủ tọa ({chairIds.length})
            </span>
            {chairIds.length > 0 ? (
              <ul className="mb-3 flex flex-wrap gap-2">
                {chairIds.map((id) => {
                  const chair = speakerMap.get(id);
                  return (
                    <li
                      key={id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 py-1 pl-3 pr-1.5 text-sm font-bold text-blue-900"
                    >
                      <span>{chair ? chair.name : id}</span>
                      <button
                        type="button"
                        aria-label={`Bỏ ${chair ? chair.name : "chủ tọa"}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-blue-700 transition hover:bg-blue-100"
                        onClick={() =>
                          setChairIds((current) => current.filter((chairId) => chairId !== id))
                        }
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            <HsccCombobox
              options={chairPickerOptions}
              value=""
              resetOnSelect
              onChange={(id) => {
                if (id) {
                  setChairIds((current) => (current.includes(id) ? current : [...current, id]));
                }
              }}
              placeholder="Tìm và thêm chủ tọa từ danh sách diễn giả..."
              emptyText={
                speakers.length === 0
                  ? "Chưa có diễn giả nào. Hãy thêm ở mục Quản lý Báo cáo viên trước."
                  : "Không tìm thấy (hoặc đã thêm hết)."
              }
            />
            <p className="mt-2 text-xs text-slate-500">
              Chọn từ danh sách diễn giả của sự kiện. Có thể thêm nhiều chủ tọa cho một phiên.
            </p>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={submitting}
              className="inline-flex h-11 items-center justify-center rounded-lg border border-slate-200 px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              onClick={onClose}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 text-sm font-black text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-70"
              disabled={submitting}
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
