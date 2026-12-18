"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Clock3, Eye, ImageIcon, ListChecks, Loader2, Minus, Plus, RotateCcw, X, ZoomIn } from "lucide-react";
import type { EventGameAttempt, EventGamePlayer, SafeEventGameStation } from "@/lib/event-games/types";
import {
  CountdownRing,
  EventGameApiError,
  eventGameFetch,
  parseTime,
  postStationAction,
  serverOffsetFrom,
  stationApiPath,
  useNow,
  questionsFromResponse,
  type PublicQuestion,
  type PublicStation,
  type StationApiResponse,
} from "./EventGameThemeShell";
import { CompletedPanel, QuestionRunner, StationIntro } from "./QuizGamePlayer";

export type MemoryStation = Extract<SafeEventGameStation, { game_type: "memory_quiz" }>;

type ImageState = "loading" | "ready" | "error";

/** Preloads the composite image before the 60s observation can start. */
function useImagePreload(url: string | null | undefined): [ImageState, () => void] {
  const [state, setState] = useState<ImageState>("loading");
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!url) {
      queueMicrotask(() => setState("error"));
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setState("loading");
    });
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const finish = () => {
        if (!cancelled) setState("ready");
      };
      if (typeof img.decode === "function") img.decode().then(finish, finish);
      else finish();
    };
    img.onerror = () => {
      if (!cancelled) setState("error");
    };
    img.src = url;
    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [url, nonce]);
  return [state, () => setNonce((n) => n + 1)];
}

function ZoomModal({ url, onClose }: { url: string; onClose: () => void }) {
  const [scale, setScale] = useState(2);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex flex-col bg-black/90"
      role="dialog"
      aria-modal="true"
      aria-label="Phóng to tranh"
      data-testid="memory-zoom"
    >
      <div className="flex items-center justify-between gap-2 p-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(1, Number((s - 0.5).toFixed(1))))}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white"
            aria-label="Thu nhỏ"
          >
            <Minus size={18} />
          </button>
          <span className="w-12 text-center text-sm font-bold tabular-nums text-white">{scale}x</span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(4, Number((s + 0.5).toFixed(1))))}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white"
            aria-label="Phóng to"
          >
            <Plus size={18} />
          </button>
          <button
            type="button"
            onClick={() => setScale(1)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white"
            aria-label="Vừa màn hình"
          >
            <RotateCcw size={16} />
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-10 items-center gap-1.5 rounded-full bg-[color:var(--eg-gold)] px-4 text-sm font-black text-[color:var(--eg-on-gold)]"
          data-testid="memory-zoom-close"
        >
          <X size={16} /> Đóng
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain" style={{ touchAction: "pan-x pan-y pinch-zoom" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt="Tranh cần ghi nhớ (phóng to)"
          draggable={false}
          className="block max-w-none select-none"
          style={{ width: `${scale * 100}%`, height: "auto", margin: scale === 1 ? "auto" : undefined }}
        />
      </div>
    </motion.div>
  );
}

