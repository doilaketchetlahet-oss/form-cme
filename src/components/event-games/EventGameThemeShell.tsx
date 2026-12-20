"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Home, LogOut, Trophy, Volume2, VolumeX } from "lucide-react";
import {
  buildEventGameInternalHref,
  isDedicatedEventGamesHost,
} from "@/lib/event-games/urls";
import {
  isEventGameSoundMuted,
  playTapSound,
  setEventGameSoundMuted,
  subscribeEventGameSoundMute,
  unlockEventGameAudio,
} from "@/lib/event-games/sound";
import {
  DEFAULT_CAMPAIGN_THEME,
  THEME_BACKGROUNDS,
  THEME_PRESETS,
  type CampaignTheme,
  type EnvelopeRewardResult,
  type EventGameAttempt,
  type EventGameCampaign,
  type EventGamePlayer,
  type SafeEventGameStation,
  type SafeQuizQuestion,
  type ThemePresetId,
} from "@/lib/event-games/types";

/* ──────────────────────────────────────────────────────────────────────────
 * Token + fetch helpers shared by every player screen.
 * Cookie (HttpOnly) is the primary session; the localStorage token is sent as
 * `X-Event-Game-Token` too so a blocked/missing cookie never logs players out.
 * ────────────────────────────────────────────────────────────────────────── */

function normalizeStorageCode(slug: string): string {
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    /* keep raw */
  }
  return decoded.trim().toUpperCase();
}

function readStorageValue(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const local = window.localStorage.getItem(key);
    if (local !== null) return local;
  } catch {
    /* private mode or blocked storage */
  }
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorageValue(key: string, value: string | null | undefined): void {
  if (typeof window === "undefined") return;
  for (const store of [() => window.localStorage, () => window.sessionStorage]) {
    try {
      const target = store();
      if (value) target.setItem(key, value);
      else target.removeItem(key);
    } catch {
      /* ignore blocked storage */
    }
  }
}

export function eventGameTokenKey(slug: string): string {
  return `eg_token_${normalizeStorageCode(slug)}`;
}

export function readEventGameToken(slug: string): string | null {
  if (!slug) return null;
  return readStorageValue(eventGameTokenKey(slug));
}

export function storeEventGameToken(slug: string, token: string | null | undefined): void {
  if (!slug) return;
  writeStorageValue(eventGameTokenKey(slug), token);
}

export type SavedEmployeeIdentity = {
  employeeCode: string;
  fullName?: string;
  department?: string;
};

const LAST_IDENTITY_KEY = "eg_last_identity";

export function eventGameIdentityKey(slug: string): string {
  return `eg_identity_${normalizeStorageCode(slug)}`;
}

function parseSavedIdentity(raw: string | null): SavedEmployeeIdentity | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedEmployeeIdentity> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const employeeCode = typeof parsed.employeeCode === "string" ? parsed.employeeCode.trim().toUpperCase() : "";
    if (!employeeCode) return null;
    return {
      employeeCode,
      fullName: typeof parsed.fullName === "string" ? parsed.fullName : "",
      department: typeof parsed.department === "string" ? parsed.department : "",
    };
  } catch {
    return null;
  }
}

/**
 * Reads the remembered employee code/profile on this device:
 * prefers the current campaign's saved identity, then falls back to the last
 * employee code used on this phone across campaigns.
 */
export function readSavedEmployeeIdentity(slug: string): SavedEmployeeIdentity | null {
  if (slug) {
    const scoped = parseSavedIdentity(readStorageValue(eventGameIdentityKey(slug)));
    if (scoped) return scoped;
  }
  return parseSavedIdentity(readStorageValue(LAST_IDENTITY_KEY));
}

