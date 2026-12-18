"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  ClipboardList,
  Layers,
  ShieldCheck,
  Settings,
  Mail,
  QrCode,
  Gamepad2,
  Dices,
  Activity,
  HeartHandshake,
  Trophy,
  LogOut,
  Menu,
  X,
  Search,
  ChevronRight,
} from "lucide-react";
import { useAuth, signOut } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { getAdminRoleLabel, useAdminAccess } from "@/components/auth/AdminAccessProvider";
import { CommandPalette } from "./CommandPalette";

const NAV_ITEMS = [
  { href: "/admin", label: "Tổng quan", icon: LayoutDashboard, exact: true },
  { href: "/admin/events", label: "Sự kiện", icon: Layers },
  { href: "/admin/forms", label: "Quản lý form", icon: ClipboardList },
  { href: "/admin/templates", label: "Template thư", icon: Mail },
  // Tạm ẩn menu Chiến dịch email. Trang + chức năng vẫn giữ ở /admin/campaigns,
  // bỏ comment dòng dưới để hiện lại.
  // { href: "/admin/campaigns", label: "Chiến dịch email", icon: Send },
  { href: "/admin/permissions", label: "Phân quyền", icon: ShieldCheck },
  { href: "/admin/tools/booth-draw", label: "Bốc thăm gian hàng", icon: Dices, groupStart: "Công cụ" },
  { href: "/admin/tools/prize-draw", label: "Vòng quay nhận quà", icon: Dices },
  { href: "/admin/tools/mail-merge", label: "Gửi mail theo trường", icon: Mail },
  { href: "/admin/tools/flap", label: "Trò chơi hợp lực", icon: Activity },
  { href: "/admin/tools/wish-wall", label: "Trao lời chúc", icon: HeartHandshake },
  { href: "/admin/tools/event-games", label: "Mini-game sự kiện", icon: Trophy },
  { href: "/games", label: "Thư viện game", icon: Gamepad2 },
  { href: "/admin/settings", label: "Cài đặt", icon: Settings },
];

