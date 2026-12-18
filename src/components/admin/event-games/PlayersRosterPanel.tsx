"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { useConfirm } from "@/lib/ui/confirm";
import { normalizeEmployeeCode } from "@/lib/event-games/scoring";
import type { EventGamePlayer, EventGameStation, ReconcileStatus } from "@/lib/event-games/types";

/* ───────────────────────── API contract shared with EventGamesManager ───────────────────────── */

export type ApiResult<T> = { ok: boolean; status: number; data: T & { error?: string; detail?: string; message?: string } };
export type EventGamesApi = <T = Record<string, unknown>>(
  path: string,
  init?: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown; formData?: FormData },
) => Promise<ApiResult<T>>;

export function apiError(result: ApiResult<unknown>, fallback: string) {
  return result.data?.detail || result.data?.message || result.data?.error || fallback;
}

/** Tóm tắt lượt chơi của một người ở một game (tên trường linh hoạt theo API). */
export type AttemptSummary = {
  stationId?: string;
  station_id?: string;
  status?: string;
  rawPoints?: number;
  raw_points?: number;
  score?: number;
  multiplierValue?: number | null;
  multiplier_value?: number | null;
  rewardLabel?: string | null;
  rewardResult?: { label?: string } | null;
  reward?: { label?: string } | null;
  reward_result?: { label?: string } | null;
  completedAt?: string | null;
  completed_at?: string | null;
};

export type RosterPlayer = EventGamePlayer & {
  attempts?: AttemptSummary[] | Record<string, AttemptSummary>;
  stationScores?: Record<string, AttemptSummary>;
};

export function getAttemptFor(player: RosterPlayer, stationId: string): AttemptSummary | null {
  const source = player.attempts ?? player.stationScores;
  if (!source) return null;
  if (Array.isArray(source)) {
    return source.find((a) => (a.stationId ?? a.station_id) === stationId) ?? null;
  }
  return source[stationId] ?? null;
}

export function attemptPoints(attempt: AttemptSummary | null) {
  if (!attempt) return null;
  return attempt.rawPoints ?? attempt.raw_points ?? attempt.score ?? 0;
}

export function attemptLabel(attempt: AttemptSummary | null) {
  if (!attempt) return null;
  return attempt.rewardLabel ?? attempt.rewardResult?.label ?? attempt.reward?.label ?? attempt.reward_result?.label ?? null;
}

export const RECONCILE_LABELS: Record<ReconcileStatus, { label: string; tone: string }> = {
  matched: { label: "Khớp Excel", tone: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" },
  unmatched: { label: "Tự điền – chờ đối chiếu", tone: "bg-amber-50 text-amber-800 ring-amber-600/20" },
  verified: { label: "Đã xác nhận", tone: "bg-sky-50 text-sky-700 ring-sky-600/20" },
  pending: { label: "Chưa tham gia", tone: "bg-slate-100 text-slate-600 ring-slate-500/15" },
};

const SURFACE_CARD = "rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20";

const BTN_PRIMARY =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-600 px-3.5 text-sm font-medium text-white transition-colors hover:bg-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation]";

const BTN_SECONDARY =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation]";

/* ───────────────────────── Excel import helpers ───────────────────────── */

type ColumnKey = "employeeCode" | "fullName" | "department" | "email";
const COLUMN_LABELS: Record<ColumnKey, string> = {
  employeeCode: "Mã định danh",
  fullName: "Họ và tên",
  department: "Phòng ban",
  email: "Email",
};
const COLUMN_HINTS: Record<ColumnKey, string[]> = {
  employeeCode: ["ma nv", "ma nhan vien", "msnv", "ma dinh danh", "ma so", "employee id", "employee code", "emp id", "staff id", "id", "ma", "code"],
  fullName: ["ho va ten", "ho ten", "ten nhan vien", "full name", "fullname", "name", "ten"],
  department: ["phong ban", "bo phan", "don vi", "department", "dept", "phong", "team"],
  email: ["email", "e-mail", "mail", "thu dien tu"],
};

function foldHeader(raw: unknown) {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9@-]+/g, " ")
    .trim();
}

