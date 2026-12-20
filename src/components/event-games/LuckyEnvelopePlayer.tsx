"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Hand, Home, Loader2, Lock, Smartphone, Sparkles, Trophy, Vibrate } from "lucide-react";
import type { EnvelopeRewardResult, EventGameAttempt, EventGamePlayer, SafeEventGameStation } from "@/lib/event-games/types";
import { createShakeCounter, motionSupported, requestMotionPermission } from "@/lib/flap/shake-counter";
import {
  playCountdownTick,
  playEnvelopeOpenSound,
  playRewardFanfare,
  playShakeTick,
  playTapSound,
  unlockEventGameAudio,
} from "@/lib/event-games/sound";
import { buildEventGameInternalHref } from "@/lib/event-games/urls";
import {
  CountdownRing,
  GoldButton,
  ShellCard,
  calmCopy,
  formatEventLabel,
  formatPoints,
  postStationAction,
  useIsShortEventGamesHost,
  useNow,
} from "./EventGameThemeShell";

export type LuckyStation = Extract<SafeEventGameStation, { game_type: "lucky_envelope" }>;

type Phase = "intro" | "active" | "drawing" | "revealed";

const ENVELOPE_COUNT = 5;
const REQUIRED_SHAKES = 3;

function rewardHeadline(reward: EnvelopeRewardResult): string {
  if (reward.type === "multiplier") return `x${Number(Number(reward.value).toFixed(2))} Hệ số`;
  return `+${formatPoints(reward.value)} điểm`;
}

function normalizeRewardText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(point|points|diem|he so)\b/g, "")
    .replace(/[^a-z0-9.x+]/g, "");
}

function hasDistinctRewardLabel(reward: EnvelopeRewardResult, headline: string): boolean {
  const label = (reward.label ?? "").trim();
  if (!label) return false;
  return normalizeRewardText(label) !== normalizeRewardText(headline);
}

/** Crisp traditional Vietnamese golden coin (đồng xu vàng) SVG. */
function GoldCoinSvg({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <radialGradient id="eg-coin-grad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="55%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#b45309" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="14" fill="url(#eg-coin-grad)" stroke="#fef08a" strokeWidth="1.8" />
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="#92400e" strokeWidth="1" opacity="0.55" />
      <rect x="12.5" y="12.5" width="7" height="7" rx="1" fill="#7f1d1d" stroke="#fef08a" strokeWidth="1" />
    </svg>
  );
}

type CoinParticle = {
  id: number;
  dx: number;
  dy: number;
  rotate: number;
  scale: number;
  delay: number;
};

/** Emits brief golden coin pops on each shake burst. */
function ShakeCoinBurst({ burstKey, reduce }: { burstKey: number; reduce: boolean }) {
  if (reduce || burstKey <= 0) return null;
  const particles: CoinParticle[] = [
    { id: 0, dx: -78, dy: -66, rotate: -140, scale: 0.9, delay: 0 },
    { id: 1, dx: -34, dy: -92, rotate: 120, scale: 1.05, delay: 0.03 },
    { id: 2, dx: 0, dy: -104, rotate: -90, scale: 1.1, delay: 0.01 },
    { id: 3, dx: 38, dy: -88, rotate: 160, scale: 0.95, delay: 0.04 },
    { id: 4, dx: 76, dy: -62, rotate: -120, scale: 0.85, delay: 0.02 },
  ];
  return (
    <div key={burstKey} className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible" aria-hidden>
      {particles.map((p) => (
        <motion.span
          key={p.id}
          className="absolute"
          initial={{ x: 0, y: 12, opacity: 1, scale: 0.35, rotate: 0 }}
          animate={{ x: p.dx, y: p.dy, opacity: 0, scale: p.scale, rotate: p.rotate }}
          transition={{ duration: 0.65, delay: p.delay, ease: [0.22, 1, 0.36, 1] }}
        >
          <GoldCoinSvg className="h-5 w-5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)]" />
        </motion.span>
      ))}
    </div>
  );
}

