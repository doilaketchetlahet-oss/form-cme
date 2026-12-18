"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Brain,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Gift,
  Image as ImageIcon,
  LayoutGrid,
  ListChecks,
  Loader2,
  MonitorPlay,
  Palette,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { buildPublicUrl } from "@/lib/site-url";
import { useConfirm } from "@/lib/ui/confirm";
import { fetchEventGameLeaderboard, subscribeEventGames, type EventGameLeaderboardSnapshot } from "@/lib/event-games/realtime";
import type { StationLeaderboardEntry } from "@/lib/server/event-games";
import {
  DEFAULT_CAMPAIGN_THEME,
  THEME_PRESETS,
  type CampaignStatus,
  type CampaignTheme,
  type EventGameCampaign,
  type EventGameStation,
  type GameType,
  type IdentityMode,
  type LuckyEnvelopeConfig,
  type MemoryQuizConfig,
  type QuizConfig,
  type StationStatus,
  type ThemePresetId,
} from "@/lib/event-games/types";
import {
  GAME_TYPE_LABELS,
  STATION_STATUS_LABELS,
  StationEditorModal,
  defaultConfigFor,
  type StationFormValue,
} from "./StationEditorModal";
import {
  PlayersRosterPanel,
  RECONCILE_LABELS,
  apiError,
  type ApiResult,
  type EventGamesApi,
} from "./PlayersRosterPanel";

/* ───────────────────────── Types & labels ───────────────────────── */

type CampaignSummary = EventGameCampaign & {
  playerCount?: number;
  stationCount?: number;
  player_count?: number;
  station_count?: number;
  counts?: { players?: number; stations?: number };
};

type CampaignCounts = { players?: number; matched?: number; unmatched?: number; verified?: number; pending?: number };

type Detail = { campaign: EventGameCampaign; stations: EventGameStation[]; counts?: CampaignCounts };

type Tab = "overview" | "stations" | "players" | "leaderboard" | "branding";

type AdminLeaderboardSnapshot = EventGameLeaderboardSnapshot & {
  rosterSize?: number;
  stationLeaderboard?: StationLeaderboardEntry[];
  stationTotalPlayers?: number;
};

const STORAGE_KEY = "event-games-campaign-id";

