"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Landmark,
  Link2,
  Loader2,
  Lock,
  Mail,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Undo2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  normalizeSearchText,
  type HsccPortalAdminPayload,
  type HsccPortalPatchPayload,
} from "@/lib/hscc";
import { buildPublicUrl } from "@/lib/site-url";
import { isPdfUploadUrl } from "@/lib/survey-file-upload";
import {
  getPortalAuthHeaders,
  portalFetchJson,
} from "./portal-api";
import { useEventPortal } from "./PortalContext";

type PaymentFilter = "all" | "paid" | "pending" | "free" | "missing_payer_info";
type CheckinFilter = "all" | "checked_in" | "pending";

type PortalRegistrationQuestion = {
  id: string;
  text: string;
  type: string;
  options: string[] | null;
  isHallSelector: boolean;
};

type PortalRegistrationRow = {
  id: string;
  displayName: string;
  role: string;
  hospital: string;
  phone: string;
  email: string | null;
  hall: string | null;
  submittedAt: string;
  checkedIn: boolean;
  checkedInAt: string | null;
  paymentStatus: string;
  paymentProvider?: "payos" | "vnpay" | "bank_transfer" | null;
  paymentAmount: number | null;
  paymentOrderCode: number | null;
  paymentReference?: string | null;
  paymentPayerName?: string | null;
  paymentPayerBank?: string | null;
  paymentPayerAccount?: string | null;
  paymentTransactionDateTime?: string | null;
  paidAt: string | null;
  emailStatus: string | null;
  emailSentAt: string | null;
  answers: Record<string, string>;
};

type PortalRegistrationsResponse = {
  ok: true;
  surveyId: string | null;
  surveyTitle: string | null;
  isClosed?: boolean;
  paymentEnabled: boolean;
  paymentMethod?: "payos" | "vnpay" | "bank_transfer" | null;
  questions: PortalRegistrationQuestion[];
  registrations: PortalRegistrationRow[];
  total: number;
  filteredTotal: number;
  summary: {
    total: number;
    checkedIn: number;
    paid: number;
    pendingPayment: number;
    paidWithPayerInfo?: number;
    revenue: number;
  };
};

type PortalReconcileResponse = {
  ok: true;
  scanned: number;
  transitionedToPaid: number;
  backfilledPayerInfo: number;
  updatedStatus: number;
  unchanged: number;
  failedCount: number;
};

type PortalConfirmPaymentResponse = {
  ok: true;
  alreadyPaid?: boolean;
  responseId: string;
  paymentStatus: string;
  paidAt?: string | null;
  emailSent?: boolean;
  emailError?: string | null;
};

const PAGE_LIMIT = 50;

const HONORIFIC_TOKENS = new Set([
  "gs",
  "pgs",
  "ts",
  "ths",
  "bs",
  "cki",
  "ckii",
  "ck1",
  "ck2",
  "bscki",
  "bsckii",
  "dd",
  "ds",
  "cn",
  "ks",
  "dr",
  "prof",
  "mr",
  "ms",
  "mrs",
]);

function normalizePersonNameForCompare(value: string | null | undefined): string {
  const tokens = normalizeSearchText(value ?? "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  let start = 0;
  while (start < tokens.length - 1 && HONORIFIC_TOKENS.has(tokens[start])) {
    start += 1;
  }
  return tokens.slice(start).join(" ");
}

function isDifferentPayerName(
  registeredName: string | null | undefined,
  payerName: string | null | undefined,
): boolean {
  const normRegistered = normalizePersonNameForCompare(registeredName);
  const normPayer = normalizePersonNameForCompare(payerName);
  if (!normRegistered || !normPayer) return false;
  return normRegistered !== normPayer;
}

const PAYMENT_FILTERS: Array<{ value: PaymentFilter; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "paid", label: "Đã thanh toán" },
  { value: "pending", label: "Chờ thanh toán" },
  { value: "free", label: "Miễn phí" },
];

const CHECKIN_FILTERS: Array<{ value: CheckinFilter; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "checked_in", label: "Đã check-in" },
  { value: "pending", label: "Chưa check-in" },
];

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const trimmed = iso.trim();
  if (!trimmed) return "—";
  // PayOS bank timestamps often arrive as "YYYY-MM-DD HH:mm:ss" in Vietnam time (+07:00).
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(?::\d{2})?$/.test(trimmed)
    ? `${trimmed.replace(/\s+/, "T")}+07:00`
    : trimmed;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return trimmed;
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function formatVnd(amount: number | null | undefined): string {
  if (!amount || amount <= 0) return "0đ";
  return `${Math.round(amount).toLocaleString("vi-VN")}đ`;
}

