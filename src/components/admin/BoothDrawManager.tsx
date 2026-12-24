"use client";

import { PrizeWheel, nextWheelRotation } from "@/components/ui/PrizeWheel";
import dynamic from "next/dynamic";
import { createBooth3DController } from "@/components/booth/booth3d-controller";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRightLeft,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  Copy,
  Crosshair,
  Dices,
  ExternalLink,
  History,
  ImagePlus,
  LayoutGrid,
  KeyRound,
  Loader2,
  LockKeyhole,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Settings2,
  Shuffle,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { useAdminAccess } from "@/components/auth/AdminAccessProvider";
import { useConfirm } from "@/lib/ui/confirm";
import {
  loadBoothDraw,
  mutateBoothDraw,
  uploadBoothMap,
  type BoothApiOptions,
  type BoothAssignment,
  type BoothCompany,
  type BoothDrawResponse,
  type BoothDrawRpcResult,
  type BoothDrawState,
  type BoothPool,
  type BoothSessionStatus,
  type BoothZone,
} from "@/lib/booth-draw";
import { cn } from "@/lib/utils";
import { PageHeader } from "./PageHeader";

type Tab = "setup" | "map" | "draw" | "exchange" | "history";
type Notice = { type: "success" | "error"; text: string } | null;

const ADMIN_API_OPTIONS: BoothApiOptions = {};
const BoothApiContext = createContext<BoothApiOptions>(ADMIN_API_OPTIONS);

function useBoothApiOptions() {
  return useContext(BoothApiContext);
}

const TABS: Array<{ id: Tab; label: string; icon: typeof Settings2 }> = [
  { id: "setup", label: "Thiết lập", icon: Settings2 },
  { id: "map", label: "Sơ đồ", icon: MapIcon },
  { id: "draw", label: "Vòng quay", icon: Dices },
  { id: "exchange", label: "Trao đổi", icon: ArrowRightLeft },
  { id: "history", label: "Lịch sử", icon: History },
];

const STATUS_LABEL: Record<BoothSessionStatus, string> = {
  draft: "Đang thiết lập",
  active: "Đang quay",
  exchange: "Đang trao đổi",
  finalized: "Đã chốt",
};

const SUGGESTED_POOLS = ["Kim cương", "Bạch kim", "Vàng", "Bạc", "Đồng"];

// 3D stage for the draw screen: three.js loads only when the 3D view is opened.
const Booth3DStage = dynamic(() => import("@/components/booth/Booth3DStage"), {
  ssr: false,
  loading: () => <div className="grid h-full min-h-[420px] place-items-center rounded-2xl border border-slate-200 bg-slate-100 text-sm text-slate-500"><span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Đang tải sân khấu 3D…</span></div>,
});

// Wheel or 3D, remembered on this computer (the presentation PC keeps its choice).
type DrawView = "wheel" | "3d";
const DRAW_VIEW_KEY = "booth-draw-view";
const drawViewListeners = new Set<() => void>();
function subscribeDrawView(listener: () => void) {
  drawViewListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    drawViewListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
function readDrawView(): DrawView {
  try {
    return window.localStorage.getItem(DRAW_VIEW_KEY) === "3d" ? "3d" : "wheel";
  } catch {
    return "wheel";
  }
}
function writeDrawView(view: DrawView) {
  try {
    window.localStorage.setItem(DRAW_VIEW_KEY, view);
  } catch {
    // keep the in-memory choice for this visit
  }
  drawViewListeners.forEach((listener) => listener());
}

const fieldClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400";
const primaryButton = "inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50";

function lines(value: string) {
  return value.split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean);
}