export function storeSavedEmployeeIdentity(
  slug: string,
  identity: SavedEmployeeIdentity | null | undefined,
  options?: { updateGlobal?: boolean },
): void {
  const code = identity?.employeeCode?.trim().toUpperCase() ?? "";
  if (!code) {
    if (slug) writeStorageValue(eventGameIdentityKey(slug), null);
    return;
  }
  const serialized = JSON.stringify({
    employeeCode: code,
    fullName: (identity?.fullName ?? "").trim(),
    department: (identity?.department ?? "").trim(),
  });
  if (slug) writeStorageValue(eventGameIdentityKey(slug), serialized);
  if (options?.updateGlobal !== false) writeStorageValue(LAST_IDENTITY_KEY, serialized);
}

export function clearSavedEmployeeIdentity(slug: string, options?: { clearGlobal?: boolean }): void {
  if (slug) writeStorageValue(eventGameIdentityKey(slug), null);
  if (options?.clearGlobal) writeStorageValue(LAST_IDENTITY_KEY, null);
}

export class EventGameApiError extends Error {
  status: number;
  data: Record<string, unknown> | null;
  constructor(message: string, status: number, data: Record<string, unknown> | null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/**
 * Calls a public event-game API with both cookie and header auth.
 * Returns the parsed JSON body; throws EventGameApiError for non-2xx.
 */
export async function eventGameFetch<T = Record<string, unknown>>(
  slug: string,
  path: string,
  init?: { method?: string; body?: unknown; signal?: AbortSignal },
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = readEventGameToken(slug);
  if (token) headers["X-Event-Game-Token"] = token;
  let body: string | undefined;
  if (init?.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const res = await fetch(path, {
    method: init?.method ?? (body ? "POST" : "GET"),
    headers,
    body,
    credentials: "include",
    cache: "no-store",
    signal: init?.signal,
  });
  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message =
      (data && typeof data.error === "string" && data.error) ||
      (data && typeof data.message === "string" && data.message) ||
      `Lỗi kết nối (${res.status})`;
    throw new EventGameApiError(message, res.status, data);
  }
  return (data ?? {}) as T;
}

export function eventGameApiPath(slug: string, suffix = ""): string {
  return `/api/event-games/${encodeURIComponent(slug)}${suffix}`;
}

export type PublicCampaign = Pick<
  EventGameCampaign,
  "id" | "code" | "title" | "subtitle" | "description" | "status" | "identity_mode" | "theme"
> &
  Partial<
    Pick<
      EventGameCampaign,
      "identity_label" | "identity_placeholder" | "require_full_name" | "require_department" | "settings"
    >
  >;

export type AnswerResult = {
  correct: boolean;
  correctIndex: number | null;
  points: number;
  elapsedMs?: number;
  timedOut?: boolean;
};

/** Question as rendered for the player (display order, no correctIndex). */
export type PublicQuestion = SafeQuizQuestion & { index?: number };

/** Station as returned by the public API (questions only up to the reached one). */
export type PublicStation = SafeEventGameStation & { question_count?: number };

/** Superset of every public station API response (fields are optional by action). */
export type StationApiResponse = {
  ok?: boolean;
  code?: string;
  campaign?: PublicCampaign;
  station?: PublicStation;
  state?: { currentQuestion?: PublicQuestion | null; currentIndex?: number; totalQuestions?: number } | null;
  nextQuestion?: PublicQuestion | null;
  question?: PublicQuestion | null;
  currentQuestion?: PublicQuestion | null;
  player?: EventGamePlayer | null;
  attempt?: EventGameAttempt | null;
  serverNow?: string;
  serverTime?: string;
  answerResult?: AnswerResult;
  alreadyDrawn?: boolean;
  reward?: EnvelopeRewardResult | null;
  error?: string;
  message?: string;
};

/**
 * Collects every question a response reveals, keyed by display index:
 * `station.config.questions` (reached questions) plus any explicit current/next question.
 */
export function questionsFromResponse(
  res: StationApiResponse | null | undefined,
  fallbackIndex?: number,
): Record<number, PublicQuestion> {
  const out: Record<number, PublicQuestion> = {};
  if (!res) return out;
  const st = res.station;
  if (st && st.game_type !== "lucky_envelope") {
    (st.config.questions ?? []).forEach((q, i) => {
      if (q && Array.isArray(q.options)) out[i] = q;
    });
  }
  for (const q of [res.state?.currentQuestion, res.currentQuestion, res.question, res.nextQuestion]) {
    if (!q || !Array.isArray(q.options)) continue;
    const idx =
      typeof q.index === "number"
        ? q.index
        : typeof res.attempt?.current_index === "number"
          ? res.attempt.current_index
          : fallbackIndex;
    if (typeof idx === "number") out[idx] = q;
  }
  return out;
}

export function stationApiPath(code: string, stationSlug: string): string {
  return eventGameApiPath(code, `/stations/${encodeURIComponent(stationSlug)}`);
}

export function postStationAction(
  code: string,
  stationSlug: string,
  body: { action: "start" | "advance_to_quiz" | "answer" | "draw_envelope"; questionIndex?: number; selectedIndex?: number | null },
): Promise<StationApiResponse> {
  return eventGameFetch<StationApiResponse>(code, stationApiPath(code, stationSlug), { method: "POST", body });
}

/** Server clock offset (serverNow - clientNow) from a response, or null when absent. */
export function serverOffsetFrom(res: { serverNow?: string; serverTime?: string } | null | undefined): number | null {
  const raw = res?.serverNow ?? res?.serverTime;
  if (!raw) return null;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t - Date.now() : null;
}

export function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : null;
}

/* ──────────────────────────────────────────────────────────────────────────
 * Palette
 * ────────────────────────────────────────────────────────────────────────── */

export type EventGamePalette = {
  presetId: ThemePresetId;
  isTet: boolean;
  background: string;
  mobileBgUrl: string | null;
  ledBgUrl: string | null;
  frame: string;
  gold: string;
  goldDeep: string;
  ivory: string;
  ink: string;
  onGold: string;
  surface: string;
  surfaceText: string;
  primary: string;
  accent: string;
  danger: string;
};

function hexOr(value: string | null | undefined, fallback: string): string {
  return typeof value === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim())
    ? value.trim()
    : fallback;
}

