"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { AdminAccessProvider } from "./AdminAccessProvider";

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) {
      const search = typeof window !== "undefined" ? window.location.search : "";
      const target = pathname && pathname.startsWith("/") ? `${pathname}${search}` : "/admin";
      const suffix = target && target !== "/admin" ? `?next=${encodeURIComponent(target)}` : "";
      router.replace(`/login${suffix}`);
    }
  }, [user, loading, router, pathname]);

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <div
          className="w-2.5 h-2.5 rounded-full animate-pulse"
          style={{ background: "#0ea5e9" }}
          aria-label="Đang tải..."
        />
      </div>
    );
  }

  if (!user) return null;

  return <AdminAccessProvider user={user}>{children}</AdminAccessProvider>;
}