export function detectColumns(headers: string[]): Record<ColumnKey, number> {
  const folded = headers.map(foldHeader);
  const used = new Set<number>();
  const result = { employeeCode: -1, fullName: -1, department: -1, email: -1 } as Record<ColumnKey, number>;
  for (const key of Object.keys(COLUMN_HINTS) as ColumnKey[]) {
    let found = -1;
    for (const hint of COLUMN_HINTS[key]) {
      found = folded.findIndex((h, i) => !used.has(i) && h === hint);
      if (found >= 0) break;
    }
    if (found < 0) {
      for (const hint of COLUMN_HINTS[key]) {
        if (hint.length < 3) continue;
        found = folded.findIndex((h, i) => !used.has(i) && h.includes(hint));
        if (found >= 0) break;
      }
    }
    if (found >= 0) {
      used.add(found);
      result[key] = found;
    }
  }
  return result;
}

type ImportRow = { employeeCode: string; fullName: string; department: string; email: string };
type ImportState = {
  fileName: string;
  sheets: string[];
  sheet: string;
  headerRow: number;
  matrix: string[][];
  mapping: Record<ColumnKey, number>;
};

function cellText(value: unknown) {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).replace(/\s+/g, " ").trim();
}

function formatScore(value: number | null | undefined) {
  return (value ?? 0).toLocaleString("vi-VN");
}

/* ───────────────────────── Component ───────────────────────── */

type Filter = "all" | ReconcileStatus;
const PAGE_SIZE = 100;

