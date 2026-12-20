"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { subscribeEventGames } from "@/lib/event-games/realtime";
import { buildEventGameInternalHref } from "@/lib/event-games/urls";
import type { EventGameAttempt, EventGamePlayer, SafeEventGameStation } from "@/lib/event-games/types";
import {
  CenteredState,
  EventGameApiError,
  EventGameThemeShell,
  GoldButton,
  clearSavedEmployeeIdentity,
  eventGameApiPath,
  eventGameFetch,
  formatEventLabel,
  readEventGameToken,
  serverOffsetFrom,
  stationApiPath,
  storeEventGameToken,
  storeSavedEmployeeIdentity,
  useIsShortEventGamesHost,
  type PublicCampaign,
  type PublicStation,
  type StationApiResponse,
} from "@/components/event-games/EventGameThemeShell";
import { EmployeeLoginCard } from "@/components/event-games/EmployeeLoginCard";
import { QuizGamePlayer } from "@/components/event-games/QuizGamePlayer";
import { LuckyEnvelopePlayer } from "@/components/event-games/LuckyEnvelopePlayer";
import { MemoryQuizPlayer } from "@/components/event-games/MemoryQuizPlayer";

type HubResponse = {
  campaign?: PublicCampaign;
  stations?: SafeEventGameStation[];
  attempts?: EventGameAttempt[];
};

function stationRules(station: SafeEventGameStation & { question_count?: number }): string[] {
  const cfg = station.config;
  const count = station.question_count ?? 0;
  if (cfg.rules && cfg.rules.length > 0) return cfg.rules.slice(0, 4);
  if (station.game_type === "lucky_envelope") {
    return [
      "Mỗi người chỉ có 1 lượt mở lì xì duy nhất",
      "Lắc điện thoại hoặc chạm vào bao lì xì trong thời gian đếm ngược",
      "Phần thưởng là điểm cộng hoặc hệ số nhân điểm",
    ];
  }
  if (station.game_type === "memory_quiz") {
    const c = station.config;
    return [
      `Quan sát tranh trong ${c.observeDurationSec} giây`,
      `Trả lời ${count || c.questions.length} câu hỏi theo trí nhớ, ${c.timePerQuestionSec} giây/câu`,
    ];
  }
  const c = station.config;
  return [
    `${count || c.questions.length} câu hỏi, ${c.timePerQuestionSec} giây mỗi câu`,
    "Không quay lại câu trước — trả lời nhanh và chính xác",
  ];
}

