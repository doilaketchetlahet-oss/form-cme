/**
 * Self-hosted Vietnamese-ready Google Fonts loaded ONLY by Event Landing Page
 * and Landing Studio layouts (`/e/[slug]/layout.tsx` and `/admin/events/[id]/landing/layout.tsx`).
 *
 * IMPORTANT: Do NOT re-export this module from `src/lib/landing/index.ts` or import it in
 * API routes / plain Node tests, as `next/font/google` requires the Next.js font loader.
 */
import {
  Be_Vietnam_Pro,
  Inter,
  Merriweather,
  Playfair_Display,
  Plus_Jakarta_Sans,
  Space_Grotesk,
} from "next/font/google";
import type { LandingFontPairingId } from "./types";

export const lpPlusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700", "800"],
  variable: "--lp-font-jakarta",
  display: "swap",
});

export const lpBeVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--lp-font-vietnam",
  display: "swap",
});

export const lpPlayfairDisplay = Playfair_Display({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700", "800"],
  variable: "--lp-font-playfair",
  display: "swap",
});

export const lpMerriweather = Merriweather({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "700"],
  variable: "--lp-font-merriweather",
  display: "swap",
});

export const lpSpaceGrotesk = Space_Grotesk({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700"],
  variable: "--lp-font-space",
  display: "swap",
});

export const lpInter = Inter({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--lp-font-inter",
  display: "swap",
});

/** Attach to layout wrapper so all 5 landing font pairings resolve via CSS variables. */
export const LANDING_FONTS_CLASS_NAME = [
  lpPlusJakartaSans.variable,
  lpBeVietnamPro.variable,
  lpPlayfairDisplay.variable,
  lpMerriweather.variable,
  lpSpaceGrotesk.variable,
  lpInter.variable,
].join(" ");

export function getLandingFontStacks(pairing: LandingFontPairingId): {
  heading: string;
  body: string;
} {
  switch (pairing) {
    case "playfair-vietnam":
      return {
        heading: "var(--lp-font-playfair), Georgia, serif",
        body: "var(--lp-font-vietnam), system-ui, sans-serif",
      };
    case "merriweather-inter":
      return {
        heading: "var(--lp-font-merriweather), Georgia, serif",
        body: "var(--lp-font-inter), var(--lp-font-vietnam), system-ui, sans-serif",
      };
    case "space-vietnam":
      return {
        heading: "var(--lp-font-space), var(--lp-font-vietnam), system-ui, sans-serif",
        body: "var(--lp-font-vietnam), system-ui, sans-serif",
      };
    case "vietnam-only":
      return {
        heading: "var(--lp-font-vietnam), system-ui, sans-serif",
        body: "var(--lp-font-vietnam), system-ui, sans-serif",
      };
    case "jakarta-vietnam":
    default:
      return {
        heading: "var(--lp-font-jakarta), var(--lp-font-vietnam), system-ui, sans-serif",
        body: "var(--lp-font-vietnam), system-ui, sans-serif",
      };
  }
}
