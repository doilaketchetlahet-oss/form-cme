/**
 * Pure TypeScript / Node-safe barrel for Event Landing Core.
 *
 * NOTE: `fonts.ts` (`next/font/google`) and `icons.tsx` (`lucide-react` JSX) are
 * intentionally NOT re-exported here so server API routes and plain Node unit tests
 * can import `@/lib/landing` cleanly without Next font loaders or React JSX.
 */
export * from "./types";
export * from "./slug";
export * from "./presets";
export * from "./defaults";
export * from "./sanitize";
