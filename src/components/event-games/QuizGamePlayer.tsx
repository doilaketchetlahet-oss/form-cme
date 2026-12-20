"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Clock3, Gauge, Home, ListChecks, Loader2, Play, Trophy, X } from "lucide-react";
import {
  playCompleteFanfare,
  playCorrectSound,
  playCountdownTick,
  playTapSound,
  playWrongSound,
  unlockEventGameAudio,
} from "@/lib/event-games/sound";
import type {
  EventGameAttempt,
  EventGamePlayer,
  SafeEventGameStation,
  ScoringMode,
} from "@/lib/event-games/types";
import { buildEventGameInternalHref } from "@/lib/event-games/urls";
import {
  CountdownRing,
  EventGameApiError,
  GoldButton,
  ShellCard,
  calmCopy,
  eventGameFetch,
  formatEventLabel,
  formatPoints,
  parseTime,
  postStationAction,
  serverOffsetFrom,
  stationApiPath,
  useIsShortEventGamesHost,
  useNow,
  questionsFromResponse,
  type AnswerResult,
  type PublicQuestion,
  type PublicStation,
  type StationApiResponse,
} from "./EventGameThemeShell";

const REVEAL_MS = 850;
const LETTERS = ["A", "B", "C", "D", "E", "F"];

export type QuizStation = Extract<SafeEventGameStation, { game_type: "quiz" }>;

export type PlayerCallbacks = {
  onPlayer?: (player: EventGamePlayer) => void;
};

/* ──────────────────────────────────────────────────────────────────────────
 * QuestionRunner — shared timed multiple-choice engine (Game 1 + Game 3)
 * ────────────────────────────────────────────────────────────────────────── */

type Feedback = AnswerResult & { index: number; selected: number | null; remainingMs: number };