export function resolveEventGamePalette(theme?: Partial<CampaignTheme> | null): EventGamePalette {
  const presetId = (theme?.presetId && theme.presetId in THEME_PRESETS
    ? theme.presetId
    : DEFAULT_CAMPAIGN_THEME.presetId) as ThemePresetId;
  const customBg = typeof theme?.bannerUrl === "string" && theme.bannerUrl.trim() ? theme.bannerUrl.trim() : null;

  if (presetId === "corporate-navy") {
    return {
      presetId,
      isTet: false,
      background: "#08162b",
      mobileBgUrl: customBg ?? THEME_BACKGROUNDS["corporate-navy"].mobile,
      ledBgUrl: customBg ?? THEME_BACKGROUNDS["corporate-navy"].led,
      frame: "rgba(103, 232, 249, 0.4)",
      gold: "#22d3ee",
      goldDeep: "#0891b2",
      ivory: "#e0f2fe",
      ink: "#f8fafc",
      onGold: "#062033",
      surface: "#ffffff",
      surfaceText: "#0f172a",
      primary: "#0f3d7a",
      accent: "#06b6d4",
      danger: "#f87171",
    };
  }
  if (presetId === "gala-emerald") {
    return {
      presetId,
      isTet: false,
      background: "#04261c",
      mobileBgUrl: customBg ?? THEME_BACKGROUNDS["gala-emerald"].mobile,
      ledBgUrl: customBg ?? THEME_BACKGROUNDS["gala-emerald"].led,
      frame: "rgba(234, 179, 8, 0.45)",
      gold: "#facc15",
      goldDeep: "#ca8a04",
      ivory: "#fef9c3",
      ink: "#f0fdf4",
      onGold: "#052e22",
      surface: "#ffffff",
      surfaceText: "#064e3b",
      primary: "#047857",
      accent: "#eab308",
      danger: "#fca5a5",
    };
  }
  if (presetId === "custom") {
    const primary = hexOr(theme?.primaryColor, "#b91c1c");
    const secondary = hexOr(theme?.secondaryColor, "#7f1d1d");
    const bg = hexOr(theme?.backgroundColor, "#1e1b4b");
    const accent = hexOr(theme?.accentColor, "#f59e0b");
    return {
      presetId,
      isTet: false,
      background: `linear-gradient(160deg, ${secondary} 0%, ${primary} 50%, ${bg} 100%)`,
      mobileBgUrl: customBg,
      ledBgUrl: customBg,
      frame: `${accent}88`,
      gold: accent,
      goldDeep: accent,
      ivory: "#fffbeb",
      ink: "#ffffff",
      onGold: "#111827",
      surface: hexOr(theme?.surfaceColor, "#ffffff"),
      surfaceText: hexOr(theme?.textColor, "#111827"),
      primary,
      accent,
      danger: "#fca5a5",
    };
  }
  return {
    presetId: "tet-red-gold",
    isTet: true,
    background: "#6e0c11",
    mobileBgUrl: customBg ?? THEME_BACKGROUNDS["tet-red-gold"].mobile,
    ledBgUrl: customBg ?? THEME_BACKGROUNDS["tet-red-gold"].led,
    frame: "rgba(245, 200, 76, 0.34)",
    gold: "#f5c84c",
    goldDeep: "#d4941c",
    ivory: "#fef7e6",
    ink: "#fffaf0",
    onGold: "#450a0a",
    surface: "#fffdf8",
    surfaceText: "#271210",
    primary: "#9b161b",
    accent: "#d97706",
    danger: "#fda4af",
  };
}

