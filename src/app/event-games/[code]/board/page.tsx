"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Bell, BellOff, Crown, Expand, Loader2, Minimize, Users, Wifi, WifiOff } from "lucide-react";
import {
  fetchEventGameLeaderboard,
  subscribeEventGames,
  type EventGameLeaderboardSnapshot,
} from "@/lib/event-games/realtime";
import type { LeaderboardEntry, LeaderboardStationScore, SafeEventGameStation } from "@/lib/event-games/types";
import {
  buildEventGameInternalHref,
  buildEventGamePublicUrl,
} from "@/lib/event-games/urls";
import {
  EventGameBackdrop,
  formatEventLabel,
  formatPoints,
  paletteVars,
  resolveEventGamePalette,
  useIsShortEventGamesHost,
} from "@/components/event-games/EventGameThemeShell";

const POLL_MS = 3000;
const BOARD_LIMIT = 200;

type Filter = "total" | string; // "total" or station id

function stationScoreFor(entry: LeaderboardEntry, station: SafeEventGameStation): LeaderboardStationScore | null {
  const scores = entry.stationScores ?? {};
  const direct = scores[station.id] ?? scores[station.slug];
  if (direct) return direct;
  for (const score of Object.values(scores)) {
    if (score && (score.stationId === station.id || score.stationSlug === station.slug)) return score;
  }
  return null;
}

function stationBadge(score: LeaderboardStationScore | null, station: SafeEventGameStation): string {
  if (!score) return "—";
  if (station.game_type === "lucky_envelope") {
    if (typeof score.multiplierValue === "number" && score.multiplierValue > 0) {
      return `x${Number(score.multiplierValue.toFixed(2))}`;
    }
    return score.status === "completed" || score.rawPoints > 0 ? `+${formatPoints(score.rawPoints)}` : "—";
  }
  if (score.status !== "completed" && score.rawPoints === 0) return "…";
  return formatPoints(score.rawPoints);
}

function formatElapsed(ms: number | null | undefined): string {
  const v = typeof ms === "number" && Number.isFinite(ms) ? ms : 0;
  if (v <= 0) return "—";
  const s = v / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  return `${m}p${String(Math.round(s % 60)).padStart(2, "0")}s`;
}

function shortGameLabel(station: SafeEventGameStation, index: number): string {
  const m = /game\s*(\d+)/i.exec(station.title) ?? /(\d+)/.exec(station.slug);
  return m ? `Game ${m[1]}` : `Game ${index + 1}`;
}

/** Soft two-note chime (WebAudio), only after the operator enabled sound. */
function playChime(ctx: AudioContext) {
  const now = ctx.currentTime;
  [880, 1318.5].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, now + i * 0.16);
    gain.gain.linearRampToValueAtTime(0.18, now + i * 0.16 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.9);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + i * 0.16);
    osc.stop(now + i * 0.16 + 1);
  });
}

function JoinQr({ url, code }: { url: string; code: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!url) return;
    void import("qrcode")
      .then((mod) =>
        (mod.default ?? mod).toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: "M" }),
      )
      .then((data: string) => {
        if (!cancelled) setSrc(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [url]);
  const displayUrl = url.replace(/^https?:\/\//, "");
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[color:var(--eg-frame)] bg-black/28 p-2 pr-3.5">
      <div className="h-[clamp(56px,6.2vw,92px)] w-[clamp(56px,6.2vw,92px)] shrink-0 overflow-hidden rounded-xl bg-white p-1">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="QR tham gia" className="h-full w-full" data-testid="board-join-qr" />
        ) : null}
      </div>
      <div className="min-w-0 leading-tight">
        <p className="text-[clamp(12px,1vw,16px)] font-semibold text-[color:var(--eg-ivory)]">Quét để tham gia</p>
        <p className="mt-1 inline-block rounded-md border border-[color:var(--eg-frame)] bg-black/32 px-2 py-0.5 font-mono text-[clamp(11px,0.9vw,15px)] font-semibold tracking-wide text-[color:var(--eg-gold)]">
          {code}
        </p>
        <p className="mt-1 max-w-[18ch] break-words text-[clamp(10px,0.75vw,12px)] text-[color:var(--eg-ivory)]/75 [overflow-wrap:anywhere]">
          {displayUrl}
        </p>
      </div>
    </div>
  );
}