export default function EventGameStationPage() {
  const params = useParams<{ code: string; slug: string }>();
  const code = useMemo(() => {
    const raw = (params?.code ?? "").toString();
    try {
      return decodeURIComponent(raw).trim().toUpperCase();
    } catch {
      return raw.trim().toUpperCase();
    }
  }, [params?.code]);
  const slug = useMemo(() => {
    const raw = (params?.slug ?? "").toString();
    try {
      return decodeURIComponent(raw).trim().toLowerCase();
    } catch {
      return raw.trim().toLowerCase();
    }
  }, [params?.slug]);

  const [campaign, setCampaign] = useState<PublicCampaign | null>(null);
  const [station, setStation] = useState<PublicStation | null>(null);
  const [player, setPlayer] = useState<EventGamePlayer | null>(null);
  const [attempt, setAttempt] = useState<EventGameAttempt | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  const [allStations, setAllStations] = useState<SafeEventGameStation[]>([]);
  const [hubAttempts, setHubAttempts] = useState<EventGameAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [sessionKey, setSessionKey] = useState(0);
  const shortHost = useIsShortEventGamesHost();
  const inFlightRef = useRef(false);

  const loadStation = useCallback(async (opts?: { silent?: boolean; resetRunner?: boolean }) => {
    if (!code || !slug) return;
    const silent = opts?.silent === true;
    const resetRunner = opts?.resetRunner !== false && !silent;
    if (silent && inFlightRef.current) return;
    inFlightRef.current = true;
    const fetchOnce = () => eventGameFetch<StationApiResponse>(code, stationApiPath(code, slug));
    let res: StationApiResponse | null = null;
    try {
      res = await fetchOnce();
    } catch (err) {
      if (err instanceof EventGameApiError && err.status === 401) {
        if (readEventGameToken(code)) storeEventGameToken(code, null);
        try {
          res = await fetchOnce();
        } catch (retryErr) {
          if (retryErr instanceof EventGameApiError && retryErr.status === 401 && retryErr.data) {
            res = retryErr.data as StationApiResponse;
          } else {
            err = retryErr;
          }
        }
      }
      if (!res) {
        if (!silent) {
          setLoadError({
            status: err instanceof EventGameApiError ? err.status : 0,
            message: err instanceof Error ? err.message : "Không thể tải game.",
          });
          setLoading(false);
        }
        inFlightRef.current = false;
        return;
      }
    } finally {
      inFlightRef.current = false;
    }
    const off = serverOffsetFrom(res);
    if (off !== null) setOffsetMs(off);
    if (res.campaign) setCampaign(res.campaign);
    if (res.station) setStation(res.station);
    setPlayer(res.player ?? null);
    if (res.player) {
      storeSavedEmployeeIdentity(code, {
        employeeCode: res.player.employee_code,
        fullName: res.player.full_name,
        department: res.player.department,
      });
    }
    setAttempt(res.attempt ?? null);
    setLoadError(null);
    setLoading(false);
    if (resetRunner) setSessionKey((k) => k + 1);
  }, [code, slug]);

  const loadHub = useCallback(async () => {
    if (!code) return;
    try {
      const res = await eventGameFetch<HubResponse>(code, eventGameApiPath(code));
      setAllStations(res.stations ?? []);
      setHubAttempts(res.attempts ?? []);
      if (res.campaign) setCampaign((prev) => res.campaign ?? prev);
    } catch {
      /* optional: only used for "next game" button */
    }
  }, [code]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadStation();
      void loadHub();
    });
  }, [loadStation, loadHub]);

  const campaignStatus = campaign?.status ?? null;
  const stationStatus = station?.status ?? null;
  const isWaitingForOpen =
    campaignStatus === "draft" ||
    campaignStatus === "paused" ||
    (stationStatus !== null && stationStatus !== "open");

  // Live updates: Realtime broadcast + fallback poll while waiting for campaign/game to open.
  // Uses silent sync (no sessionKey bump) so an active quiz or 60s observe is never interrupted.
  useEffect(() => {
    if (!code) return;
    let disposed = false;
    let debounce: number | null = null;
    const syncNow = () => {
      if (disposed || document.visibilityState !== "visible") return;
      void loadStation({ silent: true, resetRunner: false });
      void loadHub();
    };
    const sub = subscribeEventGames(code, (ev) => {
      if (ev.type !== "campaign_state" && ev.type !== "station_state") return;
      if (debounce) window.clearTimeout(debounce);
      debounce = window.setTimeout(() => {
        if (!disposed) {
          void loadStation({ silent: true, resetRunner: false });
          void loadHub();
        }
      }, 200);
    });
    const poll = isWaitingForOpen ? window.setInterval(syncNow, 2500) : null;
    document.addEventListener("visibilitychange", syncNow);
    window.addEventListener("focus", syncNow);
    window.addEventListener("online", syncNow);
    return () => {
      disposed = true;
      sub.close();
      if (debounce) window.clearTimeout(debounce);
      if (poll) window.clearInterval(poll);
      document.removeEventListener("visibilitychange", syncNow);
      window.removeEventListener("focus", syncNow);
      window.removeEventListener("online", syncNow);
    };
  }, [code, isWaitingForOpen, loadStation, loadHub]);

  async function switchPlayer() {
    storeEventGameToken(code, null);
    clearSavedEmployeeIdentity(code, { clearGlobal: true });
    try {
      await fetch(eventGameApiPath(code, "/join"), { method: "DELETE", credentials: "include" });
    } catch {
      /* ignore */
    }
    setPlayer(null);
    setAttempt(null);
    void loadStation();
  }

  const next = useMemo(() => {
    if (!station) return null;
    const done = new Set(hubAttempts.filter((a) => a.status === "completed").map((a) => a.station_id));
    done.add(station.id);
    const sorted = [...allStations].sort((a, b) => a.sort_order - b.sort_order);
    const candidate =
      sorted.find((s) => s.sort_order > station.sort_order && s.status === "open" && !done.has(s.id)) ??
      sorted.find((s) => s.status === "open" && !done.has(s.id));
    if (!candidate) return null;
    return {
      href: buildEventGameInternalHref(code, `/${encodeURIComponent(candidate.slug)}`, shortHost),
      label: `Chơi tiếp ${formatEventLabel(candidate.title.split(" - ")[0], candidate.title)}`,
    };
  }, [allStations, hubAttempts, station, code, shortHost]);

  const shellPlayer = player
    ? { employeeCode: player.employee_code, fullName: player.full_name, totalScore: player.total_score }
    : null;

  if (loading) {
    return (
      <EventGameThemeShell slug={code} theme={null} campaignTitle="Đang tải…">
        <div className="mt-24 flex justify-center">
          <Loader2 className="animate-spin text-[color:var(--eg-gold)]" size={32} />
        </div>
      </EventGameThemeShell>
    );
  }

  if (!station || !campaign) {
    return (
      <EventGameThemeShell slug={code} theme={campaign?.theme ?? null} campaignTitle={campaign?.title ?? "Mini-game sự kiện"}>
        <CenteredState
          title={loadError?.status === 404 ? "Không tìm thấy game" : "Chưa tải được game"}
          detail={
            loadError?.status === 404
              ? "Mã QR có thể đã cũ hoặc game đã bị gỡ. Hãy về danh sách game của sự kiện."
              : loadError?.message || "Kiểm tra kết nối mạng rồi thử lại."
          }
        >
          <GoldButton onClick={() => void loadStation()}>Thử lại</GoldButton>
        </CenteredState>
      </EventGameThemeShell>
    );
  }

  const onPlayer = (p: EventGamePlayer) => setPlayer(p);
  const campaignOpen = campaign.status === "open";
  const stationOpen = station.status === "open";
  const hasSavedResult = attempt?.status === "completed" || (station.game_type === "lucky_envelope" && !!attempt?.reward_result);
  const hasActiveRun = attempt?.status === "in_progress" || attempt?.status === "observing";

  let body: React.ReactNode;
  if (!player) {
    body = (
      <EmployeeLoginCard
        slug={code}
        identityMode={campaign.identity_mode}
        identityLabel={campaign.identity_label}
        identityPlaceholder={campaign.identity_placeholder}
        requireDepartment={campaign.require_department}
        badge={formatEventLabel(station.title.split(" - ")[0], "Game")}
        title={formatEventLabel(station.title.split(" - ").slice(1).join(" - ") || station.title, station.title)}
        subtitle={station.subtitle}
        rules={stationRules(station)}
        disabledReason={
          campaignOpen
            ? null
            : campaign.status === "closed"
              ? "Sự kiện đã kết thúc. Cảm ơn bạn đã tham gia."
              : "Sự kiện chưa mở hoặc đang tạm dừng. Vui lòng chờ BTC."
        }
        waitingLive={campaign.status === "draft" || campaign.status === "paused"}
        onJoined={({ player: p }) => {
          setPlayer(p);
          void loadStation({ silent: false, resetRunner: true });
          void loadHub();
        }}
      />
    );
  } else if (!campaignOpen && !hasSavedResult && !(campaign.status === "paused" && hasActiveRun)) {
    body = (
      <CenteredState
        title={campaign.status === "closed" ? "Sự kiện đã kết thúc" : "Sự kiện đang tạm dừng"}
        detail={
          campaign.status === "closed"
            ? "Cảm ơn bạn đã tham gia. Xem kết quả trên Bảng xếp hạng."
            : "Màn hình sẽ tự động mở lại ngay khi BTC kích hoạt."
        }
      >
        <GoldButton onClick={() => void loadStation()}>Kiểm tra lại</GoldButton>
      </CenteredState>
    );
  } else if (!stationOpen && !hasSavedResult && !(station.status === "paused" && hasActiveRun)) {
    body = (
      <CenteredState
        title={station.status === "closed" ? "Game này đã đóng" : "Game này chưa mở"}
        detail={
          station.status === "closed"
            ? "Bạn có thể chọn game khác hoặc xem Bảng xếp hạng."
            : "Vui lòng chờ hiệu lệnh của MC — màn hình sẽ tự động mở ngay khi BTC bật game này."
        }
      >
        <GoldButton onClick={() => void loadStation()}>Kiểm tra lại</GoldButton>
      </CenteredState>
    );
  } else if (station.game_type === "quiz") {
    body = (
      <QuizGamePlayer
        key={`quiz-${sessionKey}`}
        code={code}
        station={station}
        initialAttempt={attempt}
        player={player}
        initialOffsetMs={offsetMs}
        onPlayer={onPlayer}
        nextHref={next?.href}
        nextLabel={next?.label}
      />
    );
  } else if (station.game_type === "lucky_envelope") {
    body = (
      <LuckyEnvelopePlayer
        key={`lixi-${sessionKey}`}
        code={code}
        station={station}
        initialAttempt={attempt}
        player={player}
        onPlayer={onPlayer}
        nextHref={next?.href}
        nextLabel={next?.label}
      />
    );
  } else {
    body = (
      <MemoryQuizPlayer
        key={`memory-${sessionKey}`}
        code={code}
        station={station}
        initialAttempt={attempt}
        player={player}
        initialOffsetMs={offsetMs}
        onPlayer={onPlayer}
        nextHref={next?.href}
        nextLabel={next?.label}
      />
    );
  }

  return (
    <EventGameThemeShell
      slug={code}
      theme={campaign.theme}
      campaignTitle={campaign.title}
      player={shellPlayer}
      onSwitchPlayer={player ? () => void switchPlayer() : undefined}
    >
      {body}
    </EventGameThemeShell>
  );
}
