"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  FileEdit,
  Globe,
  Link2,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  normalizeCustomDomain,
  slugifyVietnamese,
  validateSlug,
  type LandingConfig,
  type LandingEventMeta,
  type LandingSeoConfig,
  type LandingSurveySummary,
} from "@/lib/landing";
import { buildPublicUrl } from "@/lib/site-url";

export interface DomainVerifyResult {
  ok: boolean;
  domain?: string;
  isApex?: boolean;
  dnsValid?: boolean;
  sslReady?: boolean;
  published?: boolean;
  message?: string;
  error?: string;
  records?: {
    cname: string[];
    a: string[];
    error: string | null;
  };
  expected?: {
    type: string;
    host: string;
    value: string;
    cname: string;
    a: string;
  };
  vercel?: {
    checked: boolean;
    configured: boolean;
    verified: boolean;
    note?: string;
  };
}

export interface SettingsPanelProps {
  eventId: string;
  meta: LandingEventMeta;
  config: LandingConfig;
  surveys: LandingSurveySummary[];
  publicUrl: string;
  readOnly: boolean;
  onUpdateSeo: (patch: Partial<LandingSeoConfig>) => void;
  onSaveSettingsPatch: (patch: {
    slug?: string;
    custom_domain?: string | null;
    primary_survey_id?: string | null;
    landing_enabled?: boolean;
  }) => Promise<boolean>;
  onVerifyDomain: (domain: string) => Promise<DomainVerifyResult>;
  onQuickCreateForm: (options: {
    enablePayment: boolean;
    paymentAmount?: number;
    includeTicketTierQuestion?: boolean;
  }) => Promise<void>;
  onUploadAsset: (file: File, slot?: string) => Promise<string>;
}

function formatVnd(amount: number | null | undefined): string {
  if (!amount || amount <= 0) return "Miễn phí";
  return `${amount.toLocaleString("vi-VN")}đ`;
}

function AssetUploadRow({
  label,
  hint,
  value,
  disabled,
  squarePreview,
  onChange,
  onUpload,
}: {
  label: string;
  hint: string;
  value?: string | null;
  disabled?: boolean;
  squarePreview?: boolean;
  onChange: (url: string | null) => void;
  onUpload: (file: File) => Promise<string>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const url = await onUpload(file);
      onChange(url);
      toast.success(`Đã tải lên ${label}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tải ảnh thất bại.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-700">{label}</span>
        <span className="text-[10px] text-slate-400">{hint}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <input
          type="url"
          disabled={disabled}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value.trim() || null)}
          placeholder="https://... hoặc tải tệp"
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => fileRef.current?.click()}
          title={`Tải lên ${label}`}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
        </button>
        {value && !disabled && (
          <button
            type="button"
            onClick={() => onChange(null)}
            title={`Xóa ${label}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600"
          >
            <X size={13} />
          </button>
        )}
      </div>
      {value && (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value}
            alt={label}
            className={
              squarePreview
                ? "h-8 w-8 rounded border border-slate-200 bg-white object-contain"
                : "h-12 w-24 rounded border border-slate-200 bg-white object-cover"
            }
          />
          <span className="min-w-0 flex-1 truncate text-[10px] text-slate-500">{value}</span>
        </div>
      )}
    </div>
  );
}

