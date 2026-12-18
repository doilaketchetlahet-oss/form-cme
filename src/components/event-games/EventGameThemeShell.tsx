"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Home, LogOut, Trophy } from "lucide-react";
import {
  DEFAULT_CAMPAIGN_THEME,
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

export function eventGameTokenKey(slug: string): string {
  return `eg_token_${slug.trim().toUpperCase()}`;
}

export function readEventGameToken(slug: string): string | null {
  if (typeof window === "undefined" || !slug) return null;
  try {
    return window.localStorage.getItem(eventGameTokenKey(slug));
  } catch {
    return null;
  }
}

export function storeEventGameToken(slug: string, token: string | null | undefined): void {
  if (typeof window === "undefined" || !slug) return;
  try {
    if (token) window.localStorage.setItem(eventGameTokenKey(slug), token);
    else window.localStorage.removeItem(eventGameTokenKey(slug));
  } catch {
    /* private mode: cookie still works */
  }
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

  if (presetId === "corporate-navy") {
    return {
      presetId,
      isTet: false,
      background: "linear-gradient(160deg, #0a2540 0%, #0f3d7a 52%, #091a32 100%)",
      frame: "rgba(103, 232, 249, 0.45)",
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
      background: "linear-gradient(160deg, #064e3b 0%, #047857 50%, #022c22 100%)",
      frame: "rgba(234, 179, 8, 0.5)",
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
    background: "linear-gradient(160deg, #7f1014 0%, #b91c1c 48%, #5c0b0e 100%)",
    frame: "rgba(250, 204, 21, 0.55)",
    gold: "#facc15",
    goldDeep: "#d97706",
    ivory: "#fef3c7",
    ink: "#fff7ed",
    onGold: "#5c0b0e",
    surface: "#ffffff",
    surfaceText: "#3b0a0c",
    primary: "#b91c1c",
    accent: "#f59e0b",
    danger: "#fecaca",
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
      ? "min-h-14 px-6 text-base sm:text-lg"
      : "min-h-11 px-4 text-sm";
  const look =
    variant === "gold"
      ? "text-[color:var(--eg-on-gold)] shadow-[0_10px_24px_-8px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.55)]"
      : "border border-[color:var(--eg-frame)] bg-black/15 text-[color:var(--eg-ivory)]";
  return (
    <motion.button
      type={type}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      whileTap={reduce || disabled ? undefined : { scale: 0.97 }}
      className={`relative inline-flex w-full items-center justify-center gap-2 rounded-full font-extrabold tracking-wide transition-opacity disabled:cursor-not-allowed disabled:opacity-55 ${base} ${look} ${className}`}
      style={
        variant === "gold"
          ? { background: "linear-gradient(180deg, #fde68a 0%, var(--eg-gold) 45%, var(--eg-gold-deep) 100%)" }
          : undefined
      }
    >
      {children}
    </motion.button>
  );
}

/** Circular countdown ring; turns amber/red and pulses in the last 3 seconds. */
export function CountdownRing({
  remainingMs,
  totalMs,
  size = 64,
  stroke = 6,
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
  const color = seconds <= 3 ? "#ef4444" : seconds <= 5 ? "#f59e0b" : "var(--eg-gold)";
  return (
    <motion.div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      animate={urgent && !reduce ? { scale: [1, 1.08, 1] } : { scale: 1 }}
      transition={urgent && !reduce ? { duration: 0.8, repeat: Infinity } : { duration: 0.2 }}
      role="timer"
      aria-label={`Còn ${seconds} giây`}
      data-testid="countdown-ring"
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(0,0,0,0.25)" strokeWidth={stroke} fill="rgba(0,0,0,0.18)" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
          style={{ transition: "stroke-dashoffset 0.25s linear, stroke 0.3s" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="font-black tabular-nums" style={{ color, fontSize: size * 0.32 }}>
          {seconds}
          <span style={{ fontSize: size * 0.18 }}>s</span>
        </span>
        {label ? (
          <span className="mt-0.5 text-[9px] font-bold uppercase text-[color:var(--eg-ivory)]/80">{label}</span>
        ) : null}
      </div>
    </motion.div>
  );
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

export function ShellCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-[26px] border border-[color:var(--eg-frame)] bg-black/20 p-5 shadow-[0_18px_40px_-20px_rgba(0,0,0,0.6)] backdrop-blur-sm ${className}`}
    >
      {children}
    </div>
  );
}

export function CenteredState({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <ShellCard className="mt-8 text-center">
      <p className="text-lg font-extrabold text-[color:var(--eg-gold)]">{title}</p>
      {detail ? <p className="mt-2 text-sm text-[color:var(--eg-ivory)]/85">{detail}</p> : null}
      {children ? <div className="mt-4 space-y-3">{children}</div> : null}
    </ShellCard>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * Decorations (pure SVG, no external assets)
 * ────────────────────────────────────────────────────────────────────────── */

function Blossom({ size = 22, color = "#fbbf24", center = "#b91c1c" }: { size?: number; color?: string; center?: string }) {
  const petals = [0, 72, 144, 216, 288];
  return (
    <svg width={size} height={size} viewBox="-12 -12 24 24" aria-hidden>
      {petals.map((a) => (
        <ellipse key={a} cx="0" cy="-6" rx="4.2" ry="6" fill={color} transform={`rotate(${a})`} opacity="0.95" />
      ))}
      <circle r="2.6" fill={center} />
    </svg>
  );
}

function Lantern({ delay = 0, reduce }: { delay?: number; reduce: boolean }) {
  return (
    <motion.div
      className="origin-top"
      animate={reduce ? undefined : { rotate: [-4, 4, -4] }}
      transition={reduce ? undefined : { duration: 4.5, repeat: Infinity, ease: "easeInOut", delay }}
      aria-hidden
    >
      <svg width="34" height="70" viewBox="0 0 34 70">
        <line x1="17" y1="0" x2="17" y2="14" stroke="#facc15" strokeWidth="1.5" />
        <rect x="11" y="13" width="12" height="4" rx="1" fill="#facc15" />
        <ellipse cx="17" cy="32" rx="14" ry="16" fill="#dc2626" stroke="#facc15" strokeWidth="1.4" />
        <path d="M17 16 V48 M9 19 Q4 32 9 45 M25 19 Q30 32 25 45" stroke="#fbbf24" strokeWidth="0.9" fill="none" opacity="0.7" />
        <rect x="11" y="47" width="12" height="4" rx="1" fill="#facc15" />
        <path d="M13 51 L12 66 M17 51 L17 68 M21 51 L22 66" stroke="#facc15" strokeWidth="1.2" />
      </svg>
    </motion.div>
  );
}

function BranchCorner({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      width="150"
      height="110"
      viewBox="0 0 150 110"
      aria-hidden
      style={{ transform: flip ? "scaleX(-1)" : undefined }}
      className="opacity-80"
    >
      <path d="M0 102 C 38 90, 62 70, 92 56 S 136 30, 150 12" stroke="#5b1a0c" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M48 82 C 56 66, 64 60, 76 54" stroke="#5b1a0c" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path d="M96 54 C 104 64, 112 68, 122 70" stroke="#5b1a0c" strokeWidth="2" fill="none" strokeLinecap="round" />
      {[
        [30, 92, 20],
        [76, 52, 18],
        [104, 44, 15],
        [124, 70, 14],
        [142, 18, 16],
        [58, 70, 12],
      ].map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x - s / 2} ${y - s / 2})`}>
          <Blossom size={s} color={i % 2 ? "#fde047" : "#facc15"} center="#b45309" />
        </g>
      ))}
    </svg>
  );
}

function Sparkles({ reduce, color }: { reduce: boolean; color: string }) {
  const dots = useMemo(
    () => [
      { x: "8%", y: "22%", d: 0 },
      { x: "88%", y: "30%", d: 1.1 },
      { x: "18%", y: "64%", d: 2.2 },
      { x: "80%", y: "72%", d: 0.6 },
      { x: "50%", y: "12%", d: 1.7 },
      { x: "92%", y: "88%", d: 2.8 },
    ],
    [],
  );
  return (
    <>
      {dots.map((dot, i) => (
        <motion.span
          key={i}
          className="pointer-events-none absolute h-1.5 w-1.5 rounded-full"
          style={{ left: dot.x, top: dot.y, background: color, boxShadow: `0 0 10px ${color}` }}
          animate={reduce ? { opacity: 0.45 } : { opacity: [0.15, 0.9, 0.15], scale: [0.8, 1.3, 0.8] }}
          transition={reduce ? undefined : { duration: 3.2, repeat: Infinity, delay: dot.d }}
          aria-hidden
        />
      ))}
    </>
  );
}

export function EventGameBackdrop({ palette, minimal = false }: { palette: EventGamePalette; minimal?: boolean }) {
  const reduce = !!useReducedMotion();
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      <div
        className="absolute inset-0 opacity-[0.08]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.9) 1px, transparent 0)",
          backgroundSize: "22px 22px",
        }}
      />
      <div
        className="absolute inset-x-0 top-0 h-64"
        style={{ background: "radial-gradient(ellipse at top, rgba(253,224,71,0.18), transparent 70%)" }}
      />
      {palette.isTet && !minimal ? (
        <>
          <div className="absolute -left-4 top-0 hidden sm:block">
            <BranchCorner />
          </div>
          <div className="absolute -right-4 top-0 hidden sm:block">
            <BranchCorner flip />
          </div>
          <div className="absolute left-2 top-24 hidden min-[560px]:flex sm:left-8 sm:top-14">
            <Lantern reduce={reduce} />
          </div>
          <div className="absolute right-2 top-24 hidden min-[560px]:flex sm:right-8 sm:top-14">
            <Lantern reduce={reduce} delay={0.8} />
          </div>
          <div className="absolute bottom-6 left-4 opacity-40">
            <Blossom size={28} />
          </div>
          <div className="absolute bottom-16 right-6 opacity-30">
            <Blossom size={20} color="#fde047" />
          </div>
        </>
      ) : null}
      <Sparkles reduce={reduce} color={palette.gold} />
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
  const label =
    eventLabel || theme?.eventLabel || theme?.brandName || THEME_PRESETS[palette.presetId].eventLabel;
  const logo = theme?.logoUrl || null;

  return (
    <div
      data-lp-root
      data-eg-theme={palette.presetId}
      className="relative min-h-dvh w-full overflow-x-hidden text-[color:var(--eg-ink)]"
      style={{ ...paletteVars(palette), background: palette.background }}
    >
      <EventGameBackdrop palette={palette} />

      {/* Festive gold frame */}
      <div
        className="pointer-events-none fixed inset-1.5 z-0 rounded-[22px] border sm:inset-3"
        style={{ borderColor: palette.frame, boxShadow: `inset 0 0 0 3px rgba(0,0,0,0.12)` }}
        aria-hidden
      />

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[460px] flex-col px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <Link
            href={`/event-games/${encodeURIComponent(slug)}`}
            className="flex min-w-0 items-center gap-2"
            aria-label="Về danh sách game"
          >
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="h-9 w-9 shrink-0 rounded-xl bg-white/90 object-contain p-1" />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[color:var(--eg-frame)] bg-black/20">
                <Blossom size={22} />
              </span>
            )}
            <span className="min-w-0">
              <span className="block truncate text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--eg-gold)]">
                {label}
              </span>
              <span className="block truncate text-sm font-extrabold text-[color:var(--eg-ivory)]">
                {campaignTitle || "Mini-game sự kiện"}
              </span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5">
            {showHubLink ? (
              <Link
                href={`/event-games/${encodeURIComponent(slug)}`}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[color:var(--eg-frame)] bg-black/20 text-[color:var(--eg-ivory)]"
                aria-label="Danh sách game"
                title="Danh sách game"
              >
                <Home size={16} />
              </Link>
            ) : null}
            {showLeaderboardLink ? (
              <Link
                href={`/event-games/${encodeURIComponent(slug)}/board`}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[color:var(--eg-frame)] bg-black/20 text-[color:var(--eg-gold)]"
                aria-label="Bảng xếp hạng"
                title="Bảng xếp hạng"
              >
                <Trophy size={16} />
              </Link>
            ) : null}
          </div>
        </header>

        {player ? (
          <div
            className="mt-3 flex items-center justify-between gap-2 rounded-full border border-[color:var(--eg-frame)] bg-black/25 py-1.5 pl-3 pr-1.5"
            data-testid="player-pill"
          >
            <div className="min-w-0 text-xs">
              <span className="font-bold text-[color:var(--eg-gold)]">{player.employeeCode}</span>
              {player.fullName ? (
                <span className="text-[color:var(--eg-ivory)]/85"> · {player.fullName}</span>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="rounded-full bg-[color:var(--eg-gold)] px-2.5 py-1 text-xs font-black tabular-nums text-[color:var(--eg-on-gold)]">
                {formatPoints(player.totalScore)} điểm
              </span>
              {onSwitchPlayer ? (
                <button
                  type="button"
                  onClick={onSwitchPlayer}
                  className="flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-semibold text-[color:var(--eg-ivory)]/80 hover:bg-white/10"
                  title="Đổi mã nhân viên"
                >
                  <LogOut size={12} />
                  <span className="hidden min-[380px]:inline">Đổi mã</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <main className="flex flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
