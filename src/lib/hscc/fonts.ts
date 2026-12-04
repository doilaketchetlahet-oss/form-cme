/**
 * Self-hosted Vietnamese-ready Montserrat font loaded ONLY by HSCC micro-site
 * and Event Portal Studio layouts (`/e/[slug]/layout.tsx` and `/admin/events/[id]/portal/layout.tsx`).
 *
 * IMPORTANT: Do NOT re-export this module from `src/lib/hscc/index.ts` or import it in
 * API routes / plain Node tests, as `next/font/google` requires the Next.js font loader.
 */
import { Montserrat } from "next/font/google";

export const hsccMontserrat = Montserrat({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--hscc-font-sans",
  display: "swap",
});

export const HSCC_FONT_CLASS_NAME = hsccMontserrat.variable;