function PodiumCard({
  entry,
  place,
  score,
  stations,
  reduce,
}: {
  entry: LeaderboardEntry | undefined;
  place: 1 | 2 | 3;
  score: number;
  stations: SafeEventGameStation[];
  reduce: boolean;
}) {
  const styles = {
    1: {
      medal: "linear-gradient(155deg, #fef08a 0%, #eab308 55%, #a16207 100%)",
      height: "min-h-[120px] lg:h-[42%]",
      border: "rgba(250, 204, 21, 0.42)",
      pedestal: "linear-gradient(180deg, rgba(234, 179, 8, 0.28) 0%, rgba(15, 5, 5, 0.38) 100%)",
      medalText: "#451a03",
      label: "#1",
    },
    2: {
      medal: "linear-gradient(155deg, #fef9e7 0%, #e7d4a8 55%, #a68b5b 100%)",
      height: "min-h-[104px] lg:h-[33%]",
      border: "rgba(235, 216, 176, 0.38)",
      pedestal: "linear-gradient(180deg, rgba(235, 216, 176, 0.22) 0%, rgba(15, 5, 5, 0.38) 100%)",
      medalText: "#3b2314",
      label: "#2",
    },
    3: {
      medal: "linear-gradient(155deg, #f5d0a9 0%, #c97b3a 55%, #7c3f14 100%)",
      height: "min-h-[92px] lg:h-[27%]",
      border: "rgba(217, 138, 74, 0.38)",
      pedestal: "linear-gradient(180deg, rgba(201, 123, 58, 0.24) 0%, rgba(15, 5, 5, 0.38) 100%)",
      medalText: "#3b1706",
      label: "#3",
    },
  }[place];

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
      <AnimatePresence mode="popLayout">
        {entry ? (
          <motion.div
            key={entry.playerId}
            layout={!reduce}
            initial={reduce ? false : { opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? undefined : { opacity: 0, y: -12, scale: 0.96 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="mb-[1.2vh] flex w-full flex-col items-center px-[0.4vw] text-center"
            data-testid={`podium-${place}`}
          >
            {place === 1 ? (
              <Crown
                strokeWidth={1.75}
                className="mb-1 text-[color:var(--eg-gold)]"
                style={{ width: "clamp(22px,2.4vw,40px)", height: "clamp(22px,2.4vw,40px)" }}
              />
            ) : null}
            <div
              className="flex items-center justify-center rounded-full font-bold tabular-nums"
              style={{
                background: styles.medal,
                color: styles.medalText,
                width: place === 1 ? "clamp(54px,6.2vw,112px)" : "clamp(44px,4.8vw,88px)",
                height: place === 1 ? "clamp(54px,6.2vw,112px)" : "clamp(44px,4.8vw,88px)",
                fontSize: place === 1 ? "clamp(18px,2.2vw,40px)" : "clamp(15px,1.75vw,32px)",
                boxShadow: "0 0 0 2px rgba(0,0,0,0.22), 0 4px 12px rgba(0,0,0,0.28)",
              }}
            >
              {styles.label}
            </div>
            <p
              className="mt-[0.9vh] line-clamp-2 w-full break-words font-semibold leading-tight text-[color:var(--eg-ivory)]"
              style={{ fontSize: place === 1 ? "clamp(14px,1.55vw,28px)" : "clamp(12px,1.25vw,22px)" }}
              title={entry.fullName}
            >
              {entry.fullName || entry.employeeCode}
            </p>
            <p className="mt-0.5 w-full truncate text-[clamp(10px,0.88vw,15px)] font-medium text-[color:var(--eg-ivory)]/75">
              {entry.employeeCode}
              {entry.department ? ` · ${entry.department}` : ""}
            </p>
            <p
              className="mt-[0.5vh] font-bold tabular-nums text-[color:var(--eg-gold)]"
              style={{ fontSize: place === 1 ? "clamp(20px,2.5vw,46px)" : "clamp(16px,1.9vw,34px)" }}
            >
              {formatPoints(score)}
            </p>
          </motion.div>
        ) : (
          <div className="mb-[1.2vh] text-[clamp(12px,1vw,16px)] font-medium text-[color:var(--eg-ivory)]/50">Đang chờ…</div>
        )}
      </AnimatePresence>
      <div
        className={`${styles.height} flex w-[92%] flex-col items-center justify-between rounded-t-2xl border-x border-t px-2 pb-2.5 pt-[1vh]`}
        style={{
          borderColor: styles.border,
          background: styles.pedestal,
        }}
      >
        <p className="text-center text-[clamp(18px,2.4vw,44px)] font-bold leading-none tabular-nums text-[color:var(--eg-ivory)]/60">
          {place}
        </p>
        {entry && stations.length > 0 ? (
          <div className="mt-1.5 flex w-full flex-wrap items-center justify-center gap-1">
            {stations.map((s, idx) => {
              const st = stationScoreFor(entry, s);
              const badge = stationBadge(st, s);
              const gNum = /game\s*(\d+)/i.exec(s.title)?.[1] ?? idx + 1;
              return (
                <span
                  key={s.id}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-black/32 px-1.5 py-0.5 text-[clamp(9px,0.72vw,13px)] tabular-nums"
                >
                  <span className="font-medium text-[color:var(--eg-ivory)]/65">G{gNum}</span>
                  <span className={badge.startsWith("x") ? "font-semibold text-[color:var(--eg-gold)]" : "font-semibold text-[color:var(--eg-ivory)]"}>
                    {badge}
                  </span>
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function EventGameBoardPage() {
  const params = useParams<{ code: string }>();
  const code = (params?.code ?? "").toString().toUpperCase();
  const reduce = !!useReducedMotion();
  const shortHost = useIsShortEventGamesHost();

  const [snapshot, setSnapshot] = useState<EventGameLeaderboardSnapshot | null>(null);
  const [online, setOnline] = useState(true);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("total");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [mounted, setMounted] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const lastTop3Ref = useRef<string>("");

  useEffect(() => {
    if (!code) return;
    let disposed = false;
    let loading = false;
    let pending = false;
    const load = async (): Promise<void> => {
      if (disposed) return;
      if (loading) {
        pending = true;
        return;
      }
      loading = true;
      try {
        const snap = await fetchEventGameLeaderboard(code, { limit: BOARD_LIMIT });
        if (disposed) return;
        if (snap) {
          setSnapshot(snap);
          setOnline(true);
          setFailed(false);
        } else {
          setOnline(false);
          setFailed(true);
        }
      } finally {
        loading = false;
        if (pending && !disposed) {
          pending = false;
          void load();
        }
      }
    };

    queueMicrotask(() => {
      setMounted(true);
      void load();
    });
    let debounce: number | null = null;
    const sub = subscribeEventGames(
      code,
      () => {
        if (debounce) window.clearTimeout(debounce);
        debounce = window.setTimeout(() => void load(), 250);
      },
      (status) => {
        if (!disposed) setRealtimeConnected(status === "SUBSCRIBED");
      },
    );
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      disposed = true;
      sub.close();
      if (debounce) window.clearTimeout(debounce);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [code]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const stations = useMemo(
    () => [...(snapshot?.stations ?? [])].sort((a, b) => a.sort_order - b.sort_order),
    [snapshot],
  );
  const activeStation = filter === "total" ? null : stations.find((s) => s.id === filter) ?? null;

  const ranked = useMemo(() => {
    const list = snapshot?.leaderboard ?? [];
    if (!activeStation) {
      return list.map((entry) => ({ entry, score: entry.totalScore }));
    }
    return list
      .map((entry) => ({ entry, st: stationScoreFor(entry, activeStation) }))
      .filter((row) => row.st)
      .sort((a, b) => {
        const sa = a.st as LeaderboardStationScore;
        const sb = b.st as LeaderboardStationScore;
        if (activeStation.game_type === "lucky_envelope") {
          const ma = sa.multiplierValue ?? 0;
          const mb = sb.multiplierValue ?? 0;
          if (mb !== ma) return mb - ma;
        }
        if (sb.rawPoints !== sa.rawPoints) return sb.rawPoints - sa.rawPoints;
        return sa.elapsedMs - sb.elapsedMs;
      })
      .map((row) => ({ entry: row.entry, score: (row.st as LeaderboardStationScore).rawPoints }));
  }, [snapshot, activeStation]);

  // Chime when top 3 changes (overall view only, after first load).
  useEffect(() => {
    const key = ranked
      .slice(0, 3)
      .map((r) => r.entry.playerId)
      .join("|");
    if (!key) return;
    const prev = lastTop3Ref.current;
    lastTop3Ref.current = key;
    if (prev && prev !== key && soundOn && audioRef.current) {
      try {
        playChime(audioRef.current);
      } catch {
        /* audio blocked */
      }
    }
  }, [ranked, soundOn]);

  const palette = useMemo(() => resolveEventGamePalette(snapshot?.campaign.theme), [snapshot?.campaign.theme]);
  const joinUrl = useMemo(() => {
    if (!mounted || !code) return "";
    return buildEventGamePublicUrl(code, "", { customDomain: snapshot?.campaign.settings?.customDomain });
  }, [mounted, code, snapshot?.campaign.settings?.customDomain]);
  const backHref = buildEventGameInternalHref(code, "", shortHost);
  const completedAllCount = useMemo(() => {
    const target = stations.length;
    if (target === 0) return 0;
    return (snapshot?.leaderboard ?? []).filter((e) => (e.gamesCompleted ?? 0) >= target).length;
  }, [snapshot?.leaderboard, stations.length]);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* not allowed */
    }
  }

  function toggleSound() {
    if (!soundOn) {
      try {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctor) {
          audioRef.current = audioRef.current ?? new Ctor();
          void audioRef.current.resume();
          playChime(audioRef.current);
        }
      } catch {
        /* ignore */
      }
    }
    setSoundOn((v) => !v);
  }

  if (!snapshot) {
    return (
      <main
        data-lp-root
        className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center"
        style={{ ...paletteVars(palette), background: palette.background }}
      >
        {failed ? (
          <>
            <WifiOff className="text-[color:var(--eg-gold)]" size={30} />
            <p className="text-lg font-bold text-[color:var(--eg-ivory)]">Chưa tải được bảng xếp hạng {code}</p>
            <p className="text-sm text-[color:var(--eg-ivory)]/70">Đang thử lại tự động mỗi 3 giây…</p>
            <Link
              href={backHref}
              className="mt-2 inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xl border border-[color:var(--eg-frame)] bg-black/28 px-4 py-2 text-sm font-semibold text-[color:var(--eg-ivory)] transition-[background-color,border-color] duration-150 hover:bg-black/40"
              data-testid="board-back-to-hub"
            >
              <ArrowLeft size={16} strokeWidth={1.75} />
              Về trang chơi game
            </Link>
          </>
        ) : (
          <>
            <Loader2 className="animate-spin text-[color:var(--eg-gold)]" size={30} />
            <p className="text-sm font-semibold text-[color:var(--eg-ivory)]">Đang tải bảng xếp hạng…</p>
          </>
        )}
      </main>
    );
  }

  const campaign = snapshot.campaign;
  const top = ranked.slice(0, 3);
  const rest = ranked.slice(3);
  const logo = campaign.theme?.logoUrl || null;
  const leader = ranked[0] ?? null;
  const boardCols = `2.4em minmax(0,2.2fr) minmax(0,1.2fr) repeat(${stations.length}, minmax(3.2em,0.68fr)) minmax(4.4em,0.85fr) minmax(3.6em,0.65fr)`;

  return (
    <main
      data-lp-root
      data-testid="event-games-board"
      className="relative flex min-h-dvh w-full flex-col overflow-x-hidden px-4 py-4 text-[color:var(--eg-ink)] lg:h-dvh lg:min-h-[560px] lg:overflow-hidden lg:px-[2vw] lg:py-[2vh]"
      style={{ ...paletteVars(palette), background: palette.background }}
    >
      <EventGameBackdrop palette={palette} variant="led" />
      <div
        className="pointer-events-none absolute inset-2 rounded-[22px] border lg:inset-[0.8vh] lg:rounded-[24px]"
        style={{ borderColor: palette.frame }}
        aria-hidden
      />

      {/* Header */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 lg:flex-nowrap lg:gap-[1vw]">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-[0.9vw]">
          {!isFullscreen ? (
            <Link
              href={backHref}
              className="inline-flex h-10 shrink-0 touch-manipulation items-center gap-1.5 rounded-xl border border-[color:var(--eg-frame)] bg-black/28 px-3 text-xs font-semibold text-[color:var(--eg-ivory)] transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-black/42 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)] sm:text-sm"
              aria-label="Quay lại danh sách game"
              title="Quay lại danh sách game"
              data-testid="board-back-to-hub"
            >
              <ArrowLeft size={16} strokeWidth={1.75} className="text-[color:var(--eg-gold)]" />
              <span>Về game</span>
            </Link>
          ) : null}
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="h-[clamp(40px,4.5vw,76px)] w-auto max-w-[14vw] rounded-xl bg-white/95 object-contain p-1.5" />
          ) : null}
          <div className="min-w-0">
            <p className="text-[clamp(11px,0.95vw,16px)] font-medium tracking-[0.02em] text-[color:var(--eg-gold)]">
              {formatEventLabel(campaign.theme?.eventLabel || campaign.theme?.brandName, "Bảng xếp hạng")}
            </p>
            <h1 className="truncate text-[clamp(20px,2.2vw,42px)] font-bold leading-tight text-[color:var(--eg-ivory)]">
              {campaign.title}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap lg:gap-[0.7vw]">
          <span
            className="flex items-center gap-2 rounded-xl border border-[color:var(--eg-frame)] bg-black/28 px-3.5 py-2 text-[clamp(12px,1vw,18px)] font-semibold"
            data-testid="board-player-count"
          >
            <Users size={17} strokeWidth={1.75} className="text-[color:var(--eg-gold)]" />
            <span className="tabular-nums text-[color:var(--eg-ivory)]">{formatPoints(snapshot.totalPlayers)}</span>
            <span className="font-normal text-[color:var(--eg-ivory)]/75">người chơi</span>
          </span>
          <span
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[clamp(11px,0.88vw,15px)] font-medium ${
              online
                ? "border-emerald-400/30 bg-emerald-950/50 text-emerald-100"
                : "border-rose-400/35 bg-rose-950/60 text-rose-100"
            }`}
            data-testid="board-live-status"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                online
                  ? realtimeConnected
                    ? `bg-emerald-400 ${reduce ? "" : "animate-pulse"}`
                    : "bg-emerald-300/80"
                  : "bg-rose-400"
              }`}
              aria-hidden
            />
            {online ? <Wifi size={14} strokeWidth={1.75} /> : <WifiOff size={14} strokeWidth={1.75} />}
            <span>{online ? (realtimeConnected ? "Trực tiếp" : "Đồng bộ định kỳ") : "Mất kết nối"}</span>
          </span>
          <button
            type="button"
            onClick={toggleSound}
            className="flex h-10 w-10 touch-manipulation items-center justify-center rounded-xl border border-[color:var(--eg-frame)] bg-black/28 text-[color:var(--eg-ivory)] transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-black/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)]"
            title={soundOn ? "Tắt chuông" : "Bật chuông khi Top 3 thay đổi"}
            aria-pressed={soundOn}
            data-testid="board-sound-toggle"
          >
            {soundOn ? <Bell size={17} strokeWidth={1.75} /> : <BellOff size={17} strokeWidth={1.75} />}
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="flex h-10 w-10 touch-manipulation items-center justify-center rounded-xl border border-[color:var(--eg-frame)] bg-black/28 text-[color:var(--eg-ivory)] transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-black/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)]"
            title={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
            data-testid="board-fullscreen"
          >
            {isFullscreen ? <Minimize size={17} strokeWidth={1.75} /> : <Expand size={17} strokeWidth={1.75} />}
          </button>
          {joinUrl ? <JoinQr url={joinUrl} code={code} /> : null}
        </div>
      </header>

      {/* Filters */}
      <nav className="relative z-10 mt-3 flex flex-wrap gap-2 lg:mt-[1.4vh]" aria-label="Lọc bảng xếp hạng">
        {[{ id: "total", label: "Tổng điểm" }, ...stations.map((s, i) => ({ id: s.id, label: shortGameLabel(s, i) }))].map(
          (pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                aria-pressed={active}
                className={`min-h-[40px] touch-manipulation rounded-xl px-4 py-1.5 text-[clamp(12px,1vw,18px)] font-semibold transition-[background-color,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)] ${
                  active
                    ? "border border-amber-200/55 text-[color:var(--eg-on-gold)] shadow-[0_2px_8px_rgba(0,0,0,0.18)]"
                    : "border border-[color:var(--eg-frame)] bg-black/24 text-[color:var(--eg-ivory)] hover:bg-black/38"
                }`}
                style={
                  active
                    ? { background: "linear-gradient(180deg, #fce28b 0%, var(--eg-gold) 52%, var(--eg-gold-deep) 100%)" }
                    : undefined
                }
                data-testid={`board-filter-${pill.id === "total" ? "total" : pill.label.replace(/\s+/g, "-").toLowerCase()}`}
              >
                {pill.label}
              </button>
            );
          },
        )}
      </nav>

      {/* Body */}
      <LayoutGroup>
        <section className="relative z-10 mt-3 grid min-h-0 flex-1 grid-cols-1 gap-4 lg:mt-[1.5vh] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-[1.4vw]">
          {/* Podium */}
          <div className="flex min-h-[280px] items-end gap-2 rounded-2xl border border-[color:var(--eg-frame)] bg-black/22 px-3 pt-5 lg:gap-[0.7vw] lg:px-[1vw] lg:pt-[2vh]">
            <PodiumCard entry={top[1]?.entry} score={top[1]?.score ?? 0} place={2} stations={stations} reduce={reduce} />
            <PodiumCard entry={top[0]?.entry} score={top[0]?.score ?? 0} place={1} stations={stations} reduce={reduce} />
            <PodiumCard entry={top[2]?.entry} score={top[2]?.score ?? 0} place={3} stations={stations} reduce={reduce} />
          </div>

          {/* Right column: Telemetry strip + Ranking table */}
          <div className="flex min-h-0 flex-col gap-3 lg:gap-[1.2vh]">
            {/* Live Stage Summary Strip */}
            <div className="grid grid-cols-3 gap-2.5 lg:gap-[0.9vw]" data-testid="board-summary-strip">
              <div className="rounded-2xl border border-[color:var(--eg-frame)] bg-black/26 px-3.5 py-2.5 lg:px-4 lg:py-3">
                <p className="truncate text-[clamp(10px,0.82vw,13px)] font-medium text-[color:var(--eg-ivory)]/75">
                  Người tham gia
                </p>
                <p className="mt-1 text-[clamp(18px,1.8vw,30px)] font-bold leading-none tabular-nums text-[color:var(--eg-ivory)]">
                  {formatPoints(snapshot.totalPlayers)}
                </p>
              </div>
              <div className="rounded-2xl border border-[color:var(--eg-frame)] bg-black/26 px-3.5 py-2.5 lg:px-4 lg:py-3">
                <p className="truncate text-[clamp(10px,0.82vw,13px)] font-medium text-[color:var(--eg-ivory)]/75">
                  Hoàn thành đủ game
                </p>
                <p className="mt-1 text-[clamp(18px,1.8vw,30px)] font-bold leading-none tabular-nums text-[color:var(--eg-ivory)]">
                  {formatPoints(completedAllCount)}
                  <span className="ml-1 text-[clamp(11px,0.9vw,15px)] font-medium text-[color:var(--eg-ivory)]/60">
                    /{formatPoints(snapshot.totalPlayers)}
                  </span>
                </p>
              </div>
              <div className="rounded-2xl border border-[color:var(--eg-frame)] bg-black/26 px-3.5 py-2.5 lg:px-4 lg:py-3">
                <p className="truncate text-[clamp(10px,0.82vw,13px)] font-medium text-[color:var(--eg-ivory)]/75">
                  Điểm dẫn đầu
                </p>
                <p className="mt-1 text-[clamp(18px,1.8vw,30px)] font-bold leading-none tabular-nums text-[color:var(--eg-gold)]">
                  {formatPoints(leader?.score ?? 0)}
                </p>
              </div>
            </div>

            {/* Ranking table */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[color:var(--eg-frame)] bg-black/26">
              <div className="flex items-center justify-between border-b border-[color:var(--eg-frame)] bg-black/18 px-3.5 py-2 lg:px-[1.2vw]">
                <span className="text-[clamp(11px,0.9vw,15px)] font-semibold text-[color:var(--eg-ivory)]">
                  Bảng xếp hạng từ hạng 4
                </span>
                <span className="text-[clamp(10px,0.8vw,13px)] font-medium tabular-nums text-[color:var(--eg-ivory)]/65">
                  {rest.length > 0 ? `Hạng 4–${rest.length + 3}` : "Top 3 hiện tại"}
                </span>
              </div>
              <div
                className="grid grid-cols-[2.4em_minmax(0,1fr)_auto] items-center gap-2 border-b border-[color:var(--eg-frame)] px-3 py-2 text-[clamp(11px,0.85vw,14px)] font-medium text-[color:var(--eg-gold)] sm:grid-cols-[var(--board-cols)] lg:gap-[0.8vw] lg:px-[1.2vw]"
                style={{ ["--board-cols" as string]: boardCols }}
              >
                <span>#</span>
                <span>Nhân viên</span>
                <span className="hidden sm:block">Phòng ban</span>
                {stations.map((s, i) => (
                  <span key={s.id} className="hidden text-center sm:block">
                    G{/game\s*(\d+)/i.exec(s.title)?.[1] ?? i + 1}
                  </span>
                ))}
                <span className="text-right">{activeStation ? "Điểm" : "Tổng"}</span>
                <span className="hidden text-right sm:block">T.gian</span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto" data-testid="board-table">
                {rest.length === 0 ? (
                  <div className="flex h-full min-h-[140px] flex-col items-center justify-center px-6 py-8 text-center">
                    <p className="text-[clamp(13px,1vw,17px)] font-medium text-[color:var(--eg-ivory)]/75">
                      {ranked.length === 0 ? "Chưa có người ghi điểm — quét QR để bắt đầu" : "Các vị trí từ hạng 4 sẽ xuất hiện khi có thêm người chơi"}
                    </p>
                  </div>
                ) : (
                  <motion.ul layout={!reduce} className="divide-y divide-white/[0.06]">
                    <AnimatePresence initial={false}>
                      {rest.map(({ entry, score }, i) => (
                        <motion.li
                          key={entry.playerId}
                          layout={!reduce}
                          initial={reduce ? false : { opacity: 0, x: 12 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={reduce ? undefined : { opacity: 0 }}
                          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                          className={`grid grid-cols-[2.4em_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 text-[clamp(12px,0.98vw,18px)] sm:grid-cols-[var(--board-cols)] lg:gap-[0.8vw] lg:px-[1.2vw] lg:py-[1vh] ${
                            i % 2 ? "bg-white/[0.025]" : ""
                          }`}
                          style={{ ["--board-cols" as string]: boardCols }}
                        >
                          <span className="font-semibold tabular-nums text-[color:var(--eg-gold)]">{i + 4}</span>
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-[color:var(--eg-ivory)]">
                              {entry.fullName || entry.employeeCode}
                            </span>
                            <span className="block truncate text-[0.8em] text-[color:var(--eg-ivory)]/65">
                              {entry.employeeCode}
                              {entry.department ? <span className="sm:hidden"> · {entry.department}</span> : null}
                            </span>
                          </span>
                          <span className="hidden truncate text-[color:var(--eg-ivory)]/80 sm:block">
                            {entry.department || "—"}
                          </span>
                          {stations.map((s) => {
                            const st = stationScoreFor(entry, s);
                            const badge = stationBadge(st, s);
                            const isMult = badge.startsWith("x");
                            return (
                              <span key={s.id} className="hidden justify-center sm:flex">
                                <span
                                  className={`rounded-lg px-2 py-0.5 text-[0.82em] font-semibold tabular-nums ${
                                    badge === "—"
                                      ? "text-[color:var(--eg-ivory)]/40"
                                      : isMult
                                        ? "border border-amber-300/35 bg-amber-400/20 text-amber-100"
                                        : "bg-black/25 text-[color:var(--eg-ivory)]"
                                  }`}
                                >
                                  {badge}
                                </span>
                              </span>
                            );
                          })}
                          <span className="text-right text-[1.12em] font-bold tabular-nums text-[color:var(--eg-gold)]">
                            {formatPoints(score)}
                          </span>
                          <span className="hidden text-right tabular-nums text-[color:var(--eg-ivory)]/70 sm:block">
                            {formatElapsed(entry.totalElapsedMs)}
                          </span>
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </motion.ul>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-[color:var(--eg-frame)] bg-black/18 px-3.5 py-2 text-[clamp(10px,0.78vw,13px)] text-[color:var(--eg-ivory)]/65 lg:px-[1.2vw]">
                <span>Cập nhật tự động theo điểm và thời gian hoàn thành</span>
                <span className="font-mono text-[color:var(--eg-gold)]/90">{code}</span>
              </div>
            </div>
          </div>
        </section>
      </LayoutGroup>
    </main>
  );
}
