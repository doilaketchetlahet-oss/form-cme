"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { sanitizeAssetUrl, sanitizeUrl, type LandingNavItem } from "@/lib/landing";
import type { LandingRenderContext } from "./context";
import styles from "./landing.module.css";

export function LandingNavbar({ ctx }: { ctx: LandingRenderContext }) {
  const { config, editorMode, interactivePreview } = ctx;
  const { navbar, sections } = config;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const editLocked = Boolean(editorMode && !interactivePreview);

  useEffect(() => {
    if (!navbar.transparentOnHero || editLocked) return;
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [navbar.transparentOnHero, editLocked]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const navItems = useMemo<LandingNavItem[]>(() => {
    const items: LandingNavItem[] = [];
    const seenHrefs = new Set<string>();

    if (navbar.autoSyncNav) {
      for (const sec of sections) {
        if (!sec.visible) continue;
        const label = sec.navLabel?.trim();
        if (!label) continue;
        const href = `#${sec.anchor}`;
        if (seenHrefs.has(href)) continue;
        seenHrefs.add(href);
        items.push({ id: `auto_${sec.id}`, label, href });
      }
    }

    for (const custom of navbar.customLinks) {
      const safeHref = sanitizeUrl(custom.href);
      if (!safeHref || !custom.label.trim() || seenHrefs.has(safeHref)) continue;
      seenHrefs.add(safeHref);
      items.push({ id: custom.id, label: custom.label.trim(), href: safeHref });
    }

    return items.slice(0, 8);
  }, [navbar.autoSyncNav, navbar.customLinks, sections]);

  if (!navbar.enabled) return null;

  const logoUrl = sanitizeAssetUrl(navbar.logoUrl);
  const secondaryLogoUrl = sanitizeAssetUrl(navbar.secondaryLogoUrl);
  const ctaHref = sanitizeUrl(navbar.ctaHref) ?? "#dang-ky";
  const isTransparent = navbar.transparentOnHero && !scrolled && !mobileOpen;

  const handleLinkClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    setMobileOpen(false);
    if (editLocked) {
      event.preventDefault();
      return;
    }
    if (href.startsWith("#")) {
      const targetId = href.slice(1);
      const target = targetId ? document.getElementById(targetId) : null;
      if (target) {
        event.preventDefault();
        const prefersReduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth", block: "start" });
      }
    }
  };

  return (
    <header
      className={[
        styles.navbar,
        navbar.sticky && !isTransparent ? styles.navbarSticky : "",
        isTransparent ? styles.navbarTransparent : styles.navbarSolid,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className={styles.navbarInner}>
        {/* Brand / Dual Co-Organizer Logos */}
        <a
          href="#"
          onClick={(e) => {
            if (editLocked) {
              e.preventDefault();
              return;
            }
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className="flex min-w-0 flex-1 items-center gap-3 no-underline @5xl:max-w-[280px] @5xl:flex-initial"
          style={{ color: "inherit" }}
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={navbar.brandName || ctx.eventName}
              className="h-9 max-w-[160px] object-contain"
            />
          ) : null}
          {secondaryLogoUrl ? (
            <>
              {logoUrl ? (
                <span
                  className="h-6 w-px shrink-0"
                  style={{
                    backgroundColor: isTransparent
                      ? "rgba(255,255,255,0.3)"
                      : "var(--lp-border)",
                  }}
                />
              ) : null}
              <img
                src={secondaryLogoUrl}
                alt="Đơn vị đồng tổ chức"
                className="h-8 max-w-[130px] object-contain"
              />
            </>
          ) : null}
          {!logoUrl ? (
            <span
              className="truncate text-base font-bold tracking-tight"
              style={{ fontFamily: "var(--lp-font-display)" }}
            >
              {navbar.brandName || ctx.eventName}
            </span>
          ) : null}
        </a>

        {/* Desktop Nav Links (@container breakpoint: 5xl = 1024px) */}
        {navItems.length > 0 ? (
          <nav
            aria-label="Điều hướng sự kiện"
            className="hidden min-w-0 flex-1 items-center justify-center gap-5 overflow-hidden @5xl:flex"
          >
            {navItems.map((item) => (
              <a
                key={item.id}
                href={item.href}
                onClick={(e) => handleLinkClick(e, item.href)}
                className={styles.navLink}
              >
                {item.label}
              </a>
            ))}
          </nav>
        ) : null}

        {/* Right Actions */}
        <div className="flex shrink-0 items-center gap-2.5">
          {navbar.showCta && navbar.ctaLabel ? (
            <a
              href={ctaHref}
              onClick={(e) => handleLinkClick(e, ctaHref)}
              className={`${styles.navCta} hidden @md:inline-flex`}
            >
              <span>{navbar.ctaLabel}</span>
              <ArrowUpRight size={15} aria-hidden />
            </a>
          ) : null}

          {navItems.length > 0 || (navbar.showCta && navbar.ctaLabel) ? (
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-controls="lp-mobile-nav"
              aria-label={mobileOpen ? "Đóng menu" : "Mở menu điều hướng"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors @5xl:hidden"
              style={{
                borderColor: isTransparent
                  ? "rgba(255,255,255,0.28)"
                  : "var(--lp-border)",
                color: "inherit",
                backgroundColor: "transparent",
              }}
            >
              {mobileOpen ? <X size={19} aria-hidden /> : <Menu size={19} aria-hidden />}
            </button>
          ) : null}
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <nav
          id="lp-mobile-nav"
          aria-label="Điều hướng di động"
          className="border-t px-5 py-4 @5xl:hidden"
          style={{
            backgroundColor: "var(--lp-surface)",
            borderColor: "var(--lp-border)",
            color: "var(--lp-text)",
          }}
        >
          <div className="flex flex-col gap-1">
            {navItems.map((item) => (
              <a
                key={item.id}
                href={item.href}
                onClick={(e) => handleLinkClick(e, item.href)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium no-underline transition-colors"
                style={{ color: "var(--lp-text)" }}
              >
                {item.label}
              </a>
            ))}
            {navbar.showCta && navbar.ctaLabel ? (
              <a
                href={ctaHref}
                onClick={(e) => handleLinkClick(e, ctaHref)}
                className={`${styles.navCta} mt-2 inline-flex w-full`}
              >
                <span>{navbar.ctaLabel}</span>
                <ArrowUpRight size={15} aria-hidden />
              </a>
            ) : null}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