export function paletteVars(p: EventGamePalette): CSSProperties {
  return {
    ["--eg-gold" as string]: p.gold,
    ["--eg-gold-deep" as string]: p.goldDeep,
    ["--eg-ivory" as string]: p.ivory,
    ["--eg-ink" as string]: p.ink,
    ["--eg-on-gold" as string]: p.onGold,
    ["--eg-surface" as string]: p.surface,
    ["--eg-surface-text" as string]: p.surfaceText,
    ["--eg-primary" as string]: p.primary,
    ["--eg-accent" as string]: p.accent,
    ["--eg-frame" as string]: p.frame,
    ["--eg-danger" as string]: p.danger,
  };
}

/* ──────────────────────────────────────────────────────────────────────────
 * Shared primitives
 * ────────────────────────────────────────────────────────────────────────── */

export function GoldButton({
  children,
  onClick,
  disabled,
  type = "button",
  className = "",
  size = "lg",
  variant = "gold",
  testId,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  size?: "md" | "lg";
  variant?: "gold" | "ghost";
  testId?: string;
}) {
  const reduce = useReducedMotion();
  const base =
    size === "lg"
      ? "min-h-13 rounded-2xl px-6 text-[15px] sm:text-base"
      : "min-h-11 rounded-xl px-4 text-sm";
  const look =
    variant === "gold"
      ? "border border-amber-200/50 text-[color:var(--eg-on-gold)] shadow-[0_2px_8px_rgba(0,0,0,0.18)]"
      : "border border-[color:var(--eg-frame)] bg-black/22 text-[color:var(--eg-ivory)] hover:bg-black/32";
  return (
    <motion.button
      type={type}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      whileTap={reduce || disabled ? undefined : { scale: 0.985 }}
      className={`relative inline-flex w-full touch-manipulation items-center justify-center gap-2 font-semibold transition-[opacity,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#4a080b] disabled:cursor-not-allowed disabled:opacity-55 ${base} ${look} ${className}`}
      style={
        variant === "gold"
          ? { background: "linear-gradient(180deg, #fce28b 0%, var(--eg-gold) 52%, var(--eg-gold-deep) 100%)" }
          : undefined
      }
    >
      {children}
    </motion.button>
  );
}