function dateTime(value: string) {
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function dateTimeInput(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Có lỗi xảy ra.";
}

/** crypto.randomUUID only exists in secure contexts (https/localhost). */
function newRequestKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function BoothDrawManager() {
  const { canManageForms } = useAdminAccess();
  return (
    <BoothApiContext.Provider value={ADMIN_API_OPTIONS}>
      <BoothDrawWorkspace canManageForms={canManageForms} />
    </BoothApiContext.Provider>
  );
}

export function PublicBoothDrawManager({ initialSessionId = "" }: { initialSessionId?: string }) {
  const [passcode, setPasscode] = useState(() => {
    if (typeof window === "undefined" || !initialSessionId) return "";
    return window.sessionStorage.getItem(`booth-passcode:${initialSessionId}`) ?? "";
  });
  const apiOptions = useMemo<BoothApiOptions>(() => ({ publicMode: true, passcode }), [passcode]);
  return (
    <BoothApiContext.Provider value={apiOptions}>
      <BoothDrawWorkspace
        canManageForms={false}
        publicMode
        initialSessionId={initialSessionId}
        passcode={passcode}
        onPasscodeChange={setPasscode}
      />
    </BoothApiContext.Provider>
  );
}

function BoothDrawWorkspace({
  canManageForms,
  publicMode = false,
  initialSessionId = "",
  passcode = "",
  onPasscodeChange,
}: {
  canManageForms: boolean;
  publicMode?: boolean;
  initialSessionId?: string;
  passcode?: string;
  onPasscodeChange?: (value: string) => void;
}) {
  const confirm = useConfirm();
  const apiOptions = useBoothApiOptions();
  const [payload, setPayload] = useState<BoothDrawResponse | null>(null);
  const [sessionId, setSessionId] = useState("");
  const [tab, setTab] = useState<Tab>("setup");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [newEventId, setNewEventId] = useState("");
  const [newSessionName, setNewSessionName] = useState("Bốc thăm gian hàng");
  const [newPoolText, setNewPoolText] = useState("");
  const [recoverPasscode, setRecoverPasscode] = useState("");
  const pendingMapSaves = useRef<Set<Promise<void>>>(new Set());
  const apiOptionsRef = useRef(apiOptions);

  useEffect(() => {
    apiOptionsRef.current = apiOptions;
  }, [apiOptions]);

  const trackMapSave = useCallback((operation: Promise<void>) => {
    pendingMapSaves.current.add(operation);
    void operation.finally(() => pendingMapSaves.current.delete(operation));
  }, []);

  const waitForMapSaves = useCallback(async () => {
    while (pendingMapSaves.current.size > 0) {
      await Promise.allSettled([...pendingMapSaves.current]);
    }
  }, []);

  const refresh = useCallback(async (id?: string, passcodeOverride?: string) => {
    setLoading(true);
    try {
      const options = apiOptionsRef.current;
      const next = await loadBoothDraw(id, {
        publicMode: options.publicMode,
        passcode: passcodeOverride ?? options.passcode,
      });
      setPayload(next);
      setNotice(null);
      if (id) setSessionId(id);
    } catch (error) {
      setNotice({ type: "error", text: errorText(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      await Promise.resolve();
      if (active) await refresh(initialSessionId || undefined);
    };
    void load();
    return () => { active = false; };
  }, [initialSessionId, refresh]);

  const current = payload?.current;
  const selectedSession = payload?.sessions.find((session) => session.id === sessionId);
  const canManageCurrent = publicMode ? payload?.managementAuthorized === true : canManageForms;

  const updatePublicPasscode = (value: string) => {
    onPasscodeChange?.(value);
    if (sessionId && typeof window !== "undefined") {
      window.sessionStorage.setItem(`booth-passcode:${sessionId}`, value);
    }
    setPayload((existing) => {
      if (!existing?.current || !existing.managementAuthorized) return existing;
      return {
        ...existing,
        managementAuthorized: false,
        current: {
          ...existing.current,
          companies: existing.current.companies.map((company) => ({ ...company, preferred_booth_id: null })),
        },
      };
    });
  };

  const run = async (operation: () => Promise<void>, success?: string) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await operation();
      if (success) setNotice({ type: "success", text: success });
    } catch (error) {
      setNotice({ type: "error", text: errorText(error) });
    } finally {
      setBusy(false);
    }
  };

  const createSession = () => run(async () => {
    const poolNames = lines(newPoolText);
    const result = await mutateBoothDraw<{ id: string; expiresAt?: string }>({
      action: publicMode ? "create_public_session" : "create_session",
      eventId: newEventId,
      name: newSessionName,
      poolNames,
    }, apiOptions);
    if (publicMode && typeof window !== "undefined") {
      window.sessionStorage.setItem(`booth-passcode:${result.id}`, passcode);
      window.history.replaceState(null, "", `/booth-draw?session=${encodeURIComponent(result.id)}`);
    }
    setTab("setup");
    await refresh(result.id, publicMode ? passcode : undefined);
  }, `Đã tạo phiên với ${lines(newPoolText).length} pool.`);

  const recoverSession = () => run(async () => {
    const result = await mutateBoothDraw<{ id: string }>({ action: "find_public_session" }, { publicMode: true, passcode: recoverPasscode });
    onPasscodeChange?.(recoverPasscode);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(`booth-passcode:${result.id}`, recoverPasscode);
      window.history.replaceState(null, "", `/booth-draw?session=${encodeURIComponent(result.id)}`);
    }
    setTab("setup");
    await refresh(result.id, recoverPasscode);
  }, "Đã mở lại dự án. Bạn có thể tiếp tục xem và chỉnh sửa.");

  const openSession = (id: string) => {
    setTab("setup");
    setNotice(null);
    void refresh(id);
  };

  const closeSession = () => {
    setSessionId("");
    setTab("setup");
    setNotice(null);
    if (publicMode && typeof window !== "undefined") window.history.replaceState(null, "", "/booth-draw");
    void refresh();
  };

  const updateStatus = async (status: BoothSessionStatus) => {
    if (status === "finalized") {
      const remaining = (current?.companies.length ?? 0) - (current?.assignments.length ?? 0);
      const accepted = await confirm({
        title: "Chốt kết quả bốc thăm?",
        description: remaining > 0
          ? `Vẫn còn ${remaining} công ty chưa quay. Sau khi chốt, mọi chỉnh sửa và trao đổi sẽ bị khóa.`
          : "Sau khi chốt, mọi chỉnh sửa và trao đổi sẽ bị khóa. Bạn vẫn có thể mở lại khi cần.",
        confirmText: "Chốt kết quả",
      });
      if (!accepted) return;
    }
    await run(async () => {
      await mutateBoothDraw({ action: "update_session", sessionId, status }, apiOptions);
      await refresh(sessionId);
    }, status === "finalized" ? "Đã khóa kết quả phiên." : "Đã mở lại phiên.");
  };

  const deleteSession = async () => {
    if (!selectedSession || !canManageCurrent) return;
    const accepted = await confirm({
      title: `Xóa phiên “${selectedSession.name}”?`,
      description: "Toàn bộ pool, công ty, kết quả quay, sơ đồ và lịch sử trao đổi của phiên này sẽ bị xóa.",
      destructive: true,
      confirmText: "Xóa phiên",
    });
    if (!accepted) return;
    await run(async () => {
      await mutateBoothDraw({ action: "delete_session", sessionId }, apiOptions);
      setSessionId("");
      if (publicMode && typeof window !== "undefined") {
        window.sessionStorage.removeItem(`booth-passcode:${sessionId}`);
        window.history.replaceState(null, "", "/booth-draw");
      }
      await refresh();
    }, "Đã xóa phiên bốc thăm.");
  };

  const copyShareLink = async () => {
    const token = current?.session.share_token;
    if (typeof window === "undefined" || !token || current?.session.share_enabled === false) return;
    const url = `${window.location.origin}/booth-map/${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setNotice({ type: "success", text: "Đã sao chép link xem sơ đồ. Người nhận không cần đăng nhập hoặc passcode." });
    } catch {
      setNotice({ type: "error", text: `Không thể tự sao chép. Link xem: ${url}` });
    }
  };

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-8 sm:px-8 sm:py-10">
      <PageHeader
        title="Bốc thăm gian hàng"
        subtitle={publicMode ? "Công cụ miễn phí, không cần đăng nhập. Dữ liệu được tự động xoá sau 7 ngày." : "Quay số theo từng pool tài trợ, hiển thị vị trí trên sơ đồ và quản lý trao đổi sau bốc thăm."}
        action={
          <button onClick={() => void refresh(sessionId || undefined)} disabled={loading} className={secondaryButton}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Làm mới
          </button>
        }
      />

      {notice && <NoticeBox notice={notice} />}

      {loading && !payload ? (
        <div className="glass flex min-h-64 items-center justify-center rounded-2xl text-slate-500">
          <Loader2 className="mr-2 animate-spin" size={20} /> Đang tải công cụ…
        </div>
      ) : !current ? (
        <SessionHome
          data={payload}
          canManage={publicMode ? true : canManageForms}
          eventId={newEventId}
          sessionName={newSessionName}
          poolText={newPoolText}
          passcode={passcode}
          recoverPasscode={recoverPasscode}
          publicMode={publicMode}
          busy={busy}
          onEventId={setNewEventId}
          onSessionName={setNewSessionName}
          onPoolText={setNewPoolText}
          onPasscode={onPasscodeChange}
          onRecoverPasscode={setRecoverPasscode}
          onCreate={() => void createSession()}
          onRecover={() => void recoverSession()}
          onOpen={openSession}
        />
      ) : (
        <>
          <section className="glass mb-5 rounded-2xl p-4 sm:p-5">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <button onClick={closeSession} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-sky-50" title="Danh sách phiên">
                  <ArrowLeft size={18} />
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-lg font-bold text-slate-900">{current.session.name}</h2>
                    <StatusBadge status={current.session.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {publicMode ? "Phiên công khai" : payload?.events.find((event) => event.id === current.session.event_id)?.name ?? "Sự kiện"}
                    {" · "}{current.companies.length} công ty · {current.booths.length} gian
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => void copyShareLink()} disabled={!current.session.share_token || current.session.share_enabled === false} className={secondaryButton} title={current.session.share_enabled === false ? "Bật chia sẻ trong tab Thiết lập" : "Link chỉ xem, không cần đăng nhập"}>
                  <Copy size={15} /> Link xem sơ đồ
                </button>
                {canManageCurrent && <>
                  {current.session.status === "finalized" ? (
                    <button onClick={() => void updateStatus("exchange")} disabled={busy} className={secondaryButton}>
                      <RotateCw size={15} /> Mở lại
                    </button>
                  ) : (
                    <button onClick={() => void updateStatus("finalized")} disabled={busy} className={secondaryButton}>
                      <LockKeyhole size={15} /> Chốt kết quả
                    </button>
                  )}
                  <button onClick={() => void deleteSession()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-100 disabled:opacity-50">
                    <Trash2 size={15} /> Xóa phiên
                  </button>
                </>}
              </div>
            </div>
            {publicMode && (
              <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-500">Passcode chỉnh sửa</span>
                  <input
                    type="password"
                    value={passcode}
                    onChange={(event) => updatePublicPasscode(event.target.value)}
                    className={fieldClass}
                    placeholder="Nhập passcode của phiên"
                    autoComplete="current-password"
                  />
                </label>
                <button
                  onClick={() => void refresh(sessionId, passcode)}
                  disabled={loading || passcode.trim().length < 6 || canManageCurrent}
                  className={primaryButton}
                >
                  {canManageCurrent ? <Check size={16} /> : <KeyRound size={16} />}
                  {canManageCurrent ? "Đã mở khóa" : "Mở khóa quản lý"}
                </button>
                <div className="rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-700">
                  Hết hạn {current.session.expires_at ? dateTime(current.session.expires_at) : "sau 7 ngày"}
                </div>
              </div>
            )}
          </section>

          <div className="mb-6 overflow-x-auto pb-1">
            <div className="inline-flex min-w-max gap-1 rounded-2xl border border-sky-100 bg-white/80 p-1.5 shadow-sm">
              {TABS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => setTab(item.id)}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition",
                      tab === item.id ? "bg-sky-500 text-white shadow-md shadow-sky-200" : "text-slate-500 hover:bg-sky-50 hover:text-sky-700",
                    )}
                  >
                    <Icon size={16} /> {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {tab === "setup" && (
            <SetupTab current={current} canManage={canManageCurrent} busy={busy} run={run} refresh={() => refresh(sessionId)} />
          )}
          {tab === "map" && (
            <MapTab current={current} canManage={canManageCurrent} busy={busy} setNotice={setNotice} onRefresh={() => refresh(sessionId)} onTrackSave={trackMapSave} />
          )}
          {tab === "draw" && (
            <DrawTab current={current} canManage={canManageCurrent} busy={busy} run={run} refresh={() => refresh(sessionId)} waitForMapSaves={waitForMapSaves} />
          )}
          {tab === "exchange" && (
            <ExchangeTab current={current} canManage={canManageCurrent} busy={busy} run={run} refresh={() => refresh(sessionId)} />
          )}
          {tab === "history" && <HistoryTab current={current} />}
        </>
      )}
    </div>
  );
}

function NoticeBox({ notice }: { notice: Exclude<Notice, null> }) {
  return (
    <div className={cn("mb-5 rounded-xl border px-4 py-3 text-sm", notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700")}>
      {notice.text}
    </div>
  );
}

function SessionHome({
  data,
  canManage,
  eventId,
  sessionName,
  poolText,
  passcode,
  recoverPasscode,
  publicMode,
  busy,
  onEventId,
  onSessionName,
  onPoolText,
  onPasscode,
  onRecoverPasscode,
  onCreate,
  onRecover,
  onOpen,
}: {
  data: BoothDrawResponse | null;
  canManage: boolean;
  eventId: string;
  sessionName: string;
  poolText: string;
  passcode: string;
  recoverPasscode: string;
  publicMode: boolean;
  busy: boolean;
  onEventId: (value: string) => void;
  onSessionName: (value: string) => void;
  onPoolText: (value: string) => void;
  onPasscode?: (value: string) => void;
  onRecoverPasscode: (value: string) => void;
  onCreate: () => void;
  onRecover: () => void;
  onOpen: (id: string) => void;
}) {
  return (
    <div className={cn("grid gap-6", publicMode ? "mx-auto max-w-5xl lg:grid-cols-[0.85fr_1.15fr]" : "xl:grid-cols-[380px_1fr]")}>
      {publicMode && <section className="glass h-fit rounded-2xl border-sky-200 p-5 lg:sticky lg:top-24">
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-sky-50 text-sky-600"><KeyRound size={21} /></div>
        <h2 className="mt-4 text-lg font-bold text-slate-900">Mở lại dự án</h2>
        <p className="mt-1 text-sm leading-6 text-slate-500">Nhập passcode đã dùng khi tạo. Hệ thống sẽ tìm đúng dự án còn hiệu lực và mở toàn bộ dữ liệu bạn đã thiết lập.</p>
        <label className="mt-5 block">
          <span className="mb-1.5 block text-xs font-semibold text-slate-500">Passcode dự án</span>
          <input type="password" value={recoverPasscode} onChange={(event) => onRecoverPasscode(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && recoverPasscode.trim().length >= 6) onRecover(); }} className={fieldClass} placeholder="Nhập passcode để mở lại" minLength={6} maxLength={64} autoComplete="current-password" />
        </label>
        <button onClick={onRecover} disabled={busy || recoverPasscode.trim().length < 6} className={cn(primaryButton, "mt-3 w-full")}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />} Mở dự án của tôi
        </button>
        <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
          <strong>Mục đích của passcode:</strong> vừa là mã tìm lại dự án, vừa xác nhận quyền thêm, sửa hoặc xoá dữ liệu. Người có link xem sơ đồ không thể chỉnh sửa nếu không biết passcode.
        </div>
      </section>}
      <section className="glass h-fit rounded-2xl p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><Plus size={17} className="text-sky-500" /> Tạo phiên bốc thăm</h2>
        <p className="mt-1 text-sm text-slate-500">{publicMode ? "Tạo miễn phí, không cần tài khoản. Phiên và dữ liệu sẽ tự xoá sau 7 ngày." : "Mỗi phiên thuộc một sự kiện. Bạn tự đặt tên và số lượng pool theo cơ cấu tài trợ thực tế."}</p>
        <div className="mt-5 space-y-4">
          {!publicMode && <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-500">Sự kiện</span>
            <select value={eventId} onChange={(event) => onEventId(event.target.value)} disabled={!canManage} className={fieldClass}>
              <option value="">Chọn sự kiện…</option>
              {(data?.events ?? []).map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
            </select>
          </label>}
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-500">Tên phiên</span>
            <input value={sessionName} onChange={(event) => onSessionName(event.target.value)} disabled={!canManage} className={fieldClass} />
          </label>
          <label className="block">
            <span className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">
              <span>Danh sách pool <span className="text-red-500">*</span></span>
              <button type="button" onClick={() => onPoolText(SUGGESTED_POOLS.join("\n"))} disabled={!canManage} className="font-semibold text-sky-600 hover:text-sky-700 disabled:opacity-50">Dùng 5 pool gợi ý</button>
            </span>
            <textarea rows={6} value={poolText} onChange={(event) => onPoolText(event.target.value)} disabled={!canManage} className={fieldClass} placeholder={"VIP\nĐối tác chiến lược\nNhà tài trợ"} />
            <span className="mt-1 block text-[11px] text-slate-400">Mỗi dòng một pool; có thể đổi tên và màu sau khi tạo.</span>
          </label>
          {publicMode && <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-500">Passcode chỉnh sửa <span className="text-red-500">*</span></span>
            <input type="password" value={passcode} onChange={(event) => onPasscode?.(event.target.value)} className={fieldClass} placeholder="Ít nhất 6 ký tự" minLength={6} maxLength={64} autoComplete="new-password" />
            <span className="mt-1 block text-[11px] text-slate-400">Passcode phải riêng biệt. Sau này chỉ cần nhập lại mã này để tìm, xem và tiếp tục chỉnh sửa dự án trong thời hạn 7 ngày.</span>
          </label>}
          {!publicMode && data?.events.length === 0 && <p className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-700">Chưa có sự kiện. Hãy tạo sự kiện tại mục “Sự kiện” trước.</p>}
          <button onClick={onCreate} disabled={!canManage || busy || (!publicMode && !eventId) || (publicMode && passcode.trim().length < 6) || lines(poolText).length === 0} className={cn(primaryButton, "w-full")}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Tạo phiên
          </button>
          {!publicMode && !canManage && <p className="text-xs text-slate-500">Tài khoản của bạn chỉ có quyền xem.</p>}
        </div>
      </section>

      {!publicMode && <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Các phiên đã tạo</h2>
          <span className="text-xs text-slate-500">{data?.sessions.length ?? 0} phiên</span>
        </div>
        {(data?.sessions.length ?? 0) === 0 ? (
          <div className="glass grid min-h-56 place-items-center rounded-2xl p-8 text-center">
            <div><Dices className="mx-auto mb-3 text-sky-300" size={36} /><p className="font-semibold text-slate-700">Chưa có phiên bốc thăm</p><p className="mt-1 text-sm text-slate-500">Tạo phiên đầu tiên để nhập công ty và số gian hàng.</p></div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data?.sessions.map((session) => {
              const event = data.events.find((item) => item.id === session.event_id);
              return (
                <button key={session.id} onClick={() => onOpen(session.id)} className="glass group rounded-2xl p-5 text-left transition hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-lg hover:shadow-sky-100">
                  <div className="flex items-start justify-between gap-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-600"><Dices size={19} /></div>
                    <StatusBadge status={session.status} />
                  </div>
                  <h3 className="mt-4 font-bold text-slate-900 group-hover:text-sky-700">{session.name}</h3>
                  <p className="mt-1 truncate text-sm text-slate-500">{event?.name ?? "Sự kiện"}</p>
                  <p className="mt-3 text-xs text-slate-400">Cập nhật {dateTime(session.updated_at)}</p>
                </button>
              );
            })}
          </div>
        )}
      </section>}
    </div>
  );
}

function StatusBadge({ status }: { status: BoothSessionStatus }) {
  return (
    <span className={cn(
      "rounded-full border px-2.5 py-1 text-[11px] font-bold",
      status === "finalized" ? "border-slate-200 bg-slate-100 text-slate-600" :
        status === "exchange" ? "border-violet-200 bg-violet-50 text-violet-700" :
          status === "active" ? "border-emerald-200 bg-emerald-50 text-emerald-700" :
            "border-amber-200 bg-amber-50 text-amber-700",
    )}>{STATUS_LABEL[status]}</span>
  );
}

type RunOperation = (operation: () => Promise<void>, success?: string) => Promise<void>;

function SetupTab({ current, canManage, busy, run, refresh }: { current: BoothDrawState; canManage: boolean; busy: boolean; run: RunOperation; refresh: () => Promise<void> }) {
  const confirm = useConfirm();
  const apiOptions = useBoothApiOptions();
  const [companyPoolId, setCompanyPoolId] = useState("");
  const [boothPoolId, setBoothPoolId] = useState("");
  const [companyText, setCompanyText] = useState("");
  const [boothText, setBoothText] = useState("");
  const [poolName, setPoolName] = useState("");
  const [poolColor, setPoolColor] = useState("#0ea5e9");
  const [editingPoolId, setEditingPoolId] = useState("");
  const [editingPoolName, setEditingPoolName] = useState("");
  const [editingPoolColor, setEditingPoolColor] = useState("#0ea5e9");
  const [shareName, setShareName] = useState(current.session.name);
  const [startsAt, setStartsAt] = useState(dateTimeInput(current.session.starts_at));
  const [endsAt, setEndsAt] = useState(dateTimeInput(current.session.ends_at));
  const [venue, setVenue] = useState(current.session.venue ?? "");
  const [publicNote, setPublicNote] = useState(current.session.public_note ?? "");
  const [shareEnabled, setShareEnabled] = useState(current.session.share_enabled !== false);
  const [shareInfoOpen, setShareInfoOpen] = useState(false);
  const [preferencePoolId, setPreferencePoolId] = useState("");
  const [preferenceCompanyId, setPreferenceCompanyId] = useState("");
  const [preferenceBoothId, setPreferenceBoothId] = useState("");
  const defaultPoolId = current.pools[0]?.id ?? "";
  const selectedCompanyPool = companyPoolId || defaultPoolId;
  const selectedBoothPool = boothPoolId || defaultPoolId;
  const assignedCompanyIds = useMemo(() => new Set(current.assignments.map((item) => item.company_id)), [current.assignments]);
  const assignedBoothIds = useMemo(() => new Set(current.assignments.map((item) => item.booth_id)), [current.assignments]);
  const boothById = useMemo(() => new Map(current.booths.map((item) => [item.id, item])), [current.booths]);
  const companyById = useMemo(() => new Map(current.companies.map((item) => [item.id, item])), [current.companies]);
  const activePreferencePoolId = preferencePoolId || defaultPoolId;
  const preferenceCompanies = current.companies.filter((company) => company.pool_id === activePreferencePoolId && !assignedCompanyIds.has(company.id));
  const selectedPreferenceCompanyId = preferenceCompanies.some((company) => company.id === preferenceCompanyId) ? preferenceCompanyId : preferenceCompanies[0]?.id ?? "";
  const selectedPreferenceCompany = preferenceCompanies.find((company) => company.id === selectedPreferenceCompanyId);
  const reservedByOtherCompanies = new Set(current.companies.filter((company) => company.id !== selectedPreferenceCompanyId && company.preferred_booth_id).map((company) => company.preferred_booth_id));
  const preferenceBooths = current.booths.filter((booth) => booth.pool_id === activePreferencePoolId && !assignedBoothIds.has(booth.id) && !reservedByOtherCompanies.has(booth.id));
  const selectedPreferenceBoothId = preferenceBoothId || selectedPreferenceCompany?.preferred_booth_id || "";

  const addCompanies = () => run(async () => {
    await mutateBoothDraw({ action: "bulk_add_companies", sessionId: current.session.id, poolId: selectedCompanyPool, names: lines(companyText) }, apiOptions);
    setCompanyText("");
    await refresh();
  }, "Đã cập nhật danh sách công ty.");

  const addBooths = () => run(async () => {
    await mutateBoothDraw({ action: "bulk_add_booths", sessionId: current.session.id, poolId: selectedBoothPool, codes: lines(boothText) }, apiOptions);
    setBoothText("");
    await refresh();
  }, "Đã cập nhật danh sách gian hàng.");

  const addPool = () => run(async () => {
    await mutateBoothDraw({ action: "create_pool", sessionId: current.session.id, name: poolName, color: poolColor, sortOrder: current.pools.length * 10 + 10 }, apiOptions);
    setPoolName("");
    await refresh();
  }, "Đã thêm pool.");

  const saveShareInfo = () => run(async () => {
    await mutateBoothDraw({
      action: "update_session",
      sessionId: current.session.id,
      name: shareName,
      startsAt: startsAt ? new Date(startsAt).toISOString() : null,
      endsAt: endsAt ? new Date(endsAt).toISOString() : null,
      venue,
      publicNote,
      shareEnabled,
    }, apiOptions);
    await refresh();
  }, "Đã lưu thông tin trang chia sẻ.");

  const saveBoothPreference = (boothId: string) => run(async () => {
    await mutateBoothDraw({
      action: "set_company_booth_preference",
      sessionId: current.session.id,
      companyId: selectedPreferenceCompanyId,
      boothId,
    }, apiOptions);
    setPreferenceBoothId("");
    await refresh();
  }, boothId ? "Đã giữ vị trí này cho công ty. Vòng quay sẽ dừng tại đúng gian đã chọn." : "Đã bỏ gán trước vị trí.");

  const beginEditPool = (pool: BoothPool) => {
    setEditingPoolId(pool.id);
    setEditingPoolName(pool.name);
    setEditingPoolColor(pool.color);
  };

  const savePool = () => {
    const pool = current.pools.find((item) => item.id === editingPoolId);
    if (!pool) return Promise.resolve();
    return run(async () => {
      await mutateBoothDraw({
        action: "update_pool",
        sessionId: current.session.id,
        poolId: pool.id,
        name: editingPoolName,
        color: editingPoolColor,
        sortOrder: pool.sort_order,
      }, apiOptions);
      setEditingPoolId("");
      await refresh();
    }, "Đã cập nhật pool.");
  };

  const remove = async (kind: "company" | "booth" | "pool", id: string, name: string) => {
    if (!(await confirm({ title: `Xóa “${name}”?`, description: "Chỉ có thể xóa dữ liệu chưa phát sinh kết quả quay.", destructive: true, confirmText: "Xóa" }))) return;
    await run(async () => {
      await mutateBoothDraw({ action: kind === "company" ? "delete_company" : kind === "booth" ? "delete_booth" : "delete_pool", sessionId: current.session.id, [`${kind}Id`]: id }, apiOptions);
      await refresh();
    }, "Đã xóa dữ liệu.");
  };

  return (
    <div className="space-y-6">
      <section className="glass overflow-hidden rounded-2xl">
        <button type="button" onClick={() => setShareInfoOpen((value) => !value)} className={cn("flex w-full items-center justify-between gap-4 bg-gradient-to-r from-sky-50 to-cyan-50 px-5 py-4 text-left transition hover:from-sky-100 hover:to-cyan-50", shareInfoOpen && "border-b border-slate-100")}>
          <div>
            <h3 className="flex items-center gap-2 font-bold text-slate-900"><MapIcon size={17} className="text-sky-500" /> Thông tin hội thảo & trang chia sẻ</h3>
            <p className="mt-1 text-xs text-slate-500">{current.session.venue || current.session.starts_at ? [current.session.venue, current.session.starts_at ? dateTime(current.session.starts_at) : ""].filter(Boolean).join(" · ") : "Tên, thời gian, địa điểm và ghi chú dành cho khách."}</p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-2 text-xs font-semibold text-sky-700">{shareInfoOpen ? "Thu gọn" : "Mở chỉnh sửa"}<ChevronDown size={18} className={cn("transition-transform", shareInfoOpen && "rotate-180")} /></span>
        </button>
        {shareInfoOpen && <div className="grid gap-4 p-5 lg:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5 lg:col-span-2">
            <div>
              <p className="text-sm font-semibold text-slate-700">Cho phép xem qua link</p>
              <p className="mt-0.5 text-xs text-slate-500">Khách chỉ được xem sơ đồ, không thể chỉnh sửa.</p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
              <input type="checkbox" checked={shareEnabled} onChange={(event) => setShareEnabled(event.target.checked)} disabled={!canManage} className="h-4 w-4 accent-sky-500" /> {shareEnabled ? "Đang bật" : "Đang tắt"}
            </label>
          </div>
          <label className="block lg:col-span-2">
            <span className="mb-1.5 block text-xs font-semibold text-slate-500">Tên sự kiện / phiên hiển thị</span>
            <input value={shareName} onChange={(event) => setShareName(event.target.value)} disabled={!canManage} className={fieldClass} placeholder="Triển lãm Y khoa 2026" />
          </label>
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500"><CalendarDays size={13} /> Bắt đầu</span>
            <input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} disabled={!canManage} className={fieldClass} />
          </label>
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500"><CalendarDays size={13} /> Kết thúc</span>
            <input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} disabled={!canManage} className={fieldClass} />
          </label>
          <label className="block lg:col-span-2">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500"><MapPin size={13} /> Địa điểm</span>
            <input value={venue} onChange={(event) => setVenue(event.target.value)} disabled={!canManage} className={fieldClass} placeholder="Trung tâm Hội nghị…, 123 đường…" />
          </label>
          <label className="block lg:col-span-2">
            <span className="mb-1.5 block text-xs font-semibold text-slate-500">Ghi chú dành cho khách</span>
            <textarea rows={3} value={publicNote} onChange={(event) => setPublicNote(event.target.value)} disabled={!canManage} className={fieldClass} placeholder="Hướng dẫn check-in, giờ set-up gian hàng hoặc đầu mối liên hệ…" />
          </label>
          {canManage && <div className="flex flex-wrap items-center justify-between gap-3 lg:col-span-2">
            <p className="text-xs text-slate-500">Link xem không chứa passcode và chỉ cho phép tra cứu, không thể chỉnh sửa.</p>
            <button onClick={() => void saveShareInfo()} disabled={busy || !shareName.trim()} className={primaryButton}><Check size={16} /> Lưu thông tin</button>
          </div>}
        </div>}
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {current.pools.map((pool) => {
          const companies = current.companies.filter((item) => item.pool_id === pool.id);
          const booths = current.booths.filter((item) => item.pool_id === pool.id);
          const drawn = current.assignments.filter((item) => item.pool_id === pool.id).length;
          const shortage = booths.length < companies.length;
          return (
            <div key={pool.id} className="glass relative overflow-hidden rounded-2xl p-4">
              <div className="absolute inset-x-0 top-0 h-1" style={{ background: pool.color }} />
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-bold text-slate-900">{pool.name}</p><p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{pool.code}</p></div>
                {canManage && current.session.status !== "finalized" && (
                  <div className="flex items-center gap-2">
                    <button onClick={() => beginEditPool(pool)} className="text-slate-300 hover:text-sky-600" title="Đổi tên và màu"><Pencil size={14} /></button>
                    {companies.length === 0 && booths.length === 0 && <button onClick={() => void remove("pool", pool.id, pool.name)} className="text-slate-300 hover:text-red-500" title="Xóa pool"><Trash2 size={14} /></button>}
                  </div>
                )}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <Metric value={companies.length} label="Công ty" />
                <Metric value={booths.length} label="Gian" />
                <Metric value={drawn} label="Đã quay" />
              </div>
              {shortage && <p className="mt-3 rounded-lg bg-red-50 px-2 py-1.5 text-[11px] font-medium text-red-600">Thiếu {companies.length - booths.length} gian</p>}
            </div>
          );
        })}
      </div>

      {canManage && <section className="glass overflow-hidden rounded-2xl border-violet-200">
        <div className="border-b border-violet-100 bg-gradient-to-r from-violet-50 to-fuchsia-50 px-5 py-4">
          <h3 className="flex items-center gap-2 font-bold text-slate-900"><Crosshair size={17} className="text-violet-600" /> Gán trước vị trí (cơ cấu)</h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">Giữ một gian cụ thể cho công ty nhưng vẫn thực hiện hiệu ứng vòng quay. Gian đã giữ sẽ không thể rơi vào công ty khác.</p>
        </div>
        <div className="p-5">
          {canManage && current.session.status !== "finalized" && <div className="grid gap-3 lg:grid-cols-[180px_minmax(220px,1fr)_minmax(180px,1fr)_auto]">
            <select value={activePreferencePoolId} onChange={(event) => { setPreferencePoolId(event.target.value); setPreferenceCompanyId(""); setPreferenceBoothId(""); }} className={fieldClass}>
              {current.pools.map((pool) => <option key={pool.id} value={pool.id}>Pool {pool.name}</option>)}
            </select>
            <select value={selectedPreferenceCompanyId} onChange={(event) => { const company = current.companies.find((item) => item.id === event.target.value); setPreferenceCompanyId(event.target.value); setPreferenceBoothId(company?.preferred_booth_id ?? ""); }} className={fieldClass} disabled={preferenceCompanies.length === 0}>
              {preferenceCompanies.length === 0 ? <option value="">Không còn công ty chưa quay</option> : preferenceCompanies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
            </select>
            <select value={selectedPreferenceBoothId} onChange={(event) => setPreferenceBoothId(event.target.value)} className={fieldClass} disabled={!selectedPreferenceCompanyId || preferenceBooths.length === 0}>
              <option value="">Chọn gian muốn gán…</option>
              {preferenceBooths.map((booth) => <option key={booth.id} value={booth.id}>Gian {booth.booth_code}</option>)}
            </select>
            <button onClick={() => void saveBoothPreference(selectedPreferenceBoothId)} disabled={busy || !selectedPreferenceCompanyId || !selectedPreferenceBoothId} className={cn(primaryButton, "bg-violet-600 hover:bg-violet-700")}><Crosshair size={16} /> Gán vị trí</button>
          </div>}

          {selectedPreferenceCompany?.preferred_booth_id && canManage && current.session.status !== "finalized" && <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-100 bg-violet-50 px-3 py-2.5 text-xs text-violet-700">
            <span><strong>{selectedPreferenceCompany.name}</strong> đang được giữ gian <strong>{boothById.get(selectedPreferenceCompany.preferred_booth_id)?.booth_code ?? "—"}</strong>.</span>
            <button onClick={() => void saveBoothPreference("")} disabled={busy} className="font-bold text-red-600 hover:text-red-700">Bỏ gán trước</button>
          </div>}

          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {current.companies.filter((company) => company.preferred_booth_id).map((company) => {
              const booth = boothById.get(company.preferred_booth_id!);
              const pool = current.pools.find((item) => item.id === company.pool_id);
              return <div key={company.id} className="flex items-center gap-3 rounded-xl border border-violet-100 bg-white px-3 py-2.5"><span className="grid h-9 min-w-9 place-items-center rounded-lg px-2 text-xs font-black text-white" style={{ background: pool?.color ?? "#7c3aed" }}>{booth?.booth_code ?? "—"}</span><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-700">{company.name}</p><p className="text-[11px] text-violet-600">Đã gán trước · Pool {pool?.name}</p></div></div>;
            })}
            {current.companies.every((company) => !company.preferred_booth_id) && <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-400 sm:col-span-2 xl:col-span-3">Chưa có công ty nào được gán trước vị trí.</p>}
          </div>
        </div>
      </section>}

      {canManage && current.session.status !== "finalized" && editingPoolId && (
        <section className="glass rounded-2xl border-sky-200 p-5">
          <h3 className="flex items-center gap-2 font-bold text-slate-900"><Pencil size={16} className="text-sky-500" /> Chỉnh sửa pool</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_90px_auto_auto]">
            <input value={editingPoolName} onChange={(event) => setEditingPoolName(event.target.value)} className={fieldClass} placeholder="Tên pool" />
            <input type="color" value={editingPoolColor} onChange={(event) => setEditingPoolColor(event.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-white p-1" title="Màu pool" />
            <button onClick={() => void savePool()} disabled={busy || !editingPoolName.trim()} className={primaryButton}><Check size={16} /> Lưu</button>
            <button onClick={() => setEditingPoolId("")} disabled={busy} className={secondaryButton}>Huỷ</button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Đổi tên không làm thay đổi công ty, gian hàng hay kết quả đã gắn với pool này.</p>
        </section>
      )}

      {canManage && current.session.status !== "finalized" && (
        <div className="grid gap-6 xl:grid-cols-2">
          <BulkCard icon={Users} title="Nhập công ty" hint="Mỗi dòng một công ty; các tên trùng sẽ được bỏ qua.">
            <select value={selectedCompanyPool} onChange={(event) => setCompanyPoolId(event.target.value)} className={fieldClass}>{current.pools.map((pool) => <option key={pool.id} value={pool.id}>Pool {pool.name}</option>)}</select>
            <textarea rows={7} value={companyText} onChange={(event) => setCompanyText(event.target.value)} className={fieldClass} placeholder={"Công ty ABC\nCông ty XYZ"} />
            <button onClick={() => void addCompanies()} disabled={busy || lines(companyText).length === 0 || !selectedCompanyPool} className={primaryButton}><Plus size={16} /> Thêm công ty</button>
          </BulkCard>
          <BulkCard icon={LayoutGrid} title="Nhập số gian hàng" hint="Mỗi dòng một mã gian; hệ thống tự đặt ô sơ bộ lên sơ đồ.">
            <select value={selectedBoothPool} onChange={(event) => setBoothPoolId(event.target.value)} className={fieldClass}>{current.pools.map((pool) => <option key={pool.id} value={pool.id}>Pool {pool.name}</option>)}</select>
            <textarea rows={7} value={boothText} onChange={(event) => setBoothText(event.target.value)} className={fieldClass} placeholder={"A01\nA02\nA03"} />
            <button onClick={() => void addBooths()} disabled={busy || lines(boothText).length === 0 || !selectedBoothPool} className={primaryButton}><Plus size={16} /> Thêm gian hàng</button>
          </BulkCard>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <DataList title="Công ty" icon={Building2} empty="Chưa có công ty.">
          {current.pools.map((pool) => {
            const rows = current.companies.filter((item) => item.pool_id === pool.id);
            if (rows.length === 0) return null;
            return <ListGroup key={pool.id} pool={pool}>{rows.map((company) => <ListRow key={company.id} color={pool.color} main={company.name} detail={assignedCompanyIds.has(company.id) ? "Đã quay" : company.preferred_booth_id ? `Đã gán: ${boothById.get(company.preferred_booth_id)?.booth_code ?? "—"}` : "Chưa quay"} onDelete={canManage && !assignedCompanyIds.has(company.id) && current.session.status !== "finalized" ? () => void remove("company", company.id, company.name) : undefined} />)}</ListGroup>;
          })}
        </DataList>
        <DataList title="Gian hàng" icon={LayoutGrid} empty="Chưa có gian hàng.">
          {current.pools.map((pool) => {
            const rows = current.booths.filter((item) => item.pool_id === pool.id);
            if (rows.length === 0) return null;
            return <ListGroup key={pool.id} pool={pool}>{rows.map((booth) => { const reservedCompany = current.companies.find((company) => company.preferred_booth_id === booth.id); return <ListRow key={booth.id} color={pool.color} main={booth.booth_code} detail={assignedBoothIds.has(booth.id) ? "Đã cấp" : reservedCompany ? `Giữ cho ${companyById.get(reservedCompany.id)?.name}` : "Còn trống"} onDelete={canManage && !assignedBoothIds.has(booth.id) && current.session.status !== "finalized" ? () => void remove("booth", booth.id, booth.booth_code) : undefined} />; })}</ListGroup>;
          })}
        </DataList>
      </div>

      {canManage && current.session.status !== "finalized" && (
        <section className="glass rounded-2xl p-5">
          <h3 className="font-bold text-slate-900">Thêm pool khác</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_90px_auto]">
            <input value={poolName} onChange={(event) => setPoolName(event.target.value)} className={fieldClass} placeholder="Tên pool" />
            <input type="color" value={poolColor} onChange={(event) => setPoolColor(event.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-white p-1" title="Màu pool" />
            <button onClick={() => void addPool()} disabled={busy || !poolName.trim()} className={secondaryButton}><Plus size={16} /> Thêm pool</button>
          </div>
        </section>
      )}
    </div>
  );
}

function Metric({ value, label }: { value: number; label: string }) {
  return <div className="rounded-lg bg-slate-50 px-1 py-2"><p className="text-lg font-bold text-slate-800">{value}</p><p className="text-[10px] text-slate-400">{label}</p></div>;
}

function BulkCard({ icon: Icon, title, hint, children }: { icon: typeof Users; title: string; hint: string; children: React.ReactNode }) {
  return <section className="glass rounded-2xl p-5"><h3 className="flex items-center gap-2 font-bold text-slate-900"><Icon size={17} className="text-sky-500" /> {title}</h3><p className="mt-1 text-xs text-slate-500">{hint}</p><div className="mt-4 space-y-3">{children}</div></section>;
}

function DataList({ title, icon: Icon, empty, children }: { title: string; icon: typeof Users; empty: string; children: React.ReactNode }) {
  const rows = Array.isArray(children) ? children.filter(Boolean) : children;
  const isEmpty = Array.isArray(rows) && rows.length === 0;
  return <section className="glass rounded-2xl p-5"><h3 className="flex items-center gap-2 font-bold text-slate-900"><Icon size={17} className="text-sky-500" /> {title}</h3><div className="mt-4 max-h-[480px] space-y-4 overflow-auto pr-1">{isEmpty ? <p className="py-8 text-center text-sm text-slate-400">{empty}</p> : rows}</div></section>;
}

function ListGroup({ pool, children }: { pool: BoothPool; children: React.ReactNode }) {
  return <div><div className="mb-2 flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: pool.color }} /><span className="text-xs font-bold uppercase tracking-wider text-slate-500">{pool.name}</span></div><div className="space-y-1.5">{children}</div></div>;
}

function ListRow({ color, main, detail, onDelete }: { color: string; main: string; detail: string; onDelete?: () => void }) {
  return <div className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white/70 px-3 py-2.5"><span className="h-7 w-1 rounded-full" style={{ background: color }} /><span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700">{main}</span><span className="text-xs text-slate-400">{detail}</span>{onDelete && <button onClick={onDelete} className="text-slate-300 hover:text-red-500"><Trash2 size={14} /></button>}</div>;
}

function MapTab({ current, canManage, busy, setNotice, onRefresh, onTrackSave }: { current: BoothDrawState; canManage: boolean; busy: boolean; setNotice: (notice: Notice) => void; onRefresh: () => Promise<void>; onTrackSave: (operation: Promise<void>) => void }) {
  const apiOptions = useBoothApiOptions();
  const confirm = useConfirm();
  const [selectedId, setSelectedId] = useState(current.booths[0]?.id ?? "");
  const [localBooths, setLocalBooths] = useState(current.booths);
  const [uploading, setUploading] = useState(false);
  const drag = useRef<{ id: string; pointerId: number; startX: number; startY: number; x: number; y: number; nextX: number; nextY: number } | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const selected = localBooths.find((booth) => booth.id === selectedId) ?? localBooths[0];
  const poolById = useMemo(() => new Map(current.pools.map((pool) => [pool.id, pool])), [current.pools]);
  const assignedByBooth = useMemo(() => new Map(current.assignments.map((item) => [item.booth_id, item])), [current.assignments]);
  const companyById = useMemo(() => new Map(current.companies.map((item) => [item.id, item])), [current.companies]);

  const patchLocal = (id: string, patch: Partial<BoothZone>) => {
    setLocalBooths((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const saveZone = (zone: BoothZone) => {
    // Preserve edit order when a user moves or resizes several times quickly;
    // otherwise an older, slower request can overwrite the newest position.
    const operation = saveQueue.current.then(async () => {
      try {
        await mutateBoothDraw({ action: "update_booth", sessionId: current.session.id, boothId: zone.id, x: zone.x, y: zone.y, width: zone.width, height: zone.height, rotation: zone.rotation }, apiOptions);
        setNotice({ type: "success", text: `Đã lưu vị trí gian ${zone.booth_code}.` });
        // Keep the workspace-level snapshot in sync. The draw result overlay uses
        // that snapshot after MapTab unmounts, so leaving it stale can highlight
        // the booth at its previous position even though the database is correct.
        await onRefresh();
      } catch (error) {
        setNotice({ type: "error", text: errorText(error) });
        setLocalBooths(current.booths);
        await onRefresh();
      }
    });
    saveQueue.current = operation;
    onTrackSave(operation);
    return operation;
  };

  const pointerDown = (event: ReactPointerEvent<HTMLButtonElement>, zone: BoothZone) => {
    if (!canManage || current.session.status === "finalized") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: zone.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: zone.x, y: zone.y, nextX: zone.x, nextY: zone.y };
    setSelectedId(zone.id);
  };

  const pointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const canvas = event.currentTarget.parentElement?.getBoundingClientRect();
    const zone = localBooths.find((item) => item.id === state.id);
    if (!canvas || !zone) return;
    const nextX = Math.max(0, Math.min(100 - zone.width, state.x + (event.clientX - state.startX) / canvas.width * 100));
    const nextY = Math.max(0, Math.min(100 - zone.height, state.y + (event.clientY - state.startY) / canvas.height * 100));
    state.nextX = nextX;
    state.nextY = nextY;
    patchLocal(state.id, { x: nextX, y: nextY });
  };

  const pointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    if (state.nextX === state.x && state.nextY === state.y) return;
    const zone = localBooths.find((item) => item.id === state.id);
    if (zone) void saveZone({ ...zone, x: state.nextX, y: state.nextY });
  };

  const upload = async (file?: File) => {
    if (!file || !canManage) return;
    setUploading(true);
    setNotice(null);
    try {
      await uploadBoothMap(current.session.id, file, apiOptions);
      setNotice({ type: "success", text: "Đã tải sơ đồ lên." });
      await onRefresh();
    } catch (error) {
      setNotice({ type: "error", text: errorText(error) });
    } finally {
      setUploading(false);
    }
  };

  const applyStyleToPool = async () => {
    if (!selected || !canManage) return;
    const pool = poolById.get(selected.pool_id);
    const count = localBooths.filter((booth) => booth.pool_id === selected.pool_id).length;
    const accepted = await confirm({
      title: `Áp dụng cho ${count} gian pool ${pool?.name ?? "này"}?`,
      description: "Chiều rộng, chiều cao và góc xoay của ô đang chọn sẽ được áp dụng cho tất cả gian trong pool. Vị trí X/Y của từng gian vẫn được giữ riêng.",
      confirmText: "Áp dụng tất cả",
    });
    if (!accepted) return;
    setNotice(null);
    try {
      await mutateBoothDraw({
        action: "apply_booth_style_to_pool",
        sessionId: current.session.id,
        poolId: selected.pool_id,
        width: selected.width,
        height: selected.height,
        rotation: selected.rotation,
      }, apiOptions);
      setLocalBooths((items) => items.map((booth) => booth.pool_id === selected.pool_id ? {
        ...booth,
        width: selected.width,
        height: selected.height,
        rotation: selected.rotation,
        x: Math.min(booth.x, 100 - selected.width),
        y: Math.min(booth.y, 100 - selected.height),
      } : booth));
      setNotice({ type: "success", text: `Đã áp dụng kích thước cho ${count} gian thuộc pool ${pool?.name ?? "đã chọn"}.` });
      await onRefresh();
    } catch (error) {
      setNotice({ type: "error", text: errorText(error) });
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <section className="glass rounded-2xl p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h3 className="font-bold text-slate-900">Sơ đồ 2D tương tác</h3><p className="mt-1 text-xs text-slate-500">Kéo ô gian hàng tới đúng vị trí; dùng bảng bên phải để chỉnh kích thước và góc xoay.</p></div>
          {canManage && current.session.status !== "finalized" && (
            <label className={cn(secondaryButton, "cursor-pointer")}>
              {uploading ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} {current.mapUrl ? "Thay ảnh" : "Tải sơ đồ"}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={uploading || busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} />
            </label>
          )}
        </div>
        <div className="relative aspect-video w-full touch-none overflow-hidden rounded-xl border border-slate-200 bg-white" style={!current.mapUrl ? { backgroundImage: "linear-gradient(#e2e8f0 1px, transparent 1px), linear-gradient(90deg, #e2e8f0 1px, transparent 1px)", backgroundSize: "24px 24px" } : undefined}>
          {current.mapUrl ? <MapImage src={current.mapUrl} /> : <div className="absolute inset-0 grid place-items-center text-center text-slate-400"><div><ImagePlus className="mx-auto mb-2" size={32} /><p className="text-sm font-medium">Chưa tải ảnh sơ đồ</p><p className="mt-1 text-xs">Bạn vẫn có thể sắp ô trên lưới tạm</p></div></div>}
          {localBooths.map((zone) => {
            const pool = poolById.get(zone.pool_id);
            const assignment = assignedByBooth.get(zone.id);
            const company = assignment ? companyById.get(assignment.company_id) : undefined;
            return (
              <button
                key={zone.id}
                type="button"
                onPointerDown={(event) => pointerDown(event, zone)}
                onPointerMove={pointerMove}
                onPointerUp={pointerUp}
                onPointerCancel={pointerUp}
                onClick={() => setSelectedId(zone.id)}
                className={cn("absolute grid select-none place-items-center overflow-hidden border-2 text-[10px] font-black shadow-md transition-shadow sm:text-xs", selected?.id === zone.id ? "z-20 ring-4 ring-sky-300/60" : "z-10 hover:z-20 hover:ring-2 hover:ring-white", canManage && current.session.status !== "finalized" ? "cursor-move" : "cursor-default")}
                style={{ left: `${zone.x}%`, top: `${zone.y}%`, width: `${zone.width}%`, height: `${zone.height}%`, transform: `rotate(${zone.rotation}deg)`, borderColor: pool?.color ?? "#0ea5e9", background: `${pool?.color ?? "#0ea5e9"}d9`, color: "white" }}
                title={company ? `${zone.booth_code} · ${company.name}` : `${zone.booth_code} · Còn trống`}
              >
                <span className="truncate px-1 drop-shadow">{zone.booth_code}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">{current.pools.map((pool) => <span key={pool.id} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: pool.color }} />{pool.name}</span>)}</div>
      </section>

      <section className="glass h-fit rounded-2xl p-5">
        <h3 className="font-bold text-slate-900">Thuộc tính ô gian</h3>
        {!selected ? <p className="mt-5 text-sm text-slate-500">Chưa có gian hàng để bố trí.</p> : (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-slate-100 bg-white p-3"><p className="text-xl font-black text-slate-900">{selected.booth_code}</p><p className="text-xs text-slate-500">Pool {poolById.get(selected.pool_id)?.name}</p>{assignedByBooth.has(selected.id) && <p className="mt-2 text-xs font-medium text-emerald-600">{companyById.get(assignedByBooth.get(selected.id)!.company_id)?.name}</p>}</div>
            <ZoneField label="Trái (X)" value={selected.x} max={100 - selected.width} disabled={!canManage || current.session.status === "finalized"} onChange={(value) => patchLocal(selected.id, { x: value })} onCommit={() => void saveZone(selected)} />
            <ZoneField label="Trên (Y)" value={selected.y} max={100 - selected.height} disabled={!canManage || current.session.status === "finalized"} onChange={(value) => patchLocal(selected.id, { y: value })} onCommit={() => void saveZone(selected)} />
            <ZoneField label="Chiều rộng" value={selected.width} min={1} max={100 - selected.x} disabled={!canManage || current.session.status === "finalized"} onChange={(value) => patchLocal(selected.id, { width: value })} onCommit={() => void saveZone(selected)} />
            <ZoneField label="Chiều cao" value={selected.height} min={1} max={100 - selected.y} disabled={!canManage || current.session.status === "finalized"} onChange={(value) => patchLocal(selected.id, { height: value })} onCommit={() => void saveZone(selected)} />
            <ZoneField label="Góc xoay" value={selected.rotation} min={-180} max={180} disabled={!canManage || current.session.status === "finalized"} onChange={(value) => patchLocal(selected.id, { rotation: value })} onCommit={() => void saveZone(selected)} />
            <button onClick={() => void applyStyleToPool()} disabled={!canManage || busy || current.session.status === "finalized"} className={cn(secondaryButton, "w-full")}>
              <LayoutGrid size={16} /> Áp dụng cho tất cả gian cùng pool
            </button>
            <p className="rounded-xl bg-sky-50 p-3 text-xs leading-5 text-sky-700"><CircleHelp size={14} className="mr-1 inline" /> Tọa độ dùng phần trăm nên sơ đồ giữ đúng vị trí trên màn hình lớn lẫn nhỏ.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function ZoneField({ label, value, min = 0, max, disabled, onChange, onCommit }: { label: string; value: number; min?: number; max: number; disabled: boolean; onChange: (value: number) => void; onCommit: () => void }) {
  const safeMax = Math.max(min, max);
  // While typing, show the raw text; reformatting to one decimal on every
  // keystroke turned "12" into "1.0" and made multi-digit values impossible.
  const [draft, setDraft] = useState<string | null>(null);
  const update = (raw: string) => {
    setDraft(raw);
    if (raw.trim() === "") return;
    const number = Number(raw);
    if (Number.isFinite(number)) onChange(Math.max(min, Math.min(safeMax, number)));
  };
  const finish = () => {
    if (draft === null) return;
    setDraft(null);
    onCommit();
  };
  return <label className="block"><span className="mb-1 block text-xs font-semibold text-slate-500">{label}</span><div className="grid grid-cols-[1fr_82px] items-center gap-3"><input type="range" value={value} min={min} max={safeMax} step="0.2" disabled={disabled} onChange={(event) => onChange(Number(event.target.value))} onPointerUp={onCommit} onKeyUp={onCommit} className="w-full accent-sky-500" /><input type="number" value={draft ?? Number(value).toFixed(1)} min={min} max={safeMax} step="0.2" disabled={disabled} onChange={(event) => update(event.target.value)} onBlur={finish} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); finish(); } }} className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-xs font-semibold text-slate-700 outline-none focus:border-sky-400 disabled:bg-slate-50" /></div></label>;
}

function DrawTab({ current, canManage, busy, run, refresh, waitForMapSaves }: { current: BoothDrawState; canManage: boolean; busy: boolean; run: RunOperation; refresh: () => Promise<void>; waitForMapSaves: () => Promise<void> }) {
  const apiOptions = useBoothApiOptions();
  const drawScreenRef = useRef<HTMLDivElement>(null);
  const [poolId, setPoolId] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winners, setWinners] = useState<BoothDrawRpcResult[]>([]);
  const [winnerMap, setWinnerMap] = useState<Pick<BoothDrawState, "booths" | "mapUrl"> | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const view = useSyncExternalStore(subscribeDrawView, readDrawView, (): DrawView => "wheel");
  const [stage3d] = useState(createBooth3DController);
  const [no3d, setNo3d] = useState(false);
  const show3d = view === "3d" && !no3d;
  const activePoolId = poolId || current.pools[0]?.id || "";
  const pool = current.pools.find((item) => item.id === activePoolId);
  const assignedCompanies = useMemo(() => new Set(current.assignments.map((item) => item.company_id)), [current.assignments]);
  const assignedBooths = useMemo(() => new Set(current.assignments.map((item) => item.booth_id)), [current.assignments]);
  const companies = current.companies.filter((item) => item.pool_id === activePoolId && item.active && !assignedCompanies.has(item.id));
  // Same rule as draw_booth_for_company: a booth is available while no company
  // occupies it, so a booth vacated by "chuyển gian" returns to the draw.
  const freeBooths = current.booths.filter((item) => item.pool_id === activePoolId && item.active && !assignedBooths.has(item.id));
  const selectedCompanyId = companies.some((item) => item.id === companyId) ? companyId : companies[0]?.id ?? "";
  // The wheel only shows booths this company can actually win: a booth held
  // ("gán trước") for another company that has not drawn yet is never picked
  // by draw_booth_for_company, so it is left off the wheel. The company's own
  // held booth stays on it. Viewers never receive preferred_booth_id, so for
  // them this is simply every free booth.
  const heldForOthers = new Set(current.companies
    .filter((item) => item.active && item.preferred_booth_id && item.id !== selectedCompanyId && !assignedCompanies.has(item.id))
    .map((item) => item.preferred_booth_id));
  const booths = freeBooths.filter((item) => !heldForOthers.has(item.id));

  useEffect(() => {
    const handleFullscreen = () => setFullscreen(document.fullscreenElement === drawScreenRef.current);
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () => document.removeEventListener("fullscreenchange", handleFullscreen);
  }, []);

  const toggleFullscreen = async () => {
    if (!drawScreenRef.current) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await drawScreenRef.current.requestFullscreen();
  };

  const spin = () => run(async () => {
    if (!selectedCompanyId || booths.length === 0) throw new Error("Pool chưa đủ công ty hoặc gian hàng còn lại.");
    setSpinning(true);
    setWinners([]);
    setWinnerMap(null);
    // In the 3D view the highlight starts running at once and lands when the server answers.
    const stage = show3d ? stage3d.api() : null;
    stage?.spin(booths.map((item) => item.id));
    let landed = false;
    let result: BoothDrawRpcResult;
    try {
      await waitForMapSaves();
      const response = await mutateBoothDraw<{ result: BoothDrawRpcResult; results: BoothDrawRpcResult[] }>({ action: "draw", sessionId: current.session.id, companyId: selectedCompanyId, requestKey: newRequestKey() }, apiOptions);
      result = response.result;
      if (!result) throw new Error("Không nhận được kết quả quay.");
      if (stage) {
        const drawn = response.results?.length ? response.results : [result];
        await stage.land(drawn.map((item) => ({ boothId: item.booth_id, companyName: item.company_name })));
        landed = true;
      } else {
        const selectedIndex = Math.max(0, booths.findIndex((item) => item.id === result.booth_id));
        setRotation(value => nextWheelRotation(value, selectedIndex, booths.length));
        await new Promise((resolve) => window.setTimeout(resolve, 3600));
      }
      // Always render the result against coordinates read after the draw. This
      // also covers a position save that was still in flight when the user
      // switched from the map tab to the wheel.
      try {
        const latest = await loadBoothDraw(current.session.id, { publicMode: apiOptions.publicMode });
        setWinnerMap(latest.current ? { booths: latest.current.booths, mapUrl: latest.current.mapUrl } : { booths: current.booths, mapUrl: current.mapUrl });
      } catch {
        setWinnerMap({ booths: current.booths, mapUrl: current.mapUrl });
      }
      setWinners(response.results?.length ? response.results : [result]);
    } finally {
      if (stage && !landed) stage.stop();
      setSpinning(false);
    }
  });

  const closeWinner = async () => {
    if (show3d) stage3d.api()?.reset();
    setWinners([]);
    setWinnerMap(null);
    setCompanyId("");
    await refresh();
  };

  const poolStats = current.pools.map((item) => {
    const totalCompanies = current.companies.filter((company) => company.pool_id === item.id).length;
    const done = current.assignments.filter((assignment) => assignment.pool_id === item.id).length;
    const available = current.booths.filter((booth) => booth.pool_id === item.id && booth.active && !assignedBooths.has(booth.id)).length;
    return { ...item, totalCompanies, done, available };
  });

  return (
    <div ref={drawScreenRef} className={cn(fullscreen && "min-h-screen overflow-y-auto bg-slate-100 p-4 sm:p-6")}>
      <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
        <section className="glass h-fit rounded-2xl p-5">
          <h3 className="font-bold text-slate-900">Lượt quay tiếp theo</h3>
          <div className="mt-4 space-y-4">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-500">Pool tài trợ</span><select value={activePoolId} onChange={(event) => { setPoolId(event.target.value); setCompanyId(""); }} className={fieldClass}>{current.pools.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-500">Công ty</span><select value={selectedCompanyId} onChange={(event) => setCompanyId(event.target.value)} className={fieldClass}><option value="">Chọn công ty…</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-3"><Metric value={companies.length} label="Công ty chưa quay" /><Metric value={freeBooths.length} label="Gian còn lại" /></div>
            {companies.length === 2 && freeBooths.length === 2 && <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs leading-5 text-sky-700">Đây là lượt quay áp chót. Sau khi có kết quả, hệ thống sẽ tự gán gian còn lại cho công ty cuối và hiển thị cả hai vị trí.</p>}
            {companies.length > freeBooths.length && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-700">Pool {pool?.name} thiếu {companies.length - freeBooths.length} gian hàng. Hãy bổ sung trước khi quay hết.</p>}
            {selectedCompanyId && booths.length === 0 && freeBooths.length > 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-700">Các gian trống còn lại đều đang được giữ trước cho công ty khác. Hãy quay các công ty đó trước, hoặc bỏ gán trước ở tab Thiết lập.</p>}
            <button onClick={() => void spin()} disabled={!canManage || busy || spinning || !selectedCompanyId || booths.length === 0 || current.session.status === "finalized"} className={cn(primaryButton, "w-full py-3")}><Dices size={18} /> {spinning ? "Đang quay…" : "Quay gian hàng"}</button>
            {current.session.status === "finalized" && <p className="text-center text-xs text-slate-500">Phiên đã chốt, không thể quay thêm.</p>}
          </div>
        </section>

        <section className="glass rounded-2xl p-5 sm:p-8">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div><h3 className="font-bold text-slate-900">{show3d ? "Sân khấu 3D" : "Vòng quay"} pool {pool?.name ?? ""}</h3><p className="mt-0.5 text-xs text-slate-500">{no3d ? "Máy này không chạy được 3D, đang dùng vòng quay." : "Mở toàn màn hình khi trình chiếu tại hội trường."}</p></div>
            <div className="flex flex-wrap justify-end gap-2">
              <div role="group" aria-label="Kiểu trình chiếu" className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
                {(["wheel", "3d"] as const).map((item) => <button key={item} type="button" aria-pressed={view === item} disabled={spinning || (item === "3d" && no3d)} onClick={() => writeDrawView(item)} className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50", view === item ? "bg-slate-900 text-on-brand" : "text-slate-600 hover:bg-slate-100")}>{item === "wheel" ? "Vòng quay" : "3D"}</button>)}
              </div>
              {current.session.share_token && current.session.share_enabled !== false ? <a href={`/booth-map/${encodeURIComponent(current.session.share_token)}`} target="_blank" rel="noreferrer" className={secondaryButton}><MapIcon size={16} /> Sơ đồ tổng thể</a> : <button disabled className={secondaryButton}><MapIcon size={16} /> Sơ đồ tổng thể</button>}
              <button onClick={() => void toggleFullscreen()} className={secondaryButton}>{fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />} {fullscreen ? "Thu nhỏ" : "Toàn màn hình"}</button>
            </div>
          </div>
          {show3d ? (
            <Booth3DStage
              sessionId={current.session.id}
              controller={stage3d}
              booths={current.booths}
              pools={current.pools}
              assignments={current.assignments}
              companies={current.companies}
              mapUrl={current.mapUrl}
              focusPoolId={activePoolId}
              onUnsupported={() => setNo3d(true)}
              className={fullscreen ? "h-[calc(100vh-190px)] min-h-[420px]" : "h-[min(70vh,720px)] min-h-[420px]"}
            />
          ) : (
            <div className="mx-auto flex max-w-2xl flex-col items-center">
              <PrizeWheel items={booths.map((booth, index) => ({ id: booth.id, name: booths.length <= 36 ? booth.booth_code : "", color: index % 2 === 0 ? pool?.color ?? "#0ea5e9" : "#64748b" }))} rotation={rotation} center={pool?.name ?? "Pool"} spinning={spinning} />
              <div className="mt-7 flex max-h-28 flex-wrap justify-center gap-2 overflow-auto">{booths.map((booth) => <span key={booth.id} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-600">{booth.booth_code}</span>)}</div>
            </div>
          )}
        </section>
      </div>

      <section className="glass mt-6 rounded-2xl p-5">
        <h3 className="mb-4 font-bold text-slate-900">Tiến độ theo pool</h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{poolStats.map((item) => <div key={item.id} className="rounded-xl border border-slate-100 bg-white p-3"><div className="mb-2 flex items-center justify-between"><span className="text-sm font-bold text-slate-700">{item.name}</span><span className="h-2.5 w-2.5 rounded-full" style={{ background: item.color }} /></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${item.totalCompanies ? item.done / item.totalCompanies * 100 : 0}%`, background: item.color }} /></div><p className="mt-2 text-xs text-slate-500">{item.done}/{item.totalCompanies} đã quay · {item.available} gian trống</p></div>)}</div>
      </section>

      {winners.length > 0 && (show3d
        ? <Winner3DCard current={current} winners={winners} onClose={() => void closeWinner()} />
        : <WinnerOverlay current={current} mapSnapshot={winnerMap} winners={winners} onClose={() => void closeWinner()} />)}
    </div>
  );
}