export function SettingsPanel({
  meta,
  config,
  surveys,
  publicUrl,
  readOnly,
  onUpdateSeo,
  onSaveSettingsPatch,
  onVerifyDomain,
  onQuickCreateForm,
  onUploadAsset,
}: SettingsPanelProps) {
  const [slugDraft, setSlugDraft] = useState<string | null>(null);
  const [savingSlug, setSavingSlug] = useState(false);

  const [domainDraft, setDomainDraft] = useState<string | null>(null);
  const [savingDomain, setSavingDomain] = useState(false);
  const [verifyingDns, setVerifyingDns] = useState(false);
  const [verifyResult, setVerifyResult] = useState<DomainVerifyResult | null>(null);

  const [savingFormBind, setSavingFormBind] = useState(false);
  const [quickFormOpen, setQuickFormOpen] = useState(false);
  const [quickPayEnabled, setQuickPayEnabled] = useState(false);
  const [quickPayAmount, setQuickPayAmount] = useState("500000");
  const [quickIncludeTiers, setQuickIncludeTiers] = useState(false);
  const [creatingForm, setCreatingForm] = useState(false);

  const [savingEnabled, setSavingEnabled] = useState(false);

  const slugInput = slugDraft ?? (meta.slug ?? "");
  const domainInput = domainDraft ?? (meta.custom_domain ?? "");

  const slugValidation = validateSlug(slugInput);
  const slugChanged = slugInput.trim().toLowerCase() !== (meta.slug ?? "").toLowerCase();

  const domainValidation = normalizeCustomDomain(domainInput);
  const normalizedDomainValue = domainValidation.ok ? domainValidation.domain : null;
  const domainChanged =
    (normalizedDomainValue ?? "") !== (meta.custom_domain ?? "");

  const effectiveSlugUrl = meta.slug ? buildPublicUrl(`/e/${meta.slug}`) : publicUrl;
  const selectedSurvey = surveys.find((s) => s.id === meta.primary_survey_id) ?? null;

  const isApexInput = Boolean(
    normalizedDomainValue && normalizedDomainValue.split(".").length === 2,
  );
  const dnsHostLabel = normalizedDomainValue
    ? isApexInput
      ? "@"
      : normalizedDomainValue.split(".")[0]
    : "hoithao";

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Đã sao chép ${label}`);
    } catch {
      toast.error("Không thể sao chép.");
    }
  };

  const handleSaveSlug = async () => {
    if (readOnly || !slugValidation.ok || !slugChanged) return;
    setSavingSlug(true);
    try {
      const ok = await onSaveSettingsPatch({ slug: slugValidation.slug });
      if (ok) setSlugDraft(null);
    } finally {
      setSavingSlug(false);
    }
  };

  const handleSaveDomain = async () => {
    if (readOnly || !domainValidation.ok || !domainChanged) return;
    setSavingDomain(true);
    try {
      const ok = await onSaveSettingsPatch({ custom_domain: domainValidation.domain });
      if (ok) {
        setDomainDraft(null);
        setVerifyResult(null);
      }
    } finally {
      setSavingDomain(false);
    }
  };

  const handleVerifyDomainClick = async () => {
    if (!domainValidation.ok || !domainValidation.domain) {
      toast.error(domainValidation.ok ? "Hãy nhập tên miền trước khi kiểm tra DNS." : domainValidation.error);
      return;
    }
    setVerifyingDns(true);
    try {
      // Save unsaved domain first if user has write access and changed it
      if (!readOnly && domainChanged) {
        const saved = await onSaveSettingsPatch({ custom_domain: domainValidation.domain });
        if (!saved) return;
        setDomainDraft(null);
      }
      const res = await onVerifyDomain(domainValidation.domain);
      setVerifyResult(res);
      if (res.dnsValid) {
        toast.success(res.message || "DNS đã trỏ hợp lệ.");
      } else if (res.error) {
        toast.error(res.error);
      } else {
        toast.info(res.message || "Chưa phát hiện bản ghi DNS trỏ về Vercel.");
      }
    } finally {
      setVerifyingDns(false);
    }
  };

  const handleBindSurvey = async (nextId: string) => {
    if (readOnly) return;
    setSavingFormBind(true);
    try {
      await onSaveSettingsPatch({ primary_survey_id: nextId || null });
    } finally {
      setSavingFormBind(false);
    }
  };

  const handleCreateFormSubmit = async () => {
    if (readOnly || creatingForm) return;
    const parsedAmount = Math.round(Number(quickPayAmount.replace(/[^\d]/g, "")));
    if (quickPayEnabled && (!Number.isFinite(parsedAmount) || parsedAmount < 2000)) {
      toast.error("Phí tham dự PayOS tối thiểu là 2.000đ.");
      return;
    }
    setCreatingForm(true);
    try {
      await onQuickCreateForm({
        enablePayment: quickPayEnabled,
        paymentAmount: quickPayEnabled ? parsedAmount : undefined,
        includeTicketTierQuestion: quickIncludeTiers,
      });
      setQuickFormOpen(false);
    } finally {
      setCreatingForm(false);
    }
  };

  const handleToggleLandingEnabled = async () => {
    if (readOnly || savingEnabled) return;
    setSavingEnabled(true);
    try {
      await onSaveSettingsPatch({ landing_enabled: !meta.landing_enabled });
    } finally {
      setSavingEnabled(false);
    }
  };

  const shareHost =
    meta.custom_domain ||
    (() => {
      try {
        return new URL(effectiveSlugUrl).host;
      } catch {
        return "i-solution.vn";
      }
    })();

  return (
    <div className="h-full overflow-y-auto px-3 py-3">
      <div className="space-y-5 pb-6">
        {/* 1. Master Landing Enabled Switch */}
        <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">
                Kích hoạt Landing Page
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                {meta.landing_enabled
                  ? "Đang bật. Khách truy cập được khi sự kiện ở trạng thái Đã xuất bản."
                  : "Đang tắt tạm thời — mọi truy cập công khai tới đường dẫn & tên miền sẽ bị chặn."}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={meta.landing_enabled}
              disabled={readOnly || savingEnabled}
              onClick={() => void handleToggleLandingEnabled()}
              className="relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:opacity-50"
              style={{ backgroundColor: meta.landing_enabled ? "#0284c7" : "#cbd5e1" }}
            >
              <span
                className="inline-block h-3.5 w-3.5 rounded-full shadow-xs transition-transform"
                style={{
                  backgroundColor: "#ffffff",
                  transform: meta.landing_enabled ? "translateX(19px)" : "translateX(3px)",
                }}
              />
            </button>
          </div>
        </section>

        {/* 2. Public URL Slug */}
        <section className="space-y-2 border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <Link2 size={13} />
              Đường dẫn công khai (/e/slug)
            </h3>
            {!readOnly && (
              <button
                type="button"
                onClick={() => setSlugDraft(slugifyVietnamese(meta.name))}
                className="text-[11px] font-medium text-sky-700 hover:underline"
              >
                Tạo từ tên sự kiện
              </button>
            )}
          </div>

          <div className="flex items-center rounded-lg border border-slate-200 bg-white focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/15">
            <span className="shrink-0 select-none border-r border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[11px] text-slate-500">
              /e/
            </span>
            <input
              type="text"
              disabled={readOnly}
              value={slugInput}
              onChange={(e) => setSlugDraft(e.target.value.toLowerCase().replace(/\s+/g, "-"))}
              placeholder="hoi-nghi-khoa-hoc-2026"
              className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:outline-none disabled:bg-slate-50"
            />
          </div>

          {!slugValidation.ok ? (
            <p className="flex items-start gap-1 text-[11px] text-red-600">
              <AlertCircle size={13} className="mt-0.5 shrink-0" />
              <span>{slugValidation.error}</span>
            </p>
          ) : slugChanged && !readOnly ? (
            <button
              type="button"
              disabled={savingSlug}
              onClick={() => void handleSaveSlug()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-on-brand hover:bg-sky-700 disabled:opacity-60"
            >
              {savingSlug ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
              Lưu đường dẫn mới
            </button>
          ) : null}

          {meta.slug && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void copyText(effectiveSlugUrl, "đường dẫn trang sự kiện")}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <Copy size={12} />
                Sao chép link
              </button>
              <a
                href={`/e/${meta.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-sky-700 hover:bg-sky-50"
              >
                <ExternalLink size={12} />
                Mở
              </a>
            </div>
          )}
        </section>

        {/* 3. Custom Subdomain / Domain */}
        <section className="space-y-2.5 border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <Globe size={13} />
              Tên miền riêng (Subdomain)
            </h3>
            {meta.custom_domain && (
              <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                Đã gắn
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <input
              type="text"
              disabled={readOnly}
              value={domainInput}
              onChange={(e) => setDomainDraft(e.target.value)}
              placeholder="hoithao.tenmien.vn"
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
            />
            {!domainValidation.ok ? (
              <p className="flex items-start gap-1 text-[11px] text-red-600">
                <AlertCircle size={13} className="mt-0.5 shrink-0" />
                <span>{domainValidation.error}</span>
              </p>
            ) : domainValidation.domain ? (
              <p className="text-[11px] text-slate-500">
                Tên miền chuẩn hóa:{" "}
                <span className="font-mono font-semibold text-slate-800">
                  https://{domainValidation.domain}
                </span>
              </p>
            ) : null}
          </div>

          <div className="flex gap-1.5">
            {!readOnly && domainChanged && domainValidation.ok && (
              <button
                type="button"
                disabled={savingDomain}
                onClick={() => void handleSaveDomain()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-on-brand hover:bg-sky-700 disabled:opacity-60"
              >
                {savingDomain ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                {domainValidation.domain ? "Lưu tên miền" : "Gỡ tên miền"}
              </button>
            )}
            <button
              type="button"
              disabled={verifyingDns || !normalizedDomainValue}
              onClick={() => void handleVerifyDomainClick()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {verifyingDns ? (
                <Loader2 size={13} className="animate-spin text-sky-600" />
              ) : (
                <RefreshCw size={13} />
              )}
              Kiểm tra DNS ngay
            </button>
          </div>

          {/* Live DNS Verification Result */}
          {verifyResult && (
            <div
              className={`rounded-xl border p-2.5 text-[11px] leading-relaxed ${
                verifyResult.dnsValid
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              <div className="flex items-start gap-1.5 font-semibold">
                {verifyResult.dnsValid ? (
                  <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                )}
                <span>{verifyResult.message || verifyResult.error}</span>
              </div>
              {verifyResult.vercel?.note && (
                <p className="mt-1 text-[10px] opacity-85">{verifyResult.vercel.note}</p>
              )}
              {verifyResult.records &&
                (verifyResult.records.cname.length > 0 || verifyResult.records.a.length > 0) && (
                  <div className="mt-1.5 rounded-lg bg-white/80 px-2 py-1 font-mono text-[10px] text-slate-700">
                    {verifyResult.records.cname.length > 0 && (
                      <div>CNAME: {verifyResult.records.cname.join(", ")}</div>
                    )}
                    {verifyResult.records.a.length > 0 && (
                      <div>A: {verifyResult.records.a.join(", ")}</div>
                    )}
                  </div>
                )}
            </div>
          )}

          {/* Step-by-step Vietnamese DNS Guide */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-2.5 text-[11px] text-slate-600">
            <p className="font-semibold text-slate-800">Hướng dẫn trỏ DNS (Cloudflare / Tenten / PA)</p>
            <ol className="mt-1.5 list-decimal space-y-1.5 pl-4 leading-relaxed">
              <li>
                Vào trang quản trị DNS của tên miền và thêm bản ghi{" "}
                <strong className="text-slate-800">{isApexInput ? "A" : "CNAME"}</strong>:
                <div className="mt-1 space-y-1 rounded-lg border border-slate-200 bg-white p-2 font-mono text-[10px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Loại / Host:</span>
                    <button
                      type="button"
                      onClick={() => void copyText(dnsHostLabel, "Host DNS")}
                      className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:text-sky-700"
                    >
                      {isApexInput ? "A" : "CNAME"} · {dnsHostLabel}
                      <Copy size={10} />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Giá trị:</span>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          isApexInput ? "76.76.21.21" : "cname.vercel-dns.com",
                          "giá trị DNS",
                        )
                      }
                      className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                    >
                      {isApexInput ? "76.76.21.21" : "cname.vercel-dns.com"}
                      <Copy size={10} />
                    </button>
                  </div>
                </div>
              </li>
              <li>
                Nếu dùng tên miền chính (Apex), dùng bản ghi <code className="font-mono">A → 76.76.21.21</code>. Nếu dùng Cloudflare, nên tắt Proxy (đám mây xám) khi xác thực SSL lần đầu.
              </li>
              <li>
                Thêm tên miền vào <strong>Vercel Project → Settings → Domains</strong> rồi bấm <strong>Kiểm tra DNS ngay</strong>.
              </li>
            </ol>
          </div>
        </section>

        {/* 4. Registration Form & PayOS Binding */}
        <section className="space-y-2.5 border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <CreditCard size={13} />
              Form Đăng ký & PayOS
            </h3>
            {selectedSurvey?.paymentEnabled && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <ShieldCheck size={11} />
                PayOS · {formatVnd(selectedSurvey.paymentAmount)}
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-slate-600">
              Form đăng ký chính của sự kiện
            </label>
            <select
              disabled={readOnly || savingFormBind}
              value={meta.primary_survey_id ?? ""}
              onChange={(e) => void handleBindSurvey(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
              style={{ colorScheme: "light" }}
            >
              <option value="">— Chưa liên kết form đăng ký —</option>
              {surveys.map((survey) => {
                const feeText = survey.paymentEnabled
                  ? ` · PayOS ${formatVnd(survey.paymentAmount)}`
                  : " · Miễn phí";
                const closedText = survey.isClosed ? " [Đã đóng]" : "";
                return (
                  <option key={survey.id} value={survey.id}>
                    {survey.title}
                    {feeText}
                    {closedText}
                  </option>
                );
              })}
            </select>
          </div>

          {selectedSurvey && (
            <div className="grid grid-cols-3 gap-1.5">
              <Link
                href={`/admin/forms/${selectedSurvey.id}`}
                target="_blank"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800"
              >
                <FileEdit size={12} />
                Sửa Form
              </Link>
              <Link
                href={`/attendees/${selectedSurvey.id}`}
                target="_blank"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800"
              >
                <Users size={12} />
                Đại biểu
              </Link>
              <Link
                href={`/scan/${selectedSurvey.id}`}
                target="_blank"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800"
              >
                <QrCode size={12} />
                Quét QR
              </Link>
            </div>
          )}

          {!readOnly && (
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-2.5">
              {!quickFormOpen ? (
                <button
                  type="button"
                  onClick={() => setQuickFormOpen(true)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-on-brand transition-colors hover:bg-sky-700"
                >
                  <Plus size={14} />
                  Tạo nhanh Form Đăng ký + PayOS
                </button>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-900">
                      <Sparkles size={13} />
                      Tạo nhanh Form Đăng ký
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuickFormOpen(false)}
                      className="text-slate-500 hover:text-slate-800"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <p className="text-[11px] leading-snug text-slate-600">
                    Tự tạo form chuẩn hội nghị (Họ tên, Học vị, Đơn vị, SĐT, Email) và tự gắn vào khối Đăng ký.
                  </p>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={quickPayEnabled}
                      onChange={(e) => setQuickPayEnabled(e.target.checked)}
                      className="h-3.5 w-3.5 accent-sky-600"
                    />
                    Bật thu phí thanh toán PayOS (VietQR)
                  </label>
                  {quickPayEnabled && (
                    <div className="space-y-2 pl-5">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">
                          Mức phí tham dự mặc định (VNĐ)
                        </label>
                        <input
                          type="number"
                          min={2000}
                          step={50000}
                          value={quickPayAmount}
                          onChange={(e) => setQuickPayAmount(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 tabular-nums focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                        <input
                          type="checkbox"
                          checked={quickIncludeTiers}
                          onChange={(e) => setQuickIncludeTiers(e.target.checked)}
                          className="h-3.5 w-3.5 accent-sky-600"
                        />
                        Kèm câu hỏi chọn nhiều hạng vé theo mức phí
                      </label>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={creatingForm}
                    onClick={() => void handleCreateFormSubmit()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-on-brand hover:bg-sky-700 disabled:opacity-60"
                  >
                    {creatingForm ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Check size={13} />
                    )}
                    {creatingForm ? "Đang khởi tạo..." : "Tạo và liên kết ngay"}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 5. SEO, OG Image, Favicon & Zalo/Facebook Preview */}
        <section className="space-y-3 border-t border-slate-100 pt-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            SEO & Chia sẻ Zalo / Facebook
          </h3>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-slate-700">Tiêu đề SEO</label>
              <span className="text-[10px] text-slate-400 tabular-nums">
                {config.seo.title.length}/70
              </span>
            </div>
            <input
              type="text"
              disabled={readOnly}
              value={config.seo.title}
              onChange={(e) => onUpdateSeo({ title: e.target.value })}
              placeholder="Tên hội nghị — Đăng ký tham dự"
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-slate-700">Mô tả SEO</label>
              <span className="text-[10px] text-slate-400 tabular-nums">
                {config.seo.description.length}/160
              </span>
            </div>
            <textarea
              rows={3}
              disabled={readOnly}
              value={config.seo.description}
              onChange={(e) => onUpdateSeo({ description: e.target.value })}
              placeholder="Mô tả ngắn gọn về chương trình, thời gian, địa điểm và quyền lợi đại biểu..."
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs leading-relaxed text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-700">Từ khóa (Keywords)</label>
            <input
              type="text"
              disabled={readOnly}
              value={config.seo.keywords ?? ""}
              onChange={(e) => onUpdateSeo({ keywords: e.target.value })}
              placeholder="hội nghị, CME, đăng ký, y khoa"
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
            />
          </div>

          <AssetUploadRow
            label="Ảnh chia sẻ (OG Image)"
            hint="1200×630"
            value={config.seo.ogImageUrl}
            disabled={readOnly}
            onChange={(ogImageUrl) => onUpdateSeo({ ogImageUrl })}
            onUpload={(file) => onUploadAsset(file, "og")}
          />

          <AssetUploadRow
            label="Biểu tượng tab (Favicon)"
            hint="256×256 PNG"
            value={config.seo.faviconUrl}
            disabled={readOnly}
            squarePreview
            onChange={(faviconUrl) => onUpdateSeo({ faviconUrl })}
            onUpload={(file) => onUploadAsset(file, "favicon")}
          />

          {/* Realistic Zalo / Facebook Share Preview Card */}
          <div className="space-y-1.5 pt-1">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Xem trước khi chia sẻ Zalo / Facebook
            </span>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <div
                className="relative flex aspect-[1.91/1] w-full items-center justify-center overflow-hidden"
                style={{ backgroundColor: config.theme.colors.primary }}
              >
                {config.seo.ogImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={config.seo.ogImageUrl}
                    alt="Xem trước ảnh chia sẻ"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="px-4 text-center" style={{ color: config.theme.colors.primaryFg }}>
                    <div className="text-[10px] font-semibold uppercase tracking-widest opacity-80">
                      {shareHost}
                    </div>
                    <div className="mt-1 line-clamp-2 text-xs font-bold">
                      {config.seo.title || meta.name}
                    </div>
                  </div>
                )}
              </div>
              <div className="border-t border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-slate-500">
                  {config.seo.faviconUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={config.seo.faviconUrl}
                      alt=""
                      className="h-3.5 w-3.5 rounded-xs object-contain"
                    />
                  )}
                  <span className="truncate">{shareHost}</span>
                </div>
                <div className="mt-0.5 line-clamp-1 text-xs font-semibold text-slate-900">
                  {config.seo.title || meta.name}
                </div>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                  {config.seo.description || "Trang thông tin chính thức và đăng ký tham dự sự kiện."}
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