/** Circular countdown ring; keeps high-contrast numerals (>= 4.5:1) at every second. */
export function CountdownRing({
  remainingMs,
  totalMs,
  size = 64,
  stroke = 5,
  label,
  paused = false,
}: {
  remainingMs: number;
  totalMs: number;
  size?: number;
  stroke?: number;
  label?: string;
  paused?: boolean;
}) {
  const reduce = useReducedMotion();
  const safeTotal = Math.max(1, totalMs);
  const ratio = Math.max(0, Math.min(1, remainingMs / safeTotal));
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const urgent = seconds <= 3 && remainingMs > 0 && !paused;
  const arcColor = seconds <= 3 ? "#fb7185" : seconds <= 5 ? "#fbbf24" : "var(--eg-gold)";
  const numeralColor = seconds <= 3 ? "#ffffff" : seconds <= 5 ? "#fef9c3" : "#fffbeb";
  return (
    <motion.div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      animate={urgent && !reduce ? { scale: [1, 1.04, 1] } : { scale: 1 }}
      transition={urgent && !reduce ? { duration: 0.9, repeat: Infinity, ease: "easeInOut" } : { duration: 0.2 }}
      role="timer"
      aria-label={`Còn ${seconds} giây`}
      data-testid="countdown-ring"
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="rgba(255,255,255,0.16)"
          strokeWidth={stroke}
          fill="rgba(15, 23, 42, 0.56)"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={arcColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
          style={{ transition: "stroke-dashoffset 0.25s linear, stroke 0.25s cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="font-bold tabular-nums" style={{ color: numeralColor, fontSize: size * 0.32 }}>
          {seconds}
          <span className="font-medium opacity-80" style={{ fontSize: size * 0.18 }}>
            s
          </span>
        </span>
        {label ? (
          <span className="mt-0.5 text-[10px] font-medium text-[color:var(--eg-ivory)]/80">{label}</span>
        ) : null}
      </div>
    </motion.div>
  );
}

/** Hydration-safe check for whether the current browser host uses short links (`/<CODE>`). */
export function useIsShortEventGamesHost(): boolean {
  const [shortHost, setShortHost] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const matched = isDedicatedEventGamesHost(window.location.hostname);
    if (matched) queueMicrotask(() => setShortHost(true));
  }, []);
  return shortHost;
}

/** Ticking clock hook (ms timestamp), paused automatically on unmount. */
export function useNow(intervalMs = 200, active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, active]);
  return now;
}

export function formatPoints(n: number | null | undefined): string {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : 0;
  return v.toLocaleString("vi-VN");
}

/** Calms shouty copy (strips exclamation marks & stray periods on short UI lines). */
export function calmCopy(value: string | null | undefined, fallback = ""): string {
  const raw = (value ?? "").trim();
  if (!raw) return fallback;
  const hasDash = raw.includes("—") || raw.includes("–");
  const cleaned = raw
    .replace(/!+\s+(?=[A-ZÀ-Ỹ])/gu, hasDash ? ", " : " — ")
    .replace(/!+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.$/, "");
  return cleaned || fallback;
}

/** Converts ALL-CAPS event/game headings into cleaner sentence-case while keeping short acronyms. */
export function formatEventLabel(value: string | null | undefined, fallback = ""): string {
  const raw = calmCopy(value, "");
  if (!raw) return fallback;
  const letters = raw.replace(/[^a-zA-ZÀ-ỹ]/g, "");
  const isAllCaps = letters.length >= 4 && letters === letters.toUpperCase();
  if (!isAllCaps) return raw;
  const lower = raw.toLocaleLowerCase("vi-VN");
  return lower.charAt(0).toLocaleUpperCase("vi-VN") + lower.slice(1);
}

