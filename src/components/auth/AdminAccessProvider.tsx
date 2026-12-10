"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Lock, LogOut } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { signOut } from "@/hooks/useAuth";

export type AdminRole = "owner" | "admin" | "viewer";
export type EventScopedRole = "manager" | "viewer";

export interface EventAssignment {
  eventId: string;
  eventName: string;
  eventSlug: string | null;
  role: EventScopedRole;
}

interface AdminAccess {
  email: string;
  role: AdminRole;
  isGlobalAdmin: boolean;
  canManageForms: boolean;
  isOwner: boolean;
  setupRequired: boolean;
  canAccessPrizeDraw: boolean;
  eventAssignments: EventAssignment[];
}

const AdminAccessContext = createContext<(AdminAccess & { refreshAccess: () => void }) | null>(null);

export function AdminAccessProvider({ user, children }: { user: User; children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [access, setAccess] = useState<AdminAccess | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const refreshAccess = useCallback(() => setRevision((value) => value + 1), []);
  const email = user.email?.trim().toLowerCase() ?? "";

  useEffect(() => {
    let active = true;

    const loadAccess = async () => {
      await Promise.resolve();
      if (!active) return;

      setLoading(true);
      setErrorMessage("");

      if (!email) {
        setAccess(null);
        setErrorMessage("Tài khoản này chưa có email xác thực.");
        setLoading(false);
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!active) return;

      if (!token) {
        setAccess(null);
        setErrorMessage("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
        setLoading(false);
        return;
      }

      try {
        const response = await fetch("/api/admin/my-access", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const payload = await response.json().catch(() => null);
        if (!active) return;

        if (!response.ok || !payload?.ok) {
          setAccess(null);
          setErrorMessage(payload?.error || "Không kiểm tra được quyền truy cập.");
          setLoading(false);
          return;
        }

        const isGlobalAdmin = Boolean(payload.isGlobalAdmin);
        const eventAssignments: EventAssignment[] = Array.isArray(payload.eventAssignments)
          ? payload.eventAssignments
          : [];

        if (!isGlobalAdmin && eventAssignments.length === 0) {
          setAccess(null);
          setErrorMessage("Email này chưa được cấp quyền quản trị hệ thống hoặc sự kiện nào.");
          setLoading(false);
          return;
        }

        const role: AdminRole =
          payload.globalRole === "owner" || payload.globalRole === "admin" || payload.globalRole === "viewer"
            ? payload.globalRole
            : "viewer";

        setAccess({
          email: typeof payload.email === "string" && payload.email ? payload.email : email,
          role,
          isGlobalAdmin,
          canManageForms: Boolean(payload.canManageForms),
          isOwner: Boolean(payload.isOwner),
          setupRequired: Boolean(payload.setupRequired),
          canAccessPrizeDraw: Boolean(payload.canAccessPrizeDraw),
          eventAssignments,
        });
        setLoading(false);
      } catch (err) {
        if (!active) return;
        setAccess(null);
        setErrorMessage(err instanceof Error ? err.message : "Lỗi kết nối khi kiểm tra quyền.");
        setLoading(false);
      }
    };

    void loadAccess();

    return () => {
      active = false;
    };
  }, [email, revision]);

  const value = useMemo(() => (access ? { ...access, refreshAccess } : null), [access, refreshAccess]);

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <div
          className="w-2.5 h-2.5 rounded-full animate-pulse"
          style={{ background: "#0ea5e9" }}
          aria-label="Đang kiểm tra quyền..."
        />
      </div>
    );
  }

  if (!value) {
    return <AccessDenied email={email} message={errorMessage} />;
  }

  return <AdminAccessContext.Provider value={value}>{children}</AdminAccessContext.Provider>;
}

export function useAdminAccess() {
  const context = useContext(AdminAccessContext);
  if (!context) {
    throw new Error("useAdminAccess must be used inside AdminAccessProvider");
  }
  return context;
}

export function getAdminRoleLabel(role: AdminRole, setupRequired = false) {
  if (setupRequired) return "Chưa cấu hình quyền";
  if (role === "owner") return "Chủ sở hữu";
  if (role === "admin") return "Quản trị";
  return "Chỉ xem";
}

export function getEventRoleLabel(role: "owner" | "admin" | "manager" | "viewer") {
  if (role === "owner") return "Chủ sở hữu";
  if (role === "admin") return "Quản trị hệ thống";
  if (role === "manager") return "Quản trị sự kiện";
  return "Chỉ xem sự kiện";
}

function AccessDenied({ email, message }: { email: string; message: string }) {
  const handleSignOut = async () => {
    await signOut();
    window.location.href = "/login";
  };

  return (
    <div className="min-h-dvh flex items-center justify-center px-4">
      <div className="glass rounded-2xl p-8 w-full max-w-sm text-center">
        <div className="w-14 h-14 rounded-2xl mx-auto mb-5 flex items-center justify-center bg-red-50 border border-red-200 text-red-600">
          <Lock size={24} />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mb-2">Không có quyền truy cập</h1>
        <p className="text-sm text-slate-600 mb-2">
          Email <span className="text-slate-700 font-medium">{email}</span> chưa nằm trong danh sách quản trị.
        </p>
        {message && <p className="text-xs text-slate-500 mb-5">{message}</p>}
        <button
          onClick={handleSignOut}
          className="mx-auto px-5 py-2.5 rounded-xl text-sm font-semibold text-red-600 bg-red-50 border border-red-200 hover:bg-red-100 flex items-center justify-center gap-2 transition-colors"
        >
          <LogOut size={15} />
          Đăng xuất
        </button>
      </div>
    </div>
  );
}
