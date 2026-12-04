"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  Layers,
  LayoutDashboard,
  Loader2,
  MapPin,
  Palette,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useAdminAccess } from "@/components/auth/AdminAccessProvider";
import { useConfirm } from "@/lib/ui/confirm";
import { listRegistrationForms, type RegistrationFormSummary } from "@/lib/forms";
import {
  deleteEvent,
  getAccessToken,
  listEventsResult,
  type EventRecord,
} from "@/lib/events";
import {
  HSCC_THEME_PRESET_LIST,
  type HsccThemePresetId,
} from "@/lib/hscc";
import { PageHeader } from "./PageHeader";

type Draft = {
  name: string;
  description: string;
  event_date: string;
  event_end_date: string;
  venue_name: string;
  form_ids: string[];
  primary_survey_id: string;
  from_name: string;
  from_email: string;
  reply_to: string;
};

type CreatedBanner = {
  id: string;
  name: string;
  slug: string | null;
  primarySurveyId: string | null;
  landingStatus: "draft" | "published";
  landingUrl: string | null;
};

function formTypeLabel(type: RegistrationFormSummary["formType"]) {
  if (type === "poster_scoring") return "Chấm điểm";
  if (type === "feedback") return "Khảo sát";
  return "Đăng ký";
}

function formatDateLabel(start?: string | null, end?: string | null) {
  const fmt = (iso?: string | null) => {
    if (!iso) return "";
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
  };
  const s = fmt(start);
  const e = fmt(end);
  if (s && e && s !== e) return `${s} – ${e}`;
  return s || "Chưa đặt ngày";
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

async function postEventApi(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  id?: string;
  slug?: string | null;
  primary_survey_id?: string | null;
  landing_status?: "draft" | "published";
  landing_url?: string | null;
  error?: string;
}> {
  const token = await getAccessToken();
  if (!token) return { ok: false, error: "Phiên đăng nhập đã hết hạn." };
  try {
    const res = await fetch("/api/admin/events", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      id?: string;
      slug?: string | null;
      primary_survey_id?: string | null;
      landing_status?: "draft" | "published";
      landing_url?: string | null;
      error?: string;
    } | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error ?? "Lưu sự kiện thất bại." };
    }
    return {
      ok: true,
      id: data.id,
      slug: data.slug ?? null,
      primary_survey_id: data.primary_survey_id ?? null,
      landing_status: data.landing_status === "published" ? "published" : "draft",
      landing_url: data.landing_url ?? null,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Không kết nối được tới máy chủ.",
    };
  }
}