const CAMPAIGN_STATUS: Record<CampaignStatus, { label: string; tone: string; dot: string }> = {
  draft: { label: "Nháp", tone: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-400" },
  open: { label: "Đang mở", tone: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  paused: { label: "Tạm dừng", tone: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  closed: { label: "Đã đóng", tone: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500" },
};

const IDENTITY_MODES: Record<IdentityMode, { label: string; short: string; hint: string }> = {
  hybrid: {
    label: "Excel + Tự điền đối chiếu",
    short: "Excel + tự điền",
    hint: "Mã có trong Excel được khớp ngay; mã lạ vẫn chơi được và chờ admin đối chiếu.",
  },
  whitelist: {
    label: "Chỉ mã trong Excel",
    short: "Chỉ mã Excel",
    hint: "Chỉ nhân sự đã import mới vào chơi được. Phù hợp sự kiện nội bộ chặt chẽ.",
  },
  open: {
    label: "Tự điền tự do",
    short: "Tự điền",
    hint: "Ai có link đều chơi được bằng mã + họ tên tự nhập. Không cần danh sách.",
  },
};

const STATION_STATUS_TONE: Record<StationStatus, string> = {
  open: "bg-emerald-600 text-white",
  paused: "bg-amber-500 text-white",
  closed: "bg-slate-700 text-white",
};

const THEME_LABELS: Record<ThemePresetId, string> = {
  "tet-red-gold": "Tết Đỏ Vàng (Medtronic YEP)",
  "corporate-navy": "Doanh nghiệp Xanh Navy",
  "gala-emerald": "Gala Ngọc Lục Bảo",
  custom: "Tuỳ chỉnh màu",
};

const GAME_ICONS: Record<GameType, typeof ListChecks> = {
  quiz: ListChecks,
  lucky_envelope: Gift,
  memory_quiz: Brain,
};

function summaryCount(c: CampaignSummary, key: "players" | "stations") {
  if (key === "players") return c.playerCount ?? c.player_count ?? c.counts?.players ?? 0;
  return c.stationCount ?? c.station_count ?? c.counts?.stations ?? 0;
}

function mergeTheme(theme: Partial<CampaignTheme> | null | undefined): CampaignTheme {
  return { ...DEFAULT_CAMPAIGN_THEME, ...(theme ?? {}) };
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Đã sao chép đường dẫn.");
  } catch {
    toast.error("Trình duyệt không cho sao chép, hãy copy thủ công.");
  }
}

/** Chặn công thức Excel/CSV injection: chuỗi bắt đầu bằng = + - @ tab CR được thêm dấu nháy. */
export function safeCell(value: unknown): string | number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const text = String(value ?? "");
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/* ───────────────────────── Main manager ───────────────────────── */

export function EventGamesManager() {
  const confirm = useConfirm();
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [creating, setCreating] = useState<"seed" | "blank" | null>(null);
  const [newTitle, setNewTitle] = useState("YEP Tết 2027 — Mini-game");
  const [newCode, setNewCode] = useState("");

  const api = useCallback<EventGamesApi>(async (path, init) => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    let body: BodyInit | undefined;
    if (init?.formData) body = init.formData;
    else if (init?.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(init.body);
    }
    try {
      const res = await fetch(path, { method: init?.method ?? "GET", headers, body, cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data: json } as ApiResult<never>;
    } catch {
      return { ok: false, status: 0, data: { error: "Không kết nối được máy chủ." } } as ApiResult<never>;
    }
  }, []);

  const loadList = useCallback(async () => {
    setListLoading(true);
    try {
      const res = await api<{ campaigns?: CampaignSummary[] }>("/api/admin/event-games");
      if (!res.ok) {
        toast.error(apiError(res, "Không tải được danh sách chiến dịch. Đã chạy supabase/event-games.sql chưa?"));
        return;
      }
      setCampaigns(res.data.campaigns ?? []);
    } finally {
      setListLoading(false);
    }
  }, [api]);

  const loadDetail = useCallback(
    async (id: string, silent = false) => {
      if (!silent) setDetailLoading(true);
      try {
        const res = await api<Detail>(`/api/admin/event-games/${id}`);
        if (!res.ok) {
          if (res.status === 404) {
            window.localStorage.removeItem(STORAGE_KEY);
            setSelectedId(null);
            setDetail(null);
          }
          toast.error(apiError(res, "Không tải được chiến dịch."));
          return null;
        }
        const next: Detail = {
          campaign: { ...res.data.campaign, theme: mergeTheme(res.data.campaign.theme) },
          stations: [...(res.data.stations ?? [])].sort((a, b) => a.sort_order - b.sort_order),
          counts: res.data.counts,
        };
        setDetail(next);
        return next;
      } finally {
        if (!silent) setDetailLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    queueMicrotask(() => {
      void loadList();
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setSelectedId(saved);
        void loadDetail(saved);
      }
    });
  }, [loadList, loadDetail]);

  const openCampaign = (id: string) => {
    window.localStorage.setItem(STORAGE_KEY, id);
    setSelectedId(id);
    setTab("overview");
    setDetail(null);
    void loadDetail(id);
  };

  const closeCampaign = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setSelectedId(null);
    setDetail(null);
    void loadList();
  };

  const createCampaign = async (seedYepTet: boolean) => {
    const title = newTitle.trim() || (seedYepTet ? "YEP Tết — Mini-game" : "Chiến dịch mini-game mới");
    const code = newCode.trim().toUpperCase();
    if (code && !/^[A-Z0-9-]{3,24}$/.test(code)) {
      toast.error("Mã chiến dịch gồm 3–24 ký tự A–Z, 0–9 hoặc dấu gạch ngang.");
      return;
    }
    setCreating(seedYepTet ? "seed" : "blank");
    try {
      const res = await api<{ campaign?: EventGameCampaign }>("/api/admin/event-games", {
        method: "POST",
        body: { title, ...(code ? { code } : {}), seedYepTet },
      });
      if (!res.ok || !res.data.campaign) {
        toast.error(apiError(res, "Không tạo được chiến dịch."));
        return;
      }
      toast.success(
        seedYepTet
          ? `Đã tạo ${res.data.campaign.code} với 3 game YEP Tết sẵn sàng.`
          : `Đã tạo chiến dịch ${res.data.campaign.code}.`,
      );
      setNewCode("");
      openCampaign(res.data.campaign.id);
      if (!seedYepTet) setTab("stations");
    } finally {
      setCreating(null);
    }
  };

  const updateCampaign = useCallback(
    async (patch: Partial<Pick<EventGameCampaign, "title" | "subtitle" | "status" | "identity_mode" | "theme" | "code">>, success?: string) => {
      if (!detail) return false;
      const res = await api<{ campaign?: EventGameCampaign }>(`/api/admin/event-games/${detail.campaign.id}`, {
        method: "PUT",
        body: patch,
      });
      if (!res.ok) {
        toast.error(apiError(res, "Không lưu được thay đổi."));
        return false;
      }
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              campaign: res.data.campaign
                ? { ...res.data.campaign, theme: mergeTheme(res.data.campaign.theme) }
                : { ...prev.campaign, ...patch },
            }
          : prev,
      );
      if (success) toast.success(success);
      return true;
    },
    [api, detail],
  );

  const deleteCampaign = async () => {
    if (!detail) return;
    const ok = await confirm({
      title: `Xoá chiến dịch ${detail.campaign.code}?`,
      description: "Toàn bộ game, người chơi, lượt chơi và bảng xếp hạng sẽ bị xoá vĩnh viễn.",
      confirmText: "Xoá chiến dịch",
      destructive: true,
    });
    if (!ok) return;
    const res = await api(`/api/admin/event-games/${detail.campaign.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error(apiError(res, "Không xoá được chiến dịch."));
      return;
    }
    toast.success("Đã xoá chiến dịch.");
    closeCampaign();
  };

  const uploadAsset = useCallback(
    async (file: File) => {
      if (!detail) return null;
      const form = new FormData();
      form.append("file", file);
      const res = await api<{ url?: string }>(`/api/admin/event-games/${detail.campaign.id}/asset`, {
        method: "POST",
        formData: form,
      });
      if (!res.ok || !res.data.url) {
        toast.error(apiError(res, "Tải ảnh thất bại."));
        return null;
      }
      return res.data.url;
    },
    [api, detail],
  );

  /* ───── Campaign list view ───── */

  if (!selectedId) {
    return (
      <div data-lp-root="" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        <PageHeader />

        <section className="glass mb-5 overflow-hidden rounded-3xl">
          <div className="grid grid-cols-1 gap-0 lg:grid-cols-[1.3fr_1fr]">
            <div className="p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-base font-black text-slate-900">
                <Sparkles size={17} className="text-amber-500" /> Tạo chiến dịch mới
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Một chiến dịch = một chuỗi game dùng chung mã nhân viên và một bảng xếp hạng tổng.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_180px]">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-600">Tên chiến dịch</span>
                  <input
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    maxLength={160}
                    className="admin-field w-full rounded-xl px-3 py-2.5 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-600">Mã (tuỳ chọn)</span>
                  <input
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24))}
                    placeholder="Tự sinh"
                    className="admin-field w-full rounded-xl px-3 py-2.5 font-mono text-sm uppercase"
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void createCampaign(true)}
                  disabled={creating !== null}
                  className="flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-black text-white shadow-lg transition hover:brightness-110 disabled:opacity-60"
                  style={{ background: "linear-gradient(135deg, #B91C1C, #DC2626 55%, #F59E0B)" }}
                >
                  {creating === "seed" ? <Loader2 size={16} className="animate-spin" /> : <Trophy size={16} />}
                  Tạo mẫu YEP Tết (3 Game)
                </button>
                <button
                  type="button"
                  onClick={() => void createCampaign(false)}
                  disabled={creating !== null}
                  className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {creating === "blank" ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                  Tạo chiến dịch trống
                </button>
              </div>
            </div>
            <div className="border-t border-slate-100 bg-gradient-to-br from-rose-50 via-amber-50 to-white p-5 sm:p-6 lg:border-t-0 lg:border-l">
              <p className="text-[11px] font-bold tracking-wider text-rose-700 uppercase">Mẫu YEP Tết gồm</p>
              <ul className="mt-3 space-y-2.5">
                {(
                  [
                    [ListChecks, "Game 1 · Tết Quiz", "15 câu trắc nghiệm, 10 giây/câu"],
                    [Gift, "Game 2 · Săn lì xì online", "Lắc/chạm mở 1 bao, điểm hoặc hệ số x1.5 – x2"],
                    [Brain, "Game 3 · Thử tài ghi nhớ", "Quan sát tranh 60 giây, 5 câu hỏi"],
                  ] as const
                ).map(([Icon, title, hint]) => (
                  <li key={title} className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-rose-600 shadow-sm">
                      <Icon size={16} />
                    </span>
                    <span>
                      <span className="block text-sm font-bold text-slate-900">{title}</span>
                      <span className="block text-xs text-slate-600">{hint}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="glass overflow-hidden rounded-3xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <h2 className="text-sm font-black text-slate-900">Chiến dịch ({campaigns.length})</h2>
            <button
              type="button"
              onClick={() => void loadList()}
              aria-label="Tải lại"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <RefreshCw size={15} className={listLoading ? "animate-spin" : ""} />
            </button>
          </div>
          {listLoading && campaigns.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 size={16} className="animate-spin" /> Đang tải…
            </div>
          ) : campaigns.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">
              Chưa có chiến dịch nào. Bấm <strong>Tạo mẫu YEP Tết (3 Game)</strong> để có ngay chuỗi game hoàn chỉnh.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {campaigns.map((c) => {
                const status = CAMPAIGN_STATUS[c.status] ?? CAMPAIGN_STATUS.draft;
                const theme = mergeTheme(c.theme);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => openCampaign(c.id)}
                      className="flex w-full flex-col gap-2 px-5 py-4 text-left transition hover:bg-sky-50/50 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <span
                        className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white sm:flex"
                        style={{ background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.accentColor})` }}
                      >
                        <Trophy size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">{c.code}</span>
                          <span className="truncate text-sm font-bold text-slate-900">{c.title}</span>
                        </span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={c.status} label={status.label} />
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                            {IDENTITY_MODES[c.identity_mode]?.short ?? c.identity_mode}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 gap-4 text-xs text-slate-500">
                        <span className="flex items-center gap-1">
                          <Users size={13} /> <strong className="text-slate-800">{summaryCount(c, "players")}</strong> người chơi
                        </span>
                        <span className="flex items-center gap-1">
                          <LayoutGrid size={13} /> <strong className="text-slate-800">{summaryCount(c, "stations")}</strong> game
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <p className="mt-4 text-center text-xs text-slate-500">
          Lần đầu dùng: chạy <span className="font-mono">supabase/event-games.sql</span> (hoặc{" "}
          <span className="font-mono">node scripts/setup-event-games.cjs</span>).
        </p>
      </div>
    );
  }

  /* ───── Workspace ───── */

  const campaign = detail?.campaign;

  return (
    <div data-lp-root="" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={closeCampaign}
            className="mb-1 flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-900"
          >
            <ArrowLeft size={13} /> Tất cả chiến dịch
          </button>
          <h1 className="font-display flex flex-wrap items-center gap-2 text-xl font-black text-slate-900 sm:text-2xl">
            <Trophy size={22} className="text-amber-500" />
            <span className="min-w-0 break-words">{campaign?.title ?? "Đang tải…"}</span>
          </h1>
          {campaign && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">{campaign.code}</span>
              <StatusBadge status={campaign.status} label={CAMPAIGN_STATUS[campaign.status]?.label ?? campaign.status} />
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                {IDENTITY_MODES[campaign.identity_mode]?.label}
              </span>
            </div>
          )}
        </div>
        {campaign && (
          <a
            href={buildPublicUrl(`/event-games/${campaign.code}/board`)}
            target="_blank"
            rel="noopener"
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-bold text-white hover:bg-slate-800"
          >
            <MonitorPlay size={15} /> Màn hình LED
          </a>
        )}
      </header>

      <nav className="mb-4 flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1" role="tablist" aria-label="Khu vực quản lý">
        {(
          [
            ["overview", "Tổng quan & QR", QrCode],
            ["stations", `Mini-game (${detail?.stations.length ?? 0})`, LayoutGrid],
            ["players", "Người chơi & Đối chiếu", Users],
            ["leaderboard", "Xếp hạng & Excel", Trophy],
            ["branding", "Giao diện", Palette],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap transition sm:flex-1 sm:justify-center sm:text-sm ${
              tab === key ? "bg-white text-sky-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </nav>

      {!detail ? (
        <div className="glass flex items-center justify-center gap-2 rounded-3xl py-16 text-sm text-slate-500">
          {detailLoading ? (
            <>
              <Loader2 size={16} className="animate-spin" /> Đang tải chiến dịch…
            </>
          ) : (
            <button type="button" onClick={() => selectedId && void loadDetail(selectedId)} className="font-semibold text-sky-700">
              Thử tải lại
            </button>
          )}
        </div>
      ) : (
        <>
          {tab === "overview" && (
            <OverviewTab
              detail={detail}
              api={api}
              updateCampaign={updateCampaign}
              reload={() => void loadDetail(detail.campaign.id, true)}
              onDelete={() => void deleteCampaign()}
            />
          )}
          {tab === "stations" && (
            <StationsTab detail={detail} api={api} uploadAsset={uploadAsset} reload={() => loadDetail(detail.campaign.id, true)} />
          )}
          {tab === "players" && (
            <PlayersRosterPanel
              campaignId={detail.campaign.id}
              stations={detail.stations}
              api={api}
              onChanged={() => void loadDetail(detail.campaign.id, true)}
            />
          )}
          {tab === "leaderboard" && <LeaderboardTab detail={detail} />}
          {tab === "branding" && <BrandingTab detail={detail} updateCampaign={updateCampaign} uploadAsset={uploadAsset} />}
        </>
      )}
    </div>
  );
}

/* ───────────────────────── Shared UI ───────────────────────── */

function PageHeader() {
  return (
    <header className="mb-5">
      <span className="text-[11px] font-bold tracking-wider text-sky-600 uppercase">Công cụ</span>
      <h1 className="font-display flex items-center gap-2 text-2xl font-black text-slate-900">
        <Trophy className="text-amber-500" size={22} /> Mini-game sự kiện
      </h1>
      <p className="mt-1 max-w-2xl text-sm text-slate-600">
        Chuỗi game Quiz · Săn lì xì · Thử tài ghi nhớ cho YEP/Gala. Nhân viên quét QR, nhập mã định danh và cộng điểm vào
        một bảng xếp hạng chung trên màn hình LED.
      </p>
    </header>
  );
}

function StatusBadge({ status, label }: { status: CampaignStatus; label: string }) {
  const meta = CAMPAIGN_STATUS[status] ?? CAMPAIGN_STATUS.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${meta.tone}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {label}
    </span>
  );
}

function Card({ title, icon, aside, children, className = "" }: { title: string; icon?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`glass rounded-3xl p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
          {icon}
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function QrCard({
  title,
  subtitle,
  url,
  fileName,
  children,
  dark,
}: {
  title: string;
  subtitle?: string;
  url: string;
  fileName: string;
  children?: React.ReactNode;
  dark?: boolean;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void import("qrcode").then((QRCode) =>
      QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: "M", color: { dark: "#0f172a", light: "#ffffff" } })
        .then((value) => {
          if (active) setDataUrl(value);
        })
        .catch(() => {
          if (active) setDataUrl(null);
        }),
    );
    return () => {
      active = false;
    };
  }, [url]);

  return (
    <div className={`flex flex-col rounded-2xl border p-3 ${dark ? "border-slate-800 bg-slate-900 text-white" : "border-slate-200 bg-white"}`}>
      <div className="flex gap-3">
        <div className="h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-white p-1.5 ring-1 ring-slate-200">
          {dataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={dataUrl} alt={`QR ${title}`} className="h-full w-full" />
          ) : (
            <div className="flex h-full items-center justify-center">
              <Loader2 size={16} className="animate-spin text-slate-400" />
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <p className={`text-sm font-black ${dark ? "text-white" : "text-slate-900"}`}>{title}</p>
          {subtitle && <p className={`text-[11px] ${dark ? "text-slate-300" : "text-slate-500"}`}>{subtitle}</p>}
          <p className={`mt-1 truncate font-mono text-[11px] ${dark ? "text-sky-300" : "text-sky-700"}`} title={url}>
            {url}
          </p>
          <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
            <a
              href={url}
              target="_blank"
              rel="noopener"
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                dark ? "bg-white/10 text-white hover:bg-white/20" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <ExternalLink size={12} /> Mở
            </a>
            <button
              type="button"
              onClick={() => void copyText(url)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                dark ? "bg-white/10 text-white hover:bg-white/20" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <Copy size={12} /> Copy
            </button>
            {dataUrl && (
              <a
                href={dataUrl}
                download={`${fileName}.png`}
                className="flex items-center gap-1 rounded-lg bg-sky-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-sky-700"
              >
                <Download size={12} /> Tải QR
              </a>
            )}
          </div>
        </div>
      </div>
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}

function StationStatusSwitch({
  status,
  disabled,
  onChange,
  size = "sm",
}: {
  status: StationStatus;
  disabled?: boolean;
  onChange: (status: StationStatus) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="flex gap-1 rounded-xl bg-slate-100 p-0.5" role="radiogroup" aria-label="Trạng thái game">
      {(Object.keys(STATION_STATUS_LABELS) as StationStatus[]).map((key) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={status === key}
          disabled={disabled}
          onClick={() => status !== key && onChange(key)}
          className={`flex-1 rounded-lg font-bold whitespace-nowrap transition disabled:opacity-60 ${
            size === "md" ? "px-3 py-1.5 text-xs" : "px-2 py-1 text-[11px]"
          } ${status === key ? STATION_STATUS_TONE[key] : "text-slate-500 hover:text-slate-800"}`}
        >
          {STATION_STATUS_LABELS[key]}
        </button>
      ))}
    </div>
  );
}

function useStationStatus(api: EventGamesApi, campaignId: string, onDone: () => void) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const setStatus = async (station: EventGameStation, status: StationStatus) => {
    setBusyId(station.id);
    try {
      const res = await api(`/api/admin/event-games/${campaignId}/stations`, {
        method: "PUT",
        body: { stationId: station.id, status },
      });
      if (!res.ok) {
        toast.error(apiError(res, "Không đổi được trạng thái game."));
        return;
      }
      toast.success(`${station.title}: ${STATION_STATUS_LABELS[status]}`);
      onDone();
    } finally {
      setBusyId(null);
    }
  };
  return { busyId, setStatus };
}

/* ───────────────────────── Tab 1: Overview ───────────────────────── */

function OverviewTab({
  detail,
  api,
  updateCampaign,
  reload,
  onDelete,
}: {
  detail: Detail;
  api: EventGamesApi;
  updateCampaign: (patch: Partial<EventGameCampaign>, success?: string) => Promise<boolean>;
  reload: () => void;
  onDelete: () => void;
}) {
  const { campaign, stations, counts } = detail;
  const [title, setTitle] = useState(campaign.title);
  const [subtitle, setSubtitle] = useState(campaign.subtitle ?? "");
  const [saving, setSaving] = useState<string | null>(null);
  const { busyId, setStatus } = useStationStatus(api, campaign.id, reload);

  const hubUrl = buildPublicUrl(`/event-games/${campaign.code}`);
  const boardUrl = buildPublicUrl(`/event-games/${campaign.code}/board`);
  const dirty = title !== campaign.title || subtitle !== (campaign.subtitle ?? "");

  const run = async (key: string, patch: Partial<EventGameCampaign>, success: string) => {
    setSaving(key);
    try {
      await updateCampaign(patch, success);
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ["Người chơi", counts?.players],
            ["Khớp Excel", counts?.matched],
            ["Chờ đối chiếu", counts?.unmatched],
            ["Số game", stations.length],
          ] as [string, number | undefined][]
        ).map(([label, value]) => (
          <div key={label} className="glass rounded-2xl px-4 py-3">
            <p className="text-[11px] font-semibold text-slate-500">{label}</p>
            <p className={`text-2xl font-black tabular-nums ${label === "Chờ đối chiếu" && value ? "text-amber-600" : "text-slate-900"}`}>
              {value ?? "—"}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Trạng thái chiến dịch">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Trạng thái chiến dịch">
            {(Object.keys(CAMPAIGN_STATUS) as CampaignStatus[]).map((key) => {
              const meta = CAMPAIGN_STATUS[key];
              const active = campaign.status === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={saving !== null}
                  onClick={() => !active && void run("status", { status: key }, `Chiến dịch: ${meta.label}`)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-bold transition disabled:opacity-60 ${
                    active ? `ring-2 ${meta.tone} border-transparent` : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {saving === "status" && !active ? null : <span className={`h-2 w-2 rounded-full ${meta.dot}`} />}
                  {meta.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Chỉ trạng thái <strong>Đang mở</strong> cho phép người chơi mới tham gia. Tạm dừng/Đóng vẫn cho người đã vào xem kết quả.
          </p>

          <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Tên chiến dịch</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} className="admin-field w-full rounded-xl px-3 py-2.5 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Dòng phụ</span>
              <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} maxLength={240} className="admin-field w-full rounded-xl px-3 py-2.5 text-sm" />
            </label>
            <button
              type="button"
              disabled={!dirty || !title.trim() || saving !== null}
              onClick={() => void run("info", { title: title.trim(), subtitle: subtitle.trim() }, "Đã lưu thông tin chiến dịch.")}
              className="admin-primary flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
            >
              {saving === "info" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Lưu thông tin
            </button>
          </div>
        </Card>

        <Card title="Cách xác định người chơi">
          <div className="space-y-2" role="radiogroup" aria-label="Chế độ định danh">
            {(Object.keys(IDENTITY_MODES) as IdentityMode[]).map((key) => {
              const meta = IDENTITY_MODES[key];
              const active = campaign.identity_mode === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={saving !== null}
                  onClick={() => !active && void run("identity", { identity_mode: key }, `Chế độ: ${meta.label}`)}
                  className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition disabled:opacity-60 ${
                    active ? "border-sky-400 bg-sky-50 ring-2 ring-sky-200" : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                      active ? "border-sky-600" : "border-slate-300"
                    }`}
                  >
                    {active && <span className="h-2 w-2 rounded-full bg-sky-600" />}
                  </span>
                  <span>
                    <span className="block text-sm font-bold text-slate-900">
                      {meta.label}
                      {key === "hybrid" && <span className="ml-1.5 text-[10px] font-bold text-sky-600">KHUYÊN DÙNG</span>}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">{meta.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      <Card title="QR & đường dẫn điều khiển" icon={<QrCode size={16} className="text-sky-600" />}>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <QrCard
            title="Trang chủ chuỗi game"
            subtitle="In QR này ở lối vào: người chơi nhập mã một lần, chơi lần lượt các game."
            url={hubUrl}
            fileName={`qr-${campaign.code}-trang-chu`}
          />
          <QrCard
            title="Màn hình LED bảng xếp hạng"
            subtitle="Mở trên máy tính nối LED/TV hội trường (toàn màn hình F11)."
            url={boardUrl}
            fileName={`qr-${campaign.code}-led`}
            dark
          />
        </div>
        <h3 className="mt-5 mb-2 text-xs font-bold tracking-wide text-slate-500 uppercase">Từng game riêng</h3>
        {stations.length === 0 ? (
          <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">Chưa có game nào. Thêm game ở tab Mini-game.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {stations.map((s, i) => (
              <QrCard
                key={s.id}
                title={`G${i + 1}. ${s.title}`}
                subtitle={GAME_TYPE_LABELS[s.game_type]}
                url={buildPublicUrl(`/event-games/${campaign.code}/${s.slug}`)}
                fileName={`qr-${campaign.code}-${s.slug}`}
              >
                <StationStatusSwitch status={s.status} disabled={busyId === s.id} onChange={(next) => void setStatus(s, next)} />
              </QrCard>
            ))}
          </div>
        )}
      </Card>

      <section className="rounded-3xl border border-red-200 bg-red-50/40 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-red-700">Xoá chiến dịch</h2>
            <p className="text-xs text-red-700/80">Xoá vĩnh viễn toàn bộ game, người chơi và điểm số.</p>
          </div>
          <button
            type="button"
            onClick={onDelete}
            className="flex items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3.5 py-2 text-sm font-bold text-red-600 hover:bg-red-50"
          >
            <Trash2 size={14} /> Xoá chiến dịch
          </button>
        </div>
      </section>
    </div>
  );
}

