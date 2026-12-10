"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type { HsccEventMember, HsccEventMemberRole } from "@/lib/hscc/types";
import { useConfirm } from "@/lib/ui/confirm";
import { portalFetchJson } from "./portal-api";
import { useEventPortal } from "./PortalContext";

type MembersResponse = {
  ok: true;
  migrationRequired?: boolean;
  error?: string;
  members: HsccEventMember[];
  globalAdmins: Array<{ email: string; role: string }>;
};

type RegisteredUser = {
  email: string;
  created_at: string | null;
};

const ROLE_LABELS: Record<HsccEventMemberRole, { label: string; desc: string; badgeClass: string }> = {
  manager: {
    label: "Quản trị sự kiện",
    desc: "Chỉnh Giao diện, Card /dang-ky, Diễn giả, Phiên, Lịch trình & xem/xuất CSV Đăng ký (không sửa Biểu mẫu/PayOS, không duyệt thanh toán).",
    badgeClass: "bg-teal-50 text-teal-800 ring-1 ring-teal-200",
  },
  viewer: {
    label: "Chỉ xem sự kiện",
    desc: "Chỉ xem Tổng quan, nội dung sự kiện và xuất danh sách đăng ký CSV; không chỉnh sửa được.",
    badgeClass: "bg-slate-100 text-slate-700 ring-1 ring-slate-200",
  },
};

