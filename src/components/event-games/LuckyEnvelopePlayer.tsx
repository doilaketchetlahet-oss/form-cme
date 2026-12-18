"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Hand, Home, Loader2, Lock, Smartphone, Trophy, Vibrate } from "lucide-react";
import type { EnvelopeRewardResult, EventGameAttempt, EventGamePlayer, SafeEventGameStation } from "@/lib/event-games/types";
import { createShakeCounter, motionSupported, requestMotionPermission } from "@/lib/flap/shake-counter";
import {
  CountdownRing,
  GoldButton,
  ShellCard,
  calmCopy,
  formatEventLabel,
  formatPoints,
  postStationAction,
  useNow,
} from "./EventGameThemeShell";

export type LuckyStation = Extract<SafeEventGameStation, { game_type: "lucky_envelope" }>;

type Phase = "intro" | "active" | "drawing" | "revealed";

const ENVELOPE_COUNT = 5;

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

function Envelope({
  index,
  shaking,
  opened,
  disabled,
  onTap,
  reduce,
}: {
  index: number;
  shaking: boolean;
  opened: boolean;
  disabled: boolean;
  onTap: () => void;
  reduce: boolean;
}) {
  const tilt = [-8, -3, 0, 3, 8][index % 5];
  return (
    <button
      type="button"
      onClick={onTap}
      disabled={disabled}
      aria-label={`Mở bao lì xì số ${index + 1}`}
      data-testid={`envelope-${index}`}
      className="relative touch-manipulation rounded-xl p-0.5 transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)] disabled:cursor-default disabled:active:scale-100"
    >
      {/* The button stays put (stable tap target); only the artwork moves. */}
      <motion.span
        className="block"
        style={{ rotate: tilt }}
        animate={
          reduce
            ? undefined
            : opened
              ? { y: -26, scale: 1.18, opacity: 0 }
              : shaking
                ? { rotate: [tilt - 6, tilt + 6, tilt - 4, tilt + 4, tilt], y: [0, -3, 0] }
                : { rotate: tilt, y: 0 }
        }
        transition={
          opened
            ? { duration: 0.38, ease: [0.22, 1, 0.36, 1] }
            : shaking
              ? { duration: 0.42, repeat: Infinity }
              : { duration: 0.2 }
        }
      >
      <svg viewBox="0 0 80 112" className="h-auto w-[clamp(46px,13.5vw,64px)] drop-shadow-[0_10px_14px_rgba(0,0,0,0.45)]">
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
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
      {rays.map((i) => {
        const a = (i / rays.length) * Math.PI * 2;
        return (
          <motion.span
            key={i}
            className="absolute h-2.5 w-2.5 rounded-full"
            style={{ background: i % 2 ? "#fde047" : "#fb7185" }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(a) * 150, y: Math.sin(a) * 150, opacity: 0, scale: 0.3 }}
            transition={{ duration: 0.9, ease: "easeOut" }}
          />
        );
      })}
      <motion.span
        className="absolute h-44 w-44 rounded-full border-2 border-[color:var(--eg-gold)]"
        initial={{ scale: 0.15, opacity: 0.85 }}
        animate={{ scale: 1.75, opacity: 0 }}
        transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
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
  const [error, setError] = useState<string | null>(null);
  const [busyStart, setBusyStart] = useState(false);
  const drawingRef = useRef(false);
  const shakeRef = useRef<ReturnType<typeof createShakeCounter> | null>(null);
  const now = useNow(200, phase === "active");

  const stopSensor = useCallback(() => {
    shakeRef.current?.stop();
    shakeRef.current = null;
  }, []);

  useEffect(() => stopSensor, [stopSensor]);

  const draw = useCallback(
    async (envelopeIndex: number | null) => {
      if (drawingRef.current) return;
      drawingRef.current = true;
      stopSensor();
      setOpenedIndex(envelopeIndex ?? Math.floor(ENVELOPE_COUNT / 2));
      setPhase("drawing");
      setError(null);
      try {
        if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(120);
        const res = await postStationAction(code, station.slug, { action: "draw_envelope" });
        if (res.player && onPlayer) onPlayer(res.player);
        const result = res.reward ?? res.attempt?.reward_result ?? null;
        if (!result) throw new Error("Không nhận được phần thưởng, vui lòng thử lại.");
        // Small suspense so the opening animation plays.
        await new Promise((r) => setTimeout(r, reduce ? 0 : 650));
        setReward(result);
        setJustOpened(!res.alreadyDrawn);
        setPhase("revealed");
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
    setBusyStart(true);
    setError(null);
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
            if (!fired && stats.ready && stats.shakes >= 2) {
              fired = true;
              void draw(null);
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
            initial={reduce || !justOpened ? false : { opacity: 0, scale: 0.92, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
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
        <Link href={`/event-games/${encodeURIComponent(code)}/board`} className="block">
          <GoldButton testId="go-leaderboard">
            <Trophy size={18} strokeWidth={1.75} /> Xem Bảng xếp hạng
          </GoldButton>
        </Link>
        <Link href={nextHref || `/event-games/${encodeURIComponent(code)}`} className="block">
          <GoldButton variant="ghost" testId="go-hub">
            <Home size={18} strokeWidth={1.75} /> {nextLabel || "Về danh sách game"}
          </GoldButton>
        </Link>
      </div>
    );
  }

  const active = phase === "active";
  const drawing = phase === "drawing";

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
        <CountdownRing remainingMs={remainingMs} totalMs={countdownSec * 1000} size={68} />
      </div>

      <span className="rounded-lg border border-amber-200/40 bg-[color:var(--eg-gold)] px-3.5 py-1 text-xs font-semibold text-[color:var(--eg-on-gold)]">
        1 lượt mở duy nhất
      </span>

      <ShellCard className="relative w-full overflow-hidden">
        <div className="flex items-end justify-center gap-1 py-4 min-[380px]:gap-2">
          {Array.from({ length: ENVELOPE_COUNT }, (_, i) => (
            <Envelope
              key={i}
              index={i}
              reduce={reduce}
              shaking={active && intensity > 0.25}
              opened={drawing && openedIndex === i}
              disabled={!active || !allowTap}
              onTap={() => void draw(i)}
            />
          ))}
        </div>
        {drawing ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/25">
            <Loader2 className="animate-spin text-[color:var(--eg-gold)]" size={30} strokeWidth={1.75} />
          </div>
        ) : null}
        {active && sensor !== "off" && sensor !== "denied" ? (
          <div className="mx-auto mt-1 h-2 w-3/4 overflow-hidden rounded-full bg-black/30" aria-hidden>
            <div
              className="h-full origin-left rounded-full bg-[color:var(--eg-gold)] transition-transform duration-100"
              style={{ transform: `scaleX(${Math.max(0.02, intensity)})` }}
            />
          </div>
        ) : null}
        <p className="mt-3 text-center text-sm font-medium text-[color:var(--eg-ivory)]" data-testid="envelope-hint">
          {phase === "intro"
            ? calmCopy(cfg.instructionText, "Lắc điện thoại hoặc chạm vào một bao lì xì để nhận thưởng")
            : drawing
              ? "Đang mở lì xì…"
              : sensor === "calibrating"
                ? "Giữ yên máy giây lát rồi lắc điện thoại"
                : sensor === "ready"
                  ? allowTap
                    ? "Lắc điện thoại hoặc chạm vào bao lì xì bạn chọn"
                    : "Lắc điện thoại để mở lì xì"
                  : "Chạm vào bao lì xì bạn chọn để mở"}
        </p>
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
