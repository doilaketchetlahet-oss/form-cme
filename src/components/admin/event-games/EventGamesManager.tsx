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
  Trash2,
  Trophy,
  Upload,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useConfirm } from "@/lib/ui/confirm";
import { fetchEventGameLeaderboard, subscribeEventGames, type EventGameLeaderboardSnapshot } from "@/lib/event-games/realtime";
import {
  DEFAULT_EVENT_GAMES_SHORT_HOST,
  buildEventGamePublicUrl,
  getConfiguredEventGamesOrigin,
  normalizeEventGamesOrigin,
} from "@/lib/event-games/urls";
import type { StationLeaderboardEntry } from "@/lib/server/event-games";
import {
  DEFAULT_CAMPAIGN_THEME,
  THEME_BACKGROUNDS,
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

const SURFACE_CARD = "rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20";

const BTN_PRIMARY =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-600 px-3.5 text-sm font-medium text-white transition-colors hover:bg-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation]";

const BTN_SECONDARY =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation]";

const BTN_DESTRUCTIVE =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-rose-200 bg-white px-3.5 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation]";

const KEYCAP_CODE =
  "inline-flex items-center rounded-md border border-slate-200/80 bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700";

const NEUTRAL_TAG =
  "inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600";

const CAMPAIGN_STATUS: Record<CampaignStatus, { label: string; tone: string; activeBtn: string; dot: string }> = {
  draft: {
    label: "Nháp",
    tone: "bg-slate-100 text-slate-600 ring-slate-500/15",
    activeBtn: "border-slate-400 bg-slate-100/80 text-slate-900 ring-1 ring-slate-400/30",
    dot: "bg-slate-400",
  },
  open: {
    label: "Đang mở",
    tone: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    activeBtn: "border-emerald-500 bg-emerald-50/70 text-emerald-800 ring-1 ring-emerald-500/25",
    dot: "bg-emerald-500",
  },
  paused: {
    label: "Tạm dừng",
    tone: "bg-amber-50 text-amber-800 ring-amber-600/20",
    activeBtn: "border-amber-500 bg-amber-50/70 text-amber-900 ring-1 ring-amber-500/25",
    dot: "bg-amber-500",
  },
  closed: {
    label: "Đã đóng",
    tone: "bg-rose-50 text-rose-700 ring-rose-600/20",
    activeBtn: "border-rose-400 bg-rose-50/70 text-rose-800 ring-1 ring-rose-400/25",
    dot: "bg-rose-500",
  },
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
    hint: "Ai có link đều chơi được bằng mã và họ tên tự nhập. Không cần danh sách.",
  },
};

