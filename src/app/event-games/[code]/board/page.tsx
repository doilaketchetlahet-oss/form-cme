"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { Bell, BellOff, Crown, Expand, Loader2, Minimize, Users, Wifi, WifiOff } from "lucide-react";
import {
  fetchEventGameLeaderboard,
  subscribeEventGames,
  type EventGameLeaderboardSnapshot,
} from "@/lib/event-games/realtime";
import type { LeaderboardEntry, LeaderboardStationScore, SafeEventGameStation } from "@/lib/event-games/types";
import {
  EventGameBackdrop,
  formatPoints,
  paletteVars,
  resolveEventGamePalette,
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

function JoinQr({ url }: { url: string }) {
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
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[color:var(--eg-frame)] bg-black/25 p-2 pr-4">
      <div className="h-[clamp(64px,7vw,104px)] w-[clamp(64px,7vw,104px)] shrink-0 overflow-hidden rounded-xl bg-white p-1">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="QR tham gia" className="h-full w-full" data-testid="board-join-qr" />
        ) : null}
      </div>
      <div className="leading-tight">
        <p className="text-[clamp(12px,1.1vw,18px)] font-black uppercase text-[color:var(--eg-gold)]">Quét để tham gia</p>
        <p className="mt-1 max-w-[16ch] break-all text-[clamp(10px,0.8vw,13px)] text-[color:var(--eg-ivory)]/80">
          {url.replace(/^https?:\/\//, "")}
        </p>
      </div>
    </div>
  );
}