export function QuestionRunner({
  code,
  stationSlug,
  initialQuestions,
  totalQuestions,
  timePerQuestionSec,
  attempt,
  offsetMs,
  onOffset,
  onAttempt,
  onPlayer,
}: {
  code: string;
  stationSlug: string;
  /** Questions already revealed by the server, keyed by display index. */
  initialQuestions: Record<number, PublicQuestion>;
  totalQuestions: number;
  timePerQuestionSec: number;
  attempt: EventGameAttempt;
  /** serverNow - clientNow in ms. */
  offsetMs: number;
  onOffset: (offsetMs: number) => void;
  onAttempt: (attempt: EventGameAttempt) => void;
  onPlayer?: (player: EventGamePlayer) => void;
}) {
  const reduce = useReducedMotion();
  const [questions, setQuestions] = useState<Record<number, PublicQuestion>>(initialQuestions);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const missingFetchRef = useRef<number | null>(null);
  const lastTickRef = useRef<string | null>(null);
  const now = useNow(100);

  useEffect(
    () => () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
    },
    [],
  );

  const absorb = useCallback((res: StationApiResponse | null | undefined, fallbackIndex?: number) => {
    const found = questionsFromResponse(res, fallbackIndex);
    if (Object.keys(found).length > 0) setQuestions((prev) => ({ ...prev, ...found }));
  }, []);

  const index = Math.max(0, attempt.current_index ?? 0);
  const total = totalQuestions || attempt.total_questions || Object.keys(questions).length || 0;
  const question: PublicQuestion | undefined = questions[feedback ? feedback.index : index];
  const limitMs = Math.max(1, (question?.timeLimitSec || timePerQuestionSec || 10) * 1000);

  // Server start time for this question (fallbacks: last attempt write / start).
  const startAt =
    parseTime(attempt.question_started_at) ??
    parseTime(attempt.updated_at) ??
    parseTime(attempt.started_at) ??
    now + offsetMs;
  const serverNow = now + offsetMs;
  const remainingMs = Math.max(0, Math.min(limitMs, startAt + limitMs - serverNow));

  const resync = useCallback(async () => {
    try {
      const fresh = await eventGameFetch<StationApiResponse>(code, stationApiPath(code, stationSlug));
      const off = serverOffsetFrom(fresh);
      if (off !== null) onOffset(off);
      absorb(fresh);
      if (fresh.player && onPlayer) onPlayer(fresh.player);
      if (fresh.attempt) onAttempt(fresh.attempt);
    } catch {
      /* keep current state; next tick retries */
    }
  }, [code, stationSlug, onOffset, onAttempt, onPlayer, absorb]);

  // Current question not revealed yet (e.g. response omitted it): fetch it once.
  useEffect(() => {
    if (question || feedback || attempt.status !== "in_progress") return;
    if (missingFetchRef.current === index) return;
    missingFetchRef.current = index;
    const t = window.setTimeout(() => void resync(), 0);
    return () => window.clearTimeout(t);
  }, [question, feedback, attempt.status, index, resync]);

  const submit = useCallback(
    async (choice: number | null) => {
      if (submittingRef.current || feedback || attempt.status !== "in_progress" || !question) return;
      if (choice !== null) unlockEventGameAudio();
      submittingRef.current = true;
      setBusy(true);
      setSelected(choice);
      setError(null);
      try {
        const res = await postStationAction(code, stationSlug, {
          action: "answer",
          questionIndex: index,
          selectedIndex: choice,
        });
        const off = serverOffsetFrom(res);
        const effectiveOffset = off ?? offsetMs;
        if (off !== null) onOffset(off);
        if (res.player && onPlayer) onPlayer(res.player);
        absorb(res, index + 1);
        const result: AnswerResult = res.answerResult ?? { correct: false, correctIndex: null, points: 0 };
        if (result.correct) playCorrectSound();
        else playWrongSound();
        setFeedback({ ...result, index, selected: choice, remainingMs: choice === null ? 0 : remainingMs });
        const next = res.attempt ?? null;
        const nextStart = parseTime(next?.question_started_at ?? null);
        const waitForStart = nextStart !== null ? nextStart - (Date.now() + effectiveOffset) : 0;
        const delay = Math.max(REVEAL_MS, Math.min(1500, waitForStart));
        timersRef.current.push(
          window.setTimeout(() => {
            setFeedback(null);
            setSelected(null);
            setBusy(false);
            submittingRef.current = false;
            if (next?.status === "completed") playCompleteFanfare();
            if (next) onAttempt(next);
            else void resync();
          }, delay),
        );
      } catch (err) {
        submittingRef.current = false;
        setBusy(false);
        setSelected(null);
        if (err instanceof EventGameApiError && (err.status === 409 || err.status === 400 || err.status === 422)) {
          // Out of sync (double tap, reload in another tab…): take the server's truth.
          await resync();
          return;
        }
        setError(err instanceof Error ? err.message : "Mất kết nối, đang thử lại…");
        if (choice === null) {
          timersRef.current.push(window.setTimeout(() => setRetryTick((n) => n + 1), 1500));
        }
      }
    },
    [absorb, attempt.status, code, feedback, index, offsetMs, onOffset, onAttempt, onPlayer, question, remainingMs, resync, stationSlug],
  );

  const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));

  // Crisp countdown tick on the final 3 seconds of each question.
  useEffect(() => {
    if (!question || feedback || attempt.status !== "in_progress" || remainingSec <= 0 || remainingSec > 3) return;
    const key = `${index}:${remainingSec}`;
    if (lastTickRef.current === key) return;
    lastTickRef.current = key;
    playCountdownTick(true);
  }, [question, feedback, attempt.status, index, remainingSec]);

  // Auto-submit a timeout when the countdown reaches 0.
  useEffect(() => {
    if (!question || remainingMs > 0 || feedback || submittingRef.current || attempt.status !== "in_progress") return;
    const t = window.setTimeout(() => void submit(null), 0);
    return () => window.clearTimeout(t);
  }, [question, remainingMs, feedback, attempt.status, submit, retryTick]);

  if (!question) {
    return (
      <div className="mt-10 flex justify-center">
        <Loader2 className="animate-spin text-[color:var(--eg-gold)]" />
      </div>
    );
  }

  const shownIndex = feedback ? feedback.index : index;
  const progress = total > 0 ? Math.min(1, (shownIndex + (feedback ? 1 : 0)) / total) : 0;

  return (
    <div className="mt-4 flex flex-col gap-4 overscroll-y-contain" data-testid="question-runner">
      {/* Top bar */}
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-semibold tabular-nums text-[color:var(--eg-ivory)]" data-testid="question-counter">
              Câu {String(shownIndex + 1).padStart(2, "0")}
              <span className="font-normal text-[color:var(--eg-ivory)]/60"> / {String(total).padStart(2, "0")}</span>
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/30">
            <motion.div
              className="h-full origin-left rounded-full bg-[color:var(--eg-gold)]"
              initial={false}
              animate={{ scaleX: Math.max(0.04, progress) }}
              transition={{ duration: reduce ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>
        <CountdownRing remainingMs={feedback ? feedback.remainingMs : remainingMs} totalMs={limitMs} size={64} paused={!!feedback} />
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={question.id || index}
          initial={reduce ? false : { opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduce ? undefined : { opacity: 0, x: -18 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col gap-3"
        >
          {/* Question card */}
          <div className="relative rounded-2xl border border-amber-200/35 bg-[color:var(--eg-surface)] p-5 text-[color:var(--eg-surface-text)] shadow-[0_2px_10px_rgba(0,0,0,0.16)]">
            {question.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={question.imageUrl}
                alt=""
                className="mb-3 max-h-48 w-full rounded-xl object-contain"
              />
            ) : null}
            <p
              className="text-[18px] font-semibold leading-snug text-[#271210] sm:text-[19px]"
              style={{ textWrap: "pretty" }}
              data-testid="question-text"
            >
              {question.text}
            </p>
          </div>

          {/* Options */}
          <div className="grid gap-2.5">
            {question.options.map((option, i) => {
              const isSelected = (feedback ? feedback.selected : selected) === i;
              const isCorrect = feedback && feedback.correctIndex === i;
              const isWrongPick = feedback && isSelected && !feedback.correct;
              const locked = !!feedback || busy || selected !== null;
              let tone =
                "bg-[#fffaf0] text-[#271210] border-amber-200/55 shadow-[0_2px_6px_rgba(0,0,0,0.12)] hover:bg-[#fef3d6] hover:border-amber-300/80";
              if (isCorrect) tone = "bg-emerald-600 text-white border-emerald-400/70 shadow-[0_2px_8px_rgba(0,0,0,0.18)]";
              else if (isWrongPick) tone = "bg-rose-700 text-white border-rose-400/70 shadow-[0_2px_8px_rgba(0,0,0,0.18)]";
              else if (isSelected) tone = "bg-[color:var(--eg-gold)] text-[color:var(--eg-on-gold)] border-amber-200 shadow-[0_2px_8px_rgba(0,0,0,0.18)]";
              else if (feedback) tone = "bg-[#fffaf0]/60 text-[#271210]/60 border-transparent";
              return (
                <motion.button
                  key={i}
                  type="button"
                  disabled={locked}
                  onClick={() => void submit(i)}
                  whileTap={reduce || locked ? undefined : { scale: 0.985 }}
                  className={`flex min-h-[54px] w-full touch-manipulation items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[15px] font-medium leading-snug transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#4a080b] disabled:cursor-default ${tone}`}
                  data-testid={`option-${i}`}
                  aria-pressed={isSelected}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold tabular-nums ${
                      isCorrect || isWrongPick
                        ? "bg-white/20 text-white"
                        : isSelected
                          ? "bg-[color:var(--eg-on-gold)]/15 text-[color:var(--eg-on-gold)]"
                          : "bg-[color:var(--eg-primary)] text-[color:var(--eg-gold)]"
                    }`}
                  >
                    {isCorrect ? <Check size={16} strokeWidth={2} /> : isWrongPick ? <X size={16} strokeWidth={2} /> : LETTERS[i]}
                  </span>
                  <span className="min-w-0 flex-1">{option}</span>
                  {isSelected && !feedback ? <Loader2 size={16} strokeWidth={1.75} className="shrink-0 animate-spin" /> : null}
                </motion.button>
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Floating score badge */}
      <div className="pointer-events-none fixed inset-x-0 top-[11%] z-30 flex justify-center px-4">
        <AnimatePresence>
          {feedback ? (
            <motion.div
              key={`fb-${feedback.index}`}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -16, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={`rounded-xl border px-5 py-2.5 text-lg font-bold tabular-nums shadow-[0_8px_24px_rgba(0,0,0,0.32)] ${
                feedback.correct
                  ? "border-amber-200/70 bg-[color:var(--eg-gold)] text-[color:var(--eg-on-gold)]"
                  : "border-white/20 bg-stone-950/88 text-white"
              }`}
              data-testid="answer-feedback"
            >
              {feedback.correct
                ? `+${formatPoints(feedback.points)} điểm`
                : feedback.timedOut || feedback.selected === null
                  ? "Hết giờ"
                  : "Chưa đúng"}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {error ? (
        <p className="rounded-xl bg-black/30 px-3 py-2 text-center text-sm font-medium text-[color:var(--eg-danger)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * Shared pre-start + completed panels
 * ────────────────────────────────────────────────────────────────────────── */

export function RuleChips({ items }: { items: { icon: React.ReactNode; label: string; value: string }[] }) {
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {items.map((item, i) => (
        <div
          key={i}
          className="flex flex-col items-center gap-1 rounded-xl border border-[color:var(--eg-frame)] bg-black/20 px-2.5 py-3 text-center"
        >
          <span className="text-[color:var(--eg-gold)]">{item.icon}</span>
          <span className="text-base font-semibold leading-none tabular-nums text-[color:var(--eg-ivory)]">{item.value}</span>
          <span className="text-xs text-[color:var(--eg-ivory)]/75">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

export function StationIntro({
  badge,
  title,
  subtitle,
  chips,
  rules,
  cta,
  busy,
  disabled,
  onStart,
  error,
  children,
}: {
  badge?: string;
  title: string;
  subtitle?: string;
  chips: { icon: React.ReactNode; label: string; value: string }[];
  rules?: string[];
  cta: string;
  busy?: boolean;
  disabled?: boolean;
  onStart: () => void;
  error?: string | null;
  children?: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="mt-5 flex flex-col gap-4"
      data-testid="station-intro"
    >
      <div className="text-center">
        {badge ? (
          <span className="inline-block rounded-lg border border-[color:var(--eg-frame)] bg-black/20 px-3 py-1 text-xs font-medium tracking-[0.02em] text-[color:var(--eg-gold)]">
            {formatEventLabel(badge, badge)}
          </span>
        ) : null}
        <h1
          className="mt-3 text-2xl font-semibold leading-tight text-[color:var(--eg-ivory)] sm:text-[26px]"
          style={{ textWrap: "balance" }}
        >
          {formatEventLabel(title, title)}
        </h1>
        {subtitle ? <p className="mx-auto mt-2 max-w-[34ch] text-sm text-[color:var(--eg-ivory)]/85">{calmCopy(subtitle)}</p> : null}
      </div>
      <RuleChips items={chips} />
      {rules && rules.length > 0 ? (
        <ul className="space-y-2.5 rounded-2xl border border-[color:var(--eg-frame)] bg-black/20 p-4 text-sm text-[color:var(--eg-ivory)]">
          {rules.map((rule, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[color:var(--eg-gold)] text-xs font-semibold tabular-nums text-[color:var(--eg-on-gold)]">
                {i + 1}
              </span>
              <span className="leading-snug">{calmCopy(rule)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {children}
      {error ? (
        <p className="rounded-xl bg-black/30 px-3 py-2 text-center text-sm font-medium text-[color:var(--eg-danger)]" role="alert">
          {error}
        </p>
      ) : null}
      <GoldButton onClick={onStart} disabled={busy || disabled} testId="station-start">
        {busy ? <Loader2 size={18} strokeWidth={1.75} className="animate-spin" /> : <Play size={18} strokeWidth={1.75} fill="currentColor" />}
        {cta}
      </GoldButton>
    </motion.div>
  );
}

export function CompletedPanel({
  code,
  title,
  attempt,
  player,
  nextHref,
  nextLabel,
}: {
  code: string;
  title: string;
  attempt: EventGameAttempt;
  player: EventGamePlayer | null;
  nextHref?: string | null;
  nextLabel?: string | null;
}) {
  const reduce = useReducedMotion();
  const shortHost = useIsShortEventGamesHost();
  const total = attempt.total_questions || attempt.answers?.length || 0;
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="mt-5 flex flex-col gap-4"
      data-testid="station-completed"
    >
      <ShellCard className="relative overflow-hidden text-center">
        <div
          className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-200/50 shadow-[0_2px_10px_rgba(0,0,0,0.2)]"
          style={{ background: "linear-gradient(160deg, #fce28b, var(--eg-gold) 52%, var(--eg-gold-deep))" }}
        >
          <Trophy size={30} strokeWidth={1.75} className="text-[color:var(--eg-on-gold)]" />
        </div>
        <p className="mt-4 text-xs font-medium tracking-[0.02em] text-[color:var(--eg-gold)]">Hoàn thành</p>
        <h2 className="mt-1 text-xl font-semibold text-[color:var(--eg-ivory)]" style={{ textWrap: "balance" }}>
          {title}
        </h2>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-amber-200/35 bg-[color:var(--eg-surface)] p-3 text-[color:var(--eg-surface-text)]">
            <p className="text-xs font-medium text-[#5c3a21]">Trả lời đúng</p>
            <p className="mt-1 text-2xl font-bold tabular-nums" data-testid="completed-correct">
              {attempt.correct_count ?? 0}/{total}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200/35 bg-[color:var(--eg-surface)] p-3 text-[color:var(--eg-surface-text)]">
            <p className="text-xs font-medium text-[#5c3a21]">Điểm game này</p>
            <p className="mt-1 text-2xl font-bold tabular-nums" data-testid="completed-points">
              +{formatPoints(attempt.raw_points)}
            </p>
          </div>
        </div>
        <div className="mt-2.5 rounded-xl border border-[color:var(--eg-frame)] bg-black/25 p-3.5">
          <p className="text-xs font-medium text-[color:var(--eg-ivory)]/75">Tổng điểm hiện tại</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-[color:var(--eg-gold)]" data-testid="completed-total">
            {formatPoints(player?.total_score)}
          </p>
        </div>
      </ShellCard>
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
    </motion.div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * Game 1 — Tết Quiz
 * ────────────────────────────────────────────────────────────────────────── */

function scoringLabel(mode: ScoringMode | undefined) {
  return mode === "speed" ? "Tốc độ" : "Cố định";
}

export function QuizGamePlayer({
  code,
  station,
  initialAttempt,
  player,
  initialOffsetMs = 0,
  onPlayer,
  nextHref,
  nextLabel,
}: {
  code: string;
  station: QuizStation & { question_count?: number };
  initialAttempt: EventGameAttempt | null;
  player: EventGamePlayer | null;
  initialOffsetMs?: number;
  nextHref?: string | null;
  nextLabel?: string | null;
} & PlayerCallbacks) {
  const [attempt, setAttempt] = useState<EventGameAttempt | null>(initialAttempt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offsetMs, setOffsetMs] = useState(initialOffsetMs);
  const [questionMap, setQuestionMap] = useState<Record<number, PublicQuestion>>(() =>
    questionsFromResponse({ station: station as PublicStation, attempt: initialAttempt }),
  );
  const cfg = station.config;
  const questionCount = station.question_count || attempt?.total_questions || (cfg.questions ?? []).length;
  const closed = station.status !== "open";

  async function start() {
    if (busy) return;
    unlockEventGameAudio();
    playTapSound();
    setBusy(true);
    setError(null);
    try {
      const res = await postStationAction(code, station.slug, { action: "start" });
      const off = serverOffsetFrom(res);
      if (off !== null) setOffsetMs(off);
      const found = questionsFromResponse(res, res.attempt?.current_index ?? 0);
      setQuestionMap((prev) => ({ ...prev, ...found }));
      if (res.player && onPlayer) onPlayer(res.player);
      if (res.attempt) setAttempt(res.attempt);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể bắt đầu, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  if (attempt?.status === "completed") {
    return (
      <CompletedPanel
        code={code}
        title={station.title}
        attempt={attempt}
        player={player}
        nextHref={nextHref}
        nextLabel={nextLabel}
      />
    );
  }

  if (attempt && attempt.status === "in_progress") {
    return (
      <QuestionRunner
        code={code}
        stationSlug={station.slug}
        initialQuestions={questionMap}
        totalQuestions={questionCount}
        timePerQuestionSec={cfg.timePerQuestionSec}
        attempt={attempt}
        offsetMs={offsetMs}
        onOffset={setOffsetMs}
        onAttempt={setAttempt}
        onPlayer={onPlayer}
      />
    );
  }

  const rules =
    cfg.rules && cfg.rules.length > 0
      ? cfg.rules
      : [
          `Trả lời ${questionCount} câu hỏi, mỗi câu ${cfg.timePerQuestionSec} giây.`,
          cfg.scoringMode === "speed"
            ? `Đúng được ${cfg.pointsPerCorrect} điểm + thưởng tốc độ tới ${cfg.speedBonusMax} điểm.`
            : `Mỗi câu đúng được ${cfg.pointsPerCorrect} điểm.`,
          "Chọn xong là chuyển câu ngay — không quay lại câu trước.",
          "Hết giờ sẽ tự chuyển sang câu tiếp theo.",
        ];

  return (
    <StationIntro
      badge={station.title.split(" - ")[0] || "Game"}
      title={station.title.split(" - ").slice(1).join(" - ") || station.title}
      subtitle={station.subtitle}
      chips={[
        { icon: <ListChecks size={17} strokeWidth={1.75} />, label: "Số câu", value: String(questionCount) },
        { icon: <Clock3 size={17} strokeWidth={1.75} />, label: "Giây/câu", value: `${cfg.timePerQuestionSec}s` },
        { icon: <Gauge size={17} strokeWidth={1.75} />, label: "Tính điểm", value: scoringLabel(cfg.scoringMode) },
      ]}
      rules={rules}
      cta="Bắt đầu chơi"
      busy={busy}
      disabled={closed}
      error={closed ? "Game này đang tạm đóng, vui lòng chờ BTC mở lại" : error}
      onStart={() => void start()}
    />
  );
}

export default QuizGamePlayer;