export function PlayersRosterPanel({
  campaignId,
  stations,
  api,
  onChanged,
}: {
  campaignId: string;
  stations: EventGameStation[];
  api: EventGamesApi;
  onChanged?: () => void;
}) {
  const confirm = useConfirm();
  const [players, setPlayers] = useState<RosterPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [editing, setEditing] = useState<RosterPlayer | null>(null);
  const [resetting, setResetting] = useState<RosterPlayer | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [importState, setImportState] = useState<ImportState | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const workbookRef = useRef<import("xlsx").WorkBook | null>(null);

  const sortedStations = useMemo(() => [...stations].sort((a, b) => a.sort_order - b.sort_order), [stations]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ players?: RosterPlayer[] }>(`/api/admin/event-games/${campaignId}/players`);
      if (!res.ok) {
        toast.error(apiError(res, "Không tải được danh sách người chơi"));
        return;
      }
      setPlayers(res.data.players ?? []);
    } finally {
      setLoading(false);
    }
  }, [api, campaignId]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  const counts = useMemo(() => {
    const result: Record<Filter, number> = { all: players.length, matched: 0, unmatched: 0, verified: 0, pending: 0 };
    for (const p of players) result[p.reconcile_status] = (result[p.reconcile_status] ?? 0) + 1;
    return result;
  }, [players]);

  const filtered = useMemo(() => {
    const q = foldHeader(query);
    return players
      .filter((p) => filter === "all" || p.reconcile_status === filter)
      .filter((p) => {
        if (!q) return true;
        return foldHeader(`${p.employee_code} ${p.full_name} ${p.department} ${p.email}`).includes(q);
      })
      .sort((a, b) => b.total_score - a.total_score || a.employee_code.localeCompare(b.employee_code));
  }, [players, filter, query]);

  const visible = filtered.slice(0, limit);

  /* ───── Actions ───── */

  const afterMutation = async () => {
    await load();
    onChanged?.();
  };

  const verify = async (player: RosterPlayer) => {
    setBusyId(player.id);
    try {
      const res = await api(`/api/admin/event-games/${campaignId}/players`, {
        method: "PUT",
        body: { action: "reconcile", playerId: player.id, reconcileStatus: "verified" },
      });
      if (!res.ok) {
        toast.error(apiError(res, "Không xác nhận được"));
        return;
      }
      toast.success(`Đã xác nhận ${player.full_name || player.employee_code}`);
      await afterMutation();
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (player: RosterPlayer) => {
    const ok = await confirm({
      title: `Xoá ${player.full_name || player.employee_code}?`,
      description: "Toàn bộ lượt chơi và điểm của người này sẽ bị xoá khỏi bảng xếp hạng. Thao tác này không thể hoàn tác.",
      confirmText: "Xoá người chơi",
      destructive: true,
    });
    if (!ok) return;
    setBusyId(player.id);
    try {
      const res = await api(
        `/api/admin/event-games/${campaignId}/players?playerId=${encodeURIComponent(player.id)}`,
        { method: "DELETE", body: { playerId: player.id } },
      );
      if (!res.ok) {
        toast.error(apiError(res, "Không xoá được người chơi"));
        return;
      }
      toast.success("Đã xoá người chơi");
      await afterMutation();
    } finally {
      setBusyId(null);
    }
  };

  const resetAttempt = async (player: RosterPlayer, stationId: string) => {
    const station = sortedStations.find((s) => s.id === stationId);
    const ok = await confirm({
      title: `Reset lượt chơi "${station?.title ?? "game"}"?`,
      description: `${player.full_name || player.employee_code} sẽ được chơi lại game này từ đầu. Điểm và phần thưởng cũ của game này sẽ bị xoá để tính lại tổng điểm.`,
      confirmText: "Reset lượt",
      destructive: true,
    });
    if (!ok) return;
    setBusyId(player.id);
    try {
      const res = await api(`/api/admin/event-games/${campaignId}/players`, {
        method: "PUT",
        body: { action: "reset_attempt", playerId: player.id, stationId },
      });
      if (!res.ok) {
        toast.error(apiError(res, "Không reset được lượt chơi"));
        return;
      }
      toast.success("Đã reset lượt chơi");
      setResetting(null);
      await afterMutation();
    } finally {
      setBusyId(null);
    }
  };

  /* ───── Excel import ───── */

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      toast.error("File tối đa 15MB");
      return;
    }
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array", cellDates: true });
      workbookRef.current = wb;
      const visibleSheets = wb.SheetNames.filter((_, i) => !wb.Workbook?.Sheets?.[i]?.Hidden);
      const sheet = visibleSheets[0] ?? wb.SheetNames[0];
      const matrix = readSheet(XLSX, wb, sheet);
      const headerRow = guessHeaderRow(matrix);
      setImportState({
        fileName: file.name,
        sheets: wb.SheetNames,
        sheet,
        headerRow,
        matrix,
        mapping: detectColumns(matrix[headerRow] ?? []),
      });
    } catch (error) {
      console.error(error);
      toast.error("Không đọc được file. Hãy dùng .xlsx, .xls hoặc .csv");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const changeSheet = async (sheet: string) => {
    const wb = workbookRef.current;
    if (!wb || !importState) return;
    const XLSX = await import("xlsx");
    const matrix = readSheet(XLSX, wb, sheet);
    const headerRow = guessHeaderRow(matrix);
    setImportState({ ...importState, sheet, matrix, headerRow, mapping: detectColumns(matrix[headerRow] ?? []) });
  };

  return (
    <div data-lp-root="" className="space-y-4">
      <section className={`${SURFACE_CARD} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Người chơi & đối chiếu</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Import danh sách nhân sự từ Excel để khớp mã; người tự điền mã chưa có trong danh sách sẽ chờ đối chiếu
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              className="hidden"
              onChange={(e) => void openFile(e.target.files?.[0])}
            />
            <button type="button" onClick={() => fileRef.current?.click()} className={BTN_PRIMARY}>
              <FileSpreadsheet size={16} strokeWidth={1.75} aria-hidden="true" /> Import Excel/CSV
            </button>
            <button type="button" onClick={() => setAddOpen(true)} className={BTN_SECONDARY}>
              <UserPlus size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" /> Thêm thủ công
            </button>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              title="Tải lại danh sách"
              aria-label="Tải lại danh sách"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation]"
            >
              <RefreshCw size={16} strokeWidth={1.75} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-slate-200/70 pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200/80 bg-slate-50/80 p-1"
            role="tablist"
            aria-label="Lọc trạng thái đối chiếu"
          >
            {(
              [
                ["all", "Tất cả"],
                ["matched", "Khớp Excel"],
                ["unmatched", "Chờ đối chiếu"],
                ["verified", "Đã xác nhận"],
                ["pending", "Chưa tham gia"],
              ] as [Filter, string][]
            ).map(([key, label]) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setFilter(key);
                    setLimit(PAGE_SIZE);
                  }}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation] ${
                    active
                      ? "bg-white font-medium text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                      : "font-normal text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      key === "unmatched" && counts.unmatched > 0
                        ? "font-medium text-amber-700"
                        : active
                          ? "text-sky-700"
                          : "text-slate-400"
                    }`}
                  >
                    {counts[key].toLocaleString("vi-VN")}
                  </span>
                </button>
              );
            })}
          </div>
          <label className="relative block lg:w-72">
            <Search
              size={16}
              strokeWidth={1.75}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(PAGE_SIZE);
              }}
              placeholder="Tìm theo mã, họ tên, phòng ban"
              aria-label="Tìm người chơi"
              className={`${INPUT_CLASS} h-9 pl-9`}
            />
          </label>
        </div>
      </section>

      <section className={`${SURFACE_CARD} overflow-hidden`}>
        {loading && players.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500">
            <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-slate-400" aria-hidden="true" />
            <span>Đang tải danh sách</span>
          </div>
        ) : filtered.length === 0 ? (
          <p className="px-4 py-14 text-center text-sm text-slate-500">
            {players.length === 0
              ? "Chưa có người chơi. Import file Excel nhân sự hoặc chờ người chơi tự đăng nhập."
              : "Không có người chơi phù hợp bộ lọc"}
          </p>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="border-b border-slate-200/70 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Mã NV</th>
                    <th className="px-3 py-3 font-medium">Họ tên</th>
                    <th className="px-3 py-3 font-medium">Phòng ban</th>
                    <th className="px-3 py-3 font-medium">Đối chiếu</th>
                    {sortedStations.map((s, i) => (
                      <th key={s.id} className="px-3 py-3 text-right font-medium tabular-nums" title={s.title}>
                        G{i + 1}
                      </th>
                    ))}
                    <th className="px-3 py-3 text-right font-medium">Hệ số</th>
                    <th className="px-3 py-3 text-right font-medium">Tổng</th>
                    <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {visible.map((p) => {
                    const hasMultiplier = Boolean(p.multiplier && p.multiplier > 1);
                    return (
                      <tr
                        key={p.id}
                        className="transition-colors hover:bg-slate-50/80 focus-within:bg-sky-50/30"
                      >
                        <td className="px-4 py-3">
                          <span className="inline-flex rounded-md border border-slate-200/80 bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700">
                            {p.employee_code}
                          </span>
                        </td>
                        <td className="max-w-[200px] truncate px-3 py-3 font-medium text-slate-900">
                          {p.full_name || "—"}
                        </td>
                        <td className="max-w-[160px] truncate px-3 py-3 text-slate-600">
                          {p.department || "—"}
                        </td>
                        <td className="px-3 py-3">
                          <ReconcileBadge status={p.reconcile_status} />
                        </td>
                        {sortedStations.map((s) => {
                          const attempt = getAttemptFor(p, s.id);
                          const label = attemptLabel(attempt);
                          const pts = attemptPoints(attempt);
                          return (
                            <td key={s.id} className="px-3 py-3 text-right text-sm tabular-nums" title={label ?? undefined}>
                              {attempt ? (
                                <span className={attempt.status === "completed" ? "text-slate-700" : "text-amber-700"}>
                                  {s.game_type === "lucky_envelope" && label ? label : formatScore(pts)}
                                </span>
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
                          x{p.multiplier && p.multiplier !== 1 ? p.multiplier : 1}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-slate-900 tabular-nums">
                          {p.total_score.toLocaleString("vi-VN")}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <RowActions
                            player={p}
                            busy={busyId === p.id}
                            onVerify={() => void verify(p)}
                            onEdit={() => setEditing(p)}
                            onReset={() => setResetting(p)}
                            onDelete={() => void remove(p)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-slate-200/70 md:hidden">
              {visible.map((p) => {
                const hasMultiplier = Boolean(p.multiplier && p.multiplier > 1);
                return (
                  <li key={p.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{p.full_name || "—"}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <span className="inline-flex rounded-md border border-slate-200/80 bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium text-slate-700">
                            {p.employee_code}
                          </span>
                          {p.department && <span className="truncate">{p.department}</span>}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-base font-semibold text-slate-900 tabular-nums">
                          {p.total_score.toLocaleString("vi-VN")}
                        </p>
                        <p
                          className={`font-mono text-xs tabular-nums ${
                            hasMultiplier ? "font-medium text-slate-900" : "text-slate-400"
                          }`}
                        >
                          x{p.multiplier || 1}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <ReconcileBadge status={p.reconcile_status} />
                      {sortedStations.map((s, i) => {
                        const attempt = getAttemptFor(p, s.id);
                        const label = attemptLabel(attempt);
                        return (
                          <span
                            key={s.id}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600 tabular-nums"
                          >
                            G{i + 1}:{" "}
                            {attempt
                              ? s.game_type === "lucky_envelope" && label
                                ? label
                                : formatScore(attemptPoints(attempt))
                              : "—"}
                          </span>
                        );
                      })}
                    </div>
                    <div className="mt-3 border-t border-slate-200/60 pt-2">
                      <RowActions
                        player={p}
                        busy={busyId === p.id}
                        onVerify={() => void verify(p)}
                        onEdit={() => setEditing(p)}
                        onReset={() => setResetting(p)}
                        onDelete={() => void remove(p)}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 bg-slate-50/60 px-4 py-3 text-xs text-slate-500">
              <span className="tabular-nums">
                Hiển thị {visible.length.toLocaleString("vi-VN")} / {filtered.length.toLocaleString("vi-VN")} người chơi
              </span>
              {visible.length < filtered.length && (
                <button type="button" onClick={() => setLimit((v) => v + PAGE_SIZE * 2)} className={BTN_SECONDARY}>
                  Hiển thị thêm
                </button>
              )}
            </div>
          </>
        )}
      </section>

      {importState && (
        <ImportDialog
          state={importState}
          setState={setImportState}
          onChangeSheet={(sheet) => void changeSheet(sheet)}
          onClose={() => {
            setImportState(null);
            workbookRef.current = null;
          }}
          onImport={async (rows, mode) => {
            const totals = { inserted: 0, updated: 0, matched: 0, skipped: 0, invalid: 0 };
            let processed = 0;
            for (let i = 0; i < rows.length; i += 500) {
              const chunk = rows.slice(i, i + 500);
              const res = await api<{ inserted?: number; updated?: number; matched?: number; skipped?: number; invalid?: unknown[] }>(
                `/api/admin/event-games/${campaignId}/players`,
                { method: "POST", body: { action: "import", rows: chunk, mode } },
              );
              if (!res.ok) {
                toast.error(`${apiError(res, "Import thất bại")} (đã xử lý ${processed}/${rows.length})`);
                await afterMutation();
                return false;
              }
              processed += chunk.length;
              totals.inserted += res.data.inserted ?? 0;
              totals.updated += res.data.updated ?? 0;
              totals.matched += res.data.matched ?? 0;
              totals.skipped += res.data.skipped ?? 0;
              totals.invalid += res.data.invalid?.length ?? 0;
            }
            const parts = [
              `${totals.inserted} mới`,
              totals.updated ? `${totals.updated} cập nhật` : null,
              totals.matched ? `${totals.matched} khớp người tự điền` : null,
              totals.skipped ? `${totals.skipped} bỏ qua` : null,
              totals.invalid ? `${totals.invalid} lỗi` : null,
            ].filter(Boolean);
            toast.success(`Import xong ${processed.toLocaleString("vi-VN")} dòng: ${parts.join(", ")}`);
            setImportState(null);
            workbookRef.current = null;
            await afterMutation();
            return true;
          }}
        />
      )}

      {(addOpen || editing) && (
        <PlayerFormDialog
          player={editing}
          onClose={() => {
            setAddOpen(false);
            setEditing(null);
          }}
          onSubmit={async (values) => {
            const res = editing
              ? await api(`/api/admin/event-games/${campaignId}/players`, {
                  method: "PUT",
                  body: {
                    action: "reconcile",
                    playerId: editing.id,
                    reconcileStatus: values.reconcileStatus,
                    employeeCode: values.employeeCode,
                    fullName: values.fullName,
                    department: values.department,
                    email: values.email,
                  },
                })
              : await api(`/api/admin/event-games/${campaignId}/players`, {
                  method: "POST",
                  body: {
                    action: "add",
                    employeeCode: values.employeeCode,
                    fullName: values.fullName,
                    department: values.department,
                    email: values.email,
                  },
                });
            if (!res.ok) {
              toast.error(apiError(res, "Không lưu được người chơi"));
              return false;
            }
            toast.success(editing ? "Đã cập nhật thông tin" : "Đã thêm người chơi");
            setAddOpen(false);
            setEditing(null);
            await afterMutation();
            return true;
          }}
        />
      )}

      {resetting && (
        <ResetDialog
          player={resetting}
          stations={sortedStations}
          busy={busyId === resetting.id}
          onClose={() => setResetting(null)}
          onReset={(stationId) => void resetAttempt(resetting, stationId)}
        />
      )}
    </div>
  );
}

/* ───────────────────────── Sub components ───────────────────────── */

function readSheet(XLSX: typeof import("xlsx"), wb: import("xlsx").WorkBook, sheetName: string): string[][] {
  const sheet = wb.Sheets[sheetName];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "", blankrows: false });
  return rows.map((row) => (Array.isArray(row) ? row.map(cellText) : []));
}

function guessHeaderRow(matrix: string[][]) {
  for (let i = 0; i < Math.min(10, matrix.length); i += 1) {
    const detected = detectColumns(matrix[i] ?? []);
    if (detected.employeeCode >= 0 && detected.fullName >= 0) return i;
  }
  return 0;
}

function ReconcileBadge({ status }: { status: ReconcileStatus }) {
  const meta = RECONCILE_LABELS[status] ?? RECONCILE_LABELS.pending;
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${meta.tone}`}>
      {meta.label}
    </span>
  );
}

function RowActions({
  player,
  busy,
  onVerify,
  onEdit,
  onReset,
  onDelete,
}: {
  player: RosterPlayer;
  busy: boolean;
  onVerify: () => void;
  onEdit: () => void;
  onReset: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
      {busy && <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-slate-400" aria-hidden="true" />}
      {player.reconcile_status === "unmatched" && (
        <button
          type="button"
          onClick={onVerify}
          disabled={busy}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 text-xs font-medium whitespace-nowrap text-emerald-700 transition-colors hover:bg-emerald-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation]"
        >
          <CheckCircle2 size={16} strokeWidth={1.75} aria-hidden="true" /> Xác nhận
        </button>
      )}
      <button
        type="button"
        onClick={onEdit}
        disabled={busy}
        title="Sửa người chơi"
        aria-label={`Sửa người chơi ${player.employee_code}`}
        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-40 [touch-action:manipulation]"
      >
        <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onReset}
        disabled={busy}
        title="Reset lượt 1 game"
        aria-label={`Reset lượt 1 game ${player.employee_code}`}
        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-40 [touch-action:manipulation]"
      >
        <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        disabled={busy}
        title="Xoá người chơi"
        aria-label={`Xoá người chơi ${player.employee_code}`}
        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30 disabled:cursor-not-allowed disabled:opacity-40 [touch-action:manipulation]"
      >
        <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}

function DialogShell({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      data-lp-root=""
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/40 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl border border-slate-200/80 bg-white shadow-xl sm:rounded-xl ${
          wide ? "max-w-4xl" : "max-w-md"
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/70 px-5 py-4">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-slate-900">{title}</h3>
            {subtitle && <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Đóng"
            aria-label="Đóng"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation]"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200/70 bg-slate-50/80 px-5 py-3 sm:flex-row sm:justify-end">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

type PlayerFormValues = {
  employeeCode: string;
  fullName: string;
  department: string;
  email: string;
  reconcileStatus: ReconcileStatus;
};

function PlayerFormDialog({
  player,
  onClose,
  onSubmit,
}: {
  player: RosterPlayer | null;
  onClose: () => void;
  onSubmit: (values: PlayerFormValues) => Promise<boolean>;
}) {
  const [values, setValues] = useState<PlayerFormValues>({
    employeeCode: player?.employee_code ?? "",
    fullName: player?.full_name ?? "",
    department: player?.department ?? "",
    email: player?.email ?? "",
    reconcileStatus: player?.reconcile_status ?? "matched",
  });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const code = normalizeEmployeeCode(values.employeeCode);
    if (!code) {
      toast.error("Vui lòng nhập mã định danh");
      return;
    }
    if (!values.fullName.trim()) {
      toast.error("Vui lòng nhập họ tên");
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        ...values,
        employeeCode: code,
        fullName: values.fullName.trim(),
        department: values.department.trim(),
        email: values.email.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogShell
      title={player ? "Sửa thông tin người chơi" : "Thêm người chơi"}
      subtitle={player ? `Mã hiện tại: ${player.employee_code}` : "Người thêm thủ công được tính như có trong danh sách Excel"}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={BTN_SECONDARY}>
            Huỷ
          </button>
          <button type="button" onClick={() => void submit()} disabled={saving} className={BTN_PRIMARY}>
            {saving && <Loader2 size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />}
            {player ? "Lưu thay đổi" : "Thêm người chơi"}
          </button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {(
          [
            ["employeeCode", "Mã định danh *", "VD: MDT00123"],
            ["fullName", "Họ và tên *", "Nguyễn Văn A"],
            ["department", "Phòng ban", "Kinh doanh"],
            ["email", "Email", "ten@congty.com"],
          ] as [keyof PlayerFormValues, string, string][]
        ).map(([key, label, placeholder]) => (
          <label key={key} className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">{label}</span>
            <input
              value={values[key]}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
              placeholder={placeholder}
              type={key === "email" ? "email" : "text"}
              maxLength={key === "employeeCode" ? 64 : 160}
              className={`${INPUT_CLASS} ${key === "employeeCode" ? "font-mono uppercase" : ""}`}
            />
          </label>
        ))}
        {player && (
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Trạng thái đối chiếu</span>
            <select
              value={values.reconcileStatus}
              onChange={(e) => setValues({ ...values, reconcileStatus: e.target.value as ReconcileStatus })}
              className={INPUT_CLASS}
            >
              {(Object.keys(RECONCILE_LABELS) as ReconcileStatus[]).map((key) => (
                <option key={key} value={key}>
                  {RECONCILE_LABELS[key].label}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </DialogShell>
  );
}

function ResetDialog({
  player,
  stations,
  busy,
  onClose,
  onReset,
}: {
  player: RosterPlayer;
  stations: EventGameStation[];
  busy: boolean;
  onClose: () => void;
  onReset: (stationId: string) => void;
}) {
  return (
    <DialogShell title="Reset lượt 1 game" subtitle={`${player.full_name || "—"} · ${player.employee_code}`} onClose={onClose}>
      <p className="mb-3 text-xs text-slate-500">Chọn game cần cho người chơi chơi lại. Chỉ game có lượt chơi mới reset được.</p>
      <ul className="space-y-2">
        {stations.map((s, i) => {
          const attempt = getAttemptFor(player, s.id);
          const label = attemptLabel(attempt);
          return (
            <li key={s.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 px-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">
                  G{i + 1}. {s.title}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {attempt
                    ? `${attempt.status === "completed" ? "Đã hoàn thành" : "Đang chơi"} · ${
                        s.game_type === "lucky_envelope" && label ? label : `${formatScore(attemptPoints(attempt))} điểm`
                      }`
                    : "Chưa chơi"}
                </p>
              </div>
              <button
                type="button"
                disabled={!attempt || busy}
                onClick={() => onReset(s.id)}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30 disabled:cursor-not-allowed disabled:opacity-40 [touch-action:manipulation]"
              >
                <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" /> Reset
              </button>
            </li>
          );
        })}
      </ul>
    </DialogShell>
  );
}

function ImportDialog({
  state,
  setState,
  onChangeSheet,
  onClose,
  onImport,
}: {
  state: ImportState;
  setState: (state: ImportState) => void;
  onChangeSheet: (sheet: string) => void;
  onClose: () => void;
  onImport: (rows: ImportRow[], mode: "upsert" | "skip_existing") => Promise<boolean>;
}) {
  const [mode, setMode] = useState<"upsert" | "skip_existing">("upsert");
  const [importing, setImporting] = useState(false);
  const headers = state.matrix[state.headerRow] ?? [];

  const parsed = useMemo(() => {
    const rows: (ImportRow & { line: number; issue: string | null })[] = [];
    const seen = new Map<string, number>();
    const pick = (row: string[], key: ColumnKey) => (state.mapping[key] >= 0 ? row[state.mapping[key]] ?? "" : "");
    state.matrix.slice(state.headerRow + 1).forEach((row, offset) => {
      if (!row.some(Boolean)) return;
      const line = state.headerRow + offset + 2;
      const employeeCode = normalizeEmployeeCode(pick(row, "employeeCode"));
      const fullName = pick(row, "fullName");
      let issue: string | null = null;
      if (!employeeCode) issue = "Thiếu mã";
      else if (!fullName) issue = "Thiếu họ tên";
      else if (seen.has(employeeCode)) issue = `Trùng mã với dòng ${seen.get(employeeCode)}`;
      if (employeeCode && !seen.has(employeeCode)) seen.set(employeeCode, line);
      rows.push({ line, employeeCode, fullName, department: pick(row, "department"), email: pick(row, "email"), issue });
    });
    return rows;
  }, [state]);

  const valid = parsed.filter((r) => !r.issue);
  const invalid = parsed.length - valid.length;
  const mappingReady = state.mapping.employeeCode >= 0 && state.mapping.fullName >= 0;

  return (
    <DialogShell
      wide
      title="Import danh sách người chơi"
      subtitle={state.fileName}
      onClose={() => !importing && onClose()}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={importing} className={BTN_SECONDARY}>
            Huỷ
          </button>
          <button
            type="button"
            disabled={!mappingReady || valid.length === 0 || importing}
            onClick={async () => {
              setImporting(true);
              try {
                await onImport(
                  valid.map(({ employeeCode, fullName, department, email }) => ({ employeeCode, fullName, department, email })),
                  mode,
                );
              } finally {
                setImporting(false);
              }
            }}
            className={BTN_PRIMARY}
          >
            {importing ? (
              <Loader2 size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
            ) : (
              <Upload size={16} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="tabular-nums">Import {valid.length.toLocaleString("vi-VN")} người chơi</span>
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-600">Sheet</span>
          <select value={state.sheet} onChange={(e) => onChangeSheet(e.target.value)} className={INPUT_CLASS}>
            {state.sheets.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-600">Dòng tiêu đề</span>
          <select
            value={state.headerRow}
            onChange={(e) => {
              const headerRow = Number(e.target.value);
              setState({ ...state, headerRow, mapping: detectColumns(state.matrix[headerRow] ?? []) });
            }}
            className={INPUT_CLASS}
          >
            {state.matrix.slice(0, 15).map((row, i) => (
              <option key={i} value={i}>
                Dòng {i + 1}: {row.filter(Boolean).slice(0, 3).join(" · ").slice(0, 50) || "(trống)"}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-600">Khi mã đã tồn tại</span>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value === "skip_existing" ? "skip_existing" : "upsert")}
            className={INPUT_CLASS}
          >
            <option value="upsert">Cập nhật họ tên/phòng ban (giữ điểm)</option>
            <option value="skip_existing">Bỏ qua, giữ nguyên dữ liệu cũ</option>
          </select>
        </label>
      </div>

      <div className="mt-4 rounded-lg border border-slate-200/70 bg-slate-50/80 p-4">
        <p className="mb-3 text-xs font-medium text-slate-700">Ghép cột</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(COLUMN_LABELS) as ColumnKey[]).map((key) => (
            <label key={key} className="block">
              <span className="mb-1 block text-xs text-slate-600">
                {COLUMN_LABELS[key]}
                {(key === "employeeCode" || key === "fullName") && <span className="text-rose-600"> *</span>}
              </span>
              <select
                value={state.mapping[key]}
                onChange={(e) => setState({ ...state, mapping: { ...state.mapping, [key]: Number(e.target.value) } })}
                className={`h-9 w-full rounded-lg border bg-white px-2.5 text-xs text-slate-900 transition-colors focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 ${
                  state.mapping[key] < 0 && (key === "employeeCode" || key === "fullName")
                    ? "border-amber-400 ring-2 ring-amber-200/60"
                    : "border-slate-200"
                }`}
              >
                <option value={-1}>— Không dùng —</option>
                {headers.map((h, i) => (
                  <option key={i} value={i}>
                    {columnLetter(i)} · {h || "(không tên)"}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20 tabular-nums">
          {valid.length.toLocaleString("vi-VN")} dòng hợp lệ
        </span>
        {invalid > 0 && (
          <span className="rounded-md bg-amber-50 px-2.5 py-1 font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20 tabular-nums">
            {invalid.toLocaleString("vi-VN")} dòng sẽ bỏ qua
          </span>
        )}
        {!mappingReady && (
          <span className="rounded-md bg-rose-50 px-2.5 py-1 font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">
            Cần ghép cột Mã định danh và Họ tên
          </span>
        )}
      </div>

      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200/80">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="border-b border-slate-200/70 bg-slate-50/80 text-xs font-medium text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">Dòng</th>
              <th className="px-3 py-2 font-medium">Mã định danh</th>
              <th className="px-3 py-2 font-medium">Họ và tên</th>
              <th className="px-3 py-2 font-medium">Phòng ban</th>
              <th className="px-3 py-2 font-medium">Email</th>
              <th className="px-3 py-2 font-medium">Kiểm tra</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70">
            {parsed.slice(0, 50).map((r) => (
              <tr key={r.line} className={r.issue ? "bg-amber-50/50" : "hover:bg-slate-50/80"}>
                <td className="px-3 py-2 font-mono text-slate-400 tabular-nums">{r.line}</td>
                <td className="px-3 py-2 font-mono font-medium text-slate-800">{r.employeeCode || "—"}</td>
                <td className="px-3 py-2 text-slate-800">{r.fullName || "—"}</td>
                <td className="px-3 py-2 text-slate-600">{r.department || "—"}</td>
                <td className="px-3 py-2 text-slate-600">{r.email || "—"}</td>
                <td className="px-3 py-2">
                  {r.issue ? <span className="font-medium text-amber-700">{r.issue}</span> : <span className="text-emerald-700">Hợp lệ</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {parsed.length > 50 && (
          <p className="border-t border-slate-200/70 bg-slate-50/60 px-3 py-2 text-xs text-slate-500 tabular-nums">
            Xem trước 50 / {parsed.length.toLocaleString("vi-VN")} dòng
          </p>
        )}
      </div>
    </DialogShell>
  );
}

function columnLetter(index: number) {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