/* ───────────────────────── Tab 2: Stations ───────────────────────── */

function stationSummary(station: EventGameStation) {
  if (station.game_type === "lucky_envelope") {
    const cfg = station.config as LuckyEnvelopeConfig;
    const multipliers = cfg.rewards.filter((r) => r.type === "multiplier").length;
    return {
      scoring: null as string | null,
      items: [
        `${cfg.rewards.length} phần thưởng${multipliers ? ` (${multipliers} hệ số)` : ""}`,
        `Đếm ngược ${cfg.countdownSec}s`,
        [cfg.allowShake !== false && cfg.interactionMode !== "tap_only" ? "Lắc" : null, cfg.allowTap !== false && cfg.interactionMode !== "shake_only" ? "Chạm" : null]
          .filter(Boolean)
          .join(" + "),
      ].filter(Boolean),
    };
  }
  const cfg = station.config as QuizConfig | MemoryQuizConfig;
  const items = [`${cfg.questions.length} câu hỏi`, `${cfg.timePerQuestionSec}s/câu`, `${cfg.pointsPerCorrect} điểm/câu`];
  if (station.game_type === "memory_quiz") items.unshift(`Quan sát ${(cfg as MemoryQuizConfig).observeDurationSec}s`);
  return {
    scoring: cfg.scoringMode === "speed" ? `Điểm + Thưởng tốc độ (≤${cfg.speedBonusMax})` : "Điểm cố định",
    items,
  };
}