function Envelope({
  index,
  shaking,
  intensity,
  shakePulse,
  opened,
  dimmed,
  disabled,
  onTap,
  reduce,
}: {
  index: number;
  shaking: boolean;
  intensity: number;
  shakePulse: number;
  opened: boolean;
  dimmed: boolean;
  disabled: boolean;
  onTap: () => void;
  reduce: boolean;
}) {
  const tilt = [-10, -5, 0, 5, 10][index % 5];
  const archY = [8, 2, -2, 2, 8][index % 5];
  const sway = Math.min(12, Math.max(4, Math.round(intensity * 14)));

  return (
    <button
      type="button"
      onClick={onTap}
      disabled={disabled}
      aria-label={`Mở bao lì xì số ${index + 1}`}
      data-testid={`envelope-${index}`}
      className="relative touch-manipulation rounded-xl p-0.5 transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)] disabled:cursor-default disabled:active:scale-100"
    >
      {/* The button stays stationary (stable tap target); only the inner artwork animates. */}
      <motion.span
        key={shakePulse > 0 && !opened ? `shake-${shakePulse}` : "idle"}
        className="block"
        style={{ rotate: tilt, y: archY }}
        animate={
          reduce
            ? { opacity: dimmed ? 0.35 : 1 }
            : opened
              ? {
                  y: [-10, -24, -18, -28],
                  scale: [1.05, 1.32, 1.24, 1.36],
                  rotate: [0, -7, 7, -5, 5, 0],
                  opacity: 1,
                }
              : dimmed
                ? { y: archY + 14, scale: 0.86, opacity: 0.22, rotate: tilt }
                : shaking
                  ? {
                      rotate: [tilt - sway, tilt + sway, tilt - Math.round(sway * 0.6), tilt + Math.round(sway * 0.6), tilt],
                      y: [archY, archY - 8, archY - 2, archY - 6, archY],
                      scale: [1, 1.07, 1.02, 1.05, 1],
                    }
                  : { rotate: tilt, y: archY, scale: 1, opacity: 1 }
        }
        transition={
          opened
            ? { duration: 0.62, ease: [0.22, 1, 0.36, 1] }
            : shaking
              ? { duration: 0.36, ease: "easeOut" }
              : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
        }
      >
        <svg viewBox="0 0 80 112" className="h-auto w-[clamp(48px,14vw,66px)] drop-shadow-[0_10px_16px_rgba(0,0,0,0.45)]">
          <defs>
            <linearGradient id={`env-body-${index}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#ef4444" />
              <stop offset="1" stopColor="#991b1b" />
            </linearGradient>
            <linearGradient id={`env-gold-${index}`} x1="0" x2="1" y1="0" y2="1">
              <stop offset="0" stopColor="#fef08a" />
              <stop offset="0.5" stopColor="#facc15" />
              <stop offset="1" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="76" height="108" rx="9" fill={`url(#env-body-${index})`} stroke={`url(#env-gold-${index})`} strokeWidth="3" />
          <path d="M2 30 L40 56 L78 30 L78 11 Q78 2 69 2 L11 2 Q2 2 2 11 Z" fill="#b91c1c" stroke={`url(#env-gold-${index})`} strokeWidth="2" />
          <circle cx="40" cy="56" r="14" fill={`url(#env-gold-${index})`} />
          <text x="40" y="61.5" textAnchor="middle" fontSize="15" fontWeight="900" fill="#991b1b" fontFamily="serif">
            福
          </text>
          <path d="M14 88 Q40 78 66 88" stroke="#facc15" strokeWidth="1.6" fill="none" opacity="0.7" />
          <path d="M18 96 Q40 88 62 96" stroke="#facc15" strokeWidth="1.2" fill="none" opacity="0.55" />
        </svg>
      </motion.span>
    </button>
  );
}

function Burst({ reduce }: { reduce: boolean }) {
  if (reduce) return null;
  const rays = Array.from({ length: 14 }, (_, i) => i);
  const coins = [
    { dx: -120, dy: -95, rot: -220 },
    { dx: -75, dy: -135, rot: 180 },
    { dx: -20, dy: -145, rot: -160 },
    { dx: 35, dy: -140, rot: 210 },
    { dx: 95, dy: -120, rot: -190 },
    { dx: 125, dy: -75, rot: 170 },
    { dx: -105, dy: 65, rot: 150 },
    { dx: 108, dy: 60, rot: -150 },
  ];
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center" aria-hidden>
      {rays.map((i) => {
        const a = (i / rays.length) * Math.PI * 2;
        return (
          <motion.span
            key={`ray-${i}`}
            className="absolute h-2.5 w-2.5 rounded-full"
            style={{ background: i % 2 ? "#fde047" : "#fb7185" }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(a) * 165, y: Math.sin(a) * 165, opacity: 0, scale: 0.25 }}
            transition={{ duration: 0.95, ease: "easeOut" }}
          />
        );
      })}
      {coins.map((c, i) => (
        <motion.span
          key={`coin-${i}`}
          className="absolute"
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4, rotate: 0 }}
          animate={{ x: c.dx, y: c.dy, opacity: 0, scale: 1.05, rotate: c.rot }}
          transition={{ duration: 1.05, delay: i * 0.025, ease: [0.22, 1, 0.36, 1] }}
        >
          <GoldCoinSvg className="h-6 w-6 drop-shadow-[0_3px_6px_rgba(0,0,0,0.45)]" />
        </motion.span>
      ))}
      <motion.span
        className="absolute h-44 w-44 rounded-full border-2 border-[color:var(--eg-gold)]"
        initial={{ scale: 0.15, opacity: 0.9 }}
        animate={{ scale: 1.85, opacity: 0 }}
        transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