function PodiumCard({
  entry,
  place,
  score,
  reduce,
}: {
  entry: LeaderboardEntry | undefined;
  place: 1 | 2 | 3;
  score: number;
  reduce: boolean;
}) {
  const styles = {
    1: { medal: "linear-gradient(160deg,#fef08a,#facc15 45%,#b45309)", height: "h-[46%]", ring: "#facc15", label: "#1" },
    2: { medal: "linear-gradient(160deg,#f8fafc,#cbd5e1 45%,#64748b)", height: "h-[34%]", ring: "#e2e8f0", label: "#2" },
    3: { medal: "linear-gradient(160deg,#fed7aa,#f59e0b 45%,#9a3412)", height: "h-[26%]", ring: "#fdba74", label: "#3" },
  }[place];

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
      <AnimatePresence mode="popLayout">
        {entry ? (
          <motion.div
            key={entry.playerId}
            layout={!reduce}
            initial={reduce ? false : { opacity: 0, y: 24, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? undefined : { opacity: 0, y: -16, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="mb-[1.2vh] flex w-full flex-col items-center px-[0.6vw] text-center"
            data-testid={`podium-${place}`}
          >
            {place === 1 ? (
              <Crown className="mb-1 text-[color:var(--eg-gold)] drop-shadow" style={{ width: "3.2vw", height: "3.2vw", minWidth: 28, minHeight: 28 }} />
            ) : null}
            <div
              className="flex items-center justify-center rounded-full font-black text-black/80 shadow-xl"
              style={{
                background: styles.medal,
                width: place === 1 ? "clamp(64px,7vw,128px)" : "clamp(52px,5.4vw,100px)",
                height: place === 1 ? "clamp(64px,7vw,128px)" : "clamp(52px,5.4vw,100px)",
                fontSize: place === 1 ? "clamp(22px,2.6vw,48px)" : "clamp(18px,2vw,36px)",
                boxShadow: `0 0 0 4px rgba(0,0,0,0.2), 0 0 32px ${styles.ring}66`,
              }}
            >
              {styles.label}
            </div>
            <p
              className="mt-[1vh] line-clamp-2 w-full break-words font-black leading-tight text-[color:var(--eg-ivory)]"
              style={{ fontSize: place === 1 ? "clamp(16px,1.75vw,32px)" : "clamp(14px,1.35vw,24px)" }}
              title={entry.fullName}
            >
              {entry.fullName || entry.employeeCode}
            </p>
            <p className="w-full truncate text-[clamp(11px,0.95vw,17px)] font-semibold text-[color:var(--eg-ivory)]/75">
              {entry.employeeCode}
              {entry.department ? ` · ${entry.department}` : ""}
            </p>
            <p
              className="mt-[0.6vh] font-black tabular-nums text-[color:var(--eg-gold)]"
              style={{ fontSize: place === 1 ? "clamp(22px,2.8vw,52px)" : "clamp(18px,2.1vw,38px)" }}
            >
              {formatPoints(score)}
            </p>
          </motion.div>
        ) : (
          <div className="mb-[1.2vh] text-[clamp(12px,1vw,18px)] font-semibold text-[color:var(--eg-ivory)]/50">Đang chờ…</div>
        )}
      </AnimatePresence>
      <div
        className={`${styles.height} w-[88%] rounded-t-2xl border-x border-t`}
        style={{
          borderColor: `${styles.ring}88`,
          background: `linear-gradient(180deg, ${styles.ring}55, rgba(0,0,0,0.25))`,
        }}
      >
        <p className="pt-[1vh] text-center text-[clamp(20px,3vw,56px)] font-black text-white/70">{place}</p>
      </div>
    </div>
  );
}

export default function EventGameBoardPage() {
  const params = useParams<{ code: string }>();
  const code = (params?.code ?? "").toString().toUpperCase();
  const reduce = !!useReducedMotion();

  const [snapshot, setSnapshot] = useState<EventGameLeaderboardSnapshot | null>(null);
  const [online, setOnline] = useState(true);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("total");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [joinUrl, setJoinUrl] = useState("");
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
      setJoinUrl(`${window.location.origin}/event-games/${encodeURIComponent(code)}`);
      void load();
    });
    let debounce: number | null = null;
    const sub = subscribeEventGames(code, () => {
      if (debounce) window.clearTimeout(debounce);
      debounce = window.setTimeout(() => void load(), 250);
    });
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

  return (
    <main
      data-lp-root
      data-testid="event-games-board"
      className="relative flex h-dvh min-h-[560px] w-full flex-col overflow-hidden px-[2vw] py-[2vh] text-[color:var(--eg-ink)]"
      style={{ ...paletteVars(palette), background: palette.background }}
    >
      <EventGameBackdrop palette={palette} minimal />
      <div
        className="pointer-events-none absolute inset-[0.8vh] rounded-[28px] border-2"
        style={{ borderColor: palette.frame }}
        aria-hidden
      />

      {/* Header */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-[1.2vw]">
        <div className="flex min-w-0 items-center gap-[1vw]">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="h-[clamp(44px,5vw,84px)] w-auto max-w-[14vw] rounded-xl bg-white/90 object-contain p-1.5" />
          ) : null}
          <div className="min-w-0">
            <p className="text-[clamp(11px,1vw,18px)] font-bold uppercase tracking-[0.2em] text-[color:var(--eg-gold)]">
              {campaign.theme?.eventLabel || campaign.theme?.brandName || "Bảng xếp hạng"}
            </p>
            <h1 className="truncate text-[clamp(22px,2.8vw,52px)] font-black leading-tight text-[color:var(--eg-ivory)] drop-shadow-[0_2px_0_rgba(0,0,0,0.35)]">
              {campaign.title}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-[0.8vw]">
          <span
            className="flex items-center gap-2 rounded-full border border-[color:var(--eg-frame)] bg-black/25 px-4 py-2 text-[clamp(12px,1.1vw,20px)] font-bold"
            data-testid="board-player-count"
          >
            <Users size={18} className="text-[color:var(--eg-gold)]" />
            <span className="tabular-nums text-[color:var(--eg-ivory)]">{formatPoints(snapshot.totalPlayers)}</span>
            <span className="text-[color:var(--eg-ivory)]/75">người chơi</span>
          </span>
          <span
            className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-[clamp(11px,0.9vw,16px)] font-bold ${
              online ? "bg-emerald-500/20 text-emerald-200" : "bg-red-500/25 text-red-100"
            }`}
          >
            {online ? <Wifi size={15} /> : <WifiOff size={15} />}
            {online ? "Trực tiếp" : "Mất kết nối"}
          </span>
          <button
            type="button"
            onClick={toggleSound}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[color:var(--eg-frame)] bg-black/25 text-[color:var(--eg-ivory)]"
            title={soundOn ? "Tắt chuông" : "Bật chuông khi Top 3 thay đổi"}
            aria-pressed={soundOn}
            data-testid="board-sound-toggle"
          >
            {soundOn ? <Bell size={18} /> : <BellOff size={18} />}
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[color:var(--eg-frame)] bg-black/25 text-[color:var(--eg-ivory)]"
            title={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
            data-testid="board-fullscreen"
          >
            {isFullscreen ? <Minimize size={18} /> : <Expand size={18} />}
          </button>
          {joinUrl ? <JoinQr url={joinUrl} /> : null}
        </div>
      </header>

      {/* Filters */}
      <nav className="relative z-10 mt-[1.6vh] flex flex-wrap gap-2" aria-label="Lọc bảng xếp hạng">
        {[{ id: "total", label: "Tổng điểm" }, ...stations.map((s, i) => ({ id: s.id, label: shortGameLabel(s, i) }))].map(
          (pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                aria-pressed={active}
                className={`rounded-full px-[1.4vw] py-[0.8vh] text-[clamp(12px,1.05vw,20px)] font-extrabold transition-colors ${
                  active
                    ? "text-[color:var(--eg-on-gold)] shadow-lg"
                    : "border border-[color:var(--eg-frame)] bg-black/20 text-[color:var(--eg-ivory)] hover:bg-black/30"
                }`}
                style={
                  active
                    ? { background: "linear-gradient(180deg,#fde68a,var(--eg-gold) 50%,var(--eg-gold-deep))" }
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
        <section className="relative z-10 mt-[1.6vh] grid min-h-0 flex-1 grid-cols-1 gap-[1.6vw] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* Podium */}
          <div className="flex min-h-[260px] items-end gap-[0.8vw] rounded-[24px] border border-[color:var(--eg-frame)] bg-black/15 px-[1vw] pt-[2vh]">
            <PodiumCard entry={top[1]?.entry} score={top[1]?.score ?? 0} place={2} reduce={reduce} />
            <PodiumCard entry={top[0]?.entry} score={top[0]?.score ?? 0} place={1} reduce={reduce} />
            <PodiumCard entry={top[2]?.entry} score={top[2]?.score ?? 0} place={3} reduce={reduce} />
          </div>

          {/* Ranking table */}
          <div className="flex min-h-0 flex-col overflow-hidden rounded-[24px] border border-[color:var(--eg-frame)] bg-black/20">
            <div
              className="grid items-center gap-[0.8vw] border-b border-[color:var(--eg-frame)] px-[1.2vw] py-[1vh] text-[clamp(10px,0.85vw,15px)] font-bold uppercase tracking-wide text-[color:var(--eg-gold)]"
              style={{ gridTemplateColumns: `3.2em minmax(0,2.2fr) minmax(0,1.3fr) repeat(${stations.length}, minmax(3.6em,0.7fr)) minmax(4.8em,0.9fr) minmax(4em,0.7fr)` }}
            >
              <span>#</span>
              <span>Nhân viên</span>
              <span>Phòng ban</span>
              {stations.map((s, i) => (
                <span key={s.id} className="text-center">
                  G{/game\s*(\d+)/i.exec(s.title)?.[1] ?? i + 1}
                </span>
              ))}
              <span className="text-right">{activeStation ? "Điểm" : "Tổng"}</span>
              <span className="text-right">T.gian</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto" data-testid="board-table">
              {rest.length === 0 ? (
                <p className="p-6 text-center text-[clamp(13px,1vw,18px)] text-[color:var(--eg-ivory)]/60">
                  {ranked.length === 0 ? "Chưa có ai ghi điểm — quét QR để bắt đầu!" : "Đang chờ thêm người chơi…"}
                </p>
              ) : (
                <motion.ul layout={!reduce}>
                  <AnimatePresence initial={false}>
                    {rest.map(({ entry, score }, i) => (
                      <motion.li
                        key={entry.playerId}
                        layout={!reduce}
                        initial={reduce ? false : { opacity: 0, x: 16 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={reduce ? undefined : { opacity: 0 }}
                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                        className={`grid items-center gap-[0.8vw] px-[1.2vw] py-[0.9vh] text-[clamp(12px,1vw,19px)] ${
                          i % 2 ? "bg-white/[0.04]" : ""
                        }`}
                        style={{ gridTemplateColumns: `3.2em minmax(0,2.2fr) minmax(0,1.3fr) repeat(${stations.length}, minmax(3.6em,0.7fr)) minmax(4.8em,0.9fr) minmax(4em,0.7fr)` }}
                      >
                        <span className="font-black tabular-nums text-[color:var(--eg-gold)]">{i + 4}</span>
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-[color:var(--eg-ivory)]">
                            {entry.fullName || entry.employeeCode}
                          </span>
                          <span className="block truncate text-[0.8em] text-[color:var(--eg-ivory)]/65">{entry.employeeCode}</span>
                        </span>
                        <span className="truncate text-[color:var(--eg-ivory)]/80">{entry.department || "—"}</span>
                        {stations.map((s) => {
                          const st = stationScoreFor(entry, s);
                          const badge = stationBadge(st, s);
                          const isMult = badge.startsWith("x");
                          return (
                            <span key={s.id} className="flex justify-center">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[0.85em] font-bold tabular-nums ${
                                  badge === "—"
                                    ? "text-[color:var(--eg-ivory)]/40"
                                    : isMult
                                      ? "bg-fuchsia-500/30 text-fuchsia-100"
                                      : "bg-black/25 text-[color:var(--eg-ivory)]"
                                }`}
                              >
                                {badge}
                              </span>
                            </span>
                          );
                        })}
                        <span className="text-right text-[1.15em] font-black tabular-nums text-[color:var(--eg-gold)]">
                          {formatPoints(score)}
                        </span>
                        <span className="text-right tabular-nums text-[color:var(--eg-ivory)]/70">
                          {formatElapsed(entry.totalElapsedMs)}
                        </span>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </motion.ul>
              )}
            </div>
          </div>
        </section>
      </LayoutGroup>
    </main>
  );
}