export function ShellCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-2xl border border-[color:var(--eg-frame)] bg-black/24 p-5 shadow-[0_2px_10px_rgba(0,0,0,0.16)] ${className}`}
    >
      {children}
    </div>
  );
}

export function CenteredState({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <ShellCard className="mt-8 text-center">
      <p className="text-lg font-semibold text-[color:var(--eg-gold)]">{title}</p>
      {detail ? <p className="mt-2 text-sm text-[color:var(--eg-ivory)]/85">{detail}</p> : null}
      {children ? <div className="mt-4 space-y-3">{children}</div> : null}
    </ShellCard>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * Illustrated Backdrop (Nano Banana WebP artwork — zero vector backgrounds)
 * ────────────────────────────────────────────────────────────────────────── */

export function EventGameBackdrop({
  palette,
  minimal = false,
  variant,
}: {
  palette: EventGamePalette;
  minimal?: boolean;
  variant?: "mobile" | "led";
}) {
  const mode = variant ?? (minimal ? "led" : "mobile");
  const bgUrl = mode === "led" ? palette.ledBgUrl : palette.mobileBgUrl;

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      {bgUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={bgUrl}
          alt=""
          decoding="async"
          fetchPriority="high"
          className="h-full w-full select-none object-cover object-center"
        />
      ) : null}
      {/* Subtle readability scrim preserving the painted artwork along edges while keeping center UI crisp */}
      <div
        className="absolute inset-0"
        style={{
          background:
            mode === "led"
              ? "radial-gradient(ellipse 75% 70% at 50% 52%, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.06) 72%, rgba(0,0,0,0.18) 100%)"
              : "radial-gradient(ellipse 85% 68% at 50% 50%, rgba(0,0,0,0.24) 0%, rgba(0,0,0,0.08) 76%, rgba(0,0,0,0.2) 100%)",
        }}
      />
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * Shell
 * ────────────────────────────────────────────────────────────────────────── */

export type ShellPlayerInfo = {
  employeeCode: string;
  fullName?: string | null;
  totalScore?: number | null;
} | null;

export function EventGameThemeShell({
  theme,
  slug,
  campaignTitle,
  eventLabel,
  player,
  onSwitchPlayer,
  showHubLink = true,
  showLeaderboardLink = true,
  children,
}: {
  theme?: Partial<CampaignTheme> | null;
  slug: string;
  campaignTitle?: string | null;
  eventLabel?: string | null;
  player?: ShellPlayerInfo;
  onSwitchPlayer?: () => void;
  showHubLink?: boolean;
  showLeaderboardLink?: boolean;
  children: ReactNode;
}) {
  const palette = useMemo(() => resolveEventGamePalette(theme), [theme]);
  const shortHost = useIsShortEventGamesHost();
  const [soundMuted, setSoundMuted] = useState(false);

  useEffect(() => {
    queueMicrotask(() => setSoundMuted(isEventGameSoundMuted()));
    return subscribeEventGameSoundMute(setSoundMuted);
  }, []);

  function toggleSound() {
    const nextMuted = !soundMuted;
    setEventGameSoundMuted(nextMuted);
    setSoundMuted(nextMuted);
    if (!nextMuted) {
      unlockEventGameAudio();
      playTapSound();
    }
  }

  const label = formatEventLabel(
    eventLabel || theme?.eventLabel || theme?.brandName || THEME_PRESETS[palette.presetId].eventLabel,
    "Mini-game sự kiện",
  );
  const logo = theme?.logoUrl || null;

  return (
    <div
      data-lp-root
      data-eg-theme={palette.presetId}
      className="relative min-h-dvh w-full overflow-x-hidden overscroll-y-contain text-[color:var(--eg-ink)]"
      style={{ ...paletteVars(palette), background: palette.background }}
    >
      <EventGameBackdrop palette={palette} />

      {/* Quiet lacquer gold hairline frame */}
      <div
        className="pointer-events-none fixed inset-2 z-0 rounded-[20px] border sm:inset-3"
        style={{ borderColor: palette.frame }}
        aria-hidden
      />

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[460px] flex-col px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <Link
            href={slug ? buildEventGameInternalHref(slug, "", shortHost) : shortHost ? "/" : "/event-games"}
            className="flex min-w-0 touch-manipulation items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)]"
            aria-label="Về danh sách game"
          >
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="h-10 w-10 shrink-0 rounded-xl bg-white/95 object-contain p-1" />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[color:var(--eg-frame)] bg-black/30 text-[color:var(--eg-gold)]">
                <Trophy size={18} strokeWidth={1.75} />
              </span>
            )}
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-medium tracking-[0.02em] text-[color:var(--eg-gold)]/95">
                {label}
              </span>
              <span className="block truncate text-sm font-semibold text-[color:var(--eg-ivory)]">
                {campaignTitle || "Mini-game sự kiện"}
              </span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={toggleSound}
              className="flex h-10 w-10 touch-manipulation items-center justify-center rounded-xl border border-[color:var(--eg-frame)] bg-black/24 text-[color:var(--eg-ivory)] transition-[background-color,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-black/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)]"
              aria-label={soundMuted ? "Bật âm thanh" : "Tắt âm thanh"}
              aria-pressed={!soundMuted}
              title={soundMuted ? "Bật âm thanh" : "Tắt âm thanh"}
              data-testid="sound-toggle"
            >
              {soundMuted ? (
                <VolumeX size={17} strokeWidth={1.75} className="text-[color:var(--eg-ivory)]/60" />
              ) : (
                <Volume2 size={17} strokeWidth={1.75} className="text-[color:var(--eg-gold)]" />
              )}
            </button>
            {showHubLink && slug ? (
              <Link
                href={buildEventGameInternalHref(slug, "", shortHost)}
                className="flex h-10 w-10 touch-manipulation items-center justify-center rounded-xl border border-[color:var(--eg-frame)] bg-black/24 text-[color:var(--eg-ivory)] transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-black/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)]"
                aria-label="Danh sách game"
                title="Danh sách game"
              >
                <Home size={17} strokeWidth={1.75} />
              </Link>
            ) : null}
            {showLeaderboardLink && slug ? (
              <Link
                href={buildEventGameInternalHref(slug, "/board", shortHost)}
                className="flex h-10 w-10 touch-manipulation items-center justify-center rounded-xl border border-[color:var(--eg-frame)] bg-black/24 text-[color:var(--eg-gold)] transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-black/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)]"
                aria-label="Bảng xếp hạng"
                title="Bảng xếp hạng"
              >
                <Trophy size={17} strokeWidth={1.75} />
              </Link>
            ) : null}
          </div>
        </header>

        {player ? (
          <div
            className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[color:var(--eg-frame)] bg-black/28 py-1.5 pl-3 pr-1.5"
            data-testid="player-pill"
          >
            <div className="min-w-0 truncate text-xs">
              <span className="font-semibold tabular-nums text-[color:var(--eg-gold)]">{player.employeeCode}</span>
              {player.fullName ? (
                <span className="text-[color:var(--eg-ivory)]/85"> · {player.fullName}</span>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="rounded-lg bg-[color:var(--eg-gold)] px-2.5 py-1 text-xs font-semibold tabular-nums text-[color:var(--eg-on-gold)]">
                {formatPoints(player.totalScore)} điểm
              </span>
              {onSwitchPlayer ? (
                <button
                  type="button"
                  onClick={onSwitchPlayer}
                  className="flex h-8 touch-manipulation items-center gap-1 rounded-lg px-2 text-xs font-medium text-[color:var(--eg-ivory)]/80 transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/10 hover:text-[color:var(--eg-ivory)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)]"
                  title="Đổi mã nhân viên"
                >
                  <LogOut size={13} strokeWidth={1.75} />
                  <span className="hidden min-[380px]:inline">Đổi mã</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <main className="flex flex-1 flex-col overscroll-y-contain">{children}</main>
      </div>
    </div>
  );
}