function StationsTab({
  detail,
  api,
  uploadAsset,
  reload,
}: {
  detail: Detail;
  api: EventGamesApi;
  uploadAsset: (file: File) => Promise<string | null>;
  reload: () => Promise<Detail | null>;
}) {
  const confirm = useConfirm();
  const { campaign, stations } = detail;
  const [editing, setEditing] = useState<StationFormValue | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [reordering, setReordering] = useState(false);
  const { busyId, setStatus } = useStationStatus(api, campaign.id, () => void reload());

  const startAdd = (type: GameType) => {
    setAddOpen(false);
    const used = new Set(stations.map((s) => s.slug));
    let n = stations.length + 1;
    while (used.has(`game-${n}`)) n += 1;
    setEditing({
      slug: `game-${n}`,
      title: `GAME ${n} - ${GAME_TYPE_LABELS[type].toUpperCase()}`,
      subtitle: "",
      game_type: type,
      sort_order: (stations.at(-1)?.sort_order ?? 0) + 1,
      status: "paused",
      config: defaultConfigFor(type),
    });
  };

  const save = async (value: StationFormValue) => {
    const payload = {
      slug: value.slug,
      title: value.title,
      subtitle: value.subtitle,
      game_type: value.game_type,
      sort_order: value.sort_order,
      status: value.status,
      config: value.config,
    };
    const res = value.id
      ? await api(`/api/admin/event-games/${campaign.id}/stations`, { method: "PUT", body: { stationId: value.id, ...payload } })
      : await api(`/api/admin/event-games/${campaign.id}/stations`, { method: "POST", body: payload });
    if (!res.ok) {
      toast.error(apiError(res, "Không lưu được game."));
      return false;
    }
    toast.success(value.id ? "Đã lưu game." : "Đã thêm game.");
    await reload();
    return true;
  };

  const remove = async (station: EventGameStation) => {
    const ok = await confirm({
      title: `Xoá "${station.title}"?`,
      description: "Mọi lượt chơi và điểm của game này sẽ bị xoá, tổng điểm người chơi được tính lại.",
      confirmText: "Xoá game",
      destructive: true,
    });
    if (!ok) return;
    const res = await api(`/api/admin/event-games/${campaign.id}/stations?stationId=${encodeURIComponent(station.id)}`, {
      method: "DELETE",
      body: { stationId: station.id },
    });
    if (!res.ok) {
      toast.error(apiError(res, "Không xoá được game."));
      return;
    }
    toast.success("Đã xoá game.");
    await reload();
  };

  const move = async (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= stations.length) return;
    const order = stations.map((s) => s.id);
    [order[index], order[target]] = [order[target], order[index]];
    setReordering(true);
    try {
      const res = await api(`/api/admin/event-games/${campaign.id}/stations`, { method: "PUT", body: { action: "reorder", order } });
      if (!res.ok) {
        toast.error(apiError(res, "Không đổi được thứ tự."));
        return;
      }
      await reload();
    } finally {
      setReordering(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-3xl p-4 sm:p-5">
        <div>
          <h2 className="text-base font-black text-slate-900">Thiết lập mini-game</h2>
          <p className="text-xs text-slate-500">Thứ tự game quyết định hiển thị trên trang chủ và phạm vi hệ số “Các game trước đó”.</p>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setAddOpen((v) => !v)}
            aria-expanded={addOpen}
            className="admin-primary flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold"
          >
            <Plus size={15} /> Thêm game
          </button>
          {addOpen && (
            <div className="absolute right-0 z-20 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1 shadow-xl">
              {(Object.keys(GAME_TYPE_LABELS) as GameType[]).map((type) => {
                const Icon = GAME_ICONS[type];
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => startAdd(type)}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-sky-50"
                  >
                    <Icon size={16} className="text-sky-600" /> {GAME_TYPE_LABELS[type]}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {stations.length === 0 ? (
        <p className="glass rounded-3xl px-4 py-14 text-center text-sm text-slate-500">Chưa có game. Bấm “Thêm game” để bắt đầu.</p>
      ) : (
        <ol className="space-y-3">
          {stations.map((station, index) => {
            const Icon = GAME_ICONS[station.game_type];
            const summary = stationSummary(station);
            return (
              <li key={station.id} className="glass rounded-3xl p-4 sm:p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="flex shrink-0 flex-col items-center gap-1">
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-amber-500 text-white shadow">
                        <Icon size={20} />
                      </span>
                      <span className="text-[10px] font-black text-slate-400">G{index + 1}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-base font-black text-slate-900">{station.title}</p>
                      {station.subtitle && <p className="line-clamp-2 text-xs text-slate-500">{station.subtitle}</p>}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                          {GAME_TYPE_LABELS[station.game_type]}
                        </span>
                        {summary.scoring && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${
                              summary.scoring.startsWith("Điểm cố định")
                                ? "bg-sky-50 text-sky-700 ring-sky-200"
                                : "bg-violet-50 text-violet-700 ring-violet-200"
                            }`}
                          >
                            {summary.scoring}
                          </span>
                        )}
                        {summary.items.map((item) => (
                          <span key={item} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                            {item}
                          </span>
                        ))}
                        <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-slate-500 ring-1 ring-slate-200">/{station.slug}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 md:w-72">
                    <StationStatusSwitch
                      size="md"
                      status={station.status}
                      disabled={busyId === station.id}
                      onChange={(next) => void setStatus(station, next)}
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({
                            id: station.id,
                            slug: station.slug,
                            title: station.title,
                            subtitle: station.subtitle ?? "",
                            game_type: station.game_type,
                            sort_order: station.sort_order,
                            status: station.status,
                            config: station.config,
                          })
                        }
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-bold text-sky-700 hover:bg-sky-50"
                      >
                        <Pencil size={13} /> Chỉnh sửa
                      </button>
                      <button
                        type="button"
                        title="Lên"
                        aria-label="Chuyển game lên"
                        disabled={index === 0 || reordering}
                        onClick={() => void move(index, -1)}
                        className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        title="Xuống"
                        aria-label="Chuyển game xuống"
                        disabled={index === stations.length - 1 || reordering}
                        onClick={() => void move(index, 1)}
                        className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        title="Xoá game"
                        aria-label="Xoá game"
                        onClick={() => void remove(station)}
                        className="rounded-xl border border-red-200 bg-white p-2 text-red-500 hover:bg-red-50"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <StationEditorModal
        open={editing !== null}
        initial={editing}
        onClose={() => setEditing(null)}
        onSave={save}
        uploadAsset={uploadAsset}
      />
    </div>
  );
}

/* ───────────────────────── Tab 4: Leaderboard ───────────────────────── */

function LeaderboardTab({ detail }: { detail: Detail }) {
  const { campaign, stations } = detail;
  const [view, setView] = useState<string>("total");
  const [snapshot, setSnapshot] = useState<AdminLeaderboardSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [auto, setAuto] = useState(true);
  const [exporting, setExporting] = useState(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await fetchEventGameLeaderboard(campaign.code, {
        stationId: view === "total" ? undefined : view,
        limit: 5000,
      });
      if (!snap) {
        toast.error("Không tải được bảng xếp hạng.");
        return;
      }
      setSnapshot(snap);
    } finally {
      setLoading(false);
    }
  }, [campaign.code, view]);

  useEffect(() => {
    queueMicrotask(() => void refresh());
  }, [refresh]);

  useEffect(() => {
    if (!auto) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 8000);
    const sub = subscribeEventGames(campaign.code, () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => void refresh(), 600);
    });
    return () => {
      clearInterval(timer);
      sub.close();
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [auto, campaign.code, refresh]);

  const entries = snapshot?.leaderboard ?? [];
  const stationEntries = useMemo<StationLeaderboardEntry[]>(() => {
    if (view === "total" || !snapshot) return [];
    if (snapshot.stationLeaderboard) return snapshot.stationLeaderboard;
    // Dự phòng: tự xếp theo điểm game desc, thời gian asc.
    return snapshot.leaderboard
      .filter((e) => e.stationScores?.[view])
      .map((e) => {
        const sc = e.stationScores[view];
        return {
          rank: 0,
          playerId: e.playerId,
          employeeCode: e.employeeCode,
          fullName: e.fullName,
          department: e.department,
          status: sc.status,
          rawPoints: sc.rawPoints,
          multiplierValue: sc.multiplierValue,
          rewardLabel: sc.rewardLabel ?? null,
          correctCount: sc.correctCount ?? 0,
          totalQuestions: sc.totalQuestions ?? 0,
          elapsedMs: sc.elapsedMs,
          completedAt: null,
        };
      })
      .sort((a, b) => b.rawPoints - a.rawPoints || a.elapsedMs - b.elapsedMs)
      .map((e, i) => ({ ...e, rank: i + 1 }));
  }, [snapshot, view]);

  const exportExcel = async () => {
    setExporting(true);
    try {
      const snap = await fetchEventGameLeaderboard(campaign.code, { limit: 5000 });
      if (!snap) {
        toast.error("Không đọc được dữ liệu để xuất.");
        return;
      }
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "I-solution Manager";
      wb.created = new Date();
      const ws = wb.addWorksheet("Bảng xếp hạng", {
        views: [{ state: "frozen", ySplit: 3, xSplit: 3 }],
        pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
      });
      const headers = [
        "Hạng",
        "Mã định danh",
        "Họ tên",
        "Phòng ban",
        "Trạng thái đối chiếu",
        ...stations.map((s, i) => `G${i + 1}. ${s.title}`),
        "Hệ số lì xì",
        "Tổng điểm",
        "Tổng thời gian (giây)",
      ];
      ws.mergeCells(1, 1, 1, headers.length);
      const titleCell = ws.getCell(1, 1);
      titleCell.value = safeCell(`${campaign.title} — Bảng xếp hạng (${new Date().toLocaleString("vi-VN")})`);
      titleCell.font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
      ws.getRow(1).height = 24;
      ws.addRow([]);
      const headerRow = ws.addRow(headers);
      headerRow.height = 32;
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0369A1" } };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        cell.border = { bottom: { style: "thin", color: { argb: "FF0C4A6E" } } };
      });
      snap.leaderboard.forEach((e, index) => {
        const row = ws.addRow([
          e.rank,
          safeCell(e.employeeCode),
          safeCell(e.fullName),
          safeCell(e.department),
          safeCell(RECONCILE_LABELS[e.reconcileStatus]?.label ?? e.reconcileStatus),
          ...stations.map((s) => {
            const score = e.stationScores?.[s.id];
            if (!score) return "";
            if (s.game_type === "lucky_envelope" && score.rewardLabel) return safeCell(score.rewardLabel);
            return score.rawPoints;
          }),
          e.multiplier || 1,
          e.totalScore,
          Math.round((e.totalElapsedMs / 1000) * 10) / 10,
        ]);
        row.eachCell((cell) => {
          cell.alignment = { vertical: "middle", wrapText: true };
          if (index % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
        });
        if (e.rank <= 3) row.font = { bold: true };
      });
      const widths = [8, 16, 28, 22, 22, ...stations.map(() => 16), 12, 12, 16];
      widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
      ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: headers.length } };
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bang-xep-hang-${campaign.code}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast.success(`Đã xuất ${snap.leaderboard.length.toLocaleString("vi-VN")} người chơi.`);
    } catch (error) {
      console.error(error);
      toast.error("Xuất Excel thất bại.");
    } finally {
      setExporting(false);
    }
  };

  const selectedStation = stations.find((s) => s.id === view);

  return (
    <div className="space-y-4">
      <div className="glass rounded-3xl p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1" role="tablist" aria-label="Lọc bảng xếp hạng">
            {[{ id: "total", label: "Tổng điểm" }, ...stations.map((s, i) => ({ id: s.id, label: `G${i + 1}. ${s.title}` }))].map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={view === item.id}
                onClick={() => setView(item.id)}
                className={`max-w-[220px] shrink-0 truncate rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  view === item.id ? "bg-white text-sky-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="h-4 w-4" />
              Tự làm mới
            </label>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Làm mới
            </button>
            <a
              href={buildPublicUrl(`/event-games/${campaign.code}/board`)}
              target="_blank"
              rel="noopener"
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <MonitorPlay size={13} /> Mở LED
            </a>
            <button
              type="button"
              onClick={() => void exportExcel()}
              disabled={exporting}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {exporting ? <Loader2 size={13} className="animate-spin" /> : <FileSpreadsheet size={13} />} Xuất Excel (.xlsx)
            </button>
          </div>
        </div>
        {snapshot && (
          <p className="mt-3 text-[11px] text-slate-500">
            {(selectedStation ? snapshot.stationTotalPlayers ?? stationEntries.length : snapshot.totalPlayers).toLocaleString("vi-VN")} người đã chơi
            {snapshot.rosterSize ? ` · ${snapshot.rosterSize.toLocaleString("vi-VN")} trong danh sách` : ""} · cập nhật{" "}
            {new Date(snapshot.updatedAt).toLocaleTimeString("vi-VN")}
          </p>
        )}
      </div>

      <div className="glass overflow-hidden rounded-3xl">
        {!snapshot && loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500">
            <Loader2 size={16} className="animate-spin" /> Đang tải…
          </div>
        ) : (selectedStation ? stationEntries.length === 0 : entries.length === 0) ? (
          <p className="px-4 py-14 text-center text-sm text-slate-500">Chưa có người chơi nào ghi điểm.</p>
        ) : selectedStation ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Hạng</th>
                  <th className="px-3 py-3">Mã</th>
                  <th className="px-3 py-3">Họ tên</th>
                  <th className="px-3 py-3">Phòng ban</th>
                  {selectedStation.game_type !== "lucky_envelope" && <th className="px-3 py-3 text-right">Đúng</th>}
                  <th className="px-3 py-3 text-right">{selectedStation.game_type === "lucky_envelope" ? "Phần thưởng" : "Điểm game"}</th>
                  <th className="px-3 py-3 text-right">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stationEntries.map((e) => (
                  <tr key={e.playerId} className={e.rank <= 3 ? "bg-amber-50/40" : ""}>
                    <td className="px-4 py-2.5">
                      <RankBadge rank={e.rank} />
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs font-bold text-slate-800">{e.employeeCode}</td>
                    <td className="max-w-[220px] truncate px-3 py-2.5 font-semibold text-slate-900">
                      {e.fullName || "—"}
                      {e.status !== "completed" && (
                        <span className="ml-1.5 rounded bg-sky-100 px-1 text-[10px] font-bold text-sky-700">đang chơi</span>
                      )}
                    </td>
                    <td className="max-w-[160px] truncate px-3 py-2.5 text-slate-600">{e.department || "—"}</td>
                    {selectedStation.game_type !== "lucky_envelope" && (
                      <td className="px-3 py-2.5 text-right text-xs text-slate-600 tabular-nums">
                        {e.correctCount}/{e.totalQuestions}
                      </td>
                    )}
                    <td className="px-3 py-2.5 text-right font-black tabular-nums">
                      {selectedStation.game_type === "lucky_envelope" && e.rewardLabel ? e.rewardLabel : e.rawPoints.toLocaleString("vi-VN")}
                    </td>
                    <td className="px-3 py-2.5 text-right text-xs text-slate-500 tabular-nums">{(e.elapsedMs / 1000).toFixed(1)}s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Hạng</th>
                  <th className="px-3 py-3">Mã</th>
                  <th className="px-3 py-3">Họ tên</th>
                  <th className="px-3 py-3">Phòng ban</th>
                  {stations.map((s, i) => (
                    <th key={s.id} className="px-2 py-3 text-right" title={s.title}>
                      G{i + 1}
                    </th>
                  ))}
                  <th className="px-2 py-3 text-right">Hệ số</th>
                  <th className="px-3 py-3 text-right">Tổng</th>
                  <th className="px-3 py-3 text-right">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((e) => (
                  <tr key={e.playerId} className={e.rank <= 3 ? "bg-amber-50/40" : ""}>
                    <td className="px-4 py-2.5">
                      <RankBadge rank={e.rank} />
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs font-bold text-slate-800">{e.employeeCode}</td>
                    <td className="max-w-[220px] truncate px-3 py-2.5 font-semibold text-slate-900">
                      {e.fullName || "—"}
                      {e.reconcileStatus === "unmatched" && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1 text-[10px] font-bold text-amber-800">chờ đối chiếu</span>
                      )}
                    </td>
                    <td className="max-w-[160px] truncate px-3 py-2.5 text-slate-600">{e.department || "—"}</td>
                    {stations.map((s) => {
                      const sc = e.stationScores?.[s.id];
                      return (
                        <td key={s.id} className="px-2 py-2.5 text-right text-xs tabular-nums" title={sc?.rewardLabel ?? undefined}>
                          {sc ? (s.game_type === "lucky_envelope" && sc.rewardLabel ? sc.rewardLabel : sc.rawPoints) : <span className="text-slate-300">–</span>}
                        </td>
                      );
                    })}
                    <td className="px-2 py-2.5 text-right text-xs font-semibold text-violet-700">x{e.multiplier || 1}</td>
                    <td className="px-3 py-2.5 text-right font-black text-slate-900 tabular-nums">{e.totalScore.toLocaleString("vi-VN")}</td>
                    <td className="px-3 py-2.5 text-right text-xs text-slate-500 tabular-nums">{(e.totalElapsedMs / 1000).toFixed(1)}s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function RankBadge({ rank }: { rank: number }) {
  return (
    <span
      className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${
        rank === 1
          ? "bg-amber-400 text-white"
          : rank === 2
            ? "bg-slate-400 text-white"
            : rank === 3
              ? "bg-orange-400 text-white"
              : "bg-slate-100 text-slate-600"
      }`}
    >
      {rank}
    </span>
  );
}

/* ───────────────────────── Tab 5: Branding ───────────────────────── */

function BrandingTab({
  detail,
  updateCampaign,
  uploadAsset,
}: {
  detail: Detail;
  updateCampaign: (patch: Partial<EventGameCampaign>, success?: string) => Promise<boolean>;
  uploadAsset: (file: File) => Promise<string | null>;
}) {
  const [theme, setTheme] = useState<CampaignTheme>(() => mergeTheme(detail.campaign.theme));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(theme) !== JSON.stringify(mergeTheme(detail.campaign.theme));

  const applyPreset = (id: ThemePresetId) => {
    const preset = THEME_PRESETS[id];
    const { name: _name, description: _description, ...colors } = preset;
    void _name;
    void _description;
    setTheme((prev) => ({
      ...colors,
      presetId: id,
      brandName: prev.brandName ?? null,
      logoUrl: prev.logoUrl ?? null,
      bannerUrl: prev.bannerUrl ?? null,
      tagline: prev.tagline || colors.tagline,
      eventLabel: prev.eventLabel || colors.eventLabel,
    }));
  };

  const setColor = (key: "primaryColor" | "accentColor" | "backgroundColor" | "secondaryColor", value: string) =>
    setTheme((prev) => ({ ...prev, [key]: value, presetId: "custom" }));

  const onLogo = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      toast.error("Logo hỗ trợ PNG, JPG hoặc WebP.");
      return;
    }
    setUploading(true);
    try {
      const url = await uploadAsset(file);
      if (url) {
        setTheme((prev) => ({ ...prev, logoUrl: url }));
        toast.success("Đã tải logo. Bấm Lưu giao diện để áp dụng.");
      }
    } finally {
      setUploading(false);
      if (logoRef.current) logoRef.current.value = "";
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await updateCampaign({ theme }, "Đã lưu giao diện.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <Card title="Chủ đề màu" icon={<Palette size={16} className="text-sky-600" />}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(Object.keys(THEME_PRESETS) as ThemePresetId[]).map((id) => {
              const preset = THEME_PRESETS[id];
              const active = theme.presetId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyPreset(id)}
                  aria-pressed={active}
                  className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
                    active ? "border-sky-400 bg-sky-50 ring-2 ring-sky-200" : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <span className="flex shrink-0 overflow-hidden rounded-xl ring-1 ring-black/10">
                    {[preset.backgroundColor, preset.primaryColor, preset.accentColor].map((c) => (
                      <span key={c} className="h-9 w-4" style={{ background: c }} />
                    ))}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-slate-900">{THEME_LABELS[id]}</span>
                    <span className="line-clamp-1 block text-[11px] text-slate-500">{preset.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ["primaryColor", "Màu chính"],
                ["accentColor", "Màu nhấn"],
                ["secondaryColor", "Màu phụ"],
                ["backgroundColor", "Nền LED"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block">
                <span className="mb-1 block text-[11px] font-semibold text-slate-600">{label}</span>
                <span className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5">
                  <input
                    type="color"
                    value={theme[key]}
                    onChange={(e) => setColor(key, e.target.value)}
                    aria-label={label}
                    className="h-8 w-8 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent"
                  />
                  <span className="font-mono text-[11px] text-slate-600 uppercase">{theme[key]}</span>
                </span>
              </label>
            ))}
          </div>
        </Card>

        <Card title="Nhận diện thương hiệu" icon={<ImageIcon size={16} className="text-sky-600" />}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Tên thương hiệu</span>
              <input
                value={theme.brandName ?? ""}
                onChange={(e) => setTheme({ ...theme, brandName: e.target.value })}
                placeholder="VD: Medtronic Vietnam"
                maxLength={80}
                className="admin-field w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Nhãn sự kiện</span>
              <input
                value={theme.eventLabel ?? ""}
                onChange={(e) => setTheme({ ...theme, eventLabel: e.target.value })}
                placeholder="YEAR END PARTY"
                maxLength={60}
                className="admin-field w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Khẩu hiệu</span>
              <input
                value={theme.tagline ?? ""}
                onChange={(e) => setTheme({ ...theme, tagline: e.target.value })}
                maxLength={140}
                className="admin-field w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {theme.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={theme.logoUrl} alt="Logo" className="h-full w-full object-contain p-1" />
              ) : (
                <ImageIcon size={20} className="text-slate-300" />
              )}
            </div>
            <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void onLogo(e.target.files?.[0])} />
            <button
              type="button"
              onClick={() => logoRef.current?.click()}
              disabled={uploading}
              className="flex items-center gap-1.5 rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-bold text-sky-700 hover:bg-sky-50 disabled:opacity-50"
            >
              {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} Tải logo
            </button>
            {theme.logoUrl && (
              <button
                type="button"
                onClick={() => setTheme({ ...theme, logoUrl: null })}
                className="flex items-center gap-1 rounded-xl px-2 py-2 text-xs font-semibold text-slate-500 hover:text-red-600"
              >
                <X size={13} /> Bỏ logo
              </button>
            )}
            <p className="w-full text-[11px] text-slate-500">PNG nền trong suốt hiển thị đẹp nhất trên nền màu.</p>
          </div>
        </Card>
      </div>

      <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Xem trước</p>
        <ThemePreview theme={theme} title={detail.campaign.title} />
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || saving}
          className="admin-primary flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold disabled:opacity-50"
        >
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          {dirty ? "Lưu giao diện" : "Đã lưu"}
        </button>
      </div>
    </div>
  );
}

function ThemePreview({ theme, title }: { theme: CampaignTheme; title: string }) {
  return (
    <div
      className="overflow-hidden rounded-3xl p-4 shadow-xl ring-1 ring-black/10"
      style={{ background: `radial-gradient(circle at 20% 0%, ${theme.primaryColor}, ${theme.backgroundColor} 70%)` }}
    >
      <div className="flex items-center gap-2">
        {theme.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={theme.logoUrl} alt="" className="h-8 w-8 rounded-lg bg-white/90 object-contain p-0.5" />
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: theme.accentColor }}>
            <Trophy size={16} color={theme.backgroundColor} />
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-[10px] font-bold tracking-[0.2em] uppercase" style={{ color: theme.accentColor }}>
            {theme.eventLabel || "EVENT"}
          </span>
          <span className="block truncate text-xs font-semibold text-white/90">{theme.brandName || "Tên thương hiệu"}</span>
        </span>
      </div>
      <p className="mt-4 text-lg leading-tight font-black text-white">{title}</p>
      <p className="mt-1 text-xs text-white/75">{theme.tagline}</p>
      <div className="mt-4 rounded-2xl p-3 shadow" style={{ background: theme.surfaceColor, color: theme.textColor }}>
        <p className="text-[11px] font-semibold" style={{ color: theme.mutedTextColor }}>
          Mã nhân viên
        </p>
        <div className="mt-1 rounded-lg border border-black/10 bg-white px-2 py-1.5 font-mono text-xs text-slate-400">MDT00123</div>
        <div
          className="mt-2 rounded-lg py-2 text-center text-xs font-black"
          style={{ background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`, color: "#fff" }}
        >
          Vào chơi
        </div>
      </div>
      <div className="mt-3 space-y-1.5">
        {["Nguyễn Văn A", "Trần Thị B"].map((name, i) => (
          <div key={name} className="flex items-center gap-2 rounded-xl bg-white/10 px-2.5 py-1.5 text-xs text-white">
            <span className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black" style={{ background: theme.accentColor, color: theme.backgroundColor }}>
              {i + 1}
            </span>
            <span className="flex-1 truncate">{name}</span>
            <span className="font-black" style={{ color: theme.accentColor }}>
              {i === 0 ? "2.450" : "1.980"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