export function PortalMembersManager() {
  const { eventId, data, canManageMembers, isGlobalAdmin } = useEventPortal();
  const confirm = useConfirm();

  const [members, setMembers] = useState<HsccEventMember[]>([]);
  const [globalAdmins, setGlobalAdmins] = useState<Array<{ email: string; role: string }>>([]);
  const [registeredUsers, setRegisteredUsers] = useState<RegisteredUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [emailInput, setEmailInput] = useState("");
  const [roleInput, setRoleInput] = useState<HsccEventMemberRole>("manager");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedLogin, setCopiedLogin] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, usersRes] = await Promise.all([
        portalFetchJson<MembersResponse>(
          `/api/admin/events/${encodeURIComponent(eventId)}/portal/members`,
        ),
        portalFetchJson<{ ok: true; users: RegisteredUser[] }>(
          "/api/admin/permissions/users",
        ).catch(() => null),
      ]);
      setMembers(res.members ?? []);
      setGlobalAdmins(res.globalAdmins ?? []);
      setMigrationRequired(Boolean(res.migrationRequired));
      if (res.migrationRequired && res.error) {
        setError(res.error);
      }
      if (usersRes?.ok && Array.isArray(usersRes.users)) {
        setRegisteredUsers(usersRes.users);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được danh sách phân quyền sự kiện.");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (!isGlobalAdmin) return;
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (!active) return;
      await loadData();
    };
    void run();
    return () => {
      active = false;
    };
  }, [isGlobalAdmin, loadData]);

  if (!isGlobalAdmin) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-black text-slate-950">Không có quyền truy cập</h2>
        <p className="mt-2 text-sm text-slate-600">
          Chỉ Chủ sở hữu hệ thống mới có thể quản lý phân quyền sự kiện.
        </p>
        <Link
          href={`/admin/events/${eventId}/portal`}
          className="mt-5 inline-flex h-10 items-center justify-center rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
        >
          Quay lại Tổng quan
        </Link>
      </div>
    );
  }

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageMembers || submitting) return;
    const email = emailInput.trim().toLowerCase();
    if (!email) {
      toast.error("Vui lòng nhập email tài khoản cần cấp quyền.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await portalFetchJson<{ ok: true; member: HsccEventMember }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/members`,
        {
          method: "POST",
          body: JSON.stringify({ email, role: roleInput }),
        },
      );
      setMembers((prev) => {
        const idx = prev.findIndex((m) => m.id === res.member.id || m.email === res.member.email);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = res.member;
          return next;
        }
        return [...prev, res.member];
      });
      setEmailInput("");
      toast.success(`Đã cấp quyền ${ROLE_LABELS[res.member.role].label} cho ${res.member.email}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể cấp quyền sự kiện.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (member: HsccEventMember, nextRole: HsccEventMemberRole) => {
    if (!canManageMembers || busyId) return;
    setBusyId(member.id);
    try {
      const res = await portalFetchJson<{ ok: true; member: HsccEventMember }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/members`,
        {
          method: "PATCH",
          body: JSON.stringify({ id: member.id, role: nextRole }),
        },
      );
      setMembers((prev) => prev.map((m) => (m.id === member.id ? res.member : m)));
      toast.success(`Đã đổi quyền ${member.email} thành ${ROLE_LABELS[nextRole].label}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Đổi quyền thất bại.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (member: HsccEventMember) => {
    if (!canManageMembers || busyId) return;
    const accepted = await confirm({
      title: "Thu hồi quyền truy cập sự kiện?",
      description: `Tài khoản ${member.email} sẽ không còn truy cập được vào Portal sự kiện "${data?.event.name ?? ""}".`,
      confirmText: "Thu hồi quyền",
      cancelText: "Huỷ",
      destructive: true,
    });
    if (!accepted) return;

    setBusyId(member.id);
    try {
      await portalFetchJson<{ ok: true }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/members?memberId=${encodeURIComponent(member.id)}`,
        { method: "DELETE" },
      );
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      toast.success(`Đã thu hồi quyền sự kiện của ${member.email}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Thu hồi quyền thất bại.");
    } finally {
      setBusyId(null);
    }
  };

  const copyLoginInstructions = async () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const text = `Link đăng nhập quản trị sự kiện "${data?.event.name ?? ""}": ${origin}/login\n(Nếu chưa có tài khoản, vui lòng đăng ký trước tại ${origin}/signup bằng đúng email đã được cấp quyền.)`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLogin(true);
      toast.success("Đã sao chép hướng dẫn đăng nhập để gửi khách!");
      window.setTimeout(() => setCopiedLogin(false), 2500);
    } catch {
      toast.error("Không thể sao chép tự động.");
    }
  };

  const existingEmails = new Set([
    ...members.map((m) => m.email.toLowerCase()),
    ...globalAdmins.filter((g) => g.role === "owner" || g.role === "admin").map((g) => g.email.toLowerCase()),
  ]);
  const suggestedUsers = registeredUsers.filter((u) => !existingEmails.has(u.email.toLowerCase()));

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Scope Info Banner */}
      <section className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/80 to-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-black text-slate-950">
                Phân quyền riêng cho sự kiện: {data?.event.name ?? ""}
              </h2>
              <p className="mt-0.5 text-xs leading-5 text-slate-600">
                Tài khoản được cấp quyền tại đây <strong>chỉ vào được đúng Portal của sự kiện này</strong> và hoàn toàn tách biệt với các sự kiện khác trên hệ thống.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void copyLoginInstructions()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 text-xs font-bold text-teal-900 hover:bg-teal-50"
          >
            {copiedLogin ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedLogin ? "Đã sao chép" : "Sao chép link gửi khách"}
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-emerald-200 bg-white p-3.5 text-xs">
            <p className="flex items-center gap-1.5 font-extrabold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Quản trị sự kiện được phép làm:
            </p>
            <ul className="mt-1.5 space-y-1 pl-5 text-slate-600 list-disc">
              <li>Chỉnh sửa Giao diện, Element, ảnh banner &amp; Card trang <code>/dang-ky</code></li>
              <li>Quản lý Diễn giả, Phiên chủ tọa &amp; Lịch trình hội nghị</li>
              <li>Xem danh sách đại biểu đăng ký, tìm kiếm, lọc &amp; xuất Excel (CSV)</li>
            </ul>
          </div>
          <div className="rounded-xl border border-amber-200 bg-white p-3.5 text-xs">
            <p className="flex items-center gap-1.5 font-extrabold text-amber-800">
              <XCircle className="h-4 w-4 shrink-0" />
              Tạm thời bị khóa (chỉ Quản trị hệ thống):
            </p>
            <ul className="mt-1.5 space-y-1 pl-5 text-slate-600 list-disc">
              <li>Chỉnh sửa câu hỏi Biểu mẫu &amp; cấu hình thanh toán PayOS / VietQR</li>
              <li>Duyệt chuyển khoản thủ công, đối soát thanh toán &amp; gửi lại email QR</li>
              <li>Xem các sự kiện khác, SMTP, cài đặt hệ thống và phân quyền tổng</li>
            </ul>
          </div>
        </div>
      </section>

      {migrationRequired ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-extrabold">Cần khởi tạo bảng phân quyền sự kiện</p>
            <p className="mt-1 leading-5">{error}</p>
          </div>
        </div>
      ) : null}

      {/* Grant New Event Member Form */}
      {canManageMembers ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-black text-slate-950">Thêm người quản trị cho sự kiện này</h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Bạn có thể cấp trước theo email; khi khách đăng ký tài khoản ở <code>/signup</code> và đăng nhập ở <code>/login</code> bằng email đó sẽ tự vào thẳng Portal sự kiện.
          </p>

          <form onSubmit={handleGrant} className="mt-4 grid gap-3 sm:grid-cols-[1fr_200px_auto]">
            <div>
              <input
                type="email"
                required
                list="portal-registered-users-datalist"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="email.khach@benhvien.vn"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
              <datalist id="portal-registered-users-datalist">
                {suggestedUsers.map((u) => (
                  <option key={u.email} value={u.email} />
                ))}
              </datalist>
            </div>
            <select
              aria-label="Chọn vai trò sự kiện"
              value={roleInput}
              onChange={(e) => setRoleInput(e.target.value as HsccEventMemberRole)}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 focus:border-teal-600 focus:outline-none"
            >
              <option value="manager">Quản trị sự kiện</option>
              <option value="viewer">Chỉ xem sự kiện</option>
            </select>
            <button
              type="submit"
              disabled={submitting || migrationRequired}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-black text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Cấp quyền
            </button>
          </form>

          {suggestedUsers.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">Tài khoản đã đăng ký:</span>
              {suggestedUsers.slice(0, 8).map((u) => (
                <button
                  key={u.email}
                  type="button"
                  onClick={() => setEmailInput(u.email)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-900"
                >
                  {u.email}
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-600">
          <Lock className="h-4 w-4 shrink-0" />
          Chỉ tài khoản Chủ sở hữu hệ thống mới có thể thêm hoặc thu hồi quyền sự kiện.
        </div>
      )}

      {/* Active Event Members List */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-slate-600" />
            <h3 className="text-sm font-black text-slate-950">
              Thành viên được phân quyền riêng ({members.length})
            </h3>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
        </div>

        {loading && members.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">Đang tải danh sách...</div>
        ) : members.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Chưa có tài khoản khách nào được phân quyền riêng cho sự kiện này.
            <br />
            (Chủ sở hữu &amp; Quản trị viên toàn hệ thống vẫn luôn có quyền truy cập đầy đủ.)
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {members.map((member) => {
              const meta = ROLE_LABELS[member.role];
              const isBusy = busyId === member.id;
              return (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-bold text-slate-950">{member.email}</p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {meta.desc}
                    </p>
                  </div>

                  {canManageMembers ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <select
                        aria-label={`Đổi vai trò cho ${member.email}`}
                        disabled={isBusy}
                        value={member.role}
                        onChange={(e) =>
                          void handleRoleChange(member, e.target.value as HsccEventMemberRole)
                        }
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 focus:border-teal-600 focus:outline-none disabled:opacity-50"
                      >
                        <option value="manager">Quản trị sự kiện</option>
                        <option value="viewer">Chỉ xem sự kiện</option>
                      </select>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRevoke(member)}
                        title="Thu hồi quyền"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
