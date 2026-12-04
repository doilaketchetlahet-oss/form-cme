"use client";

import {
  AlertCircle,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  buildSpeakerRolesMap,
  getSpeakerAffiliation,
  normalizeSearchText,
} from "@/lib/hscc/program";
import type { HsccPortalAdminPayload, HsccSpeaker } from "@/lib/hscc/types";
import { useConfirm } from "@/lib/ui/confirm";
import { PortalApiError, portalFetchJson, uploadPortalAsset } from "./portal-api";
import { useEventPortal } from "./PortalContext";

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

function sortSpeakers(list: HsccSpeaker[]): HsccSpeaker[] {
  return [...list].sort(
    (a, b) =>
      (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
      a.name.localeCompare(b.name, "vi"),
  );
}

function syncPortalSpeakers(
  prev: HsccPortalAdminPayload | null,
  nextSpeakers: HsccSpeaker[],
  deletedSpeakerId?: string,
): HsccPortalAdminPayload | null {
  if (!prev) return prev;
  const sorted = sortSpeakers(nextSpeakers);
  const byId = new Map(sorted.map((s) => [s.id, s]));

  const nextGroups = prev.sessionGroups.map((group) => {
    const chairIds = deletedSpeakerId
      ? group.chairIds.filter((cid) => cid !== deletedSpeakerId)
      : group.chairIds;
    return {
      ...group,
      chairIds,
      chairs: chairIds
        .map((cid) => byId.get(cid))
        .filter((s): s is HsccSpeaker => Boolean(s)),
    };
  });

  const nextSessions = prev.sessions.map((session) => ({
    ...session,
    speaker: session.speakerId ? byId.get(session.speakerId) ?? null : null,
  }));

  return {
    ...prev,
    speakers: sorted,
    sessionGroups: nextGroups,
    sessions: nextSessions,
    stats: {
      ...prev.stats,
      totalSpeakers: sorted.length,
      landingSpeakers: sorted.filter((s) => s.showOnLanding).length,
    },
  };
}

function SpeakerAvatar({
  src,
  name,
  sizeClass = "h-10 w-10 text-xs",
}: {
  src?: string;
  name: string;
  sizeClass?: string;
}) {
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
        className={`${sizeClass} shrink-0 rounded-full border border-slate-200 object-cover object-top bg-slate-100`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} inline-flex shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 font-extrabold text-emerald-800`}
    >
      {speakerInitials(name)}
    </span>
  );
}

export function PortalSpeakersManager() {
  const { eventId, data, loading, error, canWrite, refresh, setData } = useEventPortal();
  const confirm = useConfirm();

  const [query, setQuery] = useState("");
  const [editingSpeaker, setEditingSpeaker] = useState<HsccSpeaker | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const speakers = useMemo(() => data?.speakers ?? [], [data?.speakers]);
  const sessions = useMemo(() => data?.sessions ?? [], [data?.sessions]);
  const sessionGroups = useMemo(() => data?.sessionGroups ?? [], [data?.sessionGroups]);

  const rolesMap = useMemo(
    () => buildSpeakerRolesMap(speakers, sessions, sessionGroups),
    [speakers, sessions, sessionGroups],
  );

  const filteredSpeakers = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return speakers;
    return speakers.filter((speaker) =>
      normalizeSearchText(
        `${speaker.name} ${speaker.title} ${speaker.hospital} ${speaker.bio} ${speaker.slug}`,
      ).includes(q),
    );
  }, [query, speakers]);

  const openCreateModal = () => {
    if (!canWrite) return;
    setActionError(null);
    setEditingSpeaker(null);
    setIsModalOpen(true);
  };

  const openEditModal = (speaker: HsccSpeaker) => {
    if (!canWrite) return;
    setActionError(null);
    setEditingSpeaker(speaker);
    setIsModalOpen(true);
  };

  const handleToggleLanding = async (speaker: HsccSpeaker) => {
    if (!canWrite || togglingId === speaker.id) return;
    setActionError(null);
    const nextValue = !speaker.showOnLanding;
    setTogglingId(speaker.id);

    // Optimistic update
    setData((prev) => {
      if (!prev) return prev;
      return syncPortalSpeakers(
        prev,
        prev.speakers.map((item) =>
          item.id === speaker.id ? { ...item, showOnLanding: nextValue } : item,
        ),
      );
    });

    try {
      const res = await portalFetchJson<{ ok: true; speaker: HsccSpeaker }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/speakers`,
        {
          method: "PATCH",
          body: JSON.stringify({
            id: speaker.id,
            show_on_landing: nextValue,
          }),
        },
      );
      setData((prev) => {
        if (!prev) return prev;
        return syncPortalSpeakers(
          prev,
          prev.speakers.map((item) => (item.id === res.speaker.id ? res.speaker : item)),
        );
      });
      toast.success(
        nextValue
          ? `Đã hiển thị ${speaker.name} trên trang chủ.`
          : `Đã ẩn ${speaker.name} khỏi trang chủ.`,
      );
    } catch (err) {
      // Revert optimistic toggle
      setData((prev) => {
        if (!prev) return prev;
        return syncPortalSpeakers(
          prev,
          prev.speakers.map((item) =>
            item.id === speaker.id ? { ...item, showOnLanding: !nextValue } : item,
          ),
        );
      });
      const msg =
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái hiển thị.";
      setActionError(msg);
      toast.error(msg);
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (speaker: HsccSpeaker) => {
    if (!canWrite || deletingId) return;
    setActionError(null);

    const role = rolesMap.get(speaker.id);
    const chairWarning =
      role && role.chairedGroups.length > 0
        ? ` Diễn giả này cũng sẽ được gỡ khỏi vai trò chủ tọa ở ${role.chairedGroups.length} phiên.`
        : "";

    const accepted = await confirm({
      title: `Xóa diễn giả "${speaker.name}"?`,
      description: `Hồ sơ diễn giả sẽ bị xóa khỏi sự kiện này.${chairWarning}`,
      confirmText: "Xóa diễn giả",
      cancelText: "Hủy",
      destructive: true,
    });
    if (!accepted) return;

    setDeletingId(speaker.id);
    try {
      await portalFetchJson<{ ok: true; id: string }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/speakers?id=${encodeURIComponent(speaker.id)}`,
        { method: "DELETE" },
      );
      setData((prev) => {
        if (!prev) return prev;
        return syncPortalSpeakers(
          prev,
          prev.speakers.filter((item) => item.id !== speaker.id),
          speaker.id,
        );
      });
      toast.success(`Đã xóa diễn giả "${speaker.name}".`);
    } catch (err) {
      if (err instanceof PortalApiError && (err.status === 409 || err.code === "SPEAKER_IN_USE")) {
        const friendlyMsg =
          err.message ||
          `Không thể xóa "${speaker.name}" vì diễn giả đang được gán vào bài báo cáo trong Lịch trình. Hãy gỡ hoặc đổi báo cáo viên ở mục Lịch trình trước khi xóa.`;
        setActionError(friendlyMsg);
        toast.error(friendlyMsg);
      } else {
        const msg = err instanceof Error ? err.message : "Không thể xóa diễn giả.";
        setActionError(msg);
        toast.error(msg);
      }
    } finally {
      setDeletingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-sm text-slate-600 shadow-sm">
        <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-blue-700" aria-hidden="true" />
        Đang tải danh sách báo cáo viên & chủ tọa...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
        <p className="font-bold">Không thể tải dữ liệu diễn giả</p>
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

  const landingCount = speakers.filter((s) => s.showOnLanding).length;

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-black text-slate-950">Quản lý Báo cáo viên</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
              <Users className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              {speakers.length} diễn giả · {landingCount} hiển thị trang chủ
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Quản lý danh sách Chủ tọa & Báo cáo viên thuộc sự kiện này.
          </p>
        </div>

        <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative block">
            <span className="sr-only">Tìm Chủ tọa & BCV</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20 sm:w-60"
              placeholder="Tìm tên, học vị, đơn vị, bio..."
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
            Thêm diễn giả mới
          </button>
        </div>
      </div>

      {!canWrite ? (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs font-medium text-amber-900">
          Chế độ chỉ xem: bạn không có quyền thêm, sửa hoặc xóa danh sách diễn giả.
        </div>
      ) : null}

      {data?.migrationRequired ? (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
          Database chưa chạy migration HSCC Portal (<code className="font-mono text-xs">supabase/hscc-portal.sql</code>). Hãy chạy migration để lưu diễn giả.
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

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3">Avatar</th>
              <th className="px-5 py-3">Tên</th>
              <th className="px-5 py-3">Học vị / Chức danh / Đơn vị</th>
              <th className="px-5 py-3">Giới thiệu (Bio)</th>
              <th className="px-5 py-3">Trang chủ</th>
              <th className="px-5 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredSpeakers.map((speaker) => {
              const role = rolesMap.get(speaker.id);
              const isBusy = togglingId === speaker.id || deletingId === speaker.id;
              return (
                <tr key={speaker.id} className="bg-white transition-colors hover:bg-slate-50/70">
                  <td className="px-5 py-4">
                    <SpeakerAvatar src={speaker.avatarUrl} name={speaker.name} />
                  </td>
                  <td className="min-w-[210px] px-5 py-4">
                    <p className="font-bold text-slate-950">{speaker.name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {role && role.talkCount > 0 ? (
                        <span className="inline-flex rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                          {role.talkCount} báo cáo
                        </span>
                      ) : null}
                      {role && role.chairedGroups.length > 0 ? (
                        <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                          Chủ tọa {role.chairedGroups.length} phiên
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="min-w-[260px] px-5 py-4 text-slate-700">
                    {getSpeakerAffiliation(speaker)}
                  </td>
                  <td className="min-w-[240px] max-w-sm px-5 py-4 text-xs leading-relaxed text-slate-600">
                    {speaker.bio ? (
                      <p className="line-clamp-2">{speaker.bio}</p>
                    ) : (
                      <span className="italic text-slate-400">Chưa có giới thiệu</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={speaker.showOnLanding}
                      aria-label={`${speaker.showOnLanding ? "Ẩn" : "Hiển thị"} ${speaker.name} ở trang chủ`}
                      disabled={!canWrite || isBusy}
                      onClick={() => void handleToggleLanding(speaker)}
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
                        speaker.showOnLanding
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100"
                      }`}
                    >
                      {togglingId === speaker.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : speaker.showOnLanding ? (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {speaker.showOnLanding ? "Hiển thị" : "Đang ẩn"}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-5 py-4">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={!canWrite || isBusy}
                        title={canWrite ? `Sửa ${speaker.name}` : "Chỉ xem"}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-blue-50 hover:text-blue-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                        aria-label={`Sửa ${speaker.name}`}
                        onClick={() => openEditModal(speaker)}
                      >
                        <Edit3 className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={!canWrite || isBusy}
                        title={canWrite ? `Xóa ${speaker.name}` : "Chỉ xem"}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                        aria-label={`Xóa ${speaker.name}`}
                        onClick={() => void handleDelete(speaker)}
                      >
                        {deletingId === speaker.id ? (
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

      {filteredSpeakers.length === 0 ? (
        <div className="px-5 py-12 text-center">
          <p className="text-sm font-medium text-slate-600">
            {query.trim()
              ? "Không tìm thấy Chủ tọa / Báo cáo viên phù hợp với từ khóa."
              : "Chưa có diễn giả nào trong sự kiện này. Nhấn \"Thêm diễn giả mới\" để bắt đầu."}
          </p>
        </div>
      ) : null}

      {isModalOpen ? (
        <SpeakerModal
          eventId={eventId}
          speaker={editingSpeaker}
          defaultSortOrder={
            editingSpeaker
              ? editingSpeaker.sortOrder
              : speakers.length > 0
                ? Math.max(...speakers.map((s) => s.sortOrder ?? 0)) + 1
                : 1
          }
          onClose={() => setIsModalOpen(false)}
          onSaved={(savedSpeaker) => {
            setData((prev) => {
              if (!prev) return prev;
              const nextList = editingSpeaker
                ? prev.speakers.map((item) => (item.id === savedSpeaker.id ? savedSpeaker : item))
                : [...prev.speakers, savedSpeaker];
              return syncPortalSpeakers(prev, nextList);
            });
            setIsModalOpen(false);
            toast.success(
              editingSpeaker
                ? `Đã cập nhật diễn giả "${savedSpeaker.name}".`
                : `Đã thêm diễn giả "${savedSpeaker.name}".`,
            );
          }}
        />
      ) : null}
    </section>
  );
}

type SpeakerModalProps = {
  eventId: string;
  speaker: HsccSpeaker | null;
  defaultSortOrder: number;
  onClose: () => void;
  onSaved: (speaker: HsccSpeaker) => void;
};

function SpeakerModal({
  eventId,
  speaker,
  defaultSortOrder,
  onClose,
  onSaved,
}: SpeakerModalProps) {
  const [name, setName] = useState(speaker?.name ?? "");
  const [title, setTitle] = useState(speaker?.title ?? "");
  const [hospital, setHospital] = useState(speaker?.hospital ?? "");
  const [avatarUrl, setAvatarUrl] = useState(speaker?.avatarUrl ?? "");
  const [bio, setBio] = useState(speaker?.bio ?? "");
  const [showOnLanding, setShowOnLanding] = useState(speaker ? speaker.showOnLanding : true);
  const [sortOrder, setSortOrder] = useState(String(speaker?.sortOrder ?? defaultSortOrder));

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting && !uploading) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting, uploading]);

  const handleAvatarUpload = async (file: File | null) => {
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setFormError("Ảnh đại diện vượt quá dung lượng tối đa 6 MB.");
      return;
    }
    setFormError(null);
    setUploading(true);
    try {
      const uploadedUrl = await uploadPortalAsset(eventId, file, "avatar");
      setAvatarUrl(uploadedUrl);
      toast.success("Đã tải ảnh đại diện lên thành công.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể tải ảnh đại diện.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setNameError("Vui lòng nhập họ tên diễn giả.");
      return;
    }
    setNameError(null);
    setFormError(null);
    setSubmitting(true);

    const parsedOrder = Number(sortOrder);
    const payload = {
      ...(speaker ? { id: speaker.id } : {}),
      name: cleanName,
      title: title.trim(),
      hospital: hospital.trim(),
      avatar_url: avatarUrl.trim(),
      bio: bio.trim(),
      show_on_landing: showOnLanding,
      sort_order: Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : 0,
    };

    try {
      const res = await portalFetchJson<{ ok: true; speaker: HsccSpeaker }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/speakers`,
        {
          method: speaker ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
      onSaved(res.speaker);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể lưu thông tin diễn giả.";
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
        if (!submitting && !uploading) onClose();
      }}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="speaker-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            <h3 id="speaker-modal-title" className="text-xl font-black text-slate-950">
              {speaker ? "Cập nhật diễn giả" : "Thêm diễn giả mới"}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Thông tin Chủ tọa / Báo cáo viên hiển thị trên chương trình và trang hồ sơ riêng.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            disabled={submitting || uploading}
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

          <Field label="Họ và tên *" error={nameError ?? undefined}>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError(null);
              }}
              placeholder="VD: PGS.TS.BS. Nguyễn Minh Tuấn"
              className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Học vị / Chức danh">
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="VD: Trưởng khoa Hồi sức Tích cực"
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
              />
            </Field>
            <Field label="Đơn vị công tác / Bệnh viện">
              <input
                type="text"
                value={hospital}
                onChange={(event) => setHospital(event.target.value)}
                placeholder="VD: Bệnh viện Đại học Y Dược"
                className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
              />
            </Field>
          </div>

          <div>
            <span className="mb-2 block text-sm font-bold text-slate-900">Ảnh đại diện</span>
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
              <SpeakerAvatar
                src={avatarUrl}
                name={name || "BCV"}
                sizeClass="h-16 w-16 text-lg"
              />
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(event) => void handleAvatarUpload(event.target.files?.[0] ?? null)}
                  />
                  <button
                    type="button"
                    disabled={uploading || submitting}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {uploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {uploading ? "Đang tải ảnh..." : "Tải ảnh từ máy"}
                  </button>
                  {avatarUrl ? (
                    <button
                      type="button"
                      disabled={uploading || submitting}
                      onClick={() => setAvatarUrl("")}
                      className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Gỡ ảnh
                    </button>
                  ) : null}
                </div>
                <input
                  type="text"
                  value={avatarUrl}
                  onChange={(event) => setAvatarUrl(event.target.value)}
                  placeholder="Hoặc dán URL ảnh trực tiếp (https://... hoặc /...)"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                />
                <p className="text-[11px] text-slate-500">
                  Hỗ trợ JPG, PNG, WebP (tối đa 6 MB). Để trống sẽ hiển thị chữ cái viết tắt.
                </p>
              </div>
            </div>
          </div>

          <Field label="Giới thiệu / Tiểu sử (Bio)">
            <textarea
              rows={3}
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              placeholder="Quá trình công tác, hướng nghiên cứu chính, đóng góp chuyên môn..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <input
                type="checkbox"
                checked={showOnLanding}
                onChange={(event) => setShowOnLanding(event.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-2 focus:ring-blue-700/30"
              />
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  Hiển thị Chủ tọa/BCV ở trang chủ (landing page)
                </span>
                <span className="mt-1 block text-xs text-slate-500">
                  Bỏ chọn để ẩn khỏi mục &ldquo;Diễn giả tham dự&rdquo; ở trang chủ. Người này vẫn
                  tìm được qua ô tìm kiếm và trang chi tiết riêng.
                </span>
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

          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={submitting || uploading}
              className="inline-flex h-11 items-center justify-center rounded-lg border border-slate-200 px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              onClick={onClose}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 text-sm font-black text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-70"
              disabled={submitting || uploading}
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
