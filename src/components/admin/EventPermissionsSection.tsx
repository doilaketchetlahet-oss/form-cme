"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  Layers,
  Loader2,
  RefreshCw,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useConfirm } from "@/lib/ui/confirm";

type EventOption = {
  id: string;
  name: string;
  slug: string | null;
};

type EventMemberListItem = {
  id: string;
  eventId: string;
  eventName: string;
  eventSlug: string | null;
  email: string;
  role: "manager" | "viewer";
  grantedBy: string | null;
  createdAt: string | null;
};

export function EventPermissionsSection({
  canManage,
  registeredUsers,
}: {
  canManage: boolean;
  registeredUsers: Array<{ email: string }>;
}) {
  const confirm = useConfirm();
  const [events, setEvents] = useState<EventOption[]>([]);
  const [members, setMembers] = useState<EventMemberListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [selectedEventId, setSelectedEventId] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [roleInput, setRoleInput] = useState<"manager" | "viewer">("manager");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const getToken = async () => {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? "";
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch("/api/admin/permissions/event-members", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) return;
      const nextEvents = (json.events ?? []) as EventOption[];
      setEvents(nextEvents);
      setMembers((json.members ?? []) as EventMemberListItem[]);
      setMigrationRequired(Boolean(json.migrationRequired));
      setSelectedEventId((cur) => cur || nextEvents[0]?.id || "");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (!active) return;
      await loadAll();
    };
    void run();
    return () => {
      active = false;
    };
  }, [loadAll]);

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !selectedEventId || !emailInput.trim() || submitting) return;
    setSubmitting(true);
    try {
      const token = await getToken();
      const res = await fetch(
        `/api/admin/events/${encodeURIComponent(selectedEventId)}/portal/members`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            email: emailInput.trim().toLowerCase(),
            role: roleInput,
          }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        toast.error(json?.error || "Cấp quyền sự kiện thất bại.");
        return;
      }
      setEmailInput("");
      toast.success("Đã cấp quyền quản trị sự kiện!");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (
    item: EventMemberListItem,
    nextRole: "manager" | "viewer",
  ) => {
    if (!canManage || busyId) return;
    setBusyId(item.id);
    try {
      const token = await getToken();
      const res = await fetch(
        `/api/admin/events/${encodeURIComponent(item.eventId)}/portal/members`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ id: item.id, role: nextRole }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        toast.error(json?.error || "Không thể đổi vai trò.");
        return;
      }
      setMembers((prev) =>
        prev.map((m) => (m.id === item.id ? { ...m, role: nextRole } : m)),
      );
      toast.success("Đã cập nhật vai trò sự kiện.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (item: EventMemberListItem) => {
    if (!canManage || busyId) return;
    const ok = await confirm({
      title: "Thu hồi quyền sự kiện?",
      description: `Gỡ quyền truy cập của ${item.email} khỏi sự kiện "${item.eventName}".`,
      confirmText: "Thu hồi",
      cancelText: "Huỷ",
      destructive: true,
    });
    if (!ok) return;
    setBusyId(item.id);
    try {
      const token = await getToken();
      const res = await fetch(
        `/api/admin/events/${encodeURIComponent(item.eventId)}/portal/members?memberId=${encodeURIComponent(item.id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        toast.error(json?.error || "Thu hồi quyền thất bại.");
        return;
      }
      setMembers((prev) => prev.filter((m) => m.id !== item.id));
      toast.success(`Đã gỡ quyền của ${item.email}.`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="mt-6 glass rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Layers size={17} className="text-teal-600" />
            Phân quyền riêng theo từng Sự kiện
          </h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Cấp cho khách hoặc BTC quản trị <strong>đúng sự kiện được chỉ định</strong> (Giao diện, Card /dang-ky, Diễn giả, Phiên, Lịch trình, xem &amp; xuất CSV Đăng ký — tạm thời không sửa Biểu mẫu &amp; PayOS và không duyệt thanh toán).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          Làm mới
        </button>
      </div>

      {migrationRequired ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Bảng <code>event_members</code> chưa được tạo trên Supabase. Chạy file <code>supabase/event-members.sql</code> để bật phân quyền theo từng sự kiện.
        </div>
      ) : null}

      {canManage && !migrationRequired && events.length > 0 ? (
        <form onSubmit={handleGrant} className="mt-4 grid gap-2.5 md:grid-cols-[1.2fr_1.2fr_170px_auto]">
          <select
            aria-label="Chọn sự kiện"
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name} {ev.slug ? `(/e/${ev.slug})` : ""}
              </option>
            ))}
          </select>
          <div>
            <input
              type="email"
              required
              list="global-event-perms-users"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="email.khach@benhvien.vn"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
            />
            <datalist id="global-event-perms-users">
              {registeredUsers.map((u) => (
                <option key={u.email} value={u.email} />
              ))}
            </datalist>
          </div>
          <select
            aria-label="Vai trò sự kiện"
            value={roleInput}
            onChange={(e) => setRoleInput(e.target.value as "manager" | "viewer")}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
          >
            <option value="manager">Quản trị sự kiện</option>
            <option value="viewer">Chỉ xem sự kiện</option>
          </select>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
            Cấp quyền
          </button>
        </form>
      ) : null}

      <div className="mt-4">
        {loading && members.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">Đang tải danh sách...</p>
        ) : members.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-6 text-center text-xs text-slate-500">
            Chưa có tài khoản nào được cấp quyền riêng theo sự kiện.
          </p>
        ) : (
          <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-white/80">
            {members.map((item) => {
              const isBusy = busyId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {item.email}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          item.role === "manager"
                            ? "bg-teal-50 text-teal-800 ring-1 ring-teal-200"
                            : "bg-slate-100 text-slate-700 ring-1 ring-slate-200"
                        }`}
                      >
                        {item.role === "manager" ? "Quản trị sự kiện" : "Chỉ xem sự kiện"}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <Link
                        href={`/admin/events/${item.eventId}/portal/members`}
                        className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline"
                      >
                        {item.eventName}
                        <ExternalLink size={11} />
                      </Link>
                      {item.eventSlug ? (
                        <span className="font-mono text-[11px]">/e/{item.eventSlug}</span>
                      ) : null}
                    </div>
                  </div>

                  {canManage ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <select
                        aria-label={`Đổi vai trò ${item.email}`}
                        disabled={isBusy}
                        value={item.role}
                        onChange={(e) =>
                          void handleRoleChange(item, e.target.value as "manager" | "viewer")
                        }
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                      >
                        <option value="manager">Quản trị sự kiện</option>
                        <option value="viewer">Chỉ xem sự kiện</option>
                      </select>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRevoke(item)}
                        title="Thu hồi quyền"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                      >
                        {isBusy ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
