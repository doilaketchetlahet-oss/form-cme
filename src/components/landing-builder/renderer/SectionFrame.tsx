"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import {
  getBlockCatalogItem,
  getContrastRatio,
  sanitizeAssetUrl,
  sanitizeHexColor,
  type LandingSection,
  type LandingTheme,
  type SectionContainerWidth,
  type SectionPadding,
} from "@/lib/landing";
import { LandingIcon } from "@/lib/landing/icons";
import styles from "./landing.module.css";

const PADDING_Y_PX: Record<SectionPadding, number> = {
  none: 0,
  sm: 32,
  md: 52,
  lg: 76,
  xl: 104,
};

const CONTAINER_MAX_WIDTH: Record<SectionContainerWidth, string> = {
  narrow: "800px",
  default: "1140px",
  wide: "1320px",
  full: "100%",
};

function isColorDark(hex: string): boolean {
  return getContrastRatio("#FFFFFF", hex) >= getContrastRatio("#0F172A", hex);
}

function resolveSectionTone(
  section: LandingSection,
  theme: LandingTheme,
): { bgStyle: CSSProperties; isDarkSurface: boolean; bgImageUrl: string | null } {
  const { style } = section;
  const { colors, mode } = theme;
  let bgStyle: CSSProperties = {};
  let autoDark = mode === "dark";
  let bgImageUrl: string | null = null;

  switch (style.backgroundType) {
    case "surface":
      bgStyle = { backgroundColor: colors.surface };
      autoDark = isColorDark(colors.surface);
      break;
    case "surfaceAlt":
      bgStyle = { backgroundColor: colors.surfaceAlt };
      autoDark = isColorDark(colors.surfaceAlt);
      break;
    case "primary":
      bgStyle = { backgroundColor: colors.primary };
      autoDark = isColorDark(colors.primary);
      break;
    case "dark":
      bgStyle = { backgroundColor: "#0B1220" };
      autoDark = true;
      break;
    case "custom_color": {
      const hex = sanitizeHexColor(style.customBg, colors.surface);
      bgStyle = { backgroundColor: hex };
      autoDark = isColorDark(hex);
      break;
    }
    case "gradient": {
      const from = sanitizeHexColor(style.gradientFrom, colors.primary);
      const to = sanitizeHexColor(style.gradientTo, "#0B3240");
      bgStyle = { backgroundImage: `linear-gradient(135deg, ${from}, ${to})` };
      autoDark = isColorDark(from);
      break;
    }
    case "image": {
      bgImageUrl = sanitizeAssetUrl(style.backgroundImageUrl);
      bgStyle = { backgroundColor: "#0B1220" };
      autoDark = true;
      break;
    }
    case "inherit":
    default:
      bgStyle = { backgroundColor: "transparent" };
      autoDark = mode === "dark";
      break;
  }

  const isDarkSurface =
    style.textTone === "light" ? true : style.textTone === "dark" ? false : autoDark;

  return { bgStyle, isDarkSurface, bgImageUrl };
}

export interface SectionFrameEditorProps {
  index: number;
  total: number;
  selected: boolean;
  onSelect?: (sectionId: string) => void;
  onMove?: (sectionId: string, direction: "up" | "down") => void;
  onDuplicate?: (sectionId: string) => void;
  onToggleVisibility?: (sectionId: string) => void;
  onDelete?: (sectionId: string) => void;
  onInsertAfter?: (sectionId: string) => void;
}