export function MemoryQuizPlayer({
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
  station: MemoryStation & { question_count?: number };
  initialAttempt: EventGameAttempt | null;
  player: EventGamePlayer | null;
  initialOffsetMs?: number;
  onPlayer?: (player: EventGamePlayer) => void;
  nextHref?: string | null;
  nextLabel?: string | null;
}) {
  const reduce = useReducedMotion();
  const cfg = station.config;
  const observeSec = Math.max(5, cfg.observeDurationSec || 60);
  const [attempt, setAttempt] = useState<EventGameAttempt | null>(initialAttempt);
  const [questionMap, setQuestionMap] = useState<Record<number, PublicQuestion>>(() =>
    questionsFromResponse({ station: station as PublicStation, attempt: initialAttempt }),
  );
  const questionCount = station.question_count || attempt?.total_questions || (cfg.questions ?? []).length;
  const [offsetMs, setOffsetMs] = useState(initialOffsetMs);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const advancingRef = useRef(false);
  const needsImage = !attempt || attempt.status === "observing";
  const [imageState, retryImage] = useImagePreload(needsImage ? cfg.imageUrl : null);
  const observing = attempt?.status === "observing";
  const now = useNow(200, observing);

  const applyOffset = useCallback((res: StationApiResponse) => {
    const off = serverOffsetFrom(res);
    if (off !== null) {
      setOffsetMs(off);
    }
    const found = questionsFromResponse(res, res.attempt?.status === "in_progress" ? res.attempt.current_index : undefined);
    if (Object.keys(found).length > 0) setQuestionMap((prev) => ({ ...prev, ...found }));
  }, []);

  const handleAttempt = useCallback((next: EventGameAttempt) => {
    setAttempt(next);
  }, []);

  async function start() {
    if (busy || imageState !== "ready") return;
    setBusy(true);
    setError(null);
    try {
      const res = await postStationAction(code, station.slug, { action: "start" });
      applyOffset(res);
      if (res.player && onPlayer) onPlayer(res.player);
      if (res.attempt) setAttempt(res.attempt);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể bắt đầu, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  const observeEndsAt =
    parseTime(attempt?.observe_ends_at ?? null) ??
    ((parseTime(attempt?.observe_started_at ?? null) ?? now + offsetMs) + observeSec * 1000);
  const observeRemaining = observing ? Math.max(0, observeEndsAt - (now + offsetMs)) : 0;

  const advance = useCallback(async () => {
    if (advancingRef.current) return;
    advancingRef.current = true;
    try {
      const res = await postStationAction(code, station.slug, { action: "advance_to_quiz" });
      applyOffset(res);
      if (res.player && onPlayer) onPlayer(res.player);
      if (res.attempt) setAttempt(res.attempt);
      advancingRef.current = false;
    } catch (err) {
      // Fallback sync: server may already have crossed observe_ends_at (or be a
      // touch behind our clock) — take its state, retry shortly if still observing.
      try {
        const fresh = await eventGameFetch<StationApiResponse>(code, stationApiPath(code, station.slug));
        applyOffset(fresh);
        if (fresh.player && onPlayer) onPlayer(fresh.player);
        if (fresh.attempt) setAttempt(fresh.attempt);
      } catch {
        /* ignore */
      }
      window.setTimeout(() => {
        advancingRef.current = false;
      }, err instanceof EventGameApiError && err.status < 500 ? 800 : 1500);
    }
  }, [applyOffset, code, onPlayer, station.slug]);

  // Observation over → hide image + move to the quiz phase.
  useEffect(() => {
    if (!observing || observeRemaining > 0) return;
    const t = window.setTimeout(() => void advance(), 0);
    return () => window.clearTimeout(t);
  }, [observing, observeRemaining, advance, now]);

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

  if (attempt?.status === "in_progress") {
    // Image is fully unmounted here: no way to scroll back and peek.
    return (
      <div>
        <p className="mt-4 rounded-full border border-[color:var(--eg-frame)] bg-black/20 px-4 py-1.5 text-center text-xs font-bold text-[color:var(--eg-ivory)]/90">
          Tranh đã ẩn — trả lời theo trí nhớ của bạn!
        </p>
        <QuestionRunner
          code={code}
          stationSlug={station.slug}
          initialQuestions={questionMap}
          totalQuestions={questionCount}
          timePerQuestionSec={cfg.timePerQuestionSec}
          attempt={attempt}
          offsetMs={offsetMs}
          onOffset={setOffsetMs}
          onAttempt={handleAttempt}
          onPlayer={onPlayer}
        />
      </div>
    );
  }

  if (observing) {
    const done = observeRemaining <= 0;
    return (
      <div className="mt-4 flex flex-col gap-3" data-testid="memory-observe">
        <div className="flex items-center gap-3">
          <CountdownRing remainingMs={observeRemaining} totalMs={observeSec * 1000} size={76} stroke={7} />
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[color:var(--eg-gold)]">Phase 1 · Quan sát</p>
            <p className="text-base font-extrabold leading-snug text-[color:var(--eg-ivory)]">
              Quan sát &amp; ghi nhớ các chi tiết trong tranh
            </p>
          </div>
        </div>
        {done ? (
          <div className="flex aspect-[3/2] w-full flex-col items-center justify-center gap-3 rounded-[22px] border border-[color:var(--eg-frame)] bg-black/30">
            <Loader2 className="animate-spin text-[color:var(--eg-gold)]" size={30} />
            <p className="text-sm font-bold text-[color:var(--eg-ivory)]">Hết giờ quan sát — chuẩn bị câu hỏi…</p>
          </div>
        ) : (
          <motion.button
            type="button"
            onClick={() => setZoom(true)}
            initial={reduce ? false : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            className="group relative w-full overflow-hidden rounded-[22px] border-[3px] bg-white p-1 shadow-[0_20px_40px_-18px_rgba(0,0,0,0.7)]"
            style={{ borderColor: "var(--eg-gold)" }}
            aria-label="Chạm để phóng to tranh"
            data-testid="memory-image"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cfg.imageUrl} alt="Tranh cần ghi nhớ" draggable={false} className="block h-auto w-full select-none rounded-[16px]" />
            <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-xs font-bold text-white">
              <ZoomIn size={14} /> Chạm để phóng to
            </span>
          </motion.button>
        )}
        {cfg.imageCaption ? (
          <p className="text-center text-[13px] text-[color:var(--eg-ivory)]/85">{cfg.imageCaption}</p>
        ) : null}
        <p className="text-center text-[11px] text-[color:var(--eg-ivory)]/65">
          Tranh tự ẩn khi hết giờ. Tải lại trang không làm đồng hồ chạy lại.
        </p>
        <AnimatePresence>{zoom && !done ? <ZoomModal url={cfg.imageUrl} onClose={() => setZoom(false)} /> : null}</AnimatePresence>
      </div>
    );
  }

  const closed = station.status !== "open";
  const rules =
    cfg.rules && cfg.rules.length > 0
      ? cfg.rules
      : [
          `Bạn có ${observeSec} giây để quan sát thật kỹ bức tranh (chạm để phóng to).`,
          "Hết giờ tranh tự ẩn và không thể xem lại.",
          `Trả lời ${questionCount} câu hỏi, mỗi câu ${cfg.timePerQuestionSec} giây.`,
          cfg.scoringMode === "speed"
            ? `Đúng được ${cfg.pointsPerCorrect} điểm + thưởng tốc độ tới ${cfg.speedBonusMax} điểm.`
            : `Mỗi câu đúng được ${cfg.pointsPerCorrect} điểm.`,
        ];

  return (
    <StationIntro
      badge={station.title.split(" - ")[0] || "GAME"}
      title={station.title.split(" - ").slice(1).join(" - ") || station.title}
      subtitle={station.subtitle}
      chips={[
        { icon: <Eye size={18} />, label: "Quan sát", value: `${observeSec}s` },
        { icon: <ListChecks size={18} />, label: "Số câu", value: String(questionCount) },
        { icon: <Clock3 size={18} />, label: "Giây/câu", value: `${cfg.timePerQuestionSec}s` },
      ]}
      rules={rules}
      cta={imageState === "ready" ? `BẮT ĐẦU QUAN SÁT (${observeSec}s)` : imageState === "error" ? "Không tải được tranh" : "Đang tải tranh…"}
      busy={busy}
      disabled={closed || imageState !== "ready"}
      error={closed ? "Game này đang tạm đóng, vui lòng chờ BTC mở lại." : error}
      onStart={() => void start()}
    >
      <div
        className="flex items-center gap-3 rounded-2xl border border-[color:var(--eg-frame)] bg-black/20 px-4 py-3 text-sm text-[color:var(--eg-ivory)]"
        data-testid="memory-preload"
        data-state={imageState}
      >
        {imageState === "loading" ? (
          <Loader2 size={18} className="shrink-0 animate-spin text-[color:var(--eg-gold)]" />
        ) : (
          <ImageIcon size={18} className="shrink-0 text-[color:var(--eg-gold)]" />
        )}
        <span className="flex-1">
          {imageState === "loading"
            ? "Đang tải sẵn tranh để 60 giây của bạn không bị mạng chậm làm mất…"
            : imageState === "ready"
              ? "Tranh đã sẵn sàng. Đồng hồ chỉ chạy khi bạn bấm bắt đầu."
              : "Không tải được tranh. Kiểm tra mạng rồi thử lại."}
        </span>
        {imageState === "error" ? (
          <button
            type="button"
            onClick={retryImage}
            className="shrink-0 rounded-full bg-[color:var(--eg-gold)] px-3 py-1 text-xs font-black text-[color:var(--eg-on-gold)]"
          >
            Thử lại
          </button>
        ) : null}
      </div>
    </StationIntro>
  );
}

export default MemoryQuizPlayer;