export function LuckyEnvelopePlayer({
  code,
  station,
  initialAttempt,
  player,
  onPlayer,
  nextHref,
  nextLabel,
}: {
  code: string;
  station: LuckyStation;
  initialAttempt: EventGameAttempt | null;
  player: EventGamePlayer | null;
  onPlayer?: (player: EventGamePlayer) => void;
  nextHref?: string | null;
  nextLabel?: string | null;
}) {
  const reduce = !!useReducedMotion();
  const shortHost = useIsShortEventGamesHost();
  const cfg = station.config;
  const countdownSec = Math.max(3, cfg.countdownSec || 10);
  const allowShake = cfg.allowShake !== false && cfg.interactionMode !== "tap_only";
  const allowTap = cfg.allowTap !== false && cfg.interactionMode !== "shake_only";

  const initialReward = initialAttempt?.reward_result ?? null;
  const [phase, setPhase] = useState<Phase>(initialReward ? "revealed" : "intro");
  const [reward, setReward] = useState<EnvelopeRewardResult | null>(initialReward);
  const [justOpened, setJustOpened] = useState(false);
  const [openedIndex, setOpenedIndex] = useState<number | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [sensor, setSensor] = useState<"off" | "calibrating" | "ready" | "denied">("off");
  const [intensity, setIntensity] = useState(0);
  const [shakeCount, setShakeCount] = useState(0);
  const [coinBurstKey, setCoinBurstKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busyStart, setBusyStart] = useState(false);
  const drawingRef = useRef(false);
  const lastShakeRef = useRef(0);
  const lastTickSecRef = useRef<number | null>(null);
  const shakeRef = useRef<ReturnType<typeof createShakeCounter> | null>(null);
  const now = useNow(150, phase === "active");

  const stopSensor = useCallback(() => {
    shakeRef.current?.stop();
    shakeRef.current = null;
  }, []);

  useEffect(() => stopSensor, [stopSensor]);

  const draw = useCallback(
    async (envelopeIndex: number | null) => {
      if (drawingRef.current) return;
      drawingRef.current = true;
      unlockEventGameAudio();
      stopSensor();
      setOpenedIndex(envelopeIndex ?? Math.floor(ENVELOPE_COUNT / 2));
      setCoinBurstKey((k) => k + 1);
      setPhase("drawing");
      setError(null);
      playEnvelopeOpenSound();
      try {
        if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.([70, 40, 120]);
        const res = await postStationAction(code, station.slug, { action: "draw_envelope" });
        if (res.player && onPlayer) onPlayer(res.player);
        const result = res.reward ?? res.attempt?.reward_result ?? null;
        if (!result) throw new Error("Không nhận được phần thưởng, vui lòng thử lại.");
        // Keep the opening suspense animation visible before bursting into the reward card.
        await new Promise((r) => setTimeout(r, reduce ? 0 : 720));
        setReward(result);
        setJustOpened(!res.alreadyDrawn);
        setPhase("revealed");
        if (!res.alreadyDrawn) {
          const isBig = result.type === "multiplier" || Number(result.value ?? 0) >= 500;
          playRewardFanfare(isBig);
        }
      } catch (err) {
        drawingRef.current = false;
        setOpenedIndex(null);
        setPhase("active");
        setDeadline(Date.now() + 5000);
        setError(err instanceof Error ? err.message : "Mất kết nối, hãy chạm lại bao lì xì.");
      }
    },
    [code, onPlayer, reduce, station.slug, stopSensor],
  );

  async function begin() {
    if (busyStart) return;
    // Unlock audio synchronously inside the user tap gesture (required for iOS Safari).
    unlockEventGameAudio();
    playTapSound();
    setBusyStart(true);
    setError(null);
    lastShakeRef.current = 0;
    lastTickSecRef.current = null;
    setShakeCount(0);
    setIntensity(0);
    try {
      // Server check first: if this player already drew (other tab / reload) show it.
      const res = await postStationAction(code, station.slug, { action: "start" });
      if (res.player && onPlayer) onPlayer(res.player);
      const existing = res.reward ?? res.attempt?.reward_result ?? null;
      if (existing) {
        setReward(existing);
        setJustOpened(false);
        setPhase("revealed");
        return;
      }
      if (allowShake && motionSupported()) {
        const granted = await requestMotionPermission();
        if (granted) {
          const counter = createShakeCounter();
          shakeRef.current = counter;
          setSensor("calibrating");
          let fired = false;
          counter.start((stats) => {
            if (stats.ready) setSensor("ready");
            setIntensity(stats.intensity);
            if (stats.ready && stats.shakes > lastShakeRef.current) {
              lastShakeRef.current = stats.shakes;
              const clamped = Math.min(REQUIRED_SHAKES, stats.shakes);
              setShakeCount(clamped);
              setCoinBurstKey((k) => k + 1);
              if (typeof navigator !== "undefined" && "vibrate" in navigator) {
                navigator.vibrate?.(clamped >= REQUIRED_SHAKES ? 90 : 45);
              }
              if (clamped < REQUIRED_SHAKES) {
                playShakeTick(clamped / REQUIRED_SHAKES);
              }
              if (!fired && clamped >= REQUIRED_SHAKES) {
                fired = true;
                void draw(null);
              }
            }
          });
        } else {
          setSensor("denied");
        }
      }
      setDeadline(Date.now() + countdownSec * 1000);
      setPhase("active");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể bắt đầu, vui lòng thử lại.");
    } finally {
      setBusyStart(false);
    }
  }

  const remainingMs = deadline ? Math.max(0, deadline - now) : countdownSec * 1000;
  const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));

  // Crisp countdown tick on the final 3 seconds.
  useEffect(() => {
    if (phase !== "active" || !deadline || remainingSec <= 0 || remainingSec > 3) return;
    if (lastTickSecRef.current === remainingSec) return;
    lastTickSecRef.current = remainingSec;
    playCountdownTick(true);
  }, [phase, deadline, remainingSec]);

  // Countdown reached 0 while active → auto draw so nobody gets stuck.
  useEffect(() => {
    if (phase !== "active" || !deadline || remainingMs > 0) return;
    const t = window.setTimeout(() => void draw(null), 0);
    return () => window.clearTimeout(t);
  }, [phase, deadline, remainingMs, draw]);

  const closed = station.status !== "open";

  if (phase === "revealed" && reward) {
    const headline = rewardHeadline(reward);
    const showDistinctLabel = hasDistinctRewardLabel(reward, headline);
    const greeting = calmCopy(cfg.greetingText, "Chúc mừng năm mới — An khang thịnh vượng, vạn sự như ý");
    return (
      <div className="mt-5 flex flex-col gap-4 overscroll-y-contain" data-testid="envelope-revealed">
        <div className="relative">
          {justOpened ? <Burst reduce={reduce} /> : null}
          <motion.div
            initial={reduce || !justOpened ? false : { opacity: 0, scale: 0.9, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
            className="relative overflow-hidden rounded-2xl border border-[color:var(--eg-gold)]/55 bg-gradient-to-b from-[#8b1419] to-[#4f090d] px-5 py-7 text-center shadow-[0_8px_28px_rgba(0,0,0,0.32)]"
          >
            <p className="text-xs font-medium tracking-[0.02em] text-[color:var(--eg-gold)]">Lì xì của bạn</p>
            <p
              className="mt-3 text-[38px] font-bold leading-none tabular-nums text-[color:var(--eg-gold)] sm:text-[42px]"
              data-testid="reward-headline"
            >
              {headline}
            </p>
            {showDistinctLabel ? (
              <p className="mt-2 text-sm font-medium text-[color:var(--eg-ivory)]">{reward.label}</p>
            ) : null}
            <p className="mx-auto mt-3 max-w-[30ch] text-sm text-[color:var(--eg-ivory)]/85">
              {reward.type === "multiplier"
                ? reward.multiplierScope === "previous_games"
                  ? `Áp dụng tự động nhân x${Number(Number(reward.value).toFixed(2))} cho điểm các game trước`
                  : "Áp dụng tự động vào tổng điểm chuỗi game"
                : `${formatPoints(reward.value)} điểm đã được cộng tự động vào tổng điểm`}
            </p>
            <p className="mx-auto mt-4 max-w-[30ch] text-[15px] font-semibold leading-snug text-[color:var(--eg-ivory)]" style={{ textWrap: "balance" }}>
              {greeting}
            </p>
            <div className="mx-auto mt-5 inline-flex min-w-[168px] flex-col rounded-xl border border-[color:var(--eg-frame)] bg-black/30 px-6 py-3">
              <span className="text-xs font-medium text-[color:var(--eg-ivory)]/75">Tổng điểm hiện tại</span>
              <span className="mt-1 text-3xl font-bold tabular-nums text-[color:var(--eg-gold)]" data-testid="reward-total">
                {formatPoints(player?.total_score)}
              </span>
            </div>
          </motion.div>
        </div>
        <div className="flex justify-center">
          <div className="inline-flex items-center gap-2 rounded-xl border border-[color:var(--eg-frame)] bg-black/20 px-3.5 py-2 text-xs font-medium text-[color:var(--eg-ivory)]/85">
            <Lock size={14} strokeWidth={1.75} className="shrink-0 text-[color:var(--eg-gold)]" />
            <span>Đã hoàn tất lượt mở duy nhất của bạn</span>
          </div>
        </div>
        <Link href={buildEventGameInternalHref(code, "/board", shortHost)} className="block">
          <GoldButton testId="go-leaderboard">
            <Trophy size={18} strokeWidth={1.75} /> Xem Bảng xếp hạng
          </GoldButton>
        </Link>
        <Link href={nextHref || buildEventGameInternalHref(code, "", shortHost)} className="block">
          <GoldButton variant="ghost" testId="go-hub">
            <Home size={18} strokeWidth={1.75} /> {nextLabel || "Về danh sách game"}
          </GoldButton>
        </Link>
      </div>
    );
  }

  const active = phase === "active";
  const drawing = phase === "drawing";
  const energyRatio = drawing
    ? 1
    : Math.min(1, Math.max(shakeCount / REQUIRED_SHAKES, intensity * 0.65));

  return (
    <div className="mt-5 flex flex-col items-center gap-4 overscroll-y-contain" data-testid="envelope-stage">
      <div className="flex w-full items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-block rounded-lg border border-[color:var(--eg-frame)] bg-black/20 px-3 py-1 text-xs font-medium tracking-[0.02em] text-[color:var(--eg-gold)]">
            {formatEventLabel(station.title.split(" - ")[0], "Game")}
          </span>
          <h1 className="mt-2 text-2xl font-semibold leading-tight text-[color:var(--eg-ivory)]">
            {formatEventLabel(station.title.split(" - ").slice(1).join(" - ") || station.title, station.title)}
          </h1>
        </div>
        <CountdownRing remainingMs={remainingMs} totalMs={countdownSec * 1000} size={68} paused={drawing} />
      </div>

      <span className="rounded-lg border border-amber-200/40 bg-[color:var(--eg-gold)] px-3.5 py-1 text-xs font-semibold text-[color:var(--eg-on-gold)]">
        1 lượt mở duy nhất
      </span>

      <ShellCard className="relative w-full overflow-hidden">
        {/* Golden energy aura behind envelopes that brightens with shake intensity / opening */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-6 top-6 h-32 rounded-full transition-opacity duration-200"
          style={{
            background: "radial-gradient(circle, rgba(250, 204, 21, 0.36) 0%, rgba(250, 204, 21, 0) 70%)",
            opacity: drawing ? 0.95 : active ? Math.max(0.18, energyRatio * 0.85) : 0.12,
          }}
        />

        <div className="relative flex items-end justify-center gap-1 py-5 min-[380px]:gap-2">
          <ShakeCoinBurst burstKey={coinBurstKey} reduce={reduce} />
          {Array.from({ length: ENVELOPE_COUNT }, (_, i) => (
            <Envelope
              key={i}
              index={i}
              reduce={reduce}
              shaking={active && (intensity > 0.16 || shakeCount > 0)}
              intensity={intensity}
              shakePulse={coinBurstKey}
              opened={drawing && openedIndex === i}
              dimmed={drawing && openedIndex !== i}
              disabled={!active || !allowTap}
              onTap={() => void draw(i)}
            />
          ))}
        </div>

        {/* Visual opening badge instead of dull full-card spinner */}
        <AnimatePresence>
          {drawing ? (
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0 }}
              className="mt-1 flex items-center justify-center gap-2 text-sm font-semibold text-[color:var(--eg-gold)]"
            >
              <Sparkles size={16} strokeWidth={1.75} />
              <span>Đang mở bao lì xì…</span>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Live 3-step shake energy bar + animated shake cue */}
        {active && sensor !== "off" && sensor !== "denied" ? (
          <div className="mx-auto mt-2 w-full max-w-[300px]" data-testid="shake-meter">
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
              <span className="inline-flex items-center gap-1.5 text-[color:var(--eg-ivory)]/90">
                <motion.span
                  aria-hidden
                  className="inline-flex text-[color:var(--eg-gold)]"
                  animate={reduce ? undefined : { rotate: [-14, 14, -14] }}
                  transition={reduce ? undefined : { duration: 0.75, repeat: Infinity, ease: "easeInOut" }}
                >
                  <Vibrate size={15} strokeWidth={1.75} />
                </motion.span>
                {sensor === "calibrating" ? "Đang bật cảm biến lắc…" : "Lực lắc lì xì"}
              </span>
              <span className="tabular-nums text-[color:var(--eg-gold)]">
                {shakeCount}/{REQUIRED_SHAKES}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {Array.from({ length: REQUIRED_SHAKES }, (_, idx) => {
                const filled = shakeCount > idx;
                const partial = !filled && shakeCount === idx && intensity > 0.12;
                return (
                  <div key={idx} className="h-2.5 overflow-hidden rounded-full bg-black/35 ring-1 ring-white/10">
                    <div
                      className="h-full origin-left rounded-full bg-gradient-to-r from-amber-300 to-[color:var(--eg-gold)] transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{
                        transform: `scaleX(${filled ? 1 : partial ? Math.min(0.85, intensity) : 0})`,
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {!drawing ? (
          <p className="mt-3 text-center text-sm font-medium text-[color:var(--eg-ivory)]" data-testid="envelope-hint">
            {phase === "intro"
              ? calmCopy(cfg.instructionText, "Lắc điện thoại hoặc chạm vào một bao lì xì để nhận thưởng")
              : sensor === "calibrating"
                ? "Giữ yên máy giây lát rồi lắc điện thoại"
                : sensor === "ready"
                  ? allowTap
                    ? shakeCount > 0
                      ? `Lắc thêm ${REQUIRED_SHAKES - shakeCount} nhịp nữa hoặc chạm bao lì xì`
                      : "Lắc mạnh điện thoại hoặc chạm vào bao lì xì bạn chọn"
                    : `Lắc điện thoại (${shakeCount}/${REQUIRED_SHAKES}) để mở lì xì`
                  : "Chạm vào bao lì xì bạn chọn để mở"}
          </p>
        ) : null}
      </ShellCard>

      {sensor === "denied" && active ? (
        <p className="text-center text-xs text-[color:var(--eg-ivory)]/80">
          Máy chưa cho phép cảm biến chuyển động — bạn chỉ cần chạm vào bao lì xì
        </p>
      ) : null}

      {error ? (
        <p className="w-full rounded-xl bg-black/30 px-3 py-2 text-center text-sm font-medium text-[color:var(--eg-danger)]" role="alert">
          {error}
        </p>
      ) : null}

      {phase === "intro" ? (
        <>
          <div className="grid w-full grid-cols-2 gap-2.5 text-center text-xs text-[color:var(--eg-ivory)]/90">
            <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[color:var(--eg-frame)] bg-black/20 px-2.5 py-2.5">
              <Vibrate size={16} strokeWidth={1.75} className="text-[color:var(--eg-gold)]" /> Lắc điện thoại
            </div>
            <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[color:var(--eg-frame)] bg-black/20 px-2.5 py-2.5">
              <Hand size={16} strokeWidth={1.75} className="text-[color:var(--eg-gold)]" /> Hoặc chạm bao lì xì
            </div>
          </div>
          <GoldButton onClick={() => void begin()} disabled={busyStart || closed} testId="envelope-begin">
            {busyStart ? <Loader2 size={18} strokeWidth={1.75} className="animate-spin" /> : <Smartphone size={18} strokeWidth={1.75} />}
            Bắt đầu lắc lì xì
          </GoldButton>
          {closed ? (
            <p className="text-center text-sm font-medium text-[color:var(--eg-danger)]">
              Game này đang tạm đóng, vui lòng chờ BTC mở lại
            </p>
          ) : (
            <p className="text-center text-xs text-[color:var(--eg-ivory)]/70">
              Có {countdownSec} giây sau khi bấm. Hết giờ hệ thống tự mở 1 bao cho bạn.
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

export default LuckyEnvelopePlayer;