function PaymentBadge({
  status,
  amount,
}: {
  status: string;
  amount: number | null;
}) {
  if (status === "paid") {
    return (
      <div className="space-y-0.5">
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 className="h-3 w-3 shrink-0" />
          Đã thanh toán
        </span>
        {amount && amount > 0 ? (
          <div className="text-[11px] font-bold tabular-nums text-emerald-700">
            {formatVnd(amount)}
          </div>
        ) : null}
      </div>
    );
  }
  if (status === "pending") {
    return (
      <div className="space-y-0.5">
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
          <Clock3 className="h-3 w-3 shrink-0" />
          Chờ thanh toán
        </span>
        {amount && amount > 0 ? (
          <div className="text-[11px] font-semibold tabular-nums text-amber-700">
            {formatVnd(amount)}
          </div>
        ) : null}
      </div>
    );
  }
  if (status === "cancelled" || status === "expired" || status === "failed") {
    const label =
      status === "cancelled"
        ? "Đã hủy"
        : status === "expired"
          ? "Hết hạn"
          : "Thất bại";
    return (
      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
      Miễn phí
    </span>
  );
}

export function PortalRegistrationsManager() {
  const {
    eventId,
    data,
    loading: portalLoading,
    error: portalError,
    canWrite,
    canManageFormsPayos,
    canReconcilePayments,
    isGlobalAdmin,
    refresh,
    setData,
  } = useEventPortal();

  // Registration Mode & Link Card state (override pattern avoids useEffect setState)
  const [modeOverride, setModeOverride] = useState<"embedded_form" | "external_url" | null>(null);
  const [externalUrlOverride, setExternalUrlOverride] = useState<string | null>(null);
  const [savingLinkMode, setSavingLinkMode] = useState(false);
  const [bindingSurvey, setBindingSurvey] = useState(false);

  // Quick-create form options
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickPayEnabled, setQuickPayEnabled] = useState(false);
  const [quickPayAmount, setQuickPayAmount] = useState("500000");
  const [quickIncludeTiers, setQuickIncludeTiers] = useState(false);
  const [creatingForm, setCreatingForm] = useState(false);

  // Registrations list state
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("all");
  const [checkinFilter, setCheckinFilter] = useState<CheckinFilter>("all");
  const [offset, setOffset] = useState(0);

  const [regData, setRegData] = useState<PortalRegistrationsResponse | null>(null);
  const [regLoading, setRegLoading] = useState(true);
  const [regError, setRegError] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [reconcilingAll, setReconcilingAll] = useState(false);
  const [reconcilingRowId, setReconcilingRowId] = useState<string | null>(null);

  // Per-row actions & detail modal
  const [selected, setSelected] = useState<PortalRegistrationRow | null>(null);
  const [checkinBusyId, setCheckinBusyId] = useState<string | null>(null);
  const [emailBusyId, setEmailBusyId] = useState<string | null>(null);

  // Manual bank-transfer confirmation dialog state
  const [confirmPaymentTarget, setConfirmPaymentTarget] = useState<PortalRegistrationRow | null>(
    null,
  );
  const [confirmReference, setConfirmReference] = useState("");
  const [confirmPayerName, setConfirmPayerName] = useState("");
  const [confirmPayerBank, setConfirmPayerBank] = useState("");
  const [confirmingPayment, setConfirmingPayment] = useState(false);

  const regMode = modeOverride ?? data?.draftConfig.registration.mode ?? "embedded_form";
  const externalUrl = externalUrlOverride ?? data?.draftConfig.registration.externalUrl ?? "";
  const primarySurveyId = data?.event.primary_survey_id ?? null;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setOffset(0);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchRegistrations = useCallback(async () => {
    setRegLoading(true);
    setRegError(null);
    try {
      const params = new URLSearchParams();
      if (debouncedQuery) params.set("q", debouncedQuery);
      if (paymentFilter !== "all") params.set("payment", paymentFilter);
      if (checkinFilter !== "all") params.set("checkin", checkinFilter);
      params.set("limit", String(PAGE_LIMIT));
      params.set("offset", String(offset));

      const res = await portalFetchJson<PortalRegistrationsResponse>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/registrations?${params.toString()}`,
      );
      setRegData(res);
      setSelected((prev) =>
        prev ? res.registrations.find((row) => row.id === prev.id) ?? prev : null,
      );
    } catch (err) {
      setRegError(err instanceof Error ? err.message : "Không tải được danh sách đăng ký.");
    } finally {
      setRegLoading(false);
    }
  }, [eventId, debouncedQuery, paymentFilter, checkinFilter, offset]);

  useEffect(() => {
    const run = async () => {
      await fetchRegistrations();
    };
    void run();
  }, [fetchRegistrations, primarySurveyId]);

  const handleSaveModeAndExternalUrl = async (
    nextMode: "embedded_form" | "external_url",
    nextExternalUrl: string,
  ) => {
    if (!canManageFormsPayos || !data || savingLinkMode) return;
    setSavingLinkMode(true);
    try {
      const nextConfig = {
        ...data.draftConfig,
        registration: {
          ...data.draftConfig.registration,
          mode: nextMode,
          externalUrl: nextExternalUrl.trim(),
        },
      };
      const updated = await portalFetchJson<HsccPortalAdminPayload>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action: data.event.landing_status === "published" ? "publish" : "save_draft",
            config: nextConfig,
          } satisfies HsccPortalPatchPayload),
        },
      );
      setData(updated);
      setModeOverride(null);
      setExternalUrlOverride(null);
      toast.success("Đã cập nhật chế độ đăng ký cho trang sự kiện.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể cập nhật chế độ đăng ký.");
    } finally {
      setSavingLinkMode(false);
    }
  };

  const handleBindSurvey = async (nextSurveyId: string) => {
    if (!canManageFormsPayos || bindingSurvey) return;
    setBindingSurvey(true);
    try {
      const updated = await portalFetchJson<HsccPortalAdminPayload>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action: "update_meta",
            primary_survey_id: nextSurveyId || null,
          } satisfies HsccPortalPatchPayload),
        },
      );
      setData(updated);
      setOffset(0);
      toast.success(
        nextSurveyId
          ? "Đã liên kết form đăng ký chính cho sự kiện."
          : "Đã gỡ liên kết form đăng ký chính.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể đổi form đăng ký.");
    } finally {
      setBindingSurvey(false);
    }
  };

  const handleQuickCreateForm = async () => {
    if (!canManageFormsPayos || creatingForm) return;
    const parsedAmount = Math.round(Number(quickPayAmount.replace(/[^\d]/g, "")));
    if (quickPayEnabled && (!Number.isFinite(parsedAmount) || parsedAmount < 2000)) {
      toast.error("Phí tham dự PayOS tối thiểu là 2.000đ.");
      return;
    }
    setCreatingForm(true);
    try {
      await portalFetchJson<{ ok: true; surveyId: string }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/create-form`,
        {
          method: "POST",
          body: JSON.stringify({
            enablePayment: quickPayEnabled,
            paymentAmount: quickPayEnabled ? parsedAmount : undefined,
            includeTicketTierQuestion: quickPayEnabled && quickIncludeTiers,
          }),
        },
      );
      setQuickCreateOpen(false);
      toast.success("Đã tạo nhanh Form Đăng ký + PayOS và gắn cho sự kiện!");
      await refresh();
      await fetchRegistrations();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tạo form đăng ký.");
    } finally {
      setCreatingForm(false);
    }
  };

  const handleManualCheckin = async (row: PortalRegistrationRow) => {
    const surveyId = regData?.surveyId ?? primarySurveyId;
    if (!canReconcilePayments || !surveyId || checkinBusyId) return;

    const action: "checkin" | "undo" = row.checkedIn ? "undo" : "checkin";
    setCheckinBusyId(row.id);
    try {
      await portalFetchJson<{ ok: true; checkedInAt?: string | null }>(
        `/api/checkin/${encodeURIComponent(surveyId)}`,
        {
          method: "POST",
          body: JSON.stringify({
            mode: "general",
            responseId: row.id,
            action,
            method: "manual",
          }),
        },
      );
      toast.success(
        action === "checkin"
          ? `Đã check-in thủ công cho ${row.displayName}.`
          : `Đã hoàn tác check-in của ${row.displayName}.`,
      );
      await Promise.all([fetchRegistrations(), refresh()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể cập nhật check-in.");
    } finally {
      setCheckinBusyId(null);
    }
  };

  const handleResendQrEmail = async (row: PortalRegistrationRow) => {
    if (!canReconcilePayments || emailBusyId) return;
    if (!row.email) {
      toast.error("Khách tham dự này không có địa chỉ email.");
      return;
    }
    setEmailBusyId(row.id);
    try {
      await portalFetchJson<{ ok: true }>("/api/send-checkin-email", {
        method: "POST",
        body: JSON.stringify({ responseId: row.id }),
      });
      toast.success(`Đã gửi lại Email mã QR tới ${row.email}.`);
      await fetchRegistrations();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gửi lại Email QR thất bại.");
    } finally {
      setEmailBusyId(null);
    }
  };

  const handleExportCsv = async () => {
    if (exportingCsv) return;
    setExportingCsv(true);
    try {
      const headers = await getPortalAuthHeaders();
      const params = new URLSearchParams({ format: "csv" });
      if (debouncedQuery) params.set("q", debouncedQuery);
      if (paymentFilter !== "all") params.set("payment", paymentFilter);
      if (checkinFilter !== "all") params.set("checkin", checkinFilter);

      const res = await fetch(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/registrations?${params.toString()}`,
        {
          headers,
          cache: "no-store",
        },
      );
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errJson?.error || `Xuất file thất bại (HTTP ${res.status}).`);
      }

      const blob = await res.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      const safeSlug = (data?.event.slug || "su-kien").replace(/[^a-z0-9-]/gi, "-");
      a.download = `dang-ky-${safeSlug}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(downloadUrl);
      toast.success("Đã tải xuống file Excel (CSV UTF-8 BOM).");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Xuất CSV thất bại.");
    } finally {
      setExportingCsv(false);
    }
  };

  const handleReconcilePayOS = async (responseId?: string) => {
    if (!canReconcilePayments || reconcilingAll || reconcilingRowId !== null) return;
    if (responseId) {
      setReconcilingRowId(responseId);
    } else {
      setReconcilingAll(true);
    }
    try {
      const res = await portalFetchJson<PortalReconcileResponse>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal/registrations/reconcile`,
        {
          method: "POST",
          body: JSON.stringify(responseId ? { responseId } : {}),
        },
      );
      const parts: string[] = [];
      if (res.transitionedToPaid > 0) {
        parts.push(`xác nhận ${res.transitionedToPaid} đơn mới`);
      }
      if (res.backfilledPayerInfo > 0) {
        parts.push(`bổ sung sao kê ${res.backfilledPayerInfo} đơn`);
      }
      if (res.updatedStatus > 0) {
        parts.push(`cập nhật trạng thái ${res.updatedStatus} đơn`);
      }
      if (parts.length > 0) {
        const suffix =
          res.failedCount > 0 ? ` (${res.failedCount} đơn chưa truy vấn được).` : ".";
        toast.success(`Đã ${parts.join(", ")}${suffix}`);
      } else if (res.scanned === 0) {
        toast.info("Không có đơn PayOS nào cần đối soát thêm.");
      } else if (res.failedCount > 0) {
        toast.error(`Không thể truy vấn PayOS cho ${res.failedCount}/${res.scanned} đơn.`);
      } else {
        toast.success(
          responseId
            ? "Đã đối soát lại từ PayOS: thông tin giao dịch đã mới nhất."
            : `Đã đối soát ${res.scanned} đơn PayOS: không có thay đổi mới.`,
        );
      }
      await Promise.all([fetchRegistrations(), refresh()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Đối soát PayOS thất bại.");
    } finally {
      if (responseId) {
        setReconcilingRowId(null);
      } else {
        setReconcilingAll(false);
      }
    }
  };

  const openConfirmPaymentModal = (row: PortalRegistrationRow) => {
    setConfirmPaymentTarget(row);
    setConfirmReference(row.paymentReference ?? "");
    setConfirmPayerName(row.paymentPayerName ?? "");
    setConfirmPayerBank(row.paymentPayerBank ?? "");
  };

  const closeConfirmPaymentModal = () => {
    if (confirmingPayment) return;
    setConfirmPaymentTarget(null);
    setConfirmReference("");
    setConfirmPayerName("");
    setConfirmPayerBank("");
  };

  const handleConfirmBankTransfer = async (event: React.FormEvent) => {
    event.preventDefault();
    const surveyId = regData?.surveyId ?? primarySurveyId;
    if (!canReconcilePayments || !surveyId || !confirmPaymentTarget || confirmingPayment) return;

    setConfirmingPayment(true);
    try {
      const cleanRef = confirmReference.trim() || null;
      const cleanPayerName = confirmPayerName.trim() || null;
      const cleanPayerBank = confirmPayerBank.trim() || null;

      const res = await portalFetchJson<PortalConfirmPaymentResponse>(
        `/api/admin/forms/${encodeURIComponent(surveyId)}/confirm-payment`,
        {
          method: "POST",
          body: JSON.stringify({
            responseId: confirmPaymentTarget.id,
            paymentReference: cleanRef,
            paymentPayerName: cleanPayerName,
            paymentPayerBank: cleanPayerBank,
          }),
        },
      );

      if (res.alreadyPaid) {
        toast.info("Đăng ký này đã được xác nhận thanh toán trước đó.");
      } else if (res.emailError) {
        toast.warning(
          `Đã xác nhận chuyển khoản, nhưng gửi email mã QR gặp lỗi: ${res.emailError}`,
        );
      } else if (confirmPaymentTarget.email && res.emailSent !== false) {
        toast.success("Đã xác nhận chuyển khoản & gửi email mã QR!");
      } else {
        toast.success("Đã xác nhận chuyển khoản thành công!");
      }

      setConfirmPaymentTarget(null);
      setConfirmReference("");
      setConfirmPayerName("");
      setConfirmPayerBank("");
      await Promise.all([fetchRegistrations(), refresh()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Xác nhận chuyển khoản thất bại.");
    } finally {
      setConfirmingPayment(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Đã sao chép ${label}.`);
    } catch {
      toast.error("Không thể sao chép.");
    }
  };

  if (portalLoading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (portalError || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        <p className="font-bold">{portalError || "Không tải được dữ liệu sự kiện."}</p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="mt-3 inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Thử lại
        </button>
      </div>
    );
  }

  const activeSurveyId = regData?.surveyId ?? primarySurveyId;
  const totalFiltered = regData?.filteredTotal ?? 0;
  const hasPrevPage = offset > 0;
  const hasNextPage = offset + PAGE_LIMIT < totalFiltered;
  const rangeStart = totalFiltered === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + PAGE_LIMIT, totalFiltered);

  return (
    <div className="space-y-5">
      {/* Top Registration Mode & Link Card (global form/PayOS managers only) */}
      {canManageFormsPayos ? (
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-[#c84f0b]" />
              <h2 className="text-base font-black text-slate-950">
                Chế độ Đăng ký & Liên kết Form PayOS
              </h2>
            </div>
            <p className="mt-1 text-xs leading-5 text-slate-600">
              Chọn dùng <strong>Form tích hợp + PayOS</strong> (tự tạo QR check-in, email, đối soát thanh toán) hoặc chuyển hướng nút Đăng ký tới đường dẫn bên ngoài.
            </p>
          </div>
          {!canWrite ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
              <Lock className="h-3 w-3" />
              Chỉ xem
            </span>
          ) : null}
        </div>

        {/* Mode Toggle */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            disabled={!canWrite || savingLinkMode}
            onClick={() => {
              setModeOverride("embedded_form");
              if (data.draftConfig.registration.mode !== "embedded_form") {
                void handleSaveModeAndExternalUrl("embedded_form", externalUrl);
              }
            }}
            className={`rounded-xl border p-3.5 text-left transition disabled:opacity-60 ${
              regMode === "embedded_form"
                ? "border-teal-600 bg-teal-50/50 ring-2 ring-teal-600/20"
                : "border-slate-200 bg-white hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-black text-slate-950">Form tích hợp + PayOS</span>
              {regMode === "embedded_form" ? (
                <span className="rounded-full bg-teal-700 px-2 py-0.5 text-[10px] font-bold text-white">
                  Đang dùng
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Thu đăng ký trực tiếp trên website sự kiện, tự động gửi QR và thu phí VietQR PayOS.
            </p>
          </button>

          <button
            type="button"
            disabled={!canWrite || savingLinkMode}
            onClick={() => setModeOverride("external_url")}
            className={`rounded-xl border p-3.5 text-left transition disabled:opacity-60 ${
              regMode === "external_url"
                ? "border-orange-500 bg-orange-50/50 ring-2 ring-orange-500/20"
                : "border-slate-200 bg-white hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-black text-slate-950">Đường dẫn ngoài (External URL)</span>
              {regMode === "external_url" ? (
                <span className="rounded-full bg-[#c84f0b] px-2 py-0.5 text-[10px] font-bold text-white">
                  Đang dùng
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Chuyển hướng nút Đăng ký tới Google Form hoặc cổng đăng ký riêng của ban tổ chức.
            </p>
          </button>
        </div>

        {regMode === "external_url" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveModeAndExternalUrl("external_url", externalUrl);
            }}
            className="mt-4 flex flex-col gap-2.5 sm:flex-row"
          >
            <input
              type="text"
              disabled={!canWrite}
              value={externalUrl}
              onChange={(e) => setExternalUrlOverride(e.target.value)}
              placeholder="https://forms.gle/... hoặc https://..."
              aria-label="Đường dẫn đăng ký bên ngoài"
              className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-50"
            />
            {canWrite ? (
              <button
                type="submit"
                disabled={savingLinkMode}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-xs font-black text-white transition hover:bg-teal-800 disabled:opacity-60"
              >
                {savingLinkMode ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Lưu đường dẫn
              </button>
            ) : null}
          </form>
        ) : (
          <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
              <label className="block min-w-0 flex-1">
                <span className="mb-1.5 block text-xs font-bold text-slate-700">
                  Biểu mẫu đăng ký đang liên kết với sự kiện
                </span>
                <select
                  disabled={!canWrite || bindingSurvey}
                  value={primarySurveyId ?? ""}
                  onChange={(e) => void handleBindSurvey(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                >
                  <option value="">— Chưa liên kết form đăng ký —</option>
                  {data.surveys.map((survey) => (
                    <option key={survey.id} value={survey.id}>
                      {survey.title}
                      {survey.paymentEnabled
                        ? ` · PayOS ${formatVnd(survey.paymentAmount)}`
                        : " · Miễn phí"}
                      {survey.isClosed ? " [Đã đóng]" : ""}
                    </option>
                  ))}
                </select>
              </label>

              {canWrite ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQuickCreateOpen((open) => !open)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-black text-white shadow-sm transition hover:bg-teal-800"
                  >
                    <Plus className="h-4 w-4" />
                    Tạo nhanh Form Đăng ký + PayOS
                  </button>
                  {activeSurveyId ? (
                    <Link
                      href={`/admin/events/${eventId}/portal/registration-fields`}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <CreditCard className="h-3.5 w-3.5 text-teal-700" />
                      Sửa trường & PayOS
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Expandable Quick-Create Form + PayOS Drawer */}
            {quickCreateOpen && canWrite ? (
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-sm font-black text-teal-950">
                    <Sparkles className="h-4 w-4 text-teal-700" />
                    Khởi tạo nhanh Form Đăng ký chuẩn Hội nghị
                  </p>
                  <button
                    type="button"
                    aria-label="Đóng"
                    onClick={() => setQuickCreateOpen(false)}
                    className="text-slate-500 hover:text-slate-900"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Tự động tạo sẵn các trường Họ và tên, Học vị/Chức danh, Đơn vị công tác, Số điện thoại, Email và gắn làm form chính của sự kiện.
                </p>

                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="space-y-2">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={quickPayEnabled}
                        onChange={(e) => setQuickPayEnabled(e.target.checked)}
                        className="h-4 w-4 rounded accent-teal-700"
                      />
                      Bật thu phí PayOS (VietQR)
                    </label>
                    {quickPayEnabled ? (
                      <label className="flex cursor-pointer items-center gap-2 pl-6 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={quickIncludeTiers}
                          onChange={(e) => setQuickIncludeTiers(e.target.checked)}
                          className="h-4 w-4 rounded accent-teal-700"
                        />
                        Kèm câu hỏi chọn nhiều hạng vé
                      </label>
                    ) : null}
                  </div>

                  {quickPayEnabled ? (
                    <label className="block sm:w-48">
                      <span className="mb-1 block text-xs font-bold text-slate-700">
                        Phí mặc định (VNĐ)
                      </span>
                      <input
                        type="number"
                        min={2000}
                        step={50000}
                        value={quickPayAmount}
                        onChange={(e) => setQuickPayAmount(e.target.value)}
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                      />
                    </label>
                  ) : null}

                  <button
                    type="button"
                    disabled={creatingForm}
                    onClick={() => void handleQuickCreateForm()}
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-xs font-black text-white transition hover:bg-teal-800 disabled:opacity-60 sm:ml-auto"
                  >
                    {creatingForm ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Tạo và liên kết ngay
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>
      ) : null}

      {/* Summary KPIs + Power-Tool Shortcuts when Form is Linked */}
      {activeSurveyId ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Tổng đăng ký</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-slate-950">
              {regData?.summary.total ?? data.stats.totalRegistrations}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Đã Check-in</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-emerald-700">
              {regData?.summary.checkedIn ?? data.stats.totalCheckins}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">PayOS đã thanh toán</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-teal-800">
              {regData?.summary.paid ?? data.stats.paidCount}
              {(regData?.summary.pendingPayment ?? 0) > 0 ? (
                <span className="ml-2 text-xs font-bold text-amber-700">
                  ({regData?.summary.pendingPayment} chờ)
                </span>
              ) : null}
            </p>
            {regData?.paymentEnabled &&
            typeof regData.summary.paidWithPayerInfo === "number" &&
            regData.summary.paid > 0 ? (
              <p className="mt-1 text-[11px] font-semibold tabular-nums text-slate-500">
                Có sao kê: {regData.summary.paidWithPayerInfo}/{regData.summary.paid} đơn
              </p>
            ) : null}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Doanh thu PayOS</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-slate-950">
              {formatVnd(regData?.summary.revenue ?? data.stats.revenue)}
            </p>
          </div>
        </div>
      ) : null}

      {/* Registrations Table Card */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        {/* Header Toolbar */}
        <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-black text-slate-950">Danh sách Đại biểu Đăng ký</h3>
                {regData?.paymentEnabled ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800 ring-1 ring-teal-200">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    PayOS
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {activeSurveyId
                  ? `Hiển thị ${totalFiltered} kết quả phù hợp trên tổng ${regData?.total ?? 0} đăng ký.`
                  : "Liên kết hoặc tạo form đăng ký ở thẻ phía trên để bắt đầu quản lý đại biểu."}
              </p>
            </div>

            {/* Platform Power-Tool Deep Links + PayOS Reconciliation + CSV Export */}
            {activeSurveyId ? (
              <div className="flex flex-wrap items-center gap-2">
                {!canReconcilePayments && canWrite ? (
                  <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-[11px] font-bold text-amber-800">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    Xem & xuất CSV · Duyệt thanh toán do Quản trị hệ thống phụ trách
                  </span>
                ) : null}
                {regData?.paymentEnabled && canReconcilePayments ? (
                  <button
                    type="button"
                    disabled={reconcilingAll || reconcilingRowId !== null}
                    onClick={() => void handleReconcilePayOS()}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-teal-200 bg-teal-50 px-3 text-xs font-extrabold text-teal-900 transition hover:border-teal-300 hover:bg-teal-100 disabled:opacity-50"
                  >
                    {reconcilingAll ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    )}
                    Đối soát PayOS
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={exportingCsv}
                  onClick={() => void handleExportCsv()}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-extrabold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {exportingCsv ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5 shrink-0" />
                  )}
                  Xuất Excel (CSV)
                </button>
                {isGlobalAdmin ? (
                  <>
                    <Link
                      href={`/attendees/${activeSurveyId}`}
                      className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
                    >
                      <Users className="h-3.5 w-3.5 shrink-0" />
                      Khách & Import
                    </Link>
                    <Link
                      href={`/scan/${activeSurveyId}`}
                      className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
                    >
                      <QrCode className="h-3.5 w-3.5 shrink-0" />
                      Quét QR
                    </Link>
                    <Link
                      href={`/admin/forms/${activeSurveyId}/pdf`}
                      className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      Thiệp PDF
                    </Link>
                    <Link
                      href={`/admin/forms/${activeSurveyId}/email`}
                      className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0" />
                      Email
                    </Link>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Search & Filters */}
          {activeSurveyId ? (
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-center gap-2">
                <label className="relative block flex-1 sm:w-96 sm:flex-none">
                  <span className="sr-only">Tìm đại biểu</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Tìm tên, email, mã đơn PayOS, mã FT, tên TK chuyển..."
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void fetchRegistrations()}
                  title="Làm mới danh sách"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
                >
                  <RefreshCw className={`h-4 w-4 ${regLoading ? "animate-spin" : ""}`} />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Payment Filter */}
                <div
                  role="group"
                  aria-label="Lọc theo thanh toán PayOS"
                  className="flex flex-wrap items-center gap-1"
                >
                  <span className="mr-1 text-[11px] font-bold uppercase text-slate-400">PayOS:</span>
                  {PAYMENT_FILTERS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => {
                        setPaymentFilter(item.value);
                        setOffset(0);
                      }}
                      className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold transition ${
                        paymentFilter === item.value
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                  {regData?.paymentEnabled &&
                  typeof regData.summary.paidWithPayerInfo === "number" &&
                  (regData.summary.paid > regData.summary.paidWithPayerInfo ||
                    paymentFilter === "missing_payer_info") ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentFilter("missing_payer_info");
                        setOffset(0);
                      }}
                      className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold transition ${
                        paymentFilter === "missing_payer_info"
                          ? "bg-amber-700 text-white"
                          : "bg-amber-50 text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                      }`}
                    >
                      Thiếu sao kê ({Math.max(0, regData.summary.paid - regData.summary.paidWithPayerInfo)})
                    </button>
                  ) : null}
                </div>

                {/* Check-in Filter */}
                <div
                  role="group"
                  aria-label="Lọc theo trạng thái Check-in"
                  className="flex flex-wrap items-center gap-1"
                >
                  <span className="mr-1 text-[11px] font-bold uppercase text-slate-400">Check-in:</span>
                  {CHECKIN_FILTERS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => {
                        setCheckinFilter(item.value);
                        setOffset(0);
                      }}
                      className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold transition ${
                        checkinFilter === item.value
                          ? "bg-teal-700 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Table Body */}
        {!activeSurveyId ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-bold text-slate-700">Sự kiện chưa liên kết Form Đăng ký</p>
            <p className="mt-1 text-xs text-slate-500">
              Chọn một form có sẵn hoặc bấm &ldquo;Tạo nhanh Form Đăng ký + PayOS&rdquo; ở thẻ phía trên.
            </p>
          </div>
        ) : regError ? (
          <div className="px-5 py-8 text-center text-sm text-rose-700">
            <p className="font-bold">{regError}</p>
            <button
              type="button"
              onClick={() => void fetchRegistrations()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-bold text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Tải lại
            </button>
          </div>
        ) : regLoading && !regData ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">STT</th>
                    <th className="px-4 py-3">Khách tham dự</th>
                    <th className="whitespace-nowrap px-4 py-3">Thời gian</th>
                    <th className="whitespace-nowrap px-4 py-3">Thanh toán PayOS</th>
                    <th className="whitespace-nowrap px-4 py-3">Check-in</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(regData?.registrations ?? []).map((row, idx) => {
                    const isCheckinBusy = checkinBusyId === row.id;
                    const isEmailBusy = emailBusyId === row.id;

                    return (
                      <tr key={row.id} className="bg-white hover:bg-slate-50/70">
                        <td className="px-4 py-3.5 text-xs font-bold tabular-nums text-slate-400">
                          {offset + idx + 1}
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="font-bold text-slate-950">{row.displayName}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                            {row.role ? <span className="font-medium text-teal-800">{row.role}</span> : null}
                            {row.hospital ? <span>{row.hospital}</span> : null}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[11px] text-slate-500">
                            {row.email ? <span>{row.email}</span> : null}
                            {row.phone ? <span className="tabular-nums">{row.phone}</span> : null}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 text-xs tabular-nums text-slate-600">
                          {formatDateTime(row.submittedAt)}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <PaymentBadge status={row.paymentStatus} amount={row.paymentAmount} />
                          {row.paymentPayerName ? (
                            <div
                              title={
                                row.paymentPayerBank
                                  ? `${row.paymentPayerName} (${row.paymentPayerBank})`
                                  : row.paymentPayerName
                              }
                              className="mt-1 max-w-[200px] truncate text-[11px] font-semibold text-slate-700"
                            >
                              {row.paymentPayerName}
                            </div>
                          ) : null}
                          {row.paymentReference ? (
                            <div
                              title={`Mã tham chiếu ngân hàng: ${row.paymentReference}`}
                              className="mt-0.5 max-w-[200px] truncate font-mono text-[10px] text-slate-500"
                            >
                              FT: {row.paymentReference}
                            </div>
                          ) : row.paymentOrderCode ? (
                            <div className="mt-0.5 whitespace-nowrap font-mono text-[10px] text-slate-400">
                              Đơn #{row.paymentOrderCode}
                            </div>
                          ) : row.paymentStatus === "pending" ? (
                            <div className="mt-0.5 whitespace-nowrap text-[10px] font-semibold text-teal-700">
                              Chuyển khoản VietQR
                            </div>
                          ) : null}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5">
                          {row.checkedIn ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                                Đã check-in
                              </span>
                              {row.checkedInAt ? (
                                <div className="text-[11px] tabular-nums text-slate-500">
                                  {formatDateTime(row.checkedInAt)}
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <span className="inline-flex items-center whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                              Chưa check-in
                            </span>
                          )}
                          {row.hall ? (
                            <div className="mt-1 text-[11px] font-semibold text-sky-700">
                              {row.hall}
                            </div>
                          ) : null}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              aria-label={`Xem chi tiết ${row.displayName}`}
                              title="Xem chi tiết"
                              onClick={() => setSelected(row)}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
                            >
                              <Eye className="h-4 w-4" />
                            </button>

                            {canReconcilePayments ? (
                              <>
                                {row.paymentStatus === "pending" && !row.paymentOrderCode ? (
                                  <button
                                    type="button"
                                    onClick={() => openConfirmPaymentModal(row)}
                                    title={`Xác nhận đã nhận chuyển khoản của ${row.displayName}`}
                                    className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-teal-700 bg-teal-700 px-2.5 text-xs font-bold text-white transition hover:bg-teal-800"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                    <span>Xác nhận CK</span>
                                  </button>
                                ) : null}

                                <button
                                  type="button"
                                  disabled={isCheckinBusy}
                                  onClick={() => void handleManualCheckin(row)}
                                  title={row.checkedIn ? "Hoàn tác check-in" : "Check-in thủ công"}
                                  className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                    row.checkedIn
                                      ? "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                      : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                  }`}
                                >
                                  {isCheckinBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                                  ) : row.checkedIn ? (
                                    <Undo2 className="h-3.5 w-3.5 shrink-0" />
                                  ) : (
                                    <UserCheck className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                  <span>{row.checkedIn ? "Hoàn tác" : "Check-in"}</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isEmailBusy || !row.email}
                                  onClick={() => void handleResendQrEmail(row)}
                                  title={
                                    row.email
                                      ? `Gửi lại Email mã QR tới ${row.email}`
                                      : "Khách không có email"
                                  }
                                  className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900 disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  {isEmailBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                                  ) : (
                                    <Send className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                  <span className="hidden sm:inline">Gửi QR</span>
                                </button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {(regData?.registrations ?? []).length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                Không có đại biểu đăng ký nào phù hợp với bộ lọc hiện tại.
              </div>
            ) : null}

            {/* Pagination Footer */}
            {totalFiltered > PAGE_LIMIT ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
                <span>
                  Hiển thị <strong className="tabular-nums">{rangeStart}–{rangeEnd}</strong> /{" "}
                  <strong className="tabular-nums">{totalFiltered}</strong> đăng ký
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!hasPrevPage}
                    onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_LIMIT))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Trước
                  </button>
                  <button
                    type="button"
                    disabled={!hasNextPage}
                    onClick={() => setOffset((prev) => prev + PAGE_LIMIT)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
                  >
                    Sau
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      {/* Registration Detail Modal (NO delete button — respects ATTENDEE_DELETION_ENABLED = false) */}
      {selected ? (() => {
        const isVnpayRow = selected.paymentProvider === "vnpay";
        const showPayosReconcileCard =
          selected.paymentStatus !== "not_required" || Boolean(selected.paymentOrderCode);
        const payerNameDiffers = isDifferentPayerName(
          selected.displayName,
          selected.paymentPayerName,
        );
        const payosOrderLabel = selected.paymentOrderCode
          ? isVnpayRow
            ? String(selected.paymentOrderCode)
            : `CME-${selected.paymentOrderCode}`
          : null;
        const missingBankDetails =
          selected.paymentStatus === "paid" &&
          (isVnpayRow
            ? !selected.paymentReference
            : !selected.paymentPayerName && !selected.paymentReference);

        return (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 px-4 py-6"
          role="presentation"
          onMouseDown={() => setSelected(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Chi tiết đăng ký ${selected.displayName}`}
            onMouseDown={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div className="min-w-0">
                <h3 className="text-xl font-black text-slate-950">{selected.displayName}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <PaymentBadge
                    status={selected.paymentStatus}
                    amount={selected.paymentAmount}
                  />
                  {selected.checkedIn ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                      Đã check-in
                    </span>
                  ) : (
                    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                      Chưa check-in
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setSelected(null)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 px-6 py-5">
              {/* QR Confirmation Link Box */}
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-black text-teal-950">
                    <QrCode className="h-4 w-4 text-teal-700" />
                    Liên kết Thẻ QR Check-in
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          buildPublicUrl(`/checkin/${selected.id}`),
                          "đường dẫn thẻ QR",
                        )
                      }
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-900 hover:bg-teal-50"
                    >
                      <Copy className="h-3 w-3" />
                      Sao chép
                    </button>
                    <a
                      href={`/checkin/${selected.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-800"
                    >
                      Mở thẻ QR
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
                <p className="mt-1.5 break-all font-mono text-[11px] text-teal-900/80">
                  {buildPublicUrl(`/checkin/${selected.id}`)}
                </p>
              </div>

              {/* PayOS Bank Statement Reconciliation Card */}
              {showPayosReconcileCard ? (
                <section className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-slate-800">
                      <Landmark className="h-4 w-4 text-teal-700" />
                      {selected.paymentOrderCode
                        ? isVnpayRow
                          ? "Đối chiếu giao dịch (VNPAY-QR)"
                          : "Đối chiếu sao kê ngân hàng (PayOS)"
                        : "Đối chiếu chuyển khoản ngân hàng (VietQR)"}
                    </h4>
                    {canReconcilePayments ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {selected.paymentStatus === "pending" ? (
                          <button
                            type="button"
                            onClick={() => openConfirmPaymentModal(selected)}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-3 text-[11px] font-black text-white shadow-xs transition hover:bg-teal-800"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            Xác nhận CK
                          </button>
                        ) : null}
                        {selected.paymentOrderCode ? (
                          <button
                            type="button"
                            disabled={reconcilingAll || reconcilingRowId !== null}
                            onClick={() => void handleReconcilePayOS(selected.id)}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-teal-200 bg-white px-2.5 text-[11px] font-bold text-teal-800 transition hover:bg-teal-50 disabled:opacity-50"
                          >
                            {reconcilingRowId === selected.id ? (
                              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                            )}
                            {isVnpayRow ? "Đối soát lại từ VNPAY" : "Đối soát lại từ PayOS"}
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {payerNameDiffers ? (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>Chuyển khoản hộ / khác tên đăng ký</span>
                    </div>
                  ) : null}

                  {missingBankDetails && canReconcilePayments && selected.paymentOrderCode ? (
                    <p className="mt-2.5 text-[11px] text-amber-700">
                      {isVnpayRow
                        ? 'Chưa có mã giao dịch VNPAY — bấm "Đối soát lại từ VNPAY" để truy vấn.'
                        : 'Chưa có dữ liệu sao kê ngân hàng — bấm “Đối soát lại từ PayOS” để đồng bộ.'}
                    </p>
                  ) : null}

                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Tên đăng ký
                      </dt>
                      <dd className="mt-0.5 text-xs font-bold text-slate-900">
                        {selected.displayName}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Tên tài khoản chuyển
                      </dt>
                      <dd
                        className={`mt-0.5 text-xs font-bold ${
                          payerNameDiffers ? "text-amber-900" : "text-slate-900"
                        }`}
                      >
                        {selected.paymentPayerName || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Ngân hàng chuyển
                      </dt>
                      <dd className="mt-0.5 text-xs font-bold text-slate-900">
                        {selected.paymentPayerBank || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Số TK chuyển
                      </dt>
                      <dd className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900">
                        {selected.paymentPayerAccount || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Mã tham chiếu ngân hàng (FT)
                      </dt>
                      <dd className="mt-0.5 flex items-center gap-1.5">
                        <span className="break-all font-mono text-xs font-bold text-slate-900">
                          {selected.paymentReference || "—"}
                        </span>
                        {selected.paymentReference ? (
                          <button
                            type="button"
                            aria-label="Sao chép mã tham chiếu ngân hàng"
                            title="Sao chép mã FT"
                            onClick={() =>
                              void copyText(
                                selected.paymentReference as string,
                                "mã tham chiếu FT",
                              )
                            }
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {isVnpayRow ? "Mã giao dịch VNPAY (TxnRef)" : "Mã đơn PayOS"}
                      </dt>
                      <dd className="mt-0.5 flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {payosOrderLabel || "—"}
                        </span>
                        {payosOrderLabel ? (
                          <button
                            type="button"
                            aria-label="Sao chép mã đơn PayOS"
                            title="Sao chép mã đơn PayOS"
                            onClick={() => void copyText(payosOrderLabel, "mã đơn PayOS")}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Thời gian GD ngân hàng
                      </dt>
                      <dd className="mt-0.5 text-xs font-bold tabular-nums text-slate-900">
                        {formatDateTime(selected.paymentTransactionDateTime)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Ghi nhận hệ thống
                      </dt>
                      <dd
                        className={`mt-0.5 text-xs font-bold tabular-nums ${
                          selected.paidAt ? "text-emerald-800" : "text-slate-600"
                        }`}
                      >
                        {formatDateTime(selected.paidAt)}
                      </dd>
                    </div>
                  </dl>
                </section>
              ) : null}

              {/* General Registration Metadata */}
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Thời gian đăng ký
                  </dt>
                  <dd className="mt-0.5 text-xs font-bold tabular-nums text-slate-900">
                    {formatDateTime(selected.submittedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Email nhận mã QR
                  </dt>
                  <dd className="mt-0.5 break-all text-xs font-bold text-slate-900">
                    {selected.email || "—"}
                  </dd>
                </div>
                {selected.checkedInAt ? (
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Thời điểm Check-in
                    </dt>
                    <dd className="mt-0.5 text-xs font-bold tabular-nums text-emerald-800">
                      {formatDateTime(selected.checkedInAt)}
                    </dd>
                  </div>
                ) : null}
                {selected.hall ? (
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Hội trường phân bổ
                    </dt>
                    <dd className="mt-0.5 text-xs font-bold text-sky-800">{selected.hall}</dd>
                  </div>
                ) : null}
              </dl>

              {/* Submitted Form Answers */}
              <div>
                <h4 className="mb-3 text-xs font-black uppercase tracking-wide text-slate-500">
                  Thông tin đại biểu đã kê khai
                </h4>
                <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                  {(regData?.questions ?? []).map((q) => (
                    <div key={q.id} className="px-4 py-3">
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {q.text}
                      </dt>
                      <dd className="mt-1 whitespace-pre-wrap text-sm font-semibold text-slate-900">
                        {(() => {
                          const raw = selected.answers[q.id]?.trim() || "";
                          if (!raw) return "—";
                          if (/^https?:\/\//i.test(raw)) {
                            const isPdf = isPdfUploadUrl(raw);
                            return (
                              <a
                                href={raw}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-700 transition-colors hover:bg-sky-100"
                              >
                                {isPdf ? <FileText className="h-3.5 w-3.5" /> : <ExternalLink className="h-3.5 w-3.5" />}
                                {isPdf ? "Xem file PDF" : "Xem tệp tải lên"}
                              </a>
                            );
                          }
                          return raw;
                        })()}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 px-6 py-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Đóng
              </button>
              {canReconcilePayments ? (
                <>
                  <button
                    type="button"
                    disabled={emailBusyId === selected.id || !selected.email}
                    onClick={() => void handleResendQrEmail(selected)}
                    className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-45"
                  >
                    {emailBusyId === selected.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Gửi lại Email QR
                  </button>
                  <button
                    type="button"
                    disabled={checkinBusyId === selected.id}
                    onClick={() => void handleManualCheckin(selected)}
                    className={`inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-xs font-black text-white disabled:opacity-60 ${
                      selected.checkedIn
                        ? "bg-slate-700 hover:bg-slate-800"
                        : "bg-teal-700 hover:bg-teal-800"
                    }`}
                  >
                    {checkinBusyId === selected.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : selected.checkedIn ? (
                      <Undo2 className="h-4 w-4" />
                    ) : (
                      <UserCheck className="h-4 w-4" />
                    )}
                    {selected.checkedIn ? "Hoàn tác Check-in" : "Check-in thủ công"}
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
        );
      })() : null}

      {/* Manual Bank Transfer Confirmation Dialog */}
      {confirmPaymentTarget ? (
        <div
          className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/60 px-4 py-6"
          role="presentation"
          onMouseDown={closeConfirmPaymentModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-bank-transfer-title"
            onMouseDown={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <h3
                  id="confirm-bank-transfer-title"
                  className="flex items-center gap-2 text-base font-black text-slate-950"
                >
                  <Landmark className="h-4 w-4 text-teal-700" />
                  Xác nhận chuyển khoản ngân hàng
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Chuyển trạng thái sang <strong>Đã thanh toán</strong> và tự động gửi email mã QR check-in.
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                disabled={confirmingPayment}
                onClick={closeConfirmPaymentModal}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-45"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmBankTransfer(e)} className="space-y-4 px-6 py-5">
              <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3.5 text-xs">
                <div className="font-black text-slate-950">{confirmPaymentTarget.displayName}</div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-slate-600">
                  <span className="truncate">{confirmPaymentTarget.email || "Không có email"}</span>
                  <span className="whitespace-nowrap font-black tabular-nums text-teal-800">
                    {formatVnd(confirmPaymentTarget.paymentAmount)}
                  </span>
                </div>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-bold text-slate-700">
                  Mã tham chiếu FT (tuỳ chọn)
                </span>
                <input
                  type="text"
                  autoFocus
                  disabled={confirmingPayment}
                  value={confirmReference}
                  onChange={(e) => setConfirmReference(e.target.value)}
                  placeholder="VD: FT270123456789"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-50"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-bold text-slate-700">
                  Tên tài khoản chuyển (tuỳ chọn)
                </span>
                <input
                  type="text"
                  disabled={confirmingPayment}
                  value={confirmPayerName}
                  onChange={(e) => setConfirmPayerName(e.target.value)}
                  placeholder="VD: NGUYEN VAN A"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-50"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-bold text-slate-700">
                  Ngân hàng chuyển (tuỳ chọn)
                </span>
                <input
                  type="text"
                  disabled={confirmingPayment}
                  value={confirmPayerBank}
                  onChange={(e) => setConfirmPayerBank(e.target.value)}
                  placeholder="VD: VietinBank, Vietcombank..."
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-50"
                />
              </label>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={confirmingPayment}
                  onClick={closeConfirmPaymentModal}
                  className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={confirmingPayment}
                  className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-4 text-xs font-black text-white shadow-sm transition hover:bg-teal-800 disabled:opacity-60"
                >
                  {confirmingPayment ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  Xác nhận đã nhận tiền
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
