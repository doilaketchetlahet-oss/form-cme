"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, ChevronRight, Eye, Gift, HelpCircle, Loader2, Lock, PlayCircle, Trophy } from "lucide-react";
import { subscribeEventGames } from "@/lib/event-games/realtime";
import { buildEventGameInternalHref } from "@/lib/event-games/urls";
import type { EventGameAttempt, EventGamePlayer, SafeEventGameStation } from "@/lib/event-games/types";
import {
  CenteredState,
  EventGameApiError,
  EventGameThemeShell,
  GoldButton,
  calmCopy,
  clearSavedEmployeeIdentity,
  eventGameApiPath,
  eventGameFetch,
  formatEventLabel,
  formatPoints,
  readEventGameToken,
  storeEventGameToken,
  storeSavedEmployeeIdentity,
  useIsShortEventGamesHost,
  type PublicCampaign,
} from "@/components/event-games/EventGameThemeShell";
import { EmployeeLoginCard } from "@/components/event-games/EmployeeLoginCard";

type HubResponse = {
  campaign?: PublicCampaign;
  stations?: SafeEventGameStation[];
  player?: EventGamePlayer | null;
  attempts?: EventGameAttempt[];
};

const GAME_ICON = {
  quiz: HelpCircle,
  lucky_envelope: Gift,
  memory_quiz: Eye,
} as const;

function attemptSummary(station: SafeEventGameStation, attempt: EventGameAttempt | undefined): {
  label: string;
  tone: "todo" | "doing" | "done";
} {
  if (!attempt) return { label: "Chưa chơi", tone: "todo" };
  if (attempt.status !== "completed") return { label: "Đang chơi dở — tiếp tục", tone: "doing" };
  if (station.game_type === "lucky_envelope") {
    const r = attempt.reward_result;
    if (r?.type === "multiplier") return { label: `Đã nhận x${Number(Number(r.value).toFixed(2))} hệ số`, tone: "done" };
    return { label: `Đã nhận +${formatPoints(r?.value ?? attempt.raw_points)} điểm`, tone: "done" };
  }
  return {
    label: `Hoàn thành · ${attempt.correct_count}/${attempt.total_questions} câu · +${formatPoints(attempt.raw_points)}`,
    tone: "done",
  };
}