const STATION_STATUS_TONE: Record<StationStatus, string> = {
  open: "bg-emerald-700 text-white",
  paused: "bg-amber-700 text-white",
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
    toast.success("Đã sao chép đường dẫn");
  } catch {
    toast.error("Trình duyệt không cho sao chép, hãy copy thủ công");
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
      return { ok: false, status: 0, data: { error: "Không kết nối được máy chủ" } } as ApiResult<never>;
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
          toast.error(apiError(res, "Không tải được chiến dịch"));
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
      toast.error("Mã chiến dịch gồm 3–24 ký tự A–Z, 0–9 hoặc dấu gạch ngang");
      return;
    }
    setCreating(seedYepTet ? "seed" : "blank");
    try {
      const res = await api<{ campaign?: EventGameCampaign }>("/api/admin/event-games", {
        method: "POST",
        body: { title, ...(code ? { code } : {}), seedYepTet },
      });
      if (!res.ok || !res.data.campaign) {
        toast.error(apiError(res, "Không tạo được chiến dịch"));
        return;
      }
      toast.success(
        seedYepTet
          ? `Đã tạo ${res.data.campaign.code} với 3 game YEP Tết sẵn sàng`
          : `Đã tạo chiến dịch ${res.data.campaign.code}`,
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
        toast.error(apiError(res, "Không lưu được thay đổi"));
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
      toast.error(apiError(res, "Không xoá được chiến dịch"));
      return;
    }
    toast.success("Đã xoá chiến dịch");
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
        toast.error(apiError(res, "Tải ảnh thất bại"));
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

        <section className={`${SURFACE_CARD} mb-5 overflow-hidden`}>
          <div className="grid grid-cols-1 gap-0 lg:grid-cols-[1.3fr_1fr]">
            <div className="p-5 sm:p-6">
              <h2 className="text-base font-semibold text-slate-900">Tạo chiến dịch mới</h2>
              <p className="mt-1 text-xs text-slate-500">
                Một chiến dịch gom một chuỗi mini-game dùng chung mã nhân viên và một bảng xếp hạng tổng
              </p>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px]">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">Tên chiến dịch</span>
                  <input
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    maxLength={160}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600">Mã (tuỳ chọn)</span>
                  <input
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24))}
                    placeholder="Tự sinh"
                    className={`${INPUT_CLASS} font-mono uppercase`}
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void createCampaign(true)}
                  disabled={creating !== null}
                  className={`${BTN_PRIMARY} flex-1`}
                >
                  {creating === "seed" ? (
                    <Loader2 size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
                  )}
                  Tạo mẫu YEP Tết (3 Game)
                </button>
                <button
                  type="button"
                  onClick={() => void createCampaign(false)}
                  disabled={creating !== null}
                  className={BTN_SECONDARY}
                >
                  {creating === "blank" ? (
                    <Loader2 size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <LayoutGrid size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" />
                  )}
                  Tạo chiến dịch trống
                </button>
              </div>
            </div>
            <div className="border-t border-slate-200/70 bg-slate-50/80 p-5 sm:p-6 lg:border-t-0 lg:border-l">
              <p className="text-xs font-medium text-slate-500">Mẫu YEP Tết gồm</p>
              <ul className="mt-3 space-y-3">
                {(
                  [
                    [ListChecks, "Game 1 · Tết Quiz", "15 câu trắc nghiệm, 10 giây mỗi câu"],
                    [Gift, "Game 2 · Săn lì xì online", "Lắc hoặc chạm mở 1 bao, điểm hoặc hệ số x1.5 – x2"],
                    [Brain, "Game 3 · Thử tài ghi nhớ", "Quan sát tranh 60 giây và trả lời 5 câu hỏi"],
                  ] as const
                ).map(([Icon, title, hint]) => (
                  <li key={title} className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-600">
                      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-slate-900">{title}</span>
                      <span className="block text-xs text-slate-500">{hint}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className={`${SURFACE_CARD} overflow-hidden`}>
          <div className="flex items-center justify-between border-b border-slate-200/70 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900 tabular-nums">Chiến dịch ({campaigns.length})</h2>
            <button
              type="button"
              onClick={() => void loadList()}
              title="Tải lại danh sách"
              aria-label="Tải lại danh sách"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation]"
            >
              <RefreshCw size={16} strokeWidth={1.75} className={listLoading ? "animate-spin" : ""} aria-hidden="true" />
            </button>
          </div>
          {listLoading && campaigns.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-slate-400" aria-hidden="true" />
              <span>Đang tải danh sách</span>
            </div>
          ) : campaigns.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">
              Chưa có chiến dịch nào. Bấm <span className="font-medium text-slate-700">Tạo mẫu YEP Tết (3 Game)</span> để khởi tạo ngay.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200/70">
              {campaigns.map((c) => {
                const status = CAMPAIGN_STATUS[c.status] ?? CAMPAIGN_STATUS.draft;
                const theme = mergeTheme(c.theme);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => openCampaign(c.id)}
                      className="flex w-full cursor-pointer flex-col gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500/40 sm:flex-row sm:items-center sm:gap-4 [touch-action:manipulation]"
                    >
                      <span
                        className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50 sm:flex"
                        aria-hidden="true"
                      >
                        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: theme.primaryColor }} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className={KEYCAP_CODE}>{c.code}</span>
                          <span className="truncate text-sm font-semibold text-slate-900">{c.title}</span>
                        </span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-2">
                          <StatusBadge status={c.status} label={status.label} />
                          <span className={NEUTRAL_TAG}>
                            {IDENTITY_MODES[c.identity_mode]?.short ?? c.identity_mode}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-4 text-xs text-slate-500 tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <Users size={16} strokeWidth={1.75} className="text-slate-400" aria-hidden="true" />
                          <span className="font-medium text-slate-800">{summaryCount(c, "players").toLocaleString("vi-VN")}</span> người chơi
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <LayoutGrid size={16} strokeWidth={1.75} className="text-slate-400" aria-hidden="true" />
                          <span className="font-medium text-slate-800">{summaryCount(c, "stations").toLocaleString("vi-VN")}</span> game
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
          Khởi tạo lần đầu: chạy <span className="font-mono text-slate-700">supabase/event-games.sql</span> hoặc{" "}
          <span className="font-mono text-slate-700">node scripts/setup-event-games.cjs</span>
        </p>
      </div>
    );
  }

  /* ───── Workspace ───── */

  const campaign = detail?.campaign;

  return (
    <div data-lp-root="" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <button
            type="button"
            onClick={closeCampaign}
            className="mb-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-md text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation]"
          >
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" /> Tất cả chiến dịch
          </button>
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            <span className="break-words">{campaign?.title ?? "Đang tải"}</span>
          </h1>
          {campaign && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className={KEYCAP_CODE}>{campaign.code}</span>
              <StatusBadge status={campaign.status} label={CAMPAIGN_STATUS[campaign.status]?.label ?? campaign.status} />
              <span className={NEUTRAL_TAG}>{IDENTITY_MODES[campaign.identity_mode]?.label}</span>
            </div>
          )}
        </div>
        {campaign && (
          <a
            href={buildEventGamePublicUrl(campaign.code, "/board", { customDomain: campaign.settings?.customDomain })}
            target="_blank"
            rel="noopener"
            className={BTN_SECONDARY}
          >
            <MonitorPlay size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" /> Màn hình LED
          </a>
        )}
      </header>

      <nav
        className="mb-5 flex items-center gap-1 overflow-x-auto border-b border-slate-200"
        role="tablist"
        aria-label="Khu vực quản lý"
      >
        {(
          [
            ["overview", "Tổng quan & QR", QrCode],
            ["stations", `Mini-game (${detail?.stations.length ?? 0})`, LayoutGrid],
            ["players", "Người chơi & Đối chiếu", Users],
            ["leaderboard", "Xếp hạng & Excel", Trophy],
            ["branding", "Giao diện", Palette],
          ] as const
        ).map(([key, label, Icon]) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(key)}
              className={`-mb-px inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation] ${
                active
                  ? "border-sky-600 font-medium text-sky-700"
                  : "border-transparent font-normal text-slate-500 hover:border-slate-300 hover:text-slate-800"
              }`}
            >
              <Icon
                size={16}
                strokeWidth={1.75}
                className={active ? "text-sky-600" : "text-slate-400"}
                aria-hidden="true"
              />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {!detail ? (
        <div className={`${SURFACE_CARD} flex items-center justify-center gap-2 py-16 text-sm text-slate-500`}>
          {detailLoading ? (
            <>
              <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-slate-400" aria-hidden="true" />
              <span>Đang tải chiến dịch</span>
            </>
          ) : (
            <button
              type="button"
              onClick={() => selectedId && void loadDetail(selectedId)}
              className="cursor-pointer font-medium text-sky-700 hover:text-sky-800"
            >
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
      <p className="text-xs font-medium text-slate-500">Công cụ</p>
      <h1 className="font-display mt-1 text-2xl font-semibold tracking-tight text-slate-900">Mini-game sự kiện</h1>
      <p className="mt-1 max-w-2xl text-sm text-slate-600">
        Chuỗi game Quiz, Săn lì xì và Thử tài ghi nhớ cho YEP/Gala. Nhân viên quét QR, nhập mã định danh và cộng điểm vào một bảng xếp hạng chung trên màn hình LED.
      </p>
    </header>
  );
}

function StatusBadge({ status, label }: { status: CampaignStatus; label: string }) {
  const meta = CAMPAIGN_STATUS[status] ?? CAMPAIGN_STATUS.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${meta.tone}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function Card({
  title,
  aside,
  children,
  className = "",
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`${SURFACE_CARD} p-4 sm:p-5 ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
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
  accentLive,
}: {
  title: string;
  subtitle?: string;
  url: string;
  fileName: string;
  children?: React.ReactNode;
  accentLive?: boolean;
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
    <div
      className={`flex flex-col rounded-lg border border-slate-200/80 bg-white p-4 ${
        accentLive ? "border-t-2 border-t-sky-600" : ""
      }`}
    >
      <div className="flex gap-4">
        <div className="h-28 w-28 shrink-0 overflow-hidden rounded-lg border border-slate-200/80 bg-white p-1.5">
          {dataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={dataUrl} alt={`QR ${title}`} className="h-full w-full" />
          ) : (
            <div className="flex h-full items-center justify-center">
              <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-slate-400" aria-hidden="true" />
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold text-slate-900">{title}</p>
            {accentLive && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                Trực tiếp
              </span>
            )}
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          <p className="mt-1.5 truncate font-mono text-xs text-sky-700" title={url}>
            {url}
          </p>
          <div className="mt-auto flex flex-wrap gap-2 pt-3">
            <a
              href={url}
              target="_blank"
              rel="noopener"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation]"
            >
              <ExternalLink size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" /> Mở
            </a>
            <button
              type="button"
              onClick={() => void copyText(url)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation]"
            >
              <Copy size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" /> Copy
            </button>
            {dataUrl && (
              <a
                href={dataUrl}
                download={`${fileName}.png`}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-sky-600 px-2.5 text-xs font-medium text-white transition-colors hover:bg-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation]"
              >
                <Download size={16} strokeWidth={1.75} aria-hidden="true" /> Tải QR
              </a>
            )}
          </div>
        </div>
      </div>
      {children && <div className="mt-3 border-t border-slate-200/70 pt-3">{children}</div>}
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
    <div
      className="flex gap-1 rounded-lg border border-slate-200/80 bg-slate-50/80 p-1"
      role="radiogroup"
      aria-label="Trạng thái game"
    >
      {(Object.keys(STATION_STATUS_LABELS) as StationStatus[]).map((key) => {
        const active = status === key;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => status !== key && onChange(key)}
            className={`flex-1 cursor-pointer rounded-md font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation] ${
              size === "md" ? "px-3 py-1.5 text-xs" : "px-2 py-1 text-xs"
            } ${active ? STATION_STATUS_TONE[key] : "text-slate-600 hover:bg-white hover:text-slate-900"}`}
          >
            {STATION_STATUS_LABELS[key]}
          </button>
        );
      })}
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
        toast.error(apiError(res, "Không đổi được trạng thái game"));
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
  const [domainInput, setDomainInput] = useState(
    (campaign.settings?.customDomain ?? "").replace(/^https?:\/\//i, ""),
  );
  const [saving, setSaving] = useState<string | null>(null);
  const { busyId, setStatus } = useStationStatus(api, campaign.id, reload);

  const envOrigin = getConfiguredEventGamesOrigin();
  const customDomain = campaign.settings?.customDomain ?? null;
  const hubUrl = buildEventGamePublicUrl(campaign.code, "", { customDomain });
  const boardUrl = buildEventGamePublicUrl(campaign.code, "/board", { customDomain });
  const dirty = title !== campaign.title || subtitle !== (campaign.subtitle ?? "");
  const isPhilaoShort =
    normalizeEventGamesOrigin(customDomain) === `https://${DEFAULT_EVENT_GAMES_SHORT_HOST}` ||
    (!customDomain && envOrigin === `https://${DEFAULT_EVENT_GAMES_SHORT_HOST}`);

  const saveDomain = async (nextRaw: string | null) => {
    if (nextRaw === null || !nextRaw.trim()) {
      setDomainInput("");
      await run(
        "domain",
        { settings: { ...(campaign.settings ?? {}), customDomain: null } },
        envOrigin ? `Đã dùng tên miền mặc định (${envOrigin.replace(/^https?:\/\//i, "")})` : "Đã chuyển về tên miền hệ thống",
      );
      return;
    }
    const normalized = normalizeEventGamesOrigin(nextRaw);
    if (!normalized) {
      toast.error("Tên miền không hợp lệ (ví dụ: game.philao.com)");
      return;
    }
    setDomainInput(normalized.replace(/^https?:\/\//i, ""));
    await run(
      "domain",
      { settings: { ...(campaign.settings ?? {}), customDomain: normalized } },
      `Đã đổi QR sang link ngắn ${normalized.replace(/^https?:\/\//i, "")}`,
    );
  };

  const totalPlayers = counts?.players ?? 0;
  const matchedPlayers = counts?.matched ?? 0;
  const unmatchedPlayers = counts?.unmatched ?? 0;
  const openStations = stations.filter((s) => s.status === "open").length;

  const stats = [
    {
      label: "Người chơi",
      value: counts?.players !== undefined ? counts.players.toLocaleString("vi-VN") : "—",
      context: totalPlayers > 0 ? "Đã tham gia chơi" : "Chưa có người tham gia",
      accent: false,
    },
    {
      label: "Khớp Excel",
      value: counts?.matched !== undefined ? counts.matched.toLocaleString("vi-VN") : "—",
      context:
        counts?.players !== undefined && totalPlayers > 0
          ? `${matchedPlayers.toLocaleString("vi-VN")}/${totalPlayers.toLocaleString("vi-VN")} khớp danh sách Excel`
          : "Chưa đối chiếu danh sách",
      accent: false,
    },
    {
      label: "Chờ đối chiếu",
      value: counts?.unmatched !== undefined ? counts.unmatched.toLocaleString("vi-VN") : "—",
      context: unmatchedPlayers > 0 ? "Cần BTC duyệt thủ công" : "Không có mã cần duyệt",
      accent: unmatchedPlayers > 0,
    },
    {
      label: "Số game",
      value: stations.length.toLocaleString("vi-VN"),
      context: `${openStations.toLocaleString("vi-VN")}/${stations.length.toLocaleString("vi-VN")} game đang mở`,
      accent: false,
    },
  ];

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
        {stats.map((stat) => (
          <div key={stat.label} className={`${SURFACE_CARD} flex flex-col justify-between p-4`}>
            <p className="text-xs font-medium text-slate-500">{stat.label}</p>
            <p className={`mt-1 text-2xl font-semibold tabular-nums ${stat.accent ? "text-amber-700" : "text-slate-900"}`}>
              {stat.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">{stat.context}</p>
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
                  className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation] ${
                    active ? meta.activeBtn : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${meta.dot}`} aria-hidden="true" />
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2.5 text-xs text-slate-500">
            Chỉ trạng thái <span className="font-medium text-slate-700">Đang mở</span> cho phép người chơi mới tham gia. Tạm dừng hoặc Đóng vẫn cho người đã vào xem kết quả.
          </p>

          <div className="mt-4 space-y-4 border-t border-slate-200/70 pt-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Tên chiến dịch</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} className={INPUT_CLASS} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Dòng phụ</span>
              <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} maxLength={240} className={INPUT_CLASS} />
            </label>
            <button
              type="button"
              disabled={!dirty || !title.trim() || saving !== null}
              onClick={() => void run("info", { title: title.trim(), subtitle: subtitle.trim() }, "Đã lưu thông tin chiến dịch")}
              className={BTN_PRIMARY}
            >
              {saving === "info" ? (
                <Loader2 size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
              ) : (
                <Save size={16} strokeWidth={1.75} aria-hidden="true" />
              )}
              Lưu thông tin
            </button>
          </div>
        </Card>

        <Card title="Cách xác định người chơi">
          <div className="space-y-2.5" role="radiogroup" aria-label="Chế độ định danh">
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
                  className={`flex w-full cursor-pointer items-start gap-3 rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation] ${
                    active
                      ? "border-sky-600 bg-sky-50/60 ring-1 ring-sky-600/20"
                      : "border-slate-200/80 bg-white hover:border-slate-300"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                      active ? "border-sky-600" : "border-slate-300"
                    }`}
                    aria-hidden="true"
                  >
                    {active && <span className="h-2 w-2 rounded-full bg-sky-600" />}
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
                      <span>{meta.label}</span>
                      {key === "hybrid" && (
                        <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-600/20">
                          Khuyên dùng
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">{meta.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      <Card
        title="QR & đường dẫn điều khiển"
        aside={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => void saveDomain(DEFAULT_EVENT_GAMES_SHORT_HOST)}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors [touch-action:manipulation] ${
                isPhilaoShort
                  ? "border-sky-600 bg-sky-50 text-sky-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
              data-testid="qr-domain-philao"
            >
              <span>{DEFAULT_EVENT_GAMES_SHORT_HOST}</span>
              <span className="rounded bg-white/80 px-1 py-0.5 text-[10px] text-slate-500 ring-1 ring-inset ring-slate-200">
                Link ngắn
              </span>
            </button>
            {customDomain ? (
              <button
                type="button"
                disabled={saving !== null}
                onClick={() => void saveDomain(null)}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 [touch-action:manipulation]"
                data-testid="qr-domain-default"
              >
                Dùng mặc định
              </button>
            ) : null}
          </div>
        }
      >
        <div className="mb-4 flex flex-col gap-2 rounded-lg border border-slate-200/70 bg-slate-50/70 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-700">Tên miền riêng cho mã QR (link ngắn)</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {envOrigin
                ? `Mặc định toàn hệ thống: ${envOrigin.replace(/^https?:\/\//i, "")} — có thể đổi riêng cho chiến dịch này`
                : `Nhập tên miền đã trỏ về Vercel (VD: ${DEFAULT_EVENT_GAMES_SHORT_HOST}) để QR dùng link ngắn /${campaign.code}`}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <input
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              placeholder={DEFAULT_EVENT_GAMES_SHORT_HOST}
              aria-label="Tên miền riêng cho mã QR"
              className="h-9 w-48 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              data-testid="qr-domain-input"
            />
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => void saveDomain(domainInput.trim() || null)}
              className={BTN_SECONDARY}
              data-testid="qr-domain-save"
            >
              {saving === "domain" ? (
                <Loader2 size={14} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
              ) : null}
              Áp dụng
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <QrCard
            title="Trang chủ chuỗi game"
            subtitle="In QR ở lối vào để người chơi nhập mã một lần và chơi lần lượt các game"
            url={hubUrl}
            fileName={`qr-${campaign.code}-trang-chu`}
          />
          <QrCard
            title="Màn hình LED bảng xếp hạng"
            subtitle="Mở trên máy tính nối LED hoặc TV hội trường ở chế độ toàn màn hình F11"
            url={boardUrl}
            fileName={`qr-${campaign.code}-led`}
            accentLive
          />
        </div>
        <h3 className="mt-5 mb-3 text-xs font-medium text-slate-500">Từng game riêng</h3>
        {stations.length === 0 ? (
          <p className="rounded-lg border border-slate-200/70 bg-slate-50/80 px-4 py-6 text-center text-sm text-slate-500">
            Chưa có game nào. Thêm game ở tab Mini-game.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {stations.map((s, i) => (
              <QrCard
                key={s.id}
                title={`G${i + 1}. ${s.title}`}
                subtitle={GAME_TYPE_LABELS[s.game_type]}
                url={buildEventGamePublicUrl(campaign.code, `/${s.slug}`, { customDomain })}
                fileName={`qr-${campaign.code}-${s.slug}`}
              >
                <StationStatusSwitch status={s.status} disabled={busyId === s.id} onChange={(next) => void setStatus(s, next)} />
              </QrCard>
            ))}
          </div>
        )}
      </Card>

      <section className="rounded-xl border border-rose-200/80 bg-rose-50/30 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-rose-700">Xoá chiến dịch</h2>
            <p className="mt-0.5 text-xs text-rose-700/80">Xoá vĩnh viễn toàn bộ game, người chơi và điểm số</p>
          </div>
          <button type="button" onClick={onDelete} className={BTN_DESTRUCTIVE}>
            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" /> Xoá chiến dịch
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
        [
          cfg.allowShake !== false && cfg.interactionMode !== "tap_only" ? "Lắc" : null,
          cfg.allowTap !== false && cfg.interactionMode !== "shake_only" ? "Chạm" : null,
        ]
          .filter(Boolean)
          .join(" + "),
      ].filter(Boolean),
    };
  }
  const cfg = station.config as QuizConfig | MemoryQuizConfig;
  const items = [
    `${cfg.questions.length} câu hỏi`,
    `${cfg.timePerQuestionSec}s/câu`,
    `${cfg.pointsPerCorrect.toLocaleString("vi-VN")} điểm/câu`,
  ];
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
      toast.error(apiError(res, "Không lưu được game"));
      return false;
    }
    toast.success(value.id ? "Đã lưu game" : "Đã thêm game");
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
      toast.error(apiError(res, "Không xoá được game"));
      return;
    }
    toast.success("Đã xoá game");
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
        toast.error(apiError(res, "Không đổi được thứ tự"));
        return;
      }
      await reload();
    } finally {
      setReordering(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className={`${SURFACE_CARD} flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5`}>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Thiết lập mini-game</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Thứ tự game quyết định hiển thị trên trang chủ và phạm vi hệ số Các game trước đó
          </p>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setAddOpen((v) => !v)}
            aria-expanded={addOpen}
            className={BTN_PRIMARY}
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Thêm game
          </button>
          {addOpen && (
            <div className="absolute right-0 z-20 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200/80 bg-white p-1.5 shadow-lg">
              {(Object.keys(GAME_TYPE_LABELS) as GameType[]).map((type) => {
                const Icon = GAME_ICONS[type];
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => startAdd(type)}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 [touch-action:manipulation]"
                  >
                    <Icon size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" />
                    <span>{GAME_TYPE_LABELS[type]}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {stations.length === 0 ? (
        <p className={`${SURFACE_CARD} px-4 py-14 text-center text-sm text-slate-500`}>
          Chưa có game nào. Bấm Thêm game để bắt đầu.
        </p>
      ) : (
        <ol className="space-y-3">
          {stations.map((station, index) => {
            const Icon = GAME_ICONS[station.game_type];
            const summary = stationSummary(station);
            return (
              <li key={station.id} className={`${SURFACE_CARD} p-4 sm:p-5`}>
                <div className="flex flex-col gap-4 md:flex-row md:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="flex shrink-0 flex-col items-center gap-1.5">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50 text-slate-600">
                        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <span className="font-mono text-xs font-medium text-slate-500 tabular-nums">G{index + 1}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-slate-900">{station.title}</p>
                      {station.subtitle && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{station.subtitle}</p>}
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        <span className={NEUTRAL_TAG}>{GAME_TYPE_LABELS[station.game_type]}</span>
                        {summary.scoring && <span className={NEUTRAL_TAG}>{summary.scoring}</span>}
                        {summary.items.map((item) => (
                          <span
                            key={item}
                            className="inline-flex items-center rounded-md border border-slate-200/80 bg-white px-2 py-0.5 text-xs text-slate-600 tabular-nums"
                          >
                            {item}
                          </span>
                        ))}
                        <span className={KEYCAP_CODE}>/{station.slug}</span>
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
                        className={`${BTN_SECONDARY} flex-1`}
                      >
                        <Pencil size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" /> Chỉnh sửa
                      </button>
                      <button
                        type="button"
                        title="Chuyển game lên"
                        aria-label="Chuyển game lên"
                        disabled={index === 0 || reordering}
                        onClick={() => void move(index, -1)}
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-40 [touch-action:manipulation]"
                      >
                        <ArrowUp size={16} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Chuyển game xuống"
                        aria-label="Chuyển game xuống"
                        disabled={index === stations.length - 1 || reordering}
                        onClick={() => void move(index, 1)}
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-40 [touch-action:manipulation]"
                      >
                        <ArrowDown size={16} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Xoá game"
                        aria-label="Xoá game"
                        onClick={() => void remove(station)}
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30 [touch-action:manipulation]"
                      >
                        <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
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
        toast.error("Không tải được bảng xếp hạng");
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
        toast.error("Không đọc được dữ liệu để xuất");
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
      toast.success(`Đã xuất ${snap.leaderboard.length.toLocaleString("vi-VN")} người chơi`);
    } catch (error) {
      console.error(error);
      toast.error("Xuất Excel thất bại");
    } finally {
      setExporting(false);
    }
  };

  const selectedStation = stations.find((s) => s.id === view);

  return (
    <div className="space-y-4">
      <section className={`${SURFACE_CARD} p-4 sm:p-5`}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200/80 bg-slate-50/80 p-1"
            role="tablist"
            aria-label="Lọc bảng xếp hạng"
          >
            {[{ id: "total", label: "Tổng điểm" }, ...stations.map((s, i) => ({ id: s.id, label: `G${i + 1}. ${s.title}` }))].map(
              (item) => {
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setView(item.id)}
                    className={`max-w-[220px] shrink-0 cursor-pointer truncate rounded-md px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation] ${
                      active
                        ? "bg-white font-medium text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                        : "font-normal text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              },
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50">
              <input
                type="checkbox"
                checked={auto}
                onChange={(e) => setAuto(e.target.checked)}
                className="h-4 w-4 cursor-pointer accent-sky-600"
              />
              <span>Tự làm mới</span>
            </label>
            <button type="button" onClick={() => void refresh()} disabled={loading} className={BTN_SECONDARY}>
              <RefreshCw
                size={16}
                strokeWidth={1.75}
                className={`text-slate-500 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Làm mới
            </button>
            <a
              href={buildEventGamePublicUrl(campaign.code, "/board", { customDomain: campaign.settings?.customDomain })}
              target="_blank"
              rel="noopener"
              className={BTN_SECONDARY}
            >
              <MonitorPlay size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" /> Mở LED
            </a>
            <button type="button" onClick={() => void exportExcel()} disabled={exporting} className={BTN_PRIMARY}>
              {exporting ? (
                <Loader2 size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
              ) : (
                <FileSpreadsheet size={16} strokeWidth={1.75} aria-hidden="true" />
              )}
              Xuất Excel (.xlsx)
            </button>
          </div>
        </div>
        {snapshot && (
          <p className="mt-3 text-xs text-slate-500 tabular-nums">
            {(selectedStation ? snapshot.stationTotalPlayers ?? stationEntries.length : snapshot.totalPlayers).toLocaleString("vi-VN")} người đã chơi
            {snapshot.rosterSize ? ` · ${snapshot.rosterSize.toLocaleString("vi-VN")} trong danh sách` : ""} · cập nhật{" "}
            {new Date(snapshot.updatedAt).toLocaleTimeString("vi-VN")}
          </p>
        )}
      </section>

      <section className={`${SURFACE_CARD} overflow-hidden`}>
        {!snapshot && loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500">
            <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-slate-400" aria-hidden="true" />
            <span>Đang tải bảng xếp hạng</span>
          </div>
        ) : (selectedStation ? stationEntries.length === 0 : entries.length === 0) ? (
          <p className="px-4 py-14 text-center text-sm text-slate-500">Chưa có người chơi nào ghi điểm</p>
        ) : selectedStation ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-200/70 bg-slate-50/80 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Hạng</th>
                  <th className="px-3 py-3 font-medium">Mã NV</th>
                  <th className="px-3 py-3 font-medium">Họ tên</th>
                  <th className="px-3 py-3 font-medium">Phòng ban</th>
                  {selectedStation.game_type !== "lucky_envelope" && <th className="px-3 py-3 text-right font-medium">Đúng</th>}
                  <th className="px-3 py-3 text-right font-medium">
                    {selectedStation.game_type === "lucky_envelope" ? "Phần thưởng" : "Điểm game"}
                  </th>
                  <th className="px-4 py-3 text-right font-medium">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {stationEntries.map((e) => (
                  <tr
                    key={e.playerId}
                    className={`transition-colors hover:bg-slate-50/80 ${e.rank <= 3 ? "bg-amber-50/25" : ""}`}
                  >
                    <td className="px-4 py-3">
                      <RankBadge rank={e.rank} />
                    </td>
                    <td className="px-3 py-3">
                      <span className={KEYCAP_CODE}>{e.employeeCode}</span>
                    </td>
                    <td className="max-w-[220px] truncate px-3 py-3 font-medium text-slate-900">
                      <span>{e.fullName || "—"}</span>
                      {e.status !== "completed" && (
                        <span className="ml-2 rounded-md bg-sky-50 px-1.5 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-600/20">
                          Đang chơi
                        </span>
                      )}
                    </td>
                    <td className="max-w-[160px] truncate px-3 py-3 text-slate-600">{e.department || "—"}</td>
                    {selectedStation.game_type !== "lucky_envelope" && (
                      <td className="px-3 py-3 text-right text-xs text-slate-600 tabular-nums">
                        {e.correctCount}/{e.totalQuestions}
                      </td>
                    )}
                    <td className="px-3 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      {selectedStation.game_type === "lucky_envelope" && e.rewardLabel
                        ? e.rewardLabel
                        : e.rawPoints.toLocaleString("vi-VN")}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                      {(e.elapsedMs / 1000).toFixed(1)}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-slate-200/70 bg-slate-50/80 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Hạng</th>
                  <th className="px-3 py-3 font-medium">Mã NV</th>
                  <th className="px-3 py-3 font-medium">Họ tên</th>
                  <th className="px-3 py-3 font-medium">Phòng ban</th>
                  {stations.map((s, i) => (
                    <th key={s.id} className="px-3 py-3 text-right font-medium tabular-nums" title={s.title}>
                      G{i + 1}
                    </th>
                  ))}
                  <th className="px-3 py-3 text-right font-medium">Hệ số</th>
                  <th className="px-3 py-3 text-right font-medium">Tổng</th>
                  <th className="px-4 py-3 text-right font-medium">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {entries.map((e) => {
                  const hasMultiplier = Boolean(e.multiplier && e.multiplier > 1);
                  return (
                    <tr
                      key={e.playerId}
                      className={`transition-colors hover:bg-slate-50/80 ${e.rank <= 3 ? "bg-amber-50/25" : ""}`}
                    >
                      <td className="px-4 py-3">
                        <RankBadge rank={e.rank} />
                      </td>
                      <td className="px-3 py-3">
                        <span className={KEYCAP_CODE}>{e.employeeCode}</span>
                      </td>
                      <td className="max-w-[220px] truncate px-3 py-3 font-medium text-slate-900">
                        <span>{e.fullName || "—"}</span>
                        {e.reconcileStatus === "unmatched" && (
                          <span className="ml-2 rounded-md bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
                            Chờ đối chiếu
                          </span>
                        )}
                      </td>
                      <td className="max-w-[160px] truncate px-3 py-3 text-slate-600">{e.department || "—"}</td>
                      {stations.map((s) => {
                        const sc = e.stationScores?.[s.id];
                        return (
                          <td
                            key={s.id}
                            className="px-3 py-3 text-right text-sm text-slate-700 tabular-nums"
                            title={sc?.rewardLabel ?? undefined}
                          >
                            {sc ? (
                              s.game_type === "lucky_envelope" && sc.rewardLabel ? (
                                sc.rewardLabel
                              ) : (
                                sc.rawPoints.toLocaleString("vi-VN")
                              )
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        );
                      })}
                      <td
                        className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                          hasMultiplier ? "font-medium text-slate-900" : "font-normal text-slate-400"
                        }`}
                      >
                        x{e.multiplier || 1}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-slate-900 tabular-nums">
                        {e.totalScore.toLocaleString("vi-VN")}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {(e.totalElapsedMs / 1000).toFixed(1)}s
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function RankBadge({ rank }: { rank: number }) {
  return (
    <span
      className={`inline-flex h-7 w-7 items-center justify-center rounded-md font-mono text-xs font-semibold tabular-nums ${
        rank === 1
          ? "bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-500/30"
          : rank === 2
            ? "bg-slate-200 text-slate-800 ring-1 ring-inset ring-slate-400/30"
            : rank === 3
              ? "bg-orange-100 text-orange-900 ring-1 ring-inset ring-orange-500/25"
              : "text-slate-500"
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
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);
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
      toast.error("Logo hỗ trợ PNG, JPG hoặc WebP");
      return;
    }
    setUploading(true);
    try {
      const url = await uploadAsset(file);
      if (url) {
        setTheme((prev) => ({ ...prev, logoUrl: url }));
        toast.success("Đã tải logo. Bấm Lưu giao diện để áp dụng");
      }
    } finally {
      setUploading(false);
      if (logoRef.current) logoRef.current.value = "";
    }
  };

  const onBanner = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      toast.error("Ảnh nền hỗ trợ PNG, JPG hoặc WebP");
      return;
    }
    setUploadingBanner(true);
    try {
      const url = await uploadAsset(file);
      if (url) {
        setTheme((prev) => ({ ...prev, bannerUrl: url }));
        toast.success("Đã tải ảnh nền. Bấm Lưu giao diện để áp dụng");
      }
    } finally {
      setUploadingBanner(false);
      if (bannerRef.current) bannerRef.current.value = "";
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await updateCampaign({ theme }, "Đã lưu giao diện");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <Card title="Chủ đề màu">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {(Object.keys(THEME_PRESETS) as ThemePresetId[]).map((id) => {
              const preset = THEME_PRESETS[id];
              const active = theme.presetId === id;
              const thumbBg = id !== "custom" ? THEME_BACKGROUNDS[id].led : null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyPreset(id)}
                  aria-pressed={active}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation] ${
                    active
                      ? "border-sky-600 bg-sky-50/60 ring-1 ring-sky-600/20"
                      : "border-slate-200/80 bg-white hover:border-slate-300"
                  }`}
                >
                  {thumbBg ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumbBg}
                      alt=""
                      className="h-10 w-14 shrink-0 rounded-md border border-slate-900/10 object-cover"
                    />
                  ) : (
                    <span className="flex shrink-0 overflow-hidden rounded-md border border-slate-900/10">
                      {[preset.backgroundColor, preset.primaryColor, preset.accentColor].map((c) => (
                        <span key={c} className="h-10 w-3.5" style={{ background: c }} />
                      ))}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-slate-900">{THEME_LABELS[id]}</span>
                    <span className="line-clamp-1 block text-xs text-slate-500">{preset.description}</span>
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
                <span className="mb-1.5 block text-xs font-medium text-slate-600">{label}</span>
                <span className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2">
                  <input
                    type="color"
                    value={theme[key]}
                    onChange={(e) => setColor(key, e.target.value)}
                    aria-label={label}
                    className="h-6 w-6 shrink-0 cursor-pointer rounded-md border-0 bg-transparent"
                  />
                  <span className="font-mono text-xs text-slate-600 uppercase">{theme[key]}</span>
                </span>
              </label>
            ))}
          </div>
        </Card>

        <Card title="Nhận diện thương hiệu">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Tên thương hiệu</span>
              <input
                value={theme.brandName ?? ""}
                onChange={(e) => setTheme({ ...theme, brandName: e.target.value })}
                placeholder="VD: Medtronic Vietnam"
                maxLength={80}
                className={INPUT_CLASS}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Nhãn sự kiện</span>
              <input
                value={theme.eventLabel ?? ""}
                onChange={(e) => setTheme({ ...theme, eventLabel: e.target.value })}
                placeholder="Year End Party"
                maxLength={60}
                className={INPUT_CLASS}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">Khẩu hiệu</span>
              <input
                value={theme.tagline ?? ""}
                onChange={(e) => setTheme({ ...theme, tagline: e.target.value })}
                maxLength={140}
                className={INPUT_CLASS}
              />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-200/70 pt-4">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border border-slate-200/80 bg-slate-50">
              {theme.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={theme.logoUrl} alt="Logo" className="h-full w-full object-contain p-1.5" />
              ) : (
                <ImageIcon size={16} strokeWidth={1.75} className="text-slate-400" aria-hidden="true" />
              )}
            </div>
            <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void onLogo(e.target.files?.[0])} />
            <button type="button" onClick={() => logoRef.current?.click()} disabled={uploading} className={BTN_SECONDARY}>
              {uploading ? (
                <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-slate-500" aria-hidden="true" />
              ) : (
                <Upload size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" />
              )}
              Tải logo
            </button>
            {theme.logoUrl && (
              <button
                type="button"
                onClick={() => setTheme({ ...theme, logoUrl: null })}
                className={BTN_DESTRUCTIVE}
              >
                <X size={16} strokeWidth={1.75} aria-hidden="true" /> Bỏ logo
              </button>
            )}
            <p className="w-full text-xs text-slate-500">PNG nền trong suốt hiển thị rõ nhất trên nền màu sự kiện</p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-200/70 pt-4">
            <div className="flex h-16 w-24 items-center justify-center overflow-hidden rounded-lg border border-slate-200/80 bg-slate-900">
              {theme.bannerUrl || (theme.presetId !== "custom" ? THEME_BACKGROUNDS[theme.presetId]?.led : null) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={theme.bannerUrl || (theme.presetId !== "custom" ? THEME_BACKGROUNDS[theme.presetId].led : "")}
                  alt="Ảnh nền"
                  className="h-full w-full object-cover"
                />
              ) : (
                <ImageIcon size={16} strokeWidth={1.75} className="text-slate-400" aria-hidden="true" />
              )}
            </div>
            <input ref={bannerRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void onBanner(e.target.files?.[0])} />
            <button type="button" onClick={() => bannerRef.current?.click()} disabled={uploadingBanner} className={BTN_SECONDARY}>
              {uploadingBanner ? (
                <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-slate-500" aria-hidden="true" />
              ) : (
                <Upload size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" />
              )}
              Tải ảnh nền riêng
            </button>
            {theme.bannerUrl && (
              <button
                type="button"
                onClick={() => setTheme({ ...theme, bannerUrl: null })}
                className={BTN_DESTRUCTIVE}
              >
                <X size={16} strokeWidth={1.75} aria-hidden="true" /> Dùng nền chủ đề
              </button>
            )}
            <p className="w-full text-xs text-slate-500">
              Mặc định dùng bộ ảnh nền minh hoạ theo chủ đề (Tết / Navy / Gala); tải ảnh riêng để thay cho cả Mobile và LED
            </p>
          </div>
        </Card>
      </div>

      <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <p className="text-xs font-medium text-slate-500">Xem trước</p>
        <ThemePreview theme={theme} title={detail.campaign.title} />
        <button type="button" onClick={() => void save()} disabled={!dirty || saving} className={`${BTN_PRIMARY} w-full`}>
          {saving ? (
            <Loader2 size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
          ) : (
            <Save size={16} strokeWidth={1.75} aria-hidden="true" />
          )}
          {dirty ? "Lưu giao diện" : "Đã lưu"}
        </button>
      </div>
    </div>
  );
}

function ThemePreview({ theme, title }: { theme: CampaignTheme; title: string }) {
  const previewBg =
    theme.bannerUrl || (theme.presetId !== "custom" ? THEME_BACKGROUNDS[theme.presetId]?.mobile : null);
  return (
    <div
      className="relative overflow-hidden rounded-xl border border-slate-900/10 p-4 shadow-[0_4px_16px_rgba(15,23,42,0.12)]"
      style={{ background: `radial-gradient(circle at 20% 0%, ${theme.primaryColor}, ${theme.backgroundColor} 72%)` }}
    >
      {previewBg ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewBg} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-0 bg-black/25" />
        </>
      ) : null}
      <div className="relative z-10">
      <div className="flex items-center gap-2.5">
        {theme.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={theme.logoUrl} alt="" className="h-8 w-8 rounded-lg bg-white/95 object-contain p-1" />
        ) : (
          <span
            className="flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ background: theme.accentColor }}
            aria-hidden="true"
          >
            <Trophy size={16} strokeWidth={1.75} color={theme.backgroundColor} />
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-xs font-medium" style={{ color: theme.accentColor }}>
            {theme.eventLabel || "Sự kiện"}
          </span>
          <span className="block truncate text-xs text-white/90">{theme.brandName || "Tên thương hiệu"}</span>
        </span>
      </div>
      <p className="mt-4 text-base leading-snug font-semibold text-white">{title}</p>
      <p className="mt-1 text-xs text-white/75">{theme.tagline}</p>
      <div className="mt-4 rounded-lg p-3 shadow-sm" style={{ background: theme.surfaceColor, color: theme.textColor }}>
        <p className="text-xs font-medium" style={{ color: theme.mutedTextColor }}>
          Mã nhân viên
        </p>
        <div className="mt-1.5 rounded-md border border-black/10 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-400">
          MDT00123
        </div>
        <div
          className="mt-2 rounded-md py-2 text-center text-xs font-semibold text-white"
          style={{ background: theme.primaryColor }}
        >
          Vào chơi
        </div>
      </div>
      <div className="mt-3 space-y-1.5">
        {["Nguyễn Minh Anh", "Trần Hoàng Phúc"].map((name, i) => (
          <div key={name} className="flex items-center gap-2 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white">
            <span
              className="flex h-5 w-5 items-center justify-center rounded-md font-mono text-xs font-semibold tabular-nums"
              style={{ background: theme.accentColor, color: theme.backgroundColor }}
            >
              {i + 1}
            </span>
            <span className="flex-1 truncate">{name}</span>
            <span className="font-semibold tabular-nums" style={{ color: theme.accentColor }}>
              {i === 0 ? "2.450" : "1.980"}
            </span>
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
