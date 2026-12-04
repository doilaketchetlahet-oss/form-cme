"use client";

import type { CSSProperties, ReactNode } from "react";
import {
  getFontPairingMeta,
  sanitizeScopedCss,
  type LandingButtonStyle,
  type LandingConfig,
  type LandingDensity,
  type LandingRadiusScale,
} from "@/lib/landing";
import styles from "./landing.module.css";

const RADIUS_SCALE: Record<LandingRadiusScale, { sm: string; md: string; lg: string }> = {
  none: { sm: "0px", md: "0px", lg: "0px" },
  sm: { sm: "4px", md: "6px", lg: "10px" },
  md: { sm: "8px", md: "12px", lg: "18px" },
  lg: { sm: "12px", md: "16px", lg: "24px" },
  full: { sm: "14px", md: "20px", lg: "28px" },
};

const DENSITY_SCALE: Record<LandingDensity, string> = {
  compact: "0.75",
  comfortable: "1",
  spacious: "1.25",
};

function resolveButtonRadius(radius: LandingRadiusScale, buttonStyle: LandingButtonStyle): string {
  if (buttonStyle === "pill" || radius === "full") return "9999px";
  return RADIUS_SCALE[radius].md;
}

export function LandingThemeRoot({
  config,
  children,
}: {
  config: LandingConfig;
  children: ReactNode;
}) {
  const { theme } = config;
  const fonts = getFontPairingMeta(theme.fontPairing);
  const radii = RADIUS_SCALE[theme.radius] ?? RADIUS_SCALE.md;
  const btnRadius = resolveButtonRadius(theme.radius, theme.buttonStyle);
  const scopedCss = config.customCss ? sanitizeScopedCss(config.customCss) : "";

  const themeVars = {
    "--lp-primary": theme.colors.primary,
    "--lp-primary-fg": theme.colors.primaryFg,
    "--lp-accent": theme.colors.accent,
    "--lp-accent-fg": theme.colors.accentFg,
    "--lp-bg": theme.colors.background,
    "--lp-surface": theme.colors.surface,
    "--lp-surface-alt": theme.colors.surfaceAlt,
    "--lp-text": theme.colors.text,
    "--lp-muted": theme.colors.muted,
    "--lp-border": theme.colors.border,
    "--lp-font-display": fonts.headingStack,
    "--lp-font-body": fonts.bodyStack,
    "--lp-radius-sm": radii.sm,
    "--lp-radius-md": radii.md,
    "--lp-radius-lg": radii.lg,
    "--lp-radius-btn": btnRadius,
    "--lp-density-scale": DENSITY_SCALE[theme.density] ?? "1",
    "--lp-nav-offset": config.navbar.enabled && config.navbar.sticky ? "80px" : "24px",
    "--lp-section-fg": theme.colors.text,
    "--lp-section-muted": theme.colors.muted,
    "--lp-section-border": theme.colors.border,
    "--lp-section-surface": theme.colors.surface,
  } as CSSProperties;

  return (
    <div
      data-lp-root=""
      data-lp-mode={theme.mode}
      data-lp-btn-style={theme.buttonStyle}
      className={`@container ${styles.lpRoot}`}
      style={themeVars}
    >
      {scopedCss ? <style dangerouslySetInnerHTML={{ __html: scopedCss }} /> : null}
      {children}
    </div>
  );
}