function WinnerOverlay({ current, mapSnapshot, winners, onClose }: { current: BoothDrawState; mapSnapshot: Pick<BoothDrawState, "booths" | "mapUrl"> | null; winners: BoothDrawRpcResult[]; onClose: () => void }) {
  const isFinalPair = winners.length === 2;
  const resultBooths = mapSnapshot?.booths ?? current.booths;
  const resultMapUrl = mapSnapshot?.mapUrl ?? current.mapUrl;
  return (
    <div className="fixed inset-0 z-[80] overflow-auto bg-slate-950/90 p-3 backdrop-blur-md sm:p-5">
      <div className="mx-auto flex min-h-full max-w-7xl items-center justify-center">
        <div className="w-full overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div className="p-5 text-center text-on-brand sm:p-7" style={{ background: `linear-gradient(135deg, ${winners[0].pool_color}, #0f172a)` }}>
            <p className="text-xs font-semibold uppercase tracking-[0.25em] sm:text-sm">Kết quả pool {winners[0].pool_name}</p>
            {isFinalPair ? (
              <><h2 className="mt-2 text-2xl font-black sm:text-4xl">Hai vị trí cuối đã được xác định</h2><p className="mt-2 text-sm text-white/80">Gian cuối được tự động gán vì chỉ còn một lựa chọn duy nhất.</p></>
            ) : (
              <><h2 className="mt-2 text-3xl font-black sm:text-5xl">Gian {winners[0].booth_code}</h2><p className="mt-2 text-lg font-semibold">{winners[0].company_name}</p></>
            )}
          </div>
          <div className="p-4 sm:p-6">
            {isFinalPair && <div className="mb-4 grid gap-3 sm:grid-cols-2">{winners.map((winner, index) => <div key={winner.result_id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:p-4"><span className={cn("grid h-14 w-14 shrink-0 place-items-center rounded-xl text-lg font-black text-on-brand shadow-md", index === 0 ? "bg-red-500" : "bg-violet-600")}>{winner.booth_code}</span><div className="min-w-0"><p className="truncate font-bold text-slate-900 sm:text-lg">{winner.company_name}</p><p className="mt-0.5 text-xs text-slate-500">{index === 0 ? "Kết quả vừa quay" : "Tự động nhận gian còn lại"}</p></div></div>)}</div>}
            <div className="relative aspect-video overflow-hidden rounded-2xl border border-slate-200 bg-slate-100" style={!resultMapUrl ? { backgroundImage: "linear-gradient(#cbd5e1 1px, transparent 1px), linear-gradient(90deg, #cbd5e1 1px, transparent 1px)", backgroundSize: "24px 24px" } : undefined}>
              {resultMapUrl && <MapImage src={resultMapUrl} />}
              {winners.map((winner, index) => {
                const zone = resultBooths.find((item) => item.id === winner.booth_id);
                if (!zone) return null;
                return <div key={winner.result_id} className={cn("absolute z-10 grid animate-pulse place-items-center overflow-hidden border-4 border-white text-center text-[9px] font-black text-on-brand sm:text-sm", index === 0 ? "bg-red-500 shadow-[0_0_0_8px_rgba(239,68,68,.35),0_0_40px_rgba(239,68,68,.9)]" : "bg-violet-600 shadow-[0_0_0_8px_rgba(124,58,237,.35),0_0_40px_rgba(124,58,237,.8)]")} style={{ left: `${zone.x}%`, top: `${zone.y}%`, width: `${zone.width}%`, height: `${zone.height}%`, transform: `rotate(${zone.rotation}deg)` }} title={`${winner.company_name} · Gian ${winner.booth_code}`}><span className="truncate px-1">{winner.booth_code}<span className="hidden sm:inline"> · {winner.company_name}</span></span></div>;
              })}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {current.session.share_token && current.session.share_enabled !== false && <a href={`/booth-map/${encodeURIComponent(current.session.share_token)}`} target="_blank" rel="noreferrer" className={cn(secondaryButton, "min-w-48 py-3")}><ExternalLink size={17} /> Xem sơ đồ tổng thể</a>}
              <button onClick={onClose} className={cn(primaryButton, "min-w-44 py-3")}><Check size={18} /> {isFinalPair ? "OK, hoàn tất pool" : "OK, quay tiếp"}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Result card for the 3D view: the stage behind it already shows the booth, so no map here.
function Winner3DCard({ current, winners, onClose }: { current: BoothDrawState; winners: BoothDrawRpcResult[]; onClose: () => void }) {
  const isFinalPair = winners.length === 2;
  return (
    <div className="fixed inset-x-0 bottom-4 z-[80] flex justify-center px-3 sm:bottom-8">
      <div className="w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/5 animate-in fade-in zoom-in-95">
        <div className="p-5 text-center text-on-brand sm:p-6" style={{ background: `linear-gradient(135deg, ${winners[0].pool_color}, #0f172a)` }}>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] sm:text-sm">Kết quả pool {winners[0].pool_name}</p>
          {isFinalPair ? (
            <h2 className="mt-2 text-2xl font-black sm:text-3xl">Hai vị trí cuối đã được xác định</h2>
          ) : (
            <><h2 className="mt-2 text-4xl font-black sm:text-5xl">Gian {winners[0].booth_code}</h2><p className="mt-1 text-lg font-semibold">{winners[0].company_name}</p></>
          )}
        </div>
        <div className="p-4 sm:p-5">
          {isFinalPair && <div className="mb-4 grid gap-3 sm:grid-cols-2">{winners.map((winner, index) => <div key={winner.result_id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3"><span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-xl text-base font-black text-on-brand shadow-md", index === 0 ? "bg-red-500" : "bg-violet-600")}>{winner.booth_code}</span><div className="min-w-0"><p className="truncate font-bold text-slate-900">{winner.company_name}</p><p className="mt-0.5 text-xs text-slate-500">{index === 0 ? "Kết quả vừa quay" : "Tự động nhận gian còn lại"}</p></div></div>)}</div>}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {current.session.share_token && current.session.share_enabled !== false && <a href={`/booth-map/${encodeURIComponent(current.session.share_token)}`} target="_blank" rel="noreferrer" className={cn(secondaryButton, "min-w-44 py-3")}><ExternalLink size={17} /> Xem sơ đồ tổng thể</a>}
            <button onClick={onClose} className={cn(primaryButton, "min-w-44 py-3")}><Check size={18} /> {isFinalPair ? "OK, hoàn tất pool" : "OK, quay tiếp"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MapImage({ src }: { src: string }) {
  // Signed private-storage URLs should be loaded directly rather than cached by
  // the Next image optimizer after their token expires.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="Sơ đồ gian hàng" className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill" />;
}

function ExchangeTab({ current, canManage, busy, run, refresh }: { current: BoothDrawState; canManage: boolean; busy: boolean; run: RunOperation; refresh: () => Promise<void> }) {
  const apiOptions = useBoothApiOptions();
  const [poolId, setPoolId] = useState("");
  const [mode, setMode] = useState<"swap" | "move">("swap");
  const [companyA, setCompanyA] = useState("");
  const [companyB, setCompanyB] = useState("");
  const [targetBooth, setTargetBooth] = useState("");
  const [reason, setReason] = useState("");
  const activePoolId = poolId || current.pools[0]?.id || "";
  const companyById = useMemo(() => new Map(current.companies.map((item) => [item.id, item])), [current.companies]);
  const boothById = useMemo(() => new Map(current.booths.map((item) => [item.id, item])), [current.booths]);
  const assignmentByCompany = useMemo(() => new Map(current.assignments.map((item) => [item.company_id, item])), [current.assignments]);
  const occupied = useMemo(() => new Set(current.assignments.map((item) => item.booth_id)), [current.assignments]);
  const poolAssignments = current.assignments.filter((item) => item.pool_id === activePoolId);
  const reservedBooths = useMemo(() => new Set(current.companies
    .filter((company) => company.active && company.preferred_booth_id && !assignmentByCompany.has(company.id))
    .map((company) => company.preferred_booth_id)), [current.companies, assignmentByCompany]);
  const emptyBooths = current.booths.filter((item) => item.pool_id === activePoolId && item.active && !occupied.has(item.id) && !reservedBooths.has(item.id));

  const submit = () => run(async () => {
    if (mode === "swap") {
      await mutateBoothDraw({ action: "swap", sessionId: current.session.id, companyAId: companyA, companyBId: companyB, reason }, apiOptions);
    } else {
      await mutateBoothDraw({ action: "move", sessionId: current.session.id, companyId: companyA, targetBoothId: targetBooth, reason }, apiOptions);
    }
    setCompanyA(""); setCompanyB(""); setTargetBooth(""); setReason("");
    await refresh();
  }, mode === "swap" ? "Đã đổi gian cho hai công ty." : "Đã chuyển công ty sang gian trống.");

  return (
    <div className="grid gap-6 xl:grid-cols-[420px_1fr]">
      <section className="glass h-fit rounded-2xl p-5">
        <h3 className="flex items-center gap-2 font-bold text-slate-900"><Shuffle size={17} className="text-violet-500" /> Thực hiện trao đổi</h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">Chỉ đổi trong cùng pool. Kết quả quay gốc được giữ nguyên; thay đổi này được ghi vào nhật ký.</p>
        <div className="mt-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1"><button onClick={() => setMode("swap")} className={cn("rounded-lg px-3 py-2 text-sm font-semibold", mode === "swap" ? "bg-white text-violet-700 shadow-sm" : "text-slate-500")}>Đổi 2 công ty</button><button onClick={() => setMode("move")} className={cn("rounded-lg px-3 py-2 text-sm font-semibold", mode === "move" ? "bg-white text-violet-700 shadow-sm" : "text-slate-500")}>Chuyển sang gian trống</button></div>
        <div className="mt-4 space-y-4">
          <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-500">Pool</span><select value={activePoolId} onChange={(event) => { setPoolId(event.target.value); setCompanyA(""); setCompanyB(""); setTargetBooth(""); }} className={fieldClass}>{current.pools.map((pool) => <option key={pool.id} value={pool.id}>{pool.name}</option>)}</select></label>
          <AssignmentSelect label={mode === "swap" ? "Công ty A" : "Công ty cần chuyển"} value={companyA} assignments={poolAssignments} companyById={companyById} boothById={boothById} onChange={setCompanyA} />
          {mode === "swap" ? <AssignmentSelect label="Công ty B" value={companyB} assignments={poolAssignments.filter((item) => item.company_id !== companyA)} companyById={companyById} boothById={boothById} onChange={setCompanyB} /> : <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-500">Gian trống đích</span><select value={targetBooth} onChange={(event) => setTargetBooth(event.target.value)} className={fieldClass}><option value="">Chọn gian trống…</option>{emptyBooths.map((booth) => <option key={booth.id} value={booth.id}>{booth.booth_code}</option>)}</select></label>}
          <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-500">Lý do / ghi chú</span><textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className={fieldClass} placeholder="Hai công ty đã thống nhất đổi vị trí…" /></label>
          <button onClick={() => void submit()} disabled={!canManage || busy || current.session.status === "finalized" || !companyA || (mode === "swap" ? !companyB : !targetBooth)} className={cn(primaryButton, "w-full bg-violet-600 hover:bg-violet-700")}><ArrowRightLeft size={16} /> Xác nhận {mode === "swap" ? "đổi gian" : "chuyển gian"}</button>
          {current.session.status === "finalized" && <p className="text-center text-xs text-slate-500">Mở lại phiên nếu cần thay đổi.</p>}
        </div>
      </section>

      <section className="glass rounded-2xl p-5">
        <h3 className="font-bold text-slate-900">Vị trí hiện tại</h3>
        <div className="mt-4 grid gap-3 md:grid-cols-2">{current.pools.map((pool) => {
          const rows = current.assignments.filter((item) => item.pool_id === pool.id);
          return <div key={pool.id} className="rounded-2xl border border-slate-100 bg-white p-4"><div className="mb-3 flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: pool.color }} /><h4 className="text-sm font-bold text-slate-800">{pool.name}</h4><span className="ml-auto text-xs text-slate-400">{rows.length}</span></div><div className="space-y-2">{rows.length === 0 ? <p className="py-3 text-center text-xs text-slate-400">Chưa có kết quả</p> : rows.map((assignment) => <div key={assignment.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"><span className="min-w-0 flex-1 truncate text-slate-600">{companyById.get(assignment.company_id)?.name}</span><ArrowRightLeft size={12} className="text-slate-300" /><span className="font-black text-slate-900">{boothById.get(assignment.booth_id)?.booth_code}</span></div>)}</div></div>;
        })}</div>
        {current.assignments.length === 0 && <div className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-700">Chưa có công ty nào quay gian hàng.</div>}
        {companyA && <ExchangePreview mode={mode} first={assignmentByCompany.get(companyA)} second={assignmentByCompany.get(companyB)} target={boothById.get(targetBooth)} companyById={companyById} boothById={boothById} />}
      </section>
    </div>
  );
}

function AssignmentSelect({ label, value, assignments, companyById, boothById, onChange }: { label: string; value: string; assignments: BoothAssignment[]; companyById: Map<string, BoothCompany>; boothById: Map<string, BoothZone>; onChange: (value: string) => void }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-500">{label}</span><select value={value} onChange={(event) => onChange(event.target.value)} className={fieldClass}><option value="">Chọn công ty…</option>{assignments.map((assignment) => <option key={assignment.id} value={assignment.company_id}>{companyById.get(assignment.company_id)?.name} — Gian {boothById.get(assignment.booth_id)?.booth_code}</option>)}</select></label>;
}

function ExchangePreview({ mode, first, second, target, companyById, boothById }: { mode: "swap" | "move"; first?: BoothAssignment; second?: BoothAssignment; target?: BoothZone; companyById: Map<string, BoothCompany>; boothById: Map<string, BoothZone> }) {
  if (!first) return null;
  const firstName = companyById.get(first.company_id)?.name;
  const firstBooth = boothById.get(first.booth_id)?.booth_code;
  return <div className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 p-4"><p className="text-xs font-bold uppercase tracking-wider text-violet-500">Xem trước</p>{mode === "swap" && second ? <div className="mt-2 space-y-2 text-sm text-violet-900"><p><strong>{firstName}</strong>: {firstBooth} → {boothById.get(second.booth_id)?.booth_code}</p><p><strong>{companyById.get(second.company_id)?.name}</strong>: {boothById.get(second.booth_id)?.booth_code} → {firstBooth}</p></div> : target ? <p className="mt-2 text-sm text-violet-900"><strong>{firstName}</strong>: {firstBooth} → {target.booth_code}</p> : null}</div>;
}

function HistoryTab({ current }: { current: BoothDrawState }) {
  const companyById = useMemo(() => new Map(current.companies.map((item) => [item.id, item])), [current.companies]);
  const boothById = useMemo(() => new Map(current.booths.map((item) => [item.id, item])), [current.booths]);
  const poolById = useMemo(() => new Map(current.pools.map((item) => [item.id, item])), [current.pools]);
  const currentByCompany = useMemo(() => new Map(current.assignments.map((item) => [item.company_id, item])), [current.assignments]);
  return (
    <div className="space-y-6">
      <section className="glass overflow-hidden rounded-2xl">
        <div className="border-b border-slate-100 p-5"><h3 className="font-bold text-slate-900">Kết quả quay gốc</h3><p className="mt-1 text-xs text-slate-500">Bảng này không thay đổi khi các công ty trao đổi gian.</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-400"><tr><th className="px-5 py-3">Thời gian</th><th className="px-5 py-3">Pool</th><th className="px-5 py-3">Công ty</th><th className="px-5 py-3">Gian quay được</th><th className="px-5 py-3">Gian hiện tại</th></tr></thead><tbody className="divide-y divide-slate-100">{current.results.map((result) => { const assignment = currentByCompany.get(result.company_id); const changed = assignment?.booth_id !== result.booth_id; return <tr key={result.id} className="bg-white/60"><td className="px-5 py-3 text-slate-500">{dateTime(result.drawn_at)}</td><td className="px-5 py-3"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: poolById.get(result.pool_id)?.color }} />{poolById.get(result.pool_id)?.name}</span></td><td className="px-5 py-3 font-medium text-slate-700">{companyById.get(result.company_id)?.name}</td><td className="px-5 py-3 font-black text-slate-900">{boothById.get(result.booth_id)?.booth_code}</td><td className="px-5 py-3"><span className={cn("font-black", changed ? "text-violet-600" : "text-slate-900")}>{assignment ? boothById.get(assignment.booth_id)?.booth_code : "—"}</span>{changed && <span className="ml-2 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-600">Đã đổi</span>}</td></tr>; })}{current.results.length === 0 && <tr><td colSpan={5} className="px-5 py-12 text-center text-slate-400">Chưa có lượt quay.</td></tr>}</tbody></table></div>
      </section>

      <section className="glass rounded-2xl p-5">
        <h3 className="font-bold text-slate-900">Nhật ký trao đổi</h3>
        <div className="mt-4 space-y-3">{current.exchanges.map((log) => {
          const firstName = companyById.get(log.company_a_id)?.name;
          const secondName = log.company_b_id ? companyById.get(log.company_b_id)?.name : null;
          return <div key={log.id} className="rounded-xl border border-slate-100 bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700">{log.action === "swap" ? "Đổi 2 công ty" : "Chuyển gian trống"}</span><span className="text-xs text-slate-400">{dateTime(log.created_at)}</span></div><p className="mt-3 text-sm text-slate-700">{log.action === "swap" ? <><strong>{firstName}</strong>: {boothById.get(log.booth_a_before_id)?.booth_code} → {boothById.get(log.booth_a_after_id)?.booth_code}; <strong>{secondName}</strong>: {log.booth_b_before_id ? boothById.get(log.booth_b_before_id)?.booth_code : "—"} → {log.booth_b_after_id ? boothById.get(log.booth_b_after_id)?.booth_code : "—"}</> : <><strong>{firstName}</strong>: {boothById.get(log.booth_a_before_id)?.booth_code} → {boothById.get(log.booth_a_after_id)?.booth_code}</>}</p>{log.reason && <p className="mt-2 text-xs italic text-slate-500">“{log.reason}”</p>}<p className="mt-2 text-[11px] text-slate-400">Thực hiện bởi {log.created_by ?? "—"}</p></div>;
        })}{current.exchanges.length === 0 && <p className="rounded-xl bg-slate-50 py-10 text-center text-sm text-slate-400">Chưa có trao đổi nào.</p>}</div>
      </section>
    </div>
  );
}