export function EventsManager() {
  const { canManageForms } = useAdminAccess();
  const confirm = useConfirm();

  const [events, setEvents] = useState<EventRecord[]>([]);
  const [forms, setForms] = useState<RegistrationFormSummary[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [eventQuery, setEventQuery] = useState("");
  const [formSearchByEvent, setFormSearchByEvent] = useState<Record<string, string>>({});

  // Create form state (HSCC conference micro-site + per-event Dashboard)
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newDate, setNewDate] = useState("");
  const [newEndDate, setNewEndDate] = useState("");
  const [newVenue, setNewVenue] = useState("");
  const [newPreset, setNewPreset] = useState<HsccThemePresetId>("botanical-green");
  const [seedHsccSample, setSeedHsccSample] = useState(true);
  const [autoCreateForm, setAutoCreateForm] = useState(true);
  const [enablePayment, setEnablePayment] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("500000");
  const [publishImmediately, setPublishImmediately] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<CreatedBanner | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [eventsRes, formList] = await Promise.all([
      listEventsResult(),
      listRegistrationForms().catch(() => [] as RegistrationFormSummary[]),
    ]);
    if (!eventsRes.ok) {
      setLoadError(eventsRes.error ?? "Không tải được danh sách sự kiện.");
      setLoading(false);
      return;
    }
    setEvents(eventsRes.events);
    setForms(formList);
    const nextDrafts: Record<string, Draft> = {};
    eventsRes.events.forEach((event) => {
      nextDrafts[event.id] = {
        name: event.name,
        description: event.description ?? "",
        event_date: event.event_date ?? "",
        event_end_date: event.event_end_date ?? "",
        venue_name: event.venue_name ?? "",
        form_ids: [...event.form_ids],
        primary_survey_id: event.primary_survey_id ?? "",
        from_name: event.from_name ?? "",
        from_email: event.from_email ?? "",
        reply_to: event.reply_to ?? "",
      };
    });
    setDrafts(nextDrafts);
    setLoading(false);
  }, []);

  useEffect(() => {
    const run = async () => {
      await load();
    };
    void run();
  }, [load]);

  const formById = useMemo(() => new Map(forms.map((form) => [form.id, form])), [forms]);
  const registrationForms = useMemo(
    () => forms.filter((f) => f.formType === "registration"),
    [forms],
  );

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.name.toLowerCase().includes(q) ||
        (ev.slug ?? "").toLowerCase().includes(q) ||
        (ev.custom_domain ?? "").toLowerCase().includes(q) ||
        (ev.venue_name ?? "").toLowerCase().includes(q),
    );
  }, [events, eventQuery]);

  const patchDraft = (id: string, patch: Partial<Draft>) => {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  };

  const getPublicUrl = (
    event: Pick<EventRecord, "custom_domain" | "slug" | "landing_url">,
  ) => {
    if (event.custom_domain) return `https://${event.custom_domain}`;
    const path = event.landing_url || (event.slug ? `/e/${event.slug}` : null);
    if (!path) return null;
    if (typeof window !== "undefined") {
      return `${window.location.origin}${path}`;
    }
    return path;
  };

  const handleCopyUrl = async (id: string, url: string) => {
    const ok = await copyTextSafe(url);
    if (ok) {
      setCopiedId(id);
      toast.success("Đã sao chép đường dẫn website sự kiện");
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } else {
      toast.error("Không sao chép được. Hãy copy thủ công từ thanh địa chỉ.");
    }
  };

  const handleCreate = async () => {
    if (!canManageForms || creating) return;
    const name = newName.trim();
    if (!name) {
      toast.error("Vui lòng nhập tên sự kiện trước.");
      return;
    }
    const parsedFee = enablePayment ? Math.round(Number(paymentAmount)) : 0;
    if (autoCreateForm && enablePayment && (!Number.isFinite(parsedFee) || parsedFee <= 0)) {
      toast.error("Vui lòng nhập mức phí PayOS hợp lệ (> 0 VNĐ).");
      return;
    }

    setCreating(true);
    const result = await postEventApi({
      name,
      description: newDescription.trim() || null,
      event_date: newDate || null,
      event_end_date: newEndDate || null,
      venue_name: newVenue.trim() || null,
      form_ids: [],
      portal_mode: "hscc",
      hscc_theme_preset: newPreset,
      seed_hscc_sample: seedHsccSample,
      auto_create_form: autoCreateForm,
      enable_payment: autoCreateForm && enablePayment,
      payment_amount: autoCreateForm && enablePayment ? parsedFee : undefined,
      publish_immediately: publishImmediately,
    });
    setCreating(false);

    if (!result.ok || !result.id) {
      toast.error(result.error ?? "Tạo sự kiện thất bại.");
      return;
    }

    setCreatedBanner({
      id: result.id,
      name,
      slug: result.slug ?? null,
      primarySurveyId: result.primary_survey_id ?? null,
      landingStatus: result.landing_status ?? "draft",
      landingUrl: result.landing_url ?? (result.slug ? `/e/${result.slug}` : null),
    });
    setNewName("");
    setNewDescription("");
    setNewDate("");
    setNewEndDate("");
    setNewVenue("");
    setEnablePayment(false);
    setPublishImmediately(false);
    toast.success(`Đã tạo sự kiện “${name}” và khởi tạo Website Hội nghị.`);
    await load();
  };

  const handleSave = async (eventRow: EventRecord) => {
    if (!canManageForms || busyId) return;
    const draft = drafts[eventRow.id];
    if (!draft?.name.trim()) {
      toast.error("Tên sự kiện không được để trống.");
      return;
    }
    setBusyId(eventRow.id);
    const result = await postEventApi({
      id: eventRow.id,
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      event_date: draft.event_date || null,
      event_end_date: draft.event_end_date || null,
      venue_name: draft.venue_name.trim() || null,
      form_ids: draft.form_ids,
      primary_survey_id: draft.primary_survey_id || null,
      from_name: draft.from_name.trim() || null,
      from_email: draft.from_email.trim() || null,
      reply_to: draft.reply_to.trim() || null,
    });
    setBusyId(null);
    if (!result.ok) {
      toast.error(result.error ?? "Lưu sự kiện thất bại.");
      return;
    }
    toast.success("Đã lưu thay đổi sự kiện.");
    await load();
  };

  const handleDelete = async (eventRow: EventRecord) => {
    if (!canManageForms) return;
    const confirmed = await confirm({
      title: `Xóa sự kiện “${eventRow.name}”?`,
      description:
        "Website hội nghị và dữ liệu diễn giả/lịch trình của sự kiện sẽ bị xóa. Các form đăng ký và dữ liệu khách vẫn được giữ nguyên.",
      destructive: true,
      confirmText: "Xóa sự kiện",
    });
    if (!confirmed) return;
    setBusyId(eventRow.id);
    const result = await deleteEvent(eventRow.id);
    setBusyId(null);
    if (!result.ok) {
      toast.error(result.error ?? "Xóa sự kiện thất bại.");
      return;
    }
    toast.success("Đã xóa sự kiện.");
    if (createdBanner?.id === eventRow.id) setCreatedBanner(null);
    await load();
  };

  const toggleForm = (eventId: string, formId: string) => {
    const draft = drafts[eventId];
    if (!draft) return;
    const set = new Set(draft.form_ids);
    if (set.has(formId)) set.delete(formId);
    else set.add(formId);
    patchDraft(eventId, { form_ids: [...set] });
  };

  const createdPublicUrl = createdBanner
    ? getPublicUrl({
        custom_domain: null,
        slug: createdBanner.slug,
        landing_url: createdBanner.landingUrl,
      })
    : null;

  return (
    <div className="max-w-6xl px-4 py-8 sm:px-8 sm:py-10">
      <PageHeader
        title="Sự kiện & Website Hội nghị"
        subtitle="Mỗi sự kiện tự động khởi tạo một Website Hội nghị chuẩn HSCC cùng Dashboard quản trị riêng: chỉnh sửa Element trực tiếp, diễn giả, lịch trình khoa học, Form Đăng ký, PayOS và tên miền riêng."
        action={
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-sky-50 disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            Làm mới
          </button>
        }
      />

      {loadError ? (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle size={18} className="shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            Thử lại
          </button>
        </div>
      ) : null}

      {createdBanner ? (
        <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-emerald-300 bg-emerald-50/80 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Sparkles size={16} className="text-emerald-600" />
                Đã tạo sự kiện “{createdBanner.name}” & khởi tạo Website Hội nghị!
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Trạng thái:{" "}
                <strong>
                  {createdBanner.landingStatus === "published"
                    ? "Đang xuất bản công khai"
                    : "Bản nháp (mở Dashboard Sự kiện để xem thử & xuất bản)"}
                </strong>
                {createdBanner.landingUrl ? ` · Đường dẫn: ${createdBanner.landingUrl}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/admin/events/${createdBanner.id}/portal`}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-on-brand hover:bg-sky-700"
              >
                <LayoutDashboard size={15} />
                Mở Dashboard Sự kiện
                <ArrowRight size={15} />
              </Link>
              <Link
                href={`/admin/events/${createdBanner.id}/portal/design`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-sky-700 hover:bg-sky-50"
              >
                <Palette size={15} />
                Chỉnh sửa Element
              </Link>
            </div>
          </div>

          {createdPublicUrl ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2">
              <Globe size={14} className="shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700">
                {createdPublicUrl}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyUrl(`banner-${createdBanner.id}`, createdPublicUrl)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-sky-50 hover:text-sky-700"
              >
                {copiedId === `banner-${createdBanner.id}` ? <Check size={13} /> : <Copy size={13} />}
                {copiedId === `banner-${createdBanner.id}` ? "Đã chép" : "Chép URL"}
              </button>
              {createdBanner.landingStatus === "published" ? (
                <a
                  href={createdPublicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-sky-50 hover:text-sky-700"
                >
                  <ExternalLink size={13} />
                  Mở trang Live
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Create New Event Card (HSCC Micro-site Base) */}
      {canManageForms ? (
        <section className="glass relative mb-8 overflow-hidden rounded-2xl p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Plus size={18} className="text-sky-600" />
              Tạo sự kiện & Website Hội nghị mới
            </h2>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
              Nền mẫu HSCC · Kèm Dashboard riêng
            </span>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <label className="sm:col-span-2">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">
                Tên sự kiện / Hội nghị <span className="text-red-500">*</span>
              </span>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="VD: Hội nghị Khoa học Hồi sức Cấp cứu Thường niên 2026"
                className="admin-field w-full rounded-xl px-3.5 py-2.5 text-sm admin-placeholder"
              />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">
                Ngày bắt đầu
              </span>
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="admin-field w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">
                Ngày kết thúc (tùy chọn)
              </span>
              <input
                type="date"
                value={newEndDate}
                onChange={(e) => setNewEndDate(e.target.value)}
                className="admin-field w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </label>
            <label className="sm:col-span-2">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">
                Địa điểm tổ chức
              </span>
              <input
                value={newVenue}
                onChange={(e) => setNewVenue(e.target.value)}
                placeholder="VD: Trung tâm Hội nghị Quốc tế, Quận 1, TP.HCM"
                className="admin-field w-full rounded-xl px-3.5 py-2.5 text-sm admin-placeholder"
              />
            </label>
            <label className="sm:col-span-2">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">
                Mô tả ngắn (hiển thị Hero & chia sẻ Zalo/SEO)
              </span>
              <input
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="VD: Cập nhật phác đồ lâm sàng mới, cấp chứng chỉ CME & báo cáo E-Poster"
                className="admin-field w-full rounded-xl px-3.5 py-2.5 text-sm admin-placeholder"
              />
            </label>
          </div>

          {/* HSCC Color Palette Picker (4 Clean Swatches) */}
          <div className="mt-4">
            <span className="mb-2 block text-xs font-semibold text-slate-600">
              Chọn bảng màu Website Hội nghị HSCC (có thể đổi bất cứ lúc nào)
            </span>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {HSCC_THEME_PRESET_LIST.map((preset) => {
                const active = newPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setNewPreset(preset.id)}
                    aria-pressed={active}
                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-all ${
                      active
                        ? "border-sky-500 bg-sky-50 ring-2 ring-sky-500/20"
                        : "border-slate-200 bg-white hover:border-sky-300"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      {preset.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="h-4 w-4 rounded-full border border-slate-300/80 shadow-2xs"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <span className="text-xs font-bold text-slate-900">{preset.name}</span>
                    <span className="line-clamp-2 text-[11px] leading-snug text-slate-500">
                      {preset.tagline}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Automation Options */}
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={seedHsccSample}
                  onChange={(e) => setSeedHsccSample(e.target.checked)}
                  className="h-4 w-4 accent-sky-600"
                />
                Nạp sẵn diễn giả & lịch trình mẫu HSCC
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={autoCreateForm}
                  onChange={(e) => setAutoCreateForm(e.target.checked)}
                  className="h-4 w-4 accent-sky-600"
                />
                Tự động tạo Form Đăng ký + PayOS
              </label>

              {autoCreateForm ? (
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={enablePayment}
                    onChange={(e) => setEnablePayment(e.target.checked)}
                    className="h-4 w-4 accent-sky-600"
                  />
                  Thu phí PayOS
                </label>
              ) : null}

              {autoCreateForm && enablePayment ? (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <span>Phí (VNĐ):</span>
                  <input
                    type="number"
                    min={1000}
                    step={50000}
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    className="admin-field w-32 rounded-lg px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </label>
              ) : null}

              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={publishImmediately}
                  onChange={(e) => setPublishImmediately(e.target.checked)}
                  className="h-4 w-4 accent-sky-600"
                />
                Xuất bản ngay
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={creating}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-on-brand hover:bg-sky-700 disabled:opacity-50"
            >
              {creating ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              Tạo sự kiện
            </button>
          </div>
        </section>
      ) : null}

      {/* Search bar when events exist */}
      {events.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-slate-700">
            Danh sách sự kiện ({filteredEvents.length}/{events.length})
          </div>
          <div className="relative w-full sm:w-72">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={eventQuery}
              onChange={(e) => setEventQuery(e.target.value)}
              placeholder="Tìm tên sự kiện, slug, tên miền..."
              className="admin-field w-full rounded-xl py-2 pl-9 pr-3 text-sm admin-placeholder"
            />
          </div>
        </div>
      ) : null}

      {/* Event List */}
      {loading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1].map((item) => (
            <div key={item} className="glass h-64 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : !loadError && events.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <Layers size={38} className="mx-auto mb-3 text-slate-400" />
          <h3 className="mb-1 text-base font-semibold text-slate-900">Chưa có sự kiện nào</h3>
          <p className="mx-auto max-w-md text-sm text-slate-500">
            Tạo sự kiện đầu tiên ở khung phía trên để hệ thống tự động dựng Website Hội nghị chuẩn HSCC cùng Dashboard quản trị riêng và Form Đăng ký + PayOS.
          </p>
        </div>
      ) : filteredEvents.length === 0 && !loadError ? (
        <div className="glass rounded-2xl p-10 text-center text-sm text-slate-500">
          Không tìm thấy sự kiện khớp với từ khóa “{eventQuery}”.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {filteredEvents.map((eventRow) => {
            const draft = drafts[eventRow.id] ?? {
              name: eventRow.name,
              description: eventRow.description ?? "",
              event_date: eventRow.event_date ?? "",
              event_end_date: eventRow.event_end_date ?? "",
              venue_name: eventRow.venue_name ?? "",
              form_ids: eventRow.form_ids,
              primary_survey_id: eventRow.primary_survey_id ?? "",
              from_name: eventRow.from_name ?? "",
              from_email: eventRow.from_email ?? "",
              reply_to: eventRow.reply_to ?? "",
            };
            const assigned = draft.form_ids
              .map((id) => formById.get(id))
              .filter(Boolean) as RegistrationFormSummary[];
            const totalResponses = assigned.reduce((sum, form) => sum + form.responseCount, 0);
            const totalCheckins = assigned.reduce((sum, form) => sum + form.checkinCount, 0);
            const mainSurveyId =
              eventRow.primary_survey_id ||
              assigned.find((f) => f.formType === "registration")?.id ||
              assigned[0]?.id ||
              null;
            const mainSurvey = mainSurveyId ? formById.get(mainSurveyId) : null;
            const publicUrl = getPublicUrl(eventRow);
            const isPublished =
              eventRow.landing_status === "published" && eventRow.landing_enabled !== false;
            const isExpanded = expandedId === eventRow.id;
            const formSearch = (formSearchByEvent[eventRow.id] ?? "").trim().toLowerCase();
            const visibleForms = formSearch
              ? forms.filter((f) => f.title.toLowerCase().includes(formSearch))
              : forms;

            return (
              <article
                key={eventRow.id}
                className="glass flex flex-col overflow-hidden rounded-2xl border border-sky-100"
              >
                {/* Card Body */}
                <div className="flex flex-1 flex-col p-5">
                  {/* Top Meta Row */}
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isPublished
                          ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border border-amber-200 bg-amber-50 text-amber-800"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isPublished ? "bg-emerald-500" : "bg-amber-500"
                        }`}
                      />
                      {isPublished ? "Đang xuất bản" : "Bản nháp"}
                    </span>

                    {eventRow.custom_domain ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                        <Globe size={11} />
                        {eventRow.custom_domain}
                      </span>
                    ) : null}

                    <div className="ml-auto flex items-center gap-2 text-xs font-medium text-slate-500 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Users size={13} />
                        {totalResponses} đăng ký
                      </span>
                      <span>·</span>
                      <span>{totalCheckins} check-in</span>
                    </div>
                  </div>

                  {/* Title & Event Facts */}
                  <h3 className="text-lg font-bold tracking-tight text-slate-900">
                    {eventRow.name}
                  </h3>
                  {eventRow.description ? (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {eventRow.description}
                    </p>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar size={13} className="text-sky-600" />
                      {formatDateLabel(eventRow.event_date, eventRow.event_end_date)}
                    </span>
                    {eventRow.venue_name ? (
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <MapPin size={13} className="shrink-0 text-sky-600" />
                        <span className="truncate">{eventRow.venue_name}</span>
                      </span>
                    ) : null}
                  </div>

                  {/* Live URL Strip */}
                  {publicUrl ? (
                    <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2">
                      <Globe size={14} className="shrink-0 text-slate-400" />
                      <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700">
                        {publicUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(eventRow.id, publicUrl)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-sky-50 hover:text-sky-700"
                      >
                        {copiedId === eventRow.id ? <Check size={13} /> : <Copy size={13} />}
                        {copiedId === eventRow.id ? "Đã chép" : "Chép"}
                      </button>
                      {isPublished ? (
                        <a
                          href={publicUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-sky-50 hover:text-sky-700"
                        >
                          <ExternalLink size={13} />
                          Mở
                        </a>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Primary Action Bar — HSCC Per-Event Dashboard Hub */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/events/${eventRow.id}/portal`}
                      className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-on-brand hover:bg-sky-700"
                    >
                      <LayoutDashboard size={15} />
                      Mở Dashboard Sự kiện
                    </Link>

                    <Link
                      href={`/admin/events/${eventRow.id}/portal/design`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-semibold text-sky-800 hover:border-sky-300 hover:bg-sky-100"
                    >
                      <Palette size={14} />
                      Chỉnh sửa Element
                    </Link>

                    {mainSurveyId ? (
                      <>
                        <Link
                          href={`/admin/forms/${mainSurveyId}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:border-sky-300 hover:text-sky-700"
                        >
                          <ClipboardList size={14} />
                          Form
                        </Link>
                        <Link
                          href={`/attendees/${mainSurveyId}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:border-sky-300 hover:text-sky-700"
                        >
                          <Users size={14} />
                          Khách
                        </Link>
                        <Link
                          href={`/scan/${mainSurveyId}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:border-sky-300 hover:text-sky-700"
                        >
                          <QrCode size={14} />
                          Quét QR
                        </Link>
                      </>
                    ) : null}
                  </div>

                  {/* Linked Primary Survey Summary */}
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                      <CreditCard size={13} className="shrink-0 text-slate-400" />
                      {mainSurvey ? (
                        <span className="truncate">
                          Form chính: <strong className="text-slate-700">{mainSurvey.title}</strong>
                        </span>
                      ) : (
                        <span>Chưa gán form đăng ký chính</span>
                      )}
                    </span>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : eventRow.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-50"
                    >
                      <Settings2 size={13} />
                      Cài đặt sự kiện
                      {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                  </div>
                </div>

                {/* Expandable Event Settings Drawer */}
                {isExpanded ? (
                  <div className="space-y-4 border-t border-sky-100 bg-slate-50/70 p-5">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="sm:col-span-2">
                        <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Tên sự kiện
                        </span>
                        <input
                          value={draft.name}
                          onChange={(e) => patchDraft(eventRow.id, { name: e.target.value })}
                          disabled={!canManageForms}
                          className="admin-field w-full rounded-xl px-3 py-2 text-sm disabled:opacity-60"
                        />
                      </label>
                      <label>
                        <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Ngày bắt đầu
                        </span>
                        <input
                          type="date"
                          value={draft.event_date}
                          onChange={(e) => patchDraft(eventRow.id, { event_date: e.target.value })}
                          disabled={!canManageForms}
                          className="admin-field w-full rounded-xl px-3 py-2 text-sm disabled:opacity-60"
                        />
                      </label>
                      <label>
                        <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Ngày kết thúc
                        </span>
                        <input
                          type="date"
                          value={draft.event_end_date}
                          onChange={(e) =>
                            patchDraft(eventRow.id, { event_end_date: e.target.value })
                          }
                          disabled={!canManageForms}
                          className="admin-field w-full rounded-xl px-3 py-2 text-sm disabled:opacity-60"
                        />
                      </label>
                      <label className="sm:col-span-2">
                        <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Địa điểm tổ chức
                        </span>
                        <input
                          value={draft.venue_name}
                          onChange={(e) => patchDraft(eventRow.id, { venue_name: e.target.value })}
                          disabled={!canManageForms}
                          className="admin-field w-full rounded-xl px-3 py-2 text-sm disabled:opacity-60"
                        />
                      </label>
                      <label className="sm:col-span-2">
                        <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Mô tả ngắn
                        </span>
                        <textarea
                          rows={2}
                          value={draft.description}
                          onChange={(e) =>
                            patchDraft(eventRow.id, { description: e.target.value })
                          }
                          disabled={!canManageForms}
                          className="admin-field w-full rounded-xl px-3 py-2 text-sm disabled:opacity-60"
                        />
                      </label>
                    </div>

                    {/* Primary Survey Selector */}
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                        Form Đăng ký & PayOS chính (nhúng trên Website Hội nghị)
                      </span>
                      <select
                        value={draft.primary_survey_id}
                        onChange={(e) =>
                          patchDraft(eventRow.id, { primary_survey_id: e.target.value })
                        }
                        disabled={!canManageForms}
                        className="admin-field admin-dark-select w-full rounded-xl px-3 py-2 text-sm disabled:opacity-60"
                      >
                        <option value="">— Chưa chọn form chính —</option>
                        {registrationForms.map((form) => (
                          <option key={form.id} value={form.id}>
                            {form.title} ({form.responseCount} đăng ký)
                          </option>
                        ))}
                      </select>
                    </label>

                    {/* Sender Settings */}
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label>
                        <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Tên người gửi email
                        </span>
                        <input
                          value={draft.from_name}
                          onChange={(e) => patchDraft(eventRow.id, { from_name: e.target.value })}
                          disabled={!canManageForms}
                          placeholder="Hội thảo 2026"
                          className="admin-field w-full rounded-xl px-3 py-2 text-xs admin-placeholder disabled:opacity-60"
                        />
                      </label>
                      <label>
                        <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Email người gửi
                        </span>
                        <input
                          value={draft.from_email}
                          onChange={(e) => patchDraft(eventRow.id, { from_email: e.target.value })}
                          disabled={!canManageForms}
                          placeholder="hotro@hoithao.vn"
                          className="admin-field w-full rounded-xl px-3 py-2 text-xs admin-placeholder disabled:opacity-60"
                        />
                      </label>
                      <label>
                        <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                          Reply-to
                        </span>
                        <input
                          value={draft.reply_to}
                          onChange={(e) => patchDraft(eventRow.id, { reply_to: e.target.value })}
                          disabled={!canManageForms}
                          placeholder="Mặc định = email gửi"
                          className="admin-field w-full rounded-xl px-3 py-2 text-xs admin-placeholder disabled:opacity-60"
                        />
                      </label>
                    </div>

                    {/* Linked Forms Checklist */}
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Form thuộc sự kiện ({draft.form_ids.length})
                        </span>
                        {forms.length > 5 ? (
                          <input
                            value={formSearchByEvent[eventRow.id] ?? ""}
                            onChange={(e) =>
                              setFormSearchByEvent((prev) => ({
                                ...prev,
                                [eventRow.id]: e.target.value,
                              }))
                            }
                            placeholder="Lọc form..."
                            className="admin-field w-40 rounded-lg px-2.5 py-1 text-xs admin-placeholder"
                          />
                        ) : null}
                      </div>

                      {visibleForms.length === 0 ? (
                        <p className="text-xs text-slate-500">Chưa có form phù hợp.</p>
                      ) : (
                        <div className="max-h-48 space-y-1.5 overflow-auto pr-1">
                          {visibleForms.map((form) => {
                            const checked = draft.form_ids.includes(form.id);
                            return (
                              <label
                                key={form.id}
                                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition-colors ${
                                  checked
                                    ? "border-sky-300 bg-sky-50"
                                    : "border-slate-200 bg-white hover:border-sky-200"
                                } ${canManageForms ? "" : "cursor-not-allowed opacity-70"}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!canManageForms}
                                  onChange={() => toggleForm(eventRow.id, form.id)}
                                  className="accent-sky-600"
                                />
                                <span className="min-w-0 flex-1 truncate font-medium text-slate-800">
                                  {form.title}
                                </span>
                                <span className="shrink-0 text-[11px] text-slate-400">
                                  {formTypeLabel(form.formType)} · {form.responseCount}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {canManageForms ? (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleSave(eventRow)}
                          disabled={busyId === eventRow.id}
                          className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-on-brand hover:bg-sky-700 disabled:opacity-50"
                        >
                          {busyId === eventRow.id ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Save size={14} />
                          )}
                          Lưu thay đổi
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(eventRow)}
                          disabled={busyId === eventRow.id}
                          className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 size={14} />
                          Xóa sự kiện
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