export function SectionFrame({
  section,
  theme,
  editorMode = false,
  interactivePreview = false,
  editor,
  children,
}: {
  section: LandingSection;
  theme: LandingTheme;
  editorMode?: boolean;
  interactivePreview?: boolean;
  editor?: SectionFrameEditorProps;
  children: ReactNode;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const editChromeActive = Boolean(editorMode && !interactivePreview);
  const shouldAnimate =
    !editorMode && theme.animationsEnabled && section.style.animation !== "none";
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (!shouldAnimate || revealed) return;
    if (typeof window === "undefined") return;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof IntersectionObserver === "undefined"
    ) {
      const raf = window.requestAnimationFrame(() => setRevealed(true));
      return () => window.cancelAnimationFrame(raf);
    }
    const el = sectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -40px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldAnimate, revealed]);

  const isRevealed = !shouldAnimate || revealed;

  const meta = getBlockCatalogItem(section.type);

  // Hidden sections are omitted on live site, shown as compact toggleable bar in Studio
  if (!section.visible) {
    if (!editChromeActive) return null;
    return (
      <>
        <div
          id={section.anchor}
          data-lp-section-id={section.id}
          onClick={(e) => {
            e.stopPropagation();
            editor?.onSelect?.(section.id);
          }}
          className={[
            styles.editorHiddenBar,
            editor?.selected ? styles.editorHiddenBarSelected : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <div className="flex min-w-0 items-center gap-2">
            <EyeOff size={14} aria-hidden />
            <span className="truncate font-medium">
              Khối “{meta.label}” đang ẩn (#{section.anchor})
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                editor?.onToggleVisibility?.(section.id);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Eye size={12} aria-hidden />
              Hiện lại
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                editor?.onDelete?.(section.id);
              }}
              aria-label={`Xóa khối ${meta.label}`}
              className={styles.editorToolBtn + " " + styles.editorToolDanger}
            >
              <Trash2 size={14} aria-hidden />
            </button>
          </div>
        </div>
        {editor?.onInsertAfter ? (
          <div className={styles.insertDividerWrap}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                editor.onInsertAfter?.(section.id);
              }}
              className={styles.insertDividerBtn}
            >
              <Plus size={12} aria-hidden />
              Chèn khối
            </button>
          </div>
        ) : null}
      </>
    );
  }

  const { bgStyle, isDarkSurface, bgImageUrl } = resolveSectionTone(section, theme);
  const densityFactor =
    theme.density === "compact" ? 0.75 : theme.density === "spacious" ? 1.25 : 1;
  const padPx = Math.round((PADDING_Y_PX[section.style.paddingY] ?? 76) * densityFactor);
  const maxWidth = CONTAINER_MAX_WIDTH[section.style.containerWidth] ?? "1140px";
  const overlayAlpha = Math.max(0, Math.min(90, section.style.overlayOpacity ?? 55)) / 100;

  const isColoredBrandBg =
    section.style.backgroundType === "primary" ||
    section.style.backgroundType === "gradient" ||
    section.style.backgroundType === "image" ||
    section.style.backgroundType === "dark";

  const sectionVars = {
    ...bgStyle,
    paddingBlock: `${padPx}px`,
    "--lp-section-fg": isDarkSurface
      ? theme.mode === "dark" && !isColoredBrandBg
        ? theme.colors.text
        : "#F8FAFC"
      : theme.mode === "light" && !isColoredBrandBg
        ? theme.colors.text
        : "#0F172A",
    "--lp-section-muted": isDarkSurface
      ? theme.mode === "dark" && !isColoredBrandBg
        ? theme.colors.muted
        : "rgba(241, 245, 249, 0.8)"
      : theme.mode === "light" && !isColoredBrandBg
        ? theme.colors.muted
        : "#475569",
    "--lp-section-border": isDarkSurface
      ? theme.mode === "dark" && !isColoredBrandBg
        ? theme.colors.border
        : "rgba(255, 255, 255, 0.18)"
      : theme.mode === "light" && !isColoredBrandBg
        ? theme.colors.border
        : "#DCE7F0",
    "--lp-section-surface": isDarkSurface
      ? theme.mode === "dark" && !isColoredBrandBg
        ? theme.colors.surface
        : "rgba(255, 255, 255, 0.08)"
      : theme.mode === "light" && !isColoredBrandBg
        ? theme.colors.surface
        : "#FFFFFF",
  } as CSSProperties;

  const animClass = !shouldAnimate
    ? ""
    : isRevealed
      ? styles.revealVisible
      : [
          styles.revealPending,
          section.style.animation === "fade-up" ? styles.revealFadeUp : "",
          section.style.animation === "scale-in" ? styles.revealScaleIn : "",
        ]
          .filter(Boolean)
          .join(" ");

  return (
    <>
      <section
        ref={sectionRef}
        id={section.anchor}
        data-lp-section-id={section.id}
        data-lp-section-type={section.type}
        onClick={
          editChromeActive
            ? (e) => {
                e.stopPropagation();
                editor?.onSelect?.(section.id);
              }
            : undefined
        }
        className={[
          styles.sectionOuter,
          editChromeActive ? styles.editorInteractive : "",
          editChromeActive && editor?.selected ? styles.editorSelected : "",
        ]
          .filter(Boolean)
          .join(" ")}
        style={sectionVars}
      >
        {bgImageUrl ? (
          <>
            <div
              className={styles.sectionBgImage}
              style={{ backgroundImage: `url("${bgImageUrl.replace(/"/g, '\\"')}")` }}
              aria-hidden
            />
            <div
              className={styles.sectionOverlay}
              style={{ backgroundColor: `rgba(7, 14, 24, ${overlayAlpha})` }}
              aria-hidden
            />
          </>
        ) : null}

        {editChromeActive && editor ? (
          <>
            <div className={styles.editorBadge}>
              <LandingIcon name={meta.icon} size={12} />
              <span>{meta.shortLabel}</span>
              <span style={{ opacity: 0.78 }}>#{section.anchor}</span>
            </div>

            <div
              className={styles.editorToolbar}
              role="toolbar"
              aria-label={`Thao tác nhanh cho khối ${meta.label}`}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                title="Di chuyển lên"
                aria-label={`Di chuyển khối ${meta.label} lên`}
                disabled={editor.index <= 0}
                onClick={() => editor.onMove?.(section.id, "up")}
                className={styles.editorToolBtn}
              >
                <ArrowUp size={14} aria-hidden />
              </button>
              <button
                type="button"
                title="Di chuyển xuống"
                aria-label={`Di chuyển khối ${meta.label} xuống`}
                disabled={editor.index >= editor.total - 1}
                onClick={() => editor.onMove?.(section.id, "down")}
                className={styles.editorToolBtn}
              >
                <ArrowDown size={14} aria-hidden />
              </button>
              <button
                type="button"
                title="Nhân bản khối"
                aria-label={`Nhân bản khối ${meta.label}`}
                onClick={() => editor.onDuplicate?.(section.id)}
                className={styles.editorToolBtn}
              >
                <Copy size={14} aria-hidden />
              </button>
              <button
                type="button"
                title="Ẩn khối"
                aria-label={`Ẩn khối ${meta.label}`}
                onClick={() => editor.onToggleVisibility?.(section.id)}
                className={styles.editorToolBtn}
              >
                <EyeOff size={14} aria-hidden />
              </button>
              <button
                type="button"
                title="Thêm khối bên dưới"
                aria-label={`Thêm khối bên dưới ${meta.label}`}
                onClick={() => editor.onInsertAfter?.(section.id)}
                className={styles.editorToolBtn}
              >
                <Plus size={14} aria-hidden />
              </button>
              <button
                type="button"
                title="Xóa khối"
                aria-label={`Xóa khối ${meta.label}`}
                onClick={() => editor.onDelete?.(section.id)}
                className={`${styles.editorToolBtn} ${styles.editorToolDanger}`}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </div>
          </>
        ) : null}

        <div
          className={[styles.sectionInner, animClass].filter(Boolean).join(" ")}
          style={{
            maxWidth,
            textAlign: section.style.align === "center" ? "center" : "left",
          }}
        >
          {children}
        </div>
      </section>

      {editChromeActive && editor?.onInsertAfter ? (
        <div className={styles.insertDividerWrap}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              editor.onInsertAfter?.(section.id);
            }}
            className={styles.insertDividerBtn}
          >
            <Plus size={12} aria-hidden />
            Chèn khối tại đây
          </button>
        </div>
      ) : null}
    </>
  );
}
