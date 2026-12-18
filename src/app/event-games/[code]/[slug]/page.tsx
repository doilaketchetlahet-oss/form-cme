"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { EventGameAttempt, EventGamePlayer, SafeEventGameStation } from "@/lib/event-games/types";
import {
  CenteredState,
  EventGameApiError,
  EventGameThemeShell,
  GoldButton,
  eventGameApiPath,
  eventGameFetch,
  formatEventLabel,
  readEventGameToken,
  serverOffsetFrom,
  stationApiPath,
  storeEventGameToken,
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
  const code = (params?.code ?? "").toString().toUpperCase();
  const slug = decodeURIComponent((params?.slug ?? "").toString()).toLowerCase();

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

  const loadStation = useCallback(async () => {
    if (!code || !slug) return;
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
        setLoadError({
          status: err instanceof EventGameApiError ? err.status : 0,
          message: err instanceof Error ? err.message : "Không thể tải game.",
        });
        setLoading(false);
        return;
      }
    }
    const off = serverOffsetFrom(res);
    if (off !== null) setOffsetMs(off);
    if (res.campaign) setCampaign(res.campaign);
    if (res.station) setStation(res.station);
    setPlayer(res.player ?? null);
    setAttempt(res.attempt ?? null);
    setLoadError(null);
    setLoading(false);
    setSessionKey((k) => k + 1);
  }, [code, slug]);

  const loadHub = useCallback(async () => {
    if (!code) return;
    try {
      const res = await eventGameFetch<HubResponse>(code, eventGameApiPath(code));
      setAllStations(res.stations ?? []);
      setHubAttempts(res.attempts ?? []);
      if (res.campaign) setCampaign((prev) => prev ?? res.campaign ?? null);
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

  async function switchPlayer() {
    storeEventGameToken(code, null);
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
      href: `/event-games/${encodeURIComponent(code)}/${encodeURIComponent(candidate.slug)}`,
      label: `Chơi tiếp ${formatEventLabel(candidate.title.split(" - ")[0], candidate.title)}`,
    };
  }, [allStations, hubAttempts, station, code]);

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
        onJoined={() => {
          void loadStation();
          void loadHub();
        }}
      />
    );
  } else if (!campaignOpen && attempt?.status !== "completed" && !(station.game_type === "lucky_envelope" && attempt?.reward_result)) {
    body = (
      <CenteredState
        title={campaign.status === "closed" ? "Sự kiện đã kết thúc" : "Sự kiện đang tạm dừng"}
        detail={
          campaign.status === "closed"
            ? "Cảm ơn bạn đã tham gia. Xem kết quả trên Bảng xếp hạng."
            : "Vui lòng chờ BTC mở lại để tiếp tục chơi."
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
