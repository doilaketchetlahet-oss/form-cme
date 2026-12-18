"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, ChevronRight, Eye, Gift, HelpCircle, Loader2, Lock, PlayCircle, Trophy } from "lucide-react";
import type { EventGameAttempt, EventGamePlayer, SafeEventGameStation } from "@/lib/event-games/types";
import {
  CenteredState,
  EventGameApiError,
  EventGameThemeShell,
  GoldButton,
  eventGameApiPath,
  eventGameFetch,
  formatPoints,
  readEventGameToken,
  storeEventGameToken,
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
  const code = (params?.code ?? "").toString().toUpperCase();
  const reduce = useReducedMotion();

  const [data, setData] = useState<HubResponse | null>(null);
  const [player, setPlayer] = useState<EventGamePlayer | null>(null);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!code) return;
    try {
      const res = await eventGameFetch<HubResponse>(code, eventGameApiPath(code));
      setData(res);
      setPlayer(res.player ?? null);
      setLoadError(null);
      // Cookie still valid but token lost (or vice versa): nothing to do — both are accepted.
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
      setLoadError({
        status: err instanceof EventGameApiError ? err.status : 0,
        message: err instanceof Error ? err.message : "Không thể tải dữ liệu.",
      });
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  async function switchPlayer() {
    storeEventGameToken(code, null);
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
            subtitle={campaign.subtitle || campaign.description || "Nhập mã nhân viên một lần — chơi cả 3 game và đua top Bảng xếp hạng!"}
            disabledReason={
              campaignOpen
                ? null
                : campaign.status === "draft"
                  ? "Sự kiện chưa mở. Vui lòng chờ hiệu lệnh của MC/BTC."
                  : campaign.status === "paused"
                    ? "Sự kiện đang tạm dừng. Vui lòng chờ BTC mở lại."
                    : "Sự kiện đã kết thúc. Cảm ơn bạn đã quan tâm!"
            }
            onJoined={({ player: p }) => {
              setPlayer(p);
              void load();
            }}
          />
          {stations.length > 0 ? (
            <div className="mt-6">
              <p className="mb-2 text-xs font-black uppercase tracking-[0.16em] text-[color:var(--eg-gold)]">Các game trong sự kiện</p>
              <ul className="space-y-2">
                {stations.map((s) => {
                  const Icon = GAME_ICON[s.game_type] ?? HelpCircle;
                  return (
                    <li
                      key={s.id}
                      className="flex items-center gap-3 rounded-2xl border border-[color:var(--eg-frame)] bg-black/15 px-3 py-2.5 text-sm text-[color:var(--eg-ivory)]"
                    >
                      <Icon size={18} className="shrink-0 text-[color:var(--eg-gold)]" />
                      <span className="font-bold">{s.title}</span>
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
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[color:var(--eg-gold)]">
              {theme?.tagline || "Chúc mừng năm mới"}
            </p>
            <h1 className="mt-2 text-[26px] font-black leading-tight text-[color:var(--eg-ivory)]" style={{ textWrap: "balance" }}>
              Xin chào, {player.full_name || player.employee_code}!
            </h1>
            <p className="mt-1 text-sm text-[color:var(--eg-ivory)]/80">
              Đã hoàn thành {stations.filter((s) => attemptsByStation.get(s.id)?.status === "completed").length}/{stations.length} game
            </p>
          </div>

          {!campaignOpen ? (
            <p className="rounded-2xl bg-black/30 px-4 py-3 text-center text-sm font-semibold text-[color:var(--eg-ivory)]">
              {campaign.status === "closed"
                ? "Sự kiện đã kết thúc — xem kết quả trên Bảng xếp hạng."
                : "Sự kiện đang tạm dừng, vui lòng chờ BTC mở lại."}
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
                  initial={reduce ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: reduce ? 0 : i * 0.06 }}
                  className={`flex items-center gap-3 rounded-[22px] p-3.5 shadow-[0_14px_30px_-18px_rgba(0,0,0,0.7)] ${
                    summary.tone === "done"
                      ? "border border-[color:var(--eg-frame)] bg-black/25"
                      : "bg-[color:var(--eg-surface)] text-[color:var(--eg-surface-text)]"
                  } ${locked ? "opacity-60" : ""}`}
                >
                  <span
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl"
                    style={{ background: "linear-gradient(160deg,#fde68a,var(--eg-gold) 50%,var(--eg-gold-deep))" }}
                  >
                    <Icon size={26} className="text-[color:var(--eg-on-gold)]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-[15px] font-black leading-tight ${
                        summary.tone === "done" ? "text-[color:var(--eg-ivory)]" : ""
                      }`}
                    >
                      {s.title}
                    </span>
                    <span
                      className={`mt-1 flex items-center gap-1 text-xs font-semibold ${
                        summary.tone === "done"
                          ? "text-[color:var(--eg-gold)]"
                          : summary.tone === "doing"
                            ? "text-amber-700"
                            : "opacity-70"
                      }`}
                    >
                      {summary.tone === "done" ? <CheckCircle2 size={13} /> : null}
                      {locked ? "Đang tạm đóng" : summary.label}
                    </span>
                  </span>
                  {locked ? (
                    <Lock size={18} className="shrink-0 opacity-60" />
                  ) : summary.tone === "done" ? (
                    <ChevronRight size={20} className="shrink-0 text-[color:var(--eg-ivory)]/70" />
                  ) : (
                    <PlayCircle size={28} className="shrink-0 text-[color:var(--eg-primary)]" />
                  )}
                </motion.div>
              );
              return (
                <li key={s.id}>
                  {locked ? (
                    content
                  ) : (
                    <Link
                      href={`/event-games/${encodeURIComponent(code)}/${encodeURIComponent(s.slug)}`}
                      data-testid={`hub-station-${s.slug}`}
                      className="block"
                    >
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>

          {nextStation ? (
            <Link href={`/event-games/${encodeURIComponent(code)}/${encodeURIComponent(nextStation.slug)}`} className="block">
              <GoldButton testId="hub-play-next">
                <PlayCircle size={20} /> {attemptsByStation.get(nextStation.id) ? "Chơi tiếp" : "Chơi ngay"}: {nextStation.title.split(" - ")[0]}
              </GoldButton>
            </Link>
          ) : null}
          <Link href={`/event-games/${encodeURIComponent(code)}/board`} className="block">
            <GoldButton variant={nextStation ? "ghost" : "gold"} testId="hub-leaderboard">
              <Trophy size={18} /> Xem Bảng xếp hạng
            </GoldButton>
          </Link>
        </div>
      )}
    </EventGameThemeShell>
  );
}
