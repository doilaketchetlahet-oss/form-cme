"use client";

import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronRight, Menu, X } from "lucide-react";
import styles from "@/app/home.module.css";

type ScrollCraftRuntime = {
  mount: (root: HTMLElement) => { destroy: () => void };
};

let cachedSignedIn: boolean | null = null;
let sessionCheckPromise: Promise<boolean> | null = null;

function hasStoredSupabaseToken(): boolean {
  if (typeof window === "undefined") return false;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith("sb-") && key.endsWith("-auth-token")) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function checkSignedIn(): Promise<boolean> {
  if (cachedSignedIn !== null) return Promise.resolve(cachedSignedIn);
  if (!hasStoredSupabaseToken()) {
    cachedSignedIn = false;
    return Promise.resolve(false);
  }
  if (!sessionCheckPromise) {
    sessionCheckPromise = import("@/lib/supabase")
      .then(({ supabase }) => supabase.auth.getSession())
      .then(({ data: { session } }) => {
        cachedSignedIn = Boolean(session);
        return cachedSignedIn;
      })
      .catch(() => {
        cachedSignedIn = false;
        return false;
      });
  }
  return sessionCheckPromise;
}

function useSignedInState(): boolean {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let active = true;
    void checkSignedIn().then((result) => {
      if (active && result) setSignedIn(true);
    });
    return () => {
      active = false;
    };
  }, []);

  return signedIn;
}

export function AuthStartButton({
  className,
  iconSize = 18,
}: {
  className: string;
  iconSize?: number;
}) {
  const signedIn = useSignedInState();
  const href = signedIn ? "/admin" : "/signup";
  const label = signedIn ? "Vào dashboard" : "Bắt đầu ngay";

  return (
    <Link href={href} className={className}>
      {label}
      <ArrowUpRight size={iconSize} />
    </Link>
  );
}

export function HeaderAuthCta({ children }: { children?: React.ReactNode }) {
  const signedIn = useSignedInState();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  const startHref = signedIn ? "/admin" : "/signup";
  const startLabel = signedIn ? "Vào dashboard" : "Bắt đầu ngay";

  return (
    <header className={styles.header}>
      <div className={`${styles.container} ${styles.headerInner}`}>
        {children}
        <div className={styles.headerActions}>
          <Link href="/login" className={styles.loginLink}>
            Đăng nhập
          </Link>
          <Link
            href={startHref}
            className={`${styles.button} ${styles.buttonSmall}`}
          >
            {startLabel}
            <ArrowUpRight size={16} />
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            className={styles.menuButton}
            aria-expanded={menuOpen}
            aria-controls="home-mobile-nav"
            aria-label={menuOpen ? "Đóng menu" : "Mở menu"}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav
          id="home-mobile-nav"
          className={styles.mobileNav}
          aria-label="Điều hướng trên điện thoại"
          onClick={() => setMenuOpen(false)}
        >
          <a href="#how">
            Quy trình <ChevronRight size={17} />
          </a>
          <a href="#features">
            Giải pháp <ChevronRight size={17} />
          </a>
          <a href="#games">
            Game tương tác <ChevronRight size={17} />
          </a>
          <Link href="/login">
            Đăng nhập <ArrowUpRight size={17} />
          </Link>
        </nav>
      )}
    </header>
  );
}

export function ScrollCraftEffects({ rootId = "home-root" }: { rootId?: string }) {
  const [runtimeReady, setRuntimeReady] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduceMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const runtime = (window as Window & { ScrollCraft?: ScrollCraftRuntime }).ScrollCraft;
    const root = document.getElementById(rootId);
    if (!runtimeReady || !root || !runtime || reduceMotion) return;
    const instance = runtime.mount(root);
    return () => instance.destroy();
  }, [runtimeReady, reduceMotion, rootId]);

  return (
    <Script
      src="/landing/scrollcraft.js"
      strategy="afterInteractive"
      onReady={() => setRuntimeReady(true)}
    />
  );
}