export default function EventGameHubPage() {
  const params = useParams<{ code: string }>();
  const code = useMemo(() => {
    const raw = (params?.code ?? "").toString();
    try {
      return decodeURIComponent(raw).trim().toUpperCase();
    } catch {
      return raw.trim().toUpperCase();
    }
  }, [params?.code]);
  const reduce = useReducedMotion();
  const shortHost = useIsShortEventGamesHost();

  const [data, setData] = useState<HubResponse | null>(null);
  const [player, setPlayer] = useState<EventGamePlayer | null>(null);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const inFlightRef = useRef(false);

  const load = useCallback(async (silent = false) => {
    if (!code) return;
    if (silent && inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const res = await eventGameFetch<HubResponse>(code, eventGameApiPath(code));
      setData(res);
      setPlayer(res.player ?? null);
      if (res.player) {
        storeSavedEmployeeIdentity(code, {
          employeeCode: res.player.employee_code,
          fullName: res.player.full_name,
          department: res.player.department,
        });
      }
      setLoadError(null);
    } catch (err) {
      if (err instanceof EventGameApiError && err.status === 401 && readEventGameToken(code)) {
        // Stale token: drop it and retry anonymously.
        storeEventGameToken(code, null);
        try {
          const res = await eventGameFetch<HubResponse>(code, eventGameApiPath(code));
          setData(res);
          setPlayer(res.player ?? null);
          setLoadError(null);
          return;
        } catch (retryErr) {
          err = retryErr;
        }
      }
      if (!silent) {
        setLoadError({
          status: err instanceof EventGameApiError ? err.status : 0,
          message: err instanceof Error ? err.message : "Không thể tải dữ liệu.",
        });
      }
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  const campaignStatus = data?.campaign?.status ?? null;
  const hasLockedStation = useMemo(
    () => (data?.stations ?? []).some((s) => s.status !== "open"),
    [data?.stations],
  );

  // Live updates: Realtime broadcast + visibility-aware fallback poll so status flips
  // (Nháp → Đang mở, Tạm dừng → Đang mở, mở từng game) apply immediately without refresh.
  useEffect(() => {
    if (!code) return;
    let disposed = false;
    let debounce: number | null = null;
    const triggerSync = () => {
      if (disposed || document.visibilityState !== "visible") return;
      void load(true);
    };
    const sub = subscribeEventGames(code, (ev) => {
      if (ev.type !== "campaign_state" && ev.type !== "station_state" && ev.type !== "leaderboard_updated") return;
      if (debounce) window.clearTimeout(debounce);
      debounce = window.setTimeout(() => {
        if (!disposed) void load(true);
      }, 200);
    });
    const waitingForOpen = campaignStatus === "draft" || campaignStatus === "paused" || hasLockedStation;
    const pollMs = waitingForOpen ? 2500 : 10000;
    const poll = window.setInterval(triggerSync, pollMs);
    document.addEventListener("visibilitychange", triggerSync);
    window.addEventListener("focus", triggerSync);
    window.addEventListener("online", triggerSync);
    return () => {
      disposed = true;
      sub.close();
      if (debounce) window.clearTimeout(debounce);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", triggerSync);
      window.removeEventListener("focus", triggerSync);
      window.removeEventListener("online", triggerSync);
    };
  }, [code, campaignStatus, hasLockedStation, load]);

  async function switchPlayer() {
    storeEventGameToken(code, null);
    clearSavedEmployeeIdentity(code, { clearGlobal: true });
    try {
      await fetch(eventGameApiPath(code, "/join"), { method: "DELETE", credentials: "include" });
    } catch {
      /* ignore */
    }
    setPlayer(null);
    void load();
  }

  const stations = useMemo(
    () => [...(data?.stations ?? [])].sort((a, b) => a.sort_order - b.sort_order),
    [data?.stations],
  );
  const attemptsByStation = useMemo(() => {
    const map = new Map<string, EventGameAttempt>();
    for (const a of data?.attempts ?? []) map.set(a.station_id, a);
    return map;
  }, [data?.attempts]);

  const campaign = data?.campaign;
  const theme = campaign?.theme ?? null;
  const shellPlayer = player
    ? { employeeCode: player.employee_code, fullName: player.full_name, totalScore: player.total_score }
    : null;

  if (loading && !data) {
    return (
      <EventGameThemeShell slug={code} theme={null} campaignTitle="Đang tải…">
        <div className="mt-24 flex justify-center">
          <Loader2 className="animate-spin text-[color:var(--eg-gold)]" size={32} />
        </div>
      </EventGameThemeShell>
    );
  }

  if (!campaign) {
    return (
      <EventGameThemeShell slug={code} theme={null} campaignTitle="Mini-game sự kiện" showHubLink={false}>
        <CenteredState
          title={loadError?.status === 404 ? "Không tìm thấy sự kiện" : "Chưa tải được sự kiện"}
          detail={
            loadError?.status === 404
              ? `Mã sự kiện ${code} không tồn tại. Vui lòng quét lại mã QR của BTC.`
              : loadError?.message || "Kiểm tra kết nối mạng rồi thử lại."
          }
        >
          <GoldButton onClick={() => void load()}>Thử lại</GoldButton>
        </CenteredState>
      </EventGameThemeShell>
    );
  }

  const campaignOpen = campaign.status === "open";
  const nextStation = stations.find((s) => s.status === "open" && attemptsByStation.get(s.id)?.status !== "completed");

  return (
    <EventGameThemeShell
      slug={code}
      theme={theme}
      campaignTitle={campaign.title}
      player={shellPlayer}
      onSwitchPlayer={player ? () => void switchPlayer() : undefined}
      showHubLink={false}
    >
      {!player ? (
        <>
          <EmployeeLoginCard
            slug={code}
            identityMode={campaign.identity_mode}
            identityLabel={campaign.identity_label}
            identityPlaceholder={campaign.identity_placeholder}
            requireDepartment={campaign.require_department}
            badge={theme?.tagline || "Mini-game sự kiện"}
            title={campaign.title}
            subtitle={calmCopy(campaign.subtitle || campaign.description, "Nhập mã nhân viên một lần — chơi trọn bộ 3 game và đua top Bảng xếp hạng")}
            disabledReason={
              campaignOpen
                ? null
                : campaign.status === "draft"
                  ? "Sự kiện chưa mở. Vui lòng chờ hiệu lệnh của MC/BTC."
                  : campaign.status === "paused"
                    ? "Sự kiện đang tạm dừng. Vui lòng chờ BTC mở lại."
                    : "Sự kiện đã kết thúc. Cảm ơn bạn đã tham gia."
            }
            waitingLive={campaign.status === "draft" || campaign.status === "paused"}
            onJoined={({ player: p, stations: joinedStations, attempts: joinedAttempts }) => {
              setPlayer(p);
              setData((prev) => ({
                ...prev,
                player: p,
                stations: joinedStations ?? prev?.stations,
                attempts: joinedAttempts ?? prev?.attempts,
              }));
              void load(true);
            }}
          />
          {stations.length > 0 ? (
            <div className="mt-6">
              <p className="mb-2 text-xs font-medium tracking-[0.02em] text-[color:var(--eg-gold)]">Các game trong sự kiện</p>
              <ul className="space-y-2">
                {stations.map((s) => {
                  const Icon = GAME_ICON[s.game_type] ?? HelpCircle;
                  return (
                    <li
                      key={s.id}
                      className="flex items-center gap-3 rounded-xl border border-[color:var(--eg-frame)] bg-black/20 px-3.5 py-2.5 text-sm text-[color:var(--eg-ivory)]"
                    >
                      <Icon size={17} strokeWidth={1.75} className="shrink-0 text-[color:var(--eg-gold)]" />
                      <span className="font-medium">{s.title}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </>
      ) : (
        <div className="mt-5 flex flex-col gap-4" data-testid="hub-stations">
          <div className="text-center">
            <p className="text-xs font-medium tracking-[0.02em] text-[color:var(--eg-gold)]">
              {formatEventLabel(theme?.tagline, "Chúc mừng năm mới")}
            </p>
            <h1 className="mt-1.5 text-2xl font-semibold leading-tight text-[color:var(--eg-ivory)]" style={{ textWrap: "balance" }}>
              {player.full_name || player.employee_code}
            </h1>
            <p className="mt-1 text-sm tabular-nums text-[color:var(--eg-ivory)]/80">
              Đã hoàn thành {stations.filter((s) => attemptsByStation.get(s.id)?.status === "completed").length}/{stations.length} game
            </p>
          </div>

          {!campaignOpen ? (
            <p className="rounded-xl border border-[color:var(--eg-frame)] bg-black/25 px-4 py-3 text-center text-sm font-medium text-[color:var(--eg-ivory)]">
              {campaign.status === "closed"
                ? "Sự kiện đã kết thúc — xem kết quả trên Bảng xếp hạng"
                : "Sự kiện đang tạm dừng, vui lòng chờ BTC mở lại"}
            </p>
          ) : null}

          <ul className="flex flex-col gap-3">
            {stations.map((s, i) => {
              const Icon = GAME_ICON[s.game_type] ?? HelpCircle;
              const attempt = attemptsByStation.get(s.id);
              const summary = attemptSummary(s, attempt);
              const locked = s.status !== "open" && summary.tone !== "done";
              const content = (
                <motion.div
                  initial={reduce ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: reduce ? 0 : i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                  className={`flex items-center gap-3.5 rounded-2xl border p-3.5 transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    summary.tone === "done"
                      ? "border-[color:var(--eg-frame)] bg-black/25 text-[color:var(--eg-ivory)] hover:bg-black/32"
                      : "border-amber-200/40 bg-[color:var(--eg-surface)] text-[color:var(--eg-surface-text)] shadow-[0_2px_8px_rgba(0,0,0,0.14)] hover:bg-[#fef7e6]"
                  } ${locked ? "opacity-60" : ""}`}
                >
                  <span
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                      summary.tone === "done"
                        ? "border border-[color:var(--eg-frame)] bg-black/25 text-[color:var(--eg-gold)]"
                        : "bg-[color:var(--eg-gold)] text-[color:var(--eg-on-gold)]"
                    }`}
                  >
                    <Icon size={20} strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-[15px] font-semibold leading-snug ${
                        summary.tone === "done" ? "text-[color:var(--eg-ivory)]" : "text-[#271210]"
                      }`}
                    >
                      {s.title}
                    </span>
                    <span
                      className={`mt-0.5 flex items-center gap-1.5 text-xs font-medium tabular-nums ${
                        summary.tone === "done"
                          ? "text-[color:var(--eg-gold)]"
                          : summary.tone === "doing"
                            ? "text-amber-700"
                            : "text-[#5c3a21]/80"
                      }`}
                    >
                      {summary.tone === "done" ? <CheckCircle2 size={13} strokeWidth={1.75} /> : null}
                      {locked ? "Đang tạm đóng" : summary.label}
                    </span>
                  </span>
                  {locked ? (
                    <Lock size={17} strokeWidth={1.75} className="shrink-0 opacity-60" />
                  ) : summary.tone === "done" ? (
                    <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-[color:var(--eg-ivory)]/70" />
                  ) : (
                    <PlayCircle size={22} strokeWidth={1.75} className="shrink-0 text-[color:var(--eg-primary)]" />
                  )}
                </motion.div>
              );
              return (
                <li key={s.id}>
                  {locked ? (
                    content
                  ) : (
                    <Link
                      href={buildEventGameInternalHref(code, `/${encodeURIComponent(s.slug)}`, shortHost)}
                      data-testid={`hub-station-${s.slug}`}
                      className="block touch-manipulation rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--eg-gold)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#4a080b]"
                    >
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>

          {nextStation ? (
            <Link href={buildEventGameInternalHref(code, `/${encodeURIComponent(nextStation.slug)}`, shortHost)} className="block">
              <GoldButton testId="hub-play-next">
                <PlayCircle size={18} strokeWidth={1.75} /> {attemptsByStation.get(nextStation.id) ? "Chơi tiếp" : "Chơi ngay"}: {formatEventLabel(nextStation.title.split(" - ")[0], nextStation.title)}
              </GoldButton>
            </Link>
          ) : null}
          <Link href={buildEventGameInternalHref(code, "/board", shortHost)} className="block">
            <GoldButton variant={nextStation ? "ghost" : "gold"} testId="hub-leaderboard">
              <Trophy size={18} strokeWidth={1.75} /> Xem Bảng xếp hạng
            </GoldButton>
          </Link>
        </div>
      )}
    </EventGameThemeShell>
  );
}