const BRAND_GRADIENT = "linear-gradient(135deg, #0ea5e9, #06b6d4)";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const access = useAdminAccess();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    if (!access.isGlobalAdmin) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [access.isGlobalAdmin]);

  const portalMatch = /^\/admin\/events\/([^/]+)\/portal(?:\/|$)/.exec(pathname);
  const activePortalEventId = portalMatch?.[1] ?? null;
  const isAssignedPortal = Boolean(
    activePortalEventId &&
      access.eventAssignments.some((a) => a.eventId === activePortalEventId),
  );

  // Scoped event-only users with 1 assigned event auto-jump straight into their Event Portal
  useEffect(() => {
    if (access.isGlobalAdmin) return;
    if (isAssignedPortal) return;
    if (access.eventAssignments.length === 1) {
      router.replace(`/admin/events/${access.eventAssignments[0].eventId}/portal`);
    }
  }, [access.isGlobalAdmin, access.eventAssignments, isAssignedPortal, router]);

  const handleSignOut = async () => {
    await signOut();
    router.push("/login");
  };

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");

  const isEventWorkspace = /^\/admin\/events\/[^/]+\/(?:landing|portal)(?:\/|$)/.test(pathname);

  const initials = user?.email?.slice(0, 2).toUpperCase() ?? "--";

  // Event-scoped user (not a global admin_members member)
  if (!access.isGlobalAdmin) {
    if (isAssignedPortal) {
      return <div className="min-h-dvh w-full bg-slate-50">{children}</div>;
    }

    if (access.eventAssignments.length === 1) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-slate-50 px-4">
          <div className="text-center">
            <div
              className="mx-auto mb-3 h-2.5 w-2.5 animate-pulse rounded-full"
              style={{ background: "#0ea5e9" }}
            />
            <p className="text-sm font-semibold text-slate-600">
              Đang chuyển tới Portal sự kiện của bạn...
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-dvh bg-slate-50 px-4 py-10">
        <div className="mx-auto max-w-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
                Portal Quản trị Sự kiện
              </p>
              <h1 className="mt-1 text-xl font-black text-slate-950">
                Sự kiện bạn được phân quyền
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                Đăng nhập với <strong>{access.email}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <LogOut size={14} />
              Đăng xuất
            </button>
          </div>

          <div className="mt-4 grid gap-3">
            {access.eventAssignments.map((item) => (
              <Link
                key={item.eventId}
                href={`/admin/events/${item.eventId}/portal`}
                className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-400 hover:shadow"
              >
                <div className="min-w-0">
                  <p className="truncate text-base font-black text-slate-950">{item.eventName}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        item.role === "manager"
                          ? "bg-teal-50 text-teal-800 ring-1 ring-teal-200"
                          : "bg-slate-100 text-slate-700 ring-1 ring-slate-200"
                      }`}
                    >
                      {item.role === "manager" ? "Quản trị sự kiện" : "Chỉ xem sự kiện"}
                    </span>
                    {item.eventSlug ? (
                      <span className="font-mono text-[11px] text-slate-500">
                        /e/{item.eventSlug}
                      </span>
                    ) : null}
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white">
                  Mở Portal
                  <ChevronRight size={14} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (isEventWorkspace) {
    return (
      <div className="min-h-dvh w-full bg-slate-50">
        {children}
        <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex">
      <aside className="hidden lg:flex w-64 flex-col fixed inset-y-0 left-0 glass border-r z-30">
        <SidebarContent isActive={isActive} onOpenCommand={() => setCommandOpen(true)} />
        <UserSection
          email={user?.email ?? ""}
          initials={initials}
          roleLabel={getAdminRoleLabel(access.role, access.setupRequired)}
          onSignOut={handleSignOut}
        />
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="lg:hidden fixed inset-0 bg-sky-900/40 backdrop-blur-sm z-40"
            />
            <motion.aside
              initial={{ x: -288 }}
              animate={{ x: 0 }}
              exit={{ x: -288 }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="lg:hidden fixed inset-y-0 left-0 w-72 flex flex-col glass-strong border-r z-50"
            >
              <button
                onClick={() => setMobileOpen(false)}
                className="absolute top-4 right-4 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-sky-50"
              >
                <X size={18} />
              </button>
              <SidebarContent isActive={isActive} onNavigate={() => setMobileOpen(false)} onOpenCommand={() => setCommandOpen(true)} />
              <UserSection
                email={user?.email ?? ""}
                initials={initials}
                roleLabel={getAdminRoleLabel(access.role, access.setupRequired)}
                onSignOut={handleSignOut}
              />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex-1 lg:ml-64 flex flex-col min-w-0">
        <header className="lg:hidden sticky top-0 z-20 glass border-b px-4 py-3 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Mở menu điều hướng"
            onClick={() => setMobileOpen(true)}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-sky-50"
          >
            <Menu size={20} />
          </button>
          <Link href="/admin" className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style={{ background: BRAND_GRADIENT }}>
              <QrCode size={14} className="text-on-brand" />
            </div>
            <span className="truncate text-sm font-semibold text-slate-900">I-solution Manager</span>
          </Link>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-label="Tìm kiếm nhanh"
              onClick={() => setCommandOpen(true)}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 hover:text-sky-700 hover:bg-sky-50"
            >
              <Search size={18} />
            </button>
            <div className="w-9 h-9 rounded-full flex items-center justify-center bg-sky-100 text-xs font-bold text-sky-700">
              {initials}
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0">
          {access.setupRequired && (
            <div className="mx-4 mt-4 sm:mx-8 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Chưa cấu hình bảng phân quyền. Hãy chạy file <span className="font-mono">supabase/authorization.sql</span> và thêm email owner để khóa trang quản trị đúng cách.
            </div>
          )}
          {children}
        </main>
      </div>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
    </div>
  );
}

function SidebarContent({
  isActive,
  onNavigate,
  onOpenCommand,
}: {
  isActive: (h: string, e?: boolean) => boolean;
  onNavigate?: () => void;
  onOpenCommand: () => void;
}) {
  const access = useAdminAccess();
  return (
    <>
      <Link href="/" className="flex items-center gap-2 px-6 py-6 border-b border-sky-100">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: BRAND_GRADIENT }}>
          <QrCode size={16} className="text-on-brand" />
        </div>
        <span className="truncate text-base font-semibold tracking-tight text-slate-900">I-solution Manager</span>
      </Link>

      <button
        onClick={() => { onNavigate?.(); onOpenCommand(); }}
        className="mx-3 mt-3 flex items-center gap-2 rounded-xl border border-sky-100 bg-white px-3 py-2 text-sm text-slate-500 transition-colors hover:border-sky-300 hover:text-sky-700"
      >
        <Search size={15} />
        <span className="flex-1 text-left">Tìm kiếm…</span>
        <kbd className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-400">⌘K</kbd>
      </button>

      <nav className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-1">
        {NAV_ITEMS.filter(item => item.href !== "/admin/tools/prize-draw" || access.canAccessPrizeDraw).map((item) => {
          const active = isActive(item.href, item.exact);
          const Icon = item.icon;
          return (
            <div key={item.href}>
              {item.groupStart && <div className="mb-1 mt-4 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">{item.groupStart}</div>}
              <Link
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all relative",
                  active ? "text-sky-800" : "text-slate-500 hover:text-slate-800 hover:bg-sky-50",
                )}
              >
                {active && (
                  <motion.div
                    layoutId="active-pill"
                    className="absolute inset-0 rounded-xl"
                    style={{ background: "linear-gradient(135deg, rgba(14,165,233,0.16), rgba(6,182,212,0.08))", border: "1px solid rgba(14,165,233,0.3)", boxShadow: "0 6px 18px rgba(14,165,233,0.18)" }}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  />
                )}
                <Icon size={16} className="relative z-10 flex-shrink-0" />
                <span className="relative z-10">{item.label}</span>
                {active && <ChevronRight size={14} className="relative z-10 ml-auto text-sky-600" />}
              </Link>
            </div>
          );
        })}
      </nav>
    </>
  );
}

function UserSection({
  email,
  initials,
  roleLabel,
  onSignOut,
}: {
  email: string;
  initials: string;
  roleLabel: string;
  onSignOut: () => void;
}) {
  return (
    <div className="px-3 py-3 border-t border-sky-100">
      <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl">
        <div
          className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
          style={{ background: BRAND_GRADIENT, color: "white" }}
        >
          {initials}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-xs text-slate-500">Đang nhập</div>
          <div className="text-sm text-slate-900 truncate">{email}</div>
          <div className="text-[11px] text-sky-600 truncate">{roleLabel}</div>
        </div>
        <button
          onClick={onSignOut}
          title="Đăng xuất"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-sky-50 transition-colors flex-shrink-0"
        >
          <LogOut size={14} />
        </button>
      </div>
    </div>
  );
}
