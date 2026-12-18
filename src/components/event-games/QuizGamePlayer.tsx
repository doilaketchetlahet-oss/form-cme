"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Clock3, Gauge, Home, ListChecks, Loader2, Play, Trophy, X } from "lucide-react";
import type {
  EventGameAttempt,
  EventGamePlayer,
  SafeEventGameStation,
  ScoringMode,
} from "@/lib/event-games/types";
import {
  CountdownRing,
  EventGameApiError,
  GoldButton,
  ShellCard,
  eventGameFetch,
  formatPoints,
  parseTime,
  postStationAction,
  serverOffsetFrom,
  stationApiPath,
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
    <div className="mt-4 flex flex-col gap-4" data-testid="question-runner">
      {/* Top bar */}
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-black tracking-wide text-[color:var(--eg-ivory)]" data-testid="question-counter">
              Câu {String(shownIndex + 1).padStart(2, "0")}
              <span className="text-[color:var(--eg-ivory)]/60"> / {String(total).padStart(2, "0")}</span>
            </span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/30">
            <motion.div
              className="h-full rounded-full"
              style={{ background: "linear-gradient(90deg,#fde68a,var(--eg-gold))" }}
              animate={{ width: `${Math.max(4, progress * 100)}%` }}
              transition={{ duration: reduce ? 0 : 0.4 }}
            />
          </div>
        </div>
        <CountdownRing remainingMs={feedback ? feedback.remainingMs : remainingMs} totalMs={limitMs} size={64} paused={!!feedback} />
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={question.id || index}
          initial={reduce ? false : { opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduce ? undefined : { opacity: 0, x: -24 }}
          transition={{ duration: 0.22 }}
          className="flex flex-col gap-3"
        >
          {/* Question card */}
          <div className="relative rounded-[24px] bg-[color:var(--eg-surface)] p-5 text-[color:var(--eg-surface-text)] shadow-[0_20px_40px_-18px_rgba(0,0,0,0.7)]">
            <div className="absolute inset-x-6 -top-px h-1 rounded-b-full bg-[color:var(--eg-gold)]" aria-hidden />
            {question.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={question.imageUrl}
                alt=""
                className="mb-3 max-h-48 w-full rounded-2xl object-contain"
              />
            ) : null}
            <p
              className="text-[19px] font-extrabold leading-snug text-[#1f0a0b] sm:text-xl"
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
                "bg-[color:var(--eg-ivory)] text-[#2a0d0e] border-transparent shadow-[0_6px_0_rgba(0,0,0,0.22)]";
              if (isCorrect) tone = "bg-emerald-500 text-white border-emerald-200 shadow-[0_6px_0_#065f46]";
              else if (isWrongPick) tone = "bg-red-600 text-white border-red-200 shadow-[0_6px_0_#7f1d1d]";
              else if (isSelected) tone = "bg-[color:var(--eg-gold)] text-[color:var(--eg-on-gold)] border-white shadow-[0_6px_0_rgba(0,0,0,0.3)]";
              else if (feedback) tone = "bg-[color:var(--eg-ivory)]/60 text-[#2a0d0e]/70 border-transparent";
              return (
                <motion.button
                  key={i}
                  type="button"
                  disabled={locked}
                  onClick={() => void submit(i)}
                  whileTap={reduce || locked ? undefined : { scale: 0.98, y: 3 }}
                  className={`flex min-h-[58px] w-full items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-left text-[16px] font-bold leading-snug transition-colors disabled:cursor-default ${tone}`}
                  data-testid={`option-${i}`}
                  aria-pressed={isSelected}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base font-black ${
                      isCorrect || isWrongPick ? "bg-white/25 text-white" : "bg-[color:var(--eg-primary)] text-[color:var(--eg-gold)]"
                    }`}
                  >
                    {isCorrect ? <Check size={18} /> : isWrongPick ? <X size={18} /> : LETTERS[i]}
                  </span>
                  <span className="min-w-0 flex-1">{option}</span>
                  {isSelected && !feedback ? <Loader2 size={16} className="shrink-0 animate-spin" /> : null}
                </motion.button>
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Floating score badge */}
      <div className="pointer-events-none fixed inset-x-0 top-[11%] z-30 flex justify-center">
        <AnimatePresence>
          {feedback ? (
            <motion.div
              key={`fb-${feedback.index}`}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.7 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -40, scale: 0.9 }}
              transition={{ type: "spring", stiffness: 380, damping: 22 }}
              className={`rounded-full px-6 py-3 text-2xl font-black shadow-2xl ring-4 ${
                feedback.correct
                  ? "bg-[color:var(--eg-gold)] text-[color:var(--eg-on-gold)] ring-white/70"
                  : "bg-black/75 text-white ring-white/30"
              }`}
              data-testid="answer-feedback"
            >
              {feedback.correct
                ? `+${formatPoints(feedback.points)} điểm`
                : feedback.timedOut || feedback.selected === null
                  ? "Hết giờ!"
                  : "Chưa đúng rồi!"}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {error ? (
        <p className="rounded-xl bg-black/30 px-3 py-2 text-center text-sm font-semibold text-[color:var(--eg-danger)]" role="alert">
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
    <div className="grid grid-cols-3 gap-2">
      {items.map((item, i) => (
        <div
          key={i}
          className="flex flex-col items-center gap-1 rounded-2xl border border-[color:var(--eg-frame)] bg-black/20 px-2 py-3 text-center"
        >
          <span className="text-[color:var(--eg-gold)]">{item.icon}</span>
          <span className="text-lg font-black leading-none text-[color:var(--eg-ivory)]">{item.value}</span>
          <span className="text-[11px] font-semibold text-[color:var(--eg-ivory)]/70">{item.label}</span>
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
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      className="mt-6 flex flex-col gap-4"
      data-testid="station-intro"
    >
      <div className="text-center">
        {badge ? (
          <span className="inline-block rounded-full border border-[color:var(--eg-frame)] bg-black/25 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-[color:var(--eg-gold)]">
            {badge}
          </span>
        ) : null}
        <h1
          className="mt-3 text-[28px] font-black leading-tight text-[color:var(--eg-gold)] drop-shadow-[0_2px_0_rgba(0,0,0,0.35)]"
          style={{ textWrap: "balance" }}
        >
          {title}
        </h1>
        {subtitle ? <p className="mx-auto mt-2 max-w-[34ch] text-sm text-[color:var(--eg-ivory)]/90">{subtitle}</p> : null}
      </div>
      <RuleChips items={chips} />
      {rules && rules.length > 0 ? (
        <ul className="space-y-2 rounded-2xl border border-[color:var(--eg-frame)] bg-black/20 p-4 text-sm text-[color:var(--eg-ivory)]">
          {rules.map((rule, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[color:var(--eg-gold)] text-[11px] font-black text-[color:var(--eg-on-gold)]">
                {i + 1}
              </span>
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {children}
      {error ? (
        <p className="rounded-xl bg-black/30 px-3 py-2 text-center text-sm font-semibold text-[color:var(--eg-danger)]" role="alert">
          {error}
        </p>
      ) : null}
      <GoldButton onClick={onStart} disabled={busy || disabled} testId="station-start">
        {busy ? <Loader2 size={20} className="animate-spin" /> : <Play size={20} fill="currentColor" />}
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
  const total = attempt.total_questions || attempt.answers?.length || 0;
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 220, damping: 22 }}
      className="mt-6 flex flex-col gap-4"
      data-testid="station-completed"
    >
      <ShellCard className="relative overflow-hidden text-center">
        <motion.div
          className="mx-auto flex h-24 w-24 items-center justify-center rounded-full shadow-[0_0_40px_rgba(250,204,21,0.55)]"
          style={{ background: "linear-gradient(160deg,#fef08a,var(--eg-gold) 50%,var(--eg-gold-deep))" }}
          animate={reduce ? undefined : { rotate: [0, -6, 6, 0], scale: [1, 1.06, 1] }}
          transition={reduce ? undefined : { duration: 1.6, repeat: Infinity, repeatDelay: 1.4 }}
        >
          <Trophy size={46} className="text-[color:var(--eg-on-gold)]" />
        </motion.div>
        <p className="mt-4 text-xs font-black uppercase tracking-[0.2em] text-[color:var(--eg-gold)]">Hoàn thành</p>
        <h2 className="mt-1 text-2xl font-black text-[color:var(--eg-ivory)]" style={{ textWrap: "balance" }}>
          {title}
        </h2>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-[color:var(--eg-surface)] p-3 text-[color:var(--eg-surface-text)]">
            <p className="text-[11px] font-bold uppercase opacity-70">Trả lời đúng</p>
            <p className="mt-1 text-2xl font-black tabular-nums" data-testid="completed-correct">
              {attempt.correct_count ?? 0}/{total}
            </p>
          </div>
          <div className="rounded-2xl bg-[color:var(--eg-surface)] p-3 text-[color:var(--eg-surface-text)]">
            <p className="text-[11px] font-bold uppercase opacity-70">Điểm game này</p>
            <p className="mt-1 text-2xl font-black tabular-nums" data-testid="completed-points">
              +{formatPoints(attempt.raw_points)}
            </p>
          </div>
        </div>
        <div className="mt-2.5 rounded-2xl border border-[color:var(--eg-frame)] bg-black/25 p-3">
          <p className="text-[11px] font-bold uppercase text-[color:var(--eg-ivory)]/70">Tổng điểm hiện tại</p>
          <p className="mt-1 text-3xl font-black tabular-nums text-[color:var(--eg-gold)]" data-testid="completed-total">
            {formatPoints(player?.total_score)}
          </p>
        </div>
      </ShellCard>
      <Link href={`/event-games/${encodeURIComponent(code)}/board`} className="block">
        <GoldButton testId="go-leaderboard">
          <Trophy size={20} /> Xem Bảng xếp hạng
        </GoldButton>
      </Link>
      <Link href={nextHref || `/event-games/${encodeURIComponent(code)}`} className="block">
        <GoldButton variant="ghost" testId="go-hub">
          <Home size={18} /> {nextLabel || "Về danh sách game"}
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
      badge={station.title.split(" - ")[0] || "GAME"}
      title={station.title.split(" - ").slice(1).join(" - ") || station.title}
      subtitle={station.subtitle}
      chips={[
        { icon: <ListChecks size={18} />, label: "Số câu", value: String(questionCount) },
        { icon: <Clock3 size={18} />, label: "Giây/câu", value: `${cfg.timePerQuestionSec}s` },
        { icon: <Gauge size={18} />, label: "Tính điểm", value: scoringLabel(cfg.scoringMode) },
      ]}
      rules={rules}
      cta="BẮT ĐẦU CHƠI"
      busy={busy}
      disabled={closed}
      error={closed ? "Game này đang tạm đóng, vui lòng chờ BTC mở lại." : error}
      onStart={() => void start()}
    />
  );
}

export default QuizGamePlayer;
