"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Link2,
  Loader2,
  Lock,
  Monitor,
  MousePointerClick,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildDefaultHsccRegisterCardConfig,
  formatVietnamDateRange,
  HSCC_DEFAULT_ASSETS,
  HSCC_THEME_PRESET_LIST,
  HSCC_THEME_PRESETS,
  MAX_HSCC_SPONSORS,
  type HsccEditableElementId,
  type HsccPortalAdminPayload,
  type HsccPortalPatchAction,
  type HsccPortalPatchPayload,
  type HsccRegisterCardConfig,
  type HsccSiteConfig,
  type HsccSponsorItem,
  type HsccThemePresetId,
} from "@/lib/hscc";
import {
  normalizeCustomDomain,
  slugifyVietnamese,
  validateSlug,
} from "@/lib/landing/slug";
import { getRegistrationForm } from "@/lib/forms";
import { buildPublicUrl } from "@/lib/site-url";
import type { Survey, SurveyQuestion } from "@/lib/surveys";
import { useConfirm } from "@/lib/ui/confirm";
import { HSCC_ELEMENT_LABELS } from "../edit-utils";
import { HsccPublicSite } from "../HsccPublicSite";
import { HsccRegisterPagePreview } from "../HsccRegisterPagePreview";
import {
  PortalApiError,
  portalFetchJson,
  uploadPortalAsset,
} from "./portal-api";
import { useEventPortal } from "./PortalContext";
import { RegisterHeaderCardEditor } from "./RegisterHeaderCardEditor";

type EditorGroupId =
  | "navbar"
  | "hero"
  | "meta"
  | "sections"
  | "register_card"
  | "theme_domain";

type PreviewPageMode = "home" | "register";

type DomainVerifyResult = {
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
};

const EDITOR_GROUPS: Array<{
  id: EditorGroupId;
  shortLabel: string;
  title: string;
  icon: typeof LayoutTemplate;
}> = [
  { id: "navbar", shortLabel: "Thanh điều hướng", title: "Thanh điều hướng", icon: LayoutTemplate },
  { id: "hero", shortLabel: "Hero đầu trang", title: "Hero đầu trang", icon: ImageIcon },
  { id: "meta", shortLabel: "Thời gian & Địa điểm", title: "Thời gian & Địa điểm", icon: CalendarDays },
  { id: "sections", shortLabel: "Mục & Tài trợ", title: "Các mục hiển thị, Tài trợ & Chân trang", icon: Layers },
  { id: "register_card", shortLabel: "Card /dang-ky", title: "Tuỳ chỉnh Card đầu trang /dang-ky", icon: ClipboardList },
  { id: "theme_domain", shortLabel: "Màu, Zalo & Domain", title: "Màu sắc, Chia sẻ Zalo & Tên miền", icon: Palette },
];

const VALID_EDITOR_GROUP_IDS = new Set<EditorGroupId>(EDITOR_GROUPS.map((g) => g.id));

const ELEMENT_TARGET_MAP: Record<
  HsccEditableElementId,
  { group: EditorGroupId; fieldKey: string }
> = {
  "navbar-org": { group: "navbar", fieldKey: "navbar-org" },
  "navbar-logos": { group: "navbar", fieldKey: "navbar-logos" },
  "navbar-links": { group: "navbar", fieldKey: "navbar-links" },
  "navbar-cta": { group: "navbar", fieldKey: "navbar-cta" },
  "hero-image": { group: "hero", fieldKey: "hero-image" },
  "hero-eyebrow": { group: "hero", fieldKey: "hero-eyebrow" },
  "hero-title": { group: "hero", fieldKey: "hero-title" },
  "hero-description": { group: "hero", fieldKey: "hero-description" },
  "hero-countdown": { group: "hero", fieldKey: "hero-countdown" },
  "hero-meta": { group: "meta", fieldKey: "hero-meta" },
  "program-header": { group: "sections", fieldKey: "sections-toggles" },
  "speakers-section": { group: "sections", fieldKey: "sections-toggles" },
  "registration-section": { group: "sections", fieldKey: "registration-section" },
  "register-header-card": { group: "register_card", fieldKey: "register-header-card" },
  "sponsors-section": { group: "sections", fieldKey: "sponsors-section" },
  "footer-section": { group: "sections", fieldKey: "footer-section" },
};

const HERO_ARTWORK_PRESETS = [
  {
    label: "Thư mời HSCC",
    url: HSCC_DEFAULT_ASSETS.heroImage,
  },
  {
    label: "Hội nghị Y khoa",
    url: HSCC_DEFAULT_ASSETS.shareImage,
  },
  {
    label: "Chăm sóc Lâm sàng",
    url: HSCC_DEFAULT_ASSETS.introImage,
  },
] as const;

const SECTION_TOGGLE_ITEMS: Array<{
  key: keyof HsccSiteConfig["sections"];
  label: string;
  desc: string;
}> = [
  {
    key: "showSearch",
    label: "Tìm kiếm diễn giả",
    desc: "Ô tìm kiếm nhanh báo cáo viên và phiên chủ tọa theo tên hoặc đơn vị",
  },
  {
    key: "showOverview",
    label: "Chương trình tổng thể",
    desc: "Bảng lịch tổng quan đa hội trường tự động gom theo từng khung giờ",
  },
  {
    key: "showSchedule",
    label: "Lịch trình chi tiết",
    desc: "Các tab phiên báo cáo theo ngày, chủ tọa đoàn và báo cáo viên",
  },
  {
    key: "showSpeakers",
    label: "Lưới diễn giả",
    desc: "Hiển thị thẻ ảnh và thông tin các diễn giả được bật hiển thị",
  },
  {
    key: "showRegistration",
    label: "Khu vực đăng ký",
    desc: "Thẻ kêu gọi đăng ký hoặc form đăng ký + PayOS trực tiếp trên trang",
  },
  {
    key: "showSponsors",
    label: "Nhà tài trợ",
    desc: "Banner nhà tài trợ và danh sách logo các đơn vị đồng hành",
  },
];

function isoToVietnamLocalInput(iso: string): string {
  if (!iso) return "";
  const trimmed = iso.trim();
  const direct = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(trimmed);
  if (direct && (trimmed.includes("+07:00") || !trimmed.endsWith("Z"))) {
    return `${direct[1]}T${direct[2]}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";
  const vn = new Date(parsed.getTime() + 7 * 60 * 60 * 1000);
  return vn.toISOString().slice(0, 16);
}

function vietnamLocalInputToIso(localVal: string, fallbackStartDate: string): string {
  const trimmed = localVal.trim();
  if (!trimmed) {
    return fallbackStartDate ? `${fallbackStartDate}T08:00:00+07:00` : "";
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00+07:00`;
  }
  return trimmed;
}

function newSponsorId(): string {
  return `sp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function AssetUploadField({
  label,
  hint,
  value,
  slot,
  eventId,
  disabled,
  aspect = "wide",
  placeholder = "https://... hoặc bấm Tải ảnh",
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  slot: string;
  eventId: string;
  disabled: boolean;
  aspect?: "logo" | "wide" | "og";
  placeholder?: string;
  onChange: (nextUrl: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || disabled) return;
    setUploading(true);
    try {
      const url = await uploadPortalAsset(eventId, file, slot);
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
        <span className="text-xs font-bold text-slate-800">{label}</span>
        {hint ? <span className="text-[11px] text-slate-500">{hint}</span> : null}
      </div>
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:bg-slate-50 disabled:text-slate-500"
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => void handleFile(e)}
        />
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => fileRef.current?.click()}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          <span>Tải ảnh</span>
        </button>
        {value && !disabled ? (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={`Xóa ${label}`}
            title={`Xóa ${label}`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
      {value ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value}
            alt={label}
            className={
              aspect === "logo"
                ? "h-10 w-10 shrink-0 rounded border border-slate-200 bg-white object-contain p-0.5"
                : aspect === "og"
                  ? "aspect-[1200/630] w-24 shrink-0 rounded border border-slate-200 bg-white object-cover"
                  : "h-12 w-24 shrink-0 rounded border border-slate-200 bg-white object-cover"
            }
          />
          <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-500">
            {value}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function ColorPickerRow({
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  disabled: boolean;
  onChange: (hex: string) => void;
}) {
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#0b6b35";
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div className="min-w-0">
        <div className="text-xs font-bold text-slate-900">{label}</div>
        <div className="text-[11px] text-slate-500">{hint}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <input
          type="color"
          aria-label={label}
          disabled={disabled}
          value={safeHex}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <input
          type="text"
          aria-label={`Mã màu ${label}`}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={7}
          className="h-8 w-20 rounded-md border border-slate-200 bg-slate-50 px-2 font-mono text-xs text-slate-800 focus:border-sky-500 focus:bg-white focus:outline-none disabled:opacity-50"
        />
      </div>
    </div>
  );
}

export function PortalDesignEditor({ initialGroup }: { initialGroup?: string } = {}) {
  const {
    eventId,
    data,
    loading,
    error,
    canWrite,
    canManageFormsPayos,
    refresh,
    setData,
  } = useEventPortal();
  const confirm = useConfirm();

  const resolvedInitialGroup: EditorGroupId =
    initialGroup && VALID_EDITOR_GROUP_IDS.has(initialGroup as EditorGroupId)
      ? (initialGroup as EditorGroupId)
      : "hero";

  const [draftOverride, setDraftOverride] = useState<HsccSiteConfig | null>(null);
  const [slugOverride, setSlugOverride] = useState<string | null>(null);
  const [domainOverride, setDomainOverride] = useState<string | null>(null);

  const [activeGroup, setActiveGroup] = useState<EditorGroupId>(resolvedInitialGroup);
  const [previewPage, setPreviewPage] = useState<PreviewPageMode>(
    resolvedInitialGroup === "register_card" ? "register" : "home",
  );
  const [activeElement, setActiveElement] = useState<HsccEditableElementId | null>(null);
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");

  const [savingAction, setSavingAction] = useState<HsccPortalPatchAction | null>(null);
  const [staleConflict, setStaleConflict] = useState<string | null>(null);

  const [verifyingDns, setVerifyingDns] = useState(false);
  const [verifyResult, setVerifyResult] = useState<DomainVerifyResult | null>(null);

  const [sponsorUploadingId, setSponsorUploadingId] = useState<string | null>(null);
  const [primarySurveyBundle, setPrimarySurveyBundle] = useState<{
    surveyId: string;
    survey: Survey | null;
    questions: SurveyQuestion[];
  } | null>(null);

  const fieldRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const registerFieldRef = useCallback(
    (key: string) => (node: HTMLDivElement | null) => {
      fieldRefs.current[key] = node;
    },
    [],
  );

  const primarySurveyId = data?.event.primary_survey_id ?? null;

  useEffect(() => {
    let active = true;
    if (!primarySurveyId) return () => {
      active = false;
    };
    void getRegistrationForm(primarySurveyId).then((loaded) => {
      if (!active) return;
      if (!loaded) {
        setPrimarySurveyBundle({ surveyId: primarySurveyId, survey: null, questions: [] });
        return;
      }
      const { questions, ...surveyOnly } = loaded;
      setPrimarySurveyBundle({
        surveyId: primarySurveyId,
        survey: surveyOnly,
        questions,
      });
    });
    return () => {
      active = false;
    };
  }, [primarySurveyId]);

  const primarySurvey =
    primarySurveyId && primarySurveyBundle?.surveyId === primarySurveyId
      ? primarySurveyBundle.survey
      : null;
  const primarySurveyQuestions =
    primarySurveyId && primarySurveyBundle?.surveyId === primarySurveyId
      ? primarySurveyBundle.questions
      : [];

  const draft = draftOverride ?? data?.draftConfig ?? null;
  const slugInput = slugOverride ?? data?.event.slug ?? "";
  const domainInput = domainOverride ?? data?.event.custom_domain ?? "";

  const slugValidation = useMemo(() => validateSlug(slugInput), [slugInput]);
  const slugChanged = useMemo(
    () =>
      slugOverride !== null &&
      slugInput.trim().toLowerCase() !== (data?.event.slug ?? "").toLowerCase(),
    [slugOverride, slugInput, data?.event.slug],
  );

  const domainValidation = useMemo(() => normalizeCustomDomain(domainInput), [domainInput]);
  const normalizedDomainValue = domainValidation.ok ? domainValidation.domain : null;
  const domainChanged = useMemo(
    () =>
      domainOverride !== null &&
      (normalizedDomainValue ?? "") !== (data?.event.custom_domain ?? ""),
    [domainOverride, normalizedDomainValue, data?.event.custom_domain],
  );

  const serverDraftConfig = data?.draftConfig ?? null;
  const hasConfigChanges = useMemo(() => {
    if (!draftOverride || !serverDraftConfig) return false;
    return JSON.stringify(draftOverride) !== JSON.stringify(serverDraftConfig);
  }, [draftOverride, serverDraftConfig]);

  const hasLocalChanges = hasConfigChanges || slugChanged || domainChanged;

  const updateDraft = useCallback(
    (updater: (current: HsccSiteConfig) => HsccSiteConfig) => {
      if (!canWrite) return;
      setDraftOverride((prev) => {
        const base = prev ?? data?.draftConfig;
        if (!base) return prev;
        return updater(base);
      });
    },
    [canWrite, data?.draftConfig],
  );

  const handleUpdateRegisterCard = useCallback(
    (updater: (current: HsccRegisterCardConfig) => HsccRegisterCardConfig) => {
      updateDraft((cur) => ({
        ...cur,
        registration: {
          ...cur.registration,
          headerCard: updater(cur.registration.headerCard ?? buildDefaultHsccRegisterCardConfig()),
        },
      }));
    },
    [updateDraft],
  );

  const handleSelectGroup = useCallback((groupId: EditorGroupId) => {
    setActiveGroup(groupId);
    if (groupId === "register_card") {
      setPreviewPage("register");
    } else if (groupId === "hero" || groupId === "meta" || groupId === "sections") {
      setPreviewPage("home");
    }
  }, []);

  const handleSelectElement = useCallback((elementId: HsccEditableElementId) => {
    setActiveElement(elementId);
    const target = ELEMENT_TARGET_MAP[elementId];
    if (!target) return;
    setActiveGroup(target.group);
    if (target.group === "register_card") {
      setPreviewPage("register");
    }

    window.setTimeout(() => {
      const container = fieldRefs.current[target.fieldKey];
      if (!container) return;
      container.scrollIntoView({ behavior: "smooth", block: "center" });
      const focusable = container.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not(:disabled), textarea:not(:disabled), select:not(:disabled), button:not(:disabled)',
      );
      if (focusable) {
        focusable.focus({ preventScroll: true });
      }
    }, 60);
  }, []);

  const persistPortal = async (
    action: HsccPortalPatchAction,
    opts?: { forceOverwrite?: boolean },
  ) => {
    if (!canWrite || !data || !draft || savingAction) return;

    if (action !== "revert_to_published") {
      if (slugChanged && !slugValidation.ok) {
        setActiveGroup("theme_domain");
        toast.error(slugValidation.error);
        return;
      }
      if (domainChanged && !domainValidation.ok) {
        setActiveGroup("theme_domain");
        toast.error(domainValidation.error);
        return;
      }
    }

    if (action === "revert_to_published") {
      const ok = await confirm({
        title: "Khôi phục về bản đang xuất bản?",
        description:
          "Mọi thay đổi nháp chưa xuất bản sẽ bị thay thế bởi phiên bản đang hiển thị cho khách truy cập.",
        confirmText: "Khôi phục ngay",
        cancelText: "Giữ bản nháp",
        destructive: true,
      });
      if (!ok) return;
    }

    setSavingAction(action);
    setStaleConflict(null);

    try {
      const payload: HsccPortalPatchPayload =
        action === "revert_to_published"
          ? {
              action: "revert_to_published",
              ...(opts?.forceOverwrite ? {} : { expected_updated_at: data.event.landing_updated_at }),
            }
          : {
              action,
              config: draft,
              event_date: draft.hero.startDate || null,
              event_end_date: draft.hero.endDate || null,
              venue_name: draft.hero.venueName || null,
              ...(slugChanged && slugValidation.ok ? { slug: slugValidation.slug } : {}),
              ...(domainChanged && domainValidation.ok
                ? { custom_domain: domainValidation.domain }
                : {}),
              ...(opts?.forceOverwrite ? {} : { expected_updated_at: data.event.landing_updated_at }),
            };

      const updated = await portalFetchJson<HsccPortalAdminPayload>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        },
      );

      setData(updated);
      setDraftOverride(null);
      setSlugOverride(null);
      setDomainOverride(null);
      setStaleConflict(null);

      if (action === "publish") {
        toast.success("Đã xuất bản trang hội nghị thành công!");
      } else if (action === "revert_to_published") {
        toast.success("Đã khôi phục về phiên bản đang chạy.");
      } else {
        toast.success("Đã lưu bản nháp.");
      }
    } catch (err) {
      if (
        err instanceof PortalApiError &&
        err.status === 409 &&
        (err.code === "STALE_REVISION" ||
          err.message.toLowerCase().includes("phiên khác") ||
          err.message.toLowerCase().includes("tải lại"))
      ) {
        setStaleConflict(
          err.message ||
            "Trang sự kiện vừa được cập nhật ở phiên khác. Vui lòng tải lại để đồng bộ trước khi lưu.",
        );
        toast.error("Phát hiện phiên bản mới hơn trên máy chủ.");
      } else {
        toast.error(err instanceof Error ? err.message : "Không thể lưu thay đổi.");
      }
    } finally {
      setSavingAction(null);
    }
  };

  const handleRefreshFromServer = async () => {
    setStaleConflict(null);
    await refresh();
    setDraftOverride(null);
    setSlugOverride(null);
    setDomainOverride(null);
    toast.success("Đã đồng bộ dữ liệu mới nhất từ máy chủ.");
  };

  const handleVerifyDomain = async () => {
    if (!domainValidation.ok || !domainValidation.domain) {
      toast.error(
        domainValidation.ok
          ? "Hãy nhập tên miền tùy chỉnh trước khi kiểm tra DNS."
          : domainValidation.error,
      );
      return;
    }

    setVerifyingDns(true);
    try {
      if (canWrite && domainChanged && data && draft) {
        const updated = await portalFetchJson<HsccPortalAdminPayload>(
          `/api/admin/events/${encodeURIComponent(eventId)}/portal`,
          {
            method: "PATCH",
            body: JSON.stringify({
              action: "save_draft",
              config: draft,
              custom_domain: domainValidation.domain,
              expected_updated_at: data.event.landing_updated_at,
            } satisfies HsccPortalPatchPayload),
          },
        );
        setData(updated);
        setDomainOverride(null);
      }

      const result = await portalFetchJson<DomainVerifyResult>(
        `/api/admin/events/${encodeURIComponent(eventId)}/landing/verify-domain`,
        {
          method: "POST",
          body: JSON.stringify({ domain: domainValidation.domain }),
        },
      );
      setVerifyResult(result);
      if (result.dnsValid) {
        toast.success(result.message || "DNS đã trỏ hợp lệ.");
      } else {
        toast.info(result.message || "Chưa phát hiện bản ghi DNS trỏ về Vercel.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Kiểm tra DNS thất bại.";
      setVerifyResult({ ok: false, dnsValid: false, error: msg });
      toast.error(msg);
    } finally {
      setVerifyingDns(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Đã sao chép ${label}.`);
    } catch {
      toast.error("Không thể sao chép vào bộ nhớ tạm.");
    }
  };

  const handleSelectThemePreset = (presetId: HsccThemePresetId) => {
    const preset = HSCC_THEME_PRESETS[presetId];
    if (!preset) return;
    updateDraft((cur) => ({
      ...cur,
      themePreset: preset.id,
      colors: { ...preset.colors },
    }));
  };

  const handleAddSponsor = () => {
    if (!draft || draft.sponsors.items.length >= MAX_HSCC_SPONSORS) return;
    const item: HsccSponsorItem = {
      id: newSponsorId(),
      name: "",
      tier: "Đơn vị tài trợ",
      logoUrl: "",
      websiteUrl: "",
    };
    updateDraft((cur) => ({
      ...cur,
      sponsors: {
        ...cur.sponsors,
        items: [...cur.sponsors.items, item],
      },
    }));
  };

  const handleUpdateSponsor = (id: string, patch: Partial<HsccSponsorItem>) => {
    updateDraft((cur) => ({
      ...cur,
      sponsors: {
        ...cur.sponsors,
        items: cur.sponsors.items.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
      },
    }));
  };

  const handleMoveSponsor = (index: number, delta: -1 | 1) => {
    updateDraft((cur) => {
      const target = index + delta;
      if (target < 0 || target >= cur.sponsors.items.length) return cur;
      const next = [...cur.sponsors.items];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return {
        ...cur,
        sponsors: {
          ...cur.sponsors,
          items: next,
        },
      };
    });
  };

  const handleRemoveSponsor = (id: string) => {
    updateDraft((cur) => ({
      ...cur,
      sponsors: {
        ...cur.sponsors,
        items: cur.sponsors.items.filter((item) => item.id !== id),
      },
    }));
  };

  const handleUploadSponsorLogo = async (id: string, file: File) => {
    if (!canWrite) return;
    setSponsorUploadingId(id);
    try {
      const url = await uploadPortalAsset(eventId, file, "logo");
      handleUpdateSponsor(id, { logoUrl: url });
      toast.success("Đã tải lên logo nhà tài trợ.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tải logo thất bại.");
    } finally {
      setSponsorUploadingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="grid min-w-0 gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
        <div className="h-[540px] animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-[540px] animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !data || !draft) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        <p className="font-bold">{error || "Không tải được trình chỉnh sửa giao diện."}</p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="mt-3 inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Thử tải lại
        </button>
      </div>
    );
  }

  const isPublished = data.event.landing_status === "published" && data.event.landing_enabled;
  const hasUnpublished = data.hasUnpublishedChanges || hasLocalChanges;
  const effectiveSlug = (slugValidation.ok ? slugValidation.slug : data.event.slug) || "";
  const basePreviewHref =
    data.previewUrl ||
    (data.event.slug && data.previewToken
      ? `/e/${data.event.slug}?preview=${encodeURIComponent(data.previewToken)}`
      : "");
  const previewHref =
    previewPage === "register" && data.event.slug && data.previewToken
      ? `/e/${data.event.slug}/dang-ky?preview=${encodeURIComponent(data.previewToken)}`
      : basePreviewHref;
  const baseLiveHref = data.event.custom_domain
    ? `https://${data.event.custom_domain}`
    : data.event.slug
      ? `/e/${data.event.slug}`
      : "";
  const liveHref =
    previewPage === "register" && baseLiveHref
      ? `${baseLiveHref.replace(/\/+$/, "")}/dang-ky`
      : baseLiveHref;
  const publicShareHost =
    data.event.custom_domain ||
    (() => {
      try {
        return new URL(buildPublicUrl(`/e/${data.event.slug || "su-kien"}`)).host;
      } catch {
        return "i-solution.vn";
      }
    })();

  const isApexDomain = Boolean(
    normalizedDomainValue && normalizedDomainValue.split(".").length === 2,
  );
  const dnsHostLabel = normalizedDomainValue
    ? isApexDomain
      ? "@"
      : normalizedDomainValue.split(".")[0]
    : "hoithao";

  const activeFieldKey = activeElement ? ELEMENT_TARGET_MAP[activeElement]?.fieldKey : null;
  const cardHighlight = (key: string) =>
    activeFieldKey === key
      ? "rounded-xl border-2 border-sky-500 bg-sky-50/40 p-4 shadow-sm ring-2 ring-sky-500/20 transition-all"
      : "rounded-xl border border-slate-200 bg-white p-4 transition-all";

  return (
    <div className="min-w-0 space-y-4">
      {/* Sticky Action Bar */}
      <div className="sticky top-16 z-20 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {isPublished && !hasUnpublished ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800 ring-1 ring-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Đang xuất bản
              </span>
            ) : isPublished && hasUnpublished ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-800 ring-1 ring-amber-200">
                <AlertTriangle className="h-3.5 w-3.5" />
                Có thay đổi chưa xuất bản
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-extrabold text-slate-700 ring-1 ring-slate-200">
                Bản nháp
              </span>
            )}

            {hasLocalChanges ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                <span className="h-2 w-2 rounded-full bg-sky-500" />
                Chưa lưu
              </span>
            ) : null}

            {!canWrite ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                <Lock className="h-3 w-3" />
                Chỉ xem
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {previewHref ? (
              <a
                href={previewHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Xem thử bản nháp
              </a>
            ) : null}

            {liveHref ? (
              <a
                href={liveHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-teal-800 transition hover:border-teal-300 hover:bg-teal-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Xem trang thật
              </a>
            ) : null}

            {canWrite && data.publishedConfig && hasUnpublished ? (
              <button
                type="button"
                disabled={savingAction !== null}
                onClick={() => void persistPortal("revert_to_published")}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingAction === "revert_to_published" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                Khôi phục bản đang chạy
              </button>
            ) : null}

            {canWrite ? (
              <>
                <button
                  type="button"
                  disabled={savingAction !== null}
                  onClick={() => void persistPortal("save_draft")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-extrabold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savingAction === "save_draft" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Lưu nháp
                </button>

                <button
                  type="button"
                  disabled={savingAction !== null}
                  onClick={() => void persistPortal("publish")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-black text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savingAction === "publish" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Xuất bản
                </button>
              </>
            ) : null}
          </div>
        </div>

        {/* 409 Stale Revision Conflict Prompt */}
        {staleConflict ? (
          <div
            role="alert"
            className="mt-3 flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-extrabold">Phát hiện xung đột phiên bản (409)</p>
                <p className="mt-0.5 leading-5 text-amber-900">{staleConflict}</p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRefreshFromServer()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-700 px-3 text-xs font-bold text-white hover:bg-amber-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Tải lại bản mới nhất
              </button>
              <button
                type="button"
                onClick={() => void persistPortal("save_draft", { forceOverwrite: true })}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400 bg-white px-3 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                Ghi đè bản nháp
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Main 2-Pane Split */}
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[420px_minmax(0,1fr)]">
        {/* Left Column: 5 Flat Element Groups */}
        <div className="min-w-0 space-y-4">
          {/* Group Navigation Pills */}
          <div
            role="tablist"
            aria-label="Nhóm phần tử giao diện"
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-sm sm:grid-cols-3 xl:grid-cols-2"
          >
            {EDITOR_GROUPS.map((group) => {
              const Icon = group.icon;
              const isSelected = activeGroup === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleSelectGroup(group.id)}
                  className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-bold transition ${
                    isSelected
                      ? "bg-slate-900 text-white shadow-sm"
                      : "bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-950"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{group.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Active Group Editor Content */}
          <div className="space-y-3">
            {/* GROUP 1: NAVBAR */}
            {activeGroup === "navbar" ? (
              <>
                <div ref={registerFieldRef("navbar-org")} className={cardHighlight("navbar-org")}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Tên đơn vị tổ chức (2 dòng)</h3>
                    {activeFieldKey === "navbar-org" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <div className="space-y-3">
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Dòng 1 (Tên chính)</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.navbar.orgNameLine1}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            navbar: { ...cur.navbar, orgNameLine1: e.target.value },
                          }))
                        }
                        placeholder="VD: Liên Chi Hội Hồi Sức Cấp Cứu TP.HCM"
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Dòng 2 (Phụ đề đơn vị)</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.navbar.orgNameLine2}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            navbar: { ...cur.navbar, orgNameLine2: e.target.value },
                          }))
                        }
                        placeholder="VD: Hội nghị Khoa học & CME 2026"
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:bg-slate-50"
                      />
                    </label>
                  </div>
                </div>

                <div ref={registerFieldRef("navbar-logos")} className={cardHighlight("navbar-logos")}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Logo thanh điều hướng</h3>
                    {activeFieldKey === "navbar-logos" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <div className="space-y-4">
                    <AssetUploadField
                      label="Logo bên trái (Đơn vị tổ chức)"
                      hint="PNG nền trong suốt"
                      value={draft.navbar.leftLogoUrl}
                      slot="logo"
                      aspect="logo"
                      eventId={eventId}
                      disabled={!canWrite}
                      onChange={(url) =>
                        updateDraft((cur) => ({
                          ...cur,
                          navbar: { ...cur.navbar, leftLogoUrl: url },
                        }))
                      }
                    />
                    <AssetUploadField
                      label="Logo bên phải (Đơn vị đồng tổ chức)"
                      hint="Tùy chọn"
                      value={draft.navbar.rightLogoUrl}
                      slot="logo"
                      aspect="logo"
                      eventId={eventId}
                      disabled={!canWrite}
                      onChange={(url) =>
                        updateDraft((cur) => ({
                          ...cur,
                          navbar: { ...cur.navbar, rightLogoUrl: url },
                        }))
                      }
                    />
                  </div>
                </div>

                <div ref={registerFieldRef("navbar-links")} className={cardHighlight("navbar-links")}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Liên kết Chương trình & Kỷ yếu</h3>
                    {activeFieldKey === "navbar-links" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">Nhãn nút Chương trình</span>
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={draft.navbar.programLabel}
                          onChange={(e) =>
                            updateDraft((cur) => ({
                              ...cur,
                              navbar: { ...cur.navbar, programLabel: e.target.value },
                            }))
                          }
                          placeholder="Chương trình"
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">Nhãn nút Kỷ yếu</span>
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={draft.navbar.proceedingsLabel}
                          onChange={(e) =>
                            updateDraft((cur) => ({
                              ...cur,
                              navbar: { ...cur.navbar, proceedingsLabel: e.target.value },
                            }))
                          }
                          placeholder="Kỷ yếu"
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                        />
                      </label>
                    </div>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Đường dẫn Kỷ yếu (URL)</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.navbar.proceedingsUrl}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            navbar: { ...cur.navbar, proceedingsUrl: e.target.value },
                          }))
                        }
                        placeholder="Để trống nếu chưa có kỷ yếu (VD: https://drive.google.com/...)"
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>
                  </div>
                </div>

                <div ref={registerFieldRef("navbar-cta")} className={cardHighlight("navbar-cta")}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Nút Đăng ký trên thanh điều hướng</h3>
                    {activeFieldKey === "navbar-cta" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-700">Chữ hiển thị trên nút</span>
                    <input
                      type="text"
                      disabled={!canWrite}
                      value={draft.navbar.registerLabel}
                      onChange={(e) =>
                        updateDraft((cur) => ({
                          ...cur,
                          navbar: { ...cur.navbar, registerLabel: e.target.value },
                        }))
                      }
                      placeholder="Đăng ký"
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                    />
                  </label>
                  <p className="mt-2 text-[11px] leading-5 text-slate-500">
                    Đích đến của nút Đăng ký được cấu hình ở tab{" "}
                    <button
                      type="button"
                      onClick={() => setActiveGroup("sections")}
                      className="font-bold text-sky-700 hover:underline"
                    >
                      Mục & Tài trợ
                    </button>{" "}
                    hoặc trang Quản lý Đăng ký.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-slate-950">Nút Post-test</h3>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Khi bấm sẽ hiển thị đường link làm bài Post-test (hoặc thông báo đang cập nhật).
                      </p>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
                      <input
                        type="checkbox"
                        disabled={!canWrite}
                        checked={Boolean(draft.postTest?.enabled)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateDraft((cur) => ({
                            ...cur,
                            postTest: {
                              enabled: checked,
                              label: cur.postTest?.label || "Post-test",
                              url: cur.postTest?.url || "",
                              note: cur.postTest?.note || "",
                              unavailableMessage:
                                cur.postTest?.unavailableMessage
                                || "Đường link làm bài Post-test đang được Ban Tổ chức cập nhật và sẽ hiển thị tại đây khi mở bài kiểm tra.",
                            },
                          }));
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      <span>Bật</span>
                    </label>
                  </div>

                  {draft.postTest?.enabled ? (
                    <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">Nhãn nút</span>
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={draft.postTest.label}
                          onChange={(e) =>
                            updateDraft((cur) => ({
                              ...cur,
                              postTest: {
                                enabled: true,
                                label: e.target.value,
                                url: cur.postTest?.url || "",
                                note: cur.postTest?.note || "",
                                unavailableMessage:
                                  cur.postTest?.unavailableMessage
                                  || "Đường link làm bài Post-test đang được Ban Tổ chức cập nhật và sẽ hiển thị tại đây khi mở bài kiểm tra.",
                              },
                            }))
                          }
                          placeholder="Post-test"
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">
                          Đường link Post-test (URL)
                        </span>
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={draft.postTest.url}
                          onChange={(e) =>
                            updateDraft((cur) => ({
                              ...cur,
                              postTest: {
                                enabled: true,
                                label: cur.postTest?.label || "Post-test",
                                url: e.target.value,
                                note: cur.postTest?.note || "",
                                unavailableMessage:
                                  cur.postTest?.unavailableMessage
                                  || "Đường link làm bài Post-test đang được Ban Tổ chức cập nhật và sẽ hiển thị tại đây khi mở bài kiểm tra.",
                              },
                            }))
                          }
                          placeholder="Để trống nếu chưa có link (VD: https://forms.gle/...)"
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">
                          Ghi chú khi đã có link (tùy chọn)
                        </span>
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={draft.postTest.note ?? ""}
                          onChange={(e) =>
                            updateDraft((cur) => ({
                              ...cur,
                              postTest: {
                                enabled: true,
                                label: cur.postTest?.label || "Post-test",
                                url: cur.postTest?.url || "",
                                note: e.target.value,
                                unavailableMessage:
                                  cur.postTest?.unavailableMessage
                                  || "Đường link làm bài Post-test đang được Ban Tổ chức cập nhật và sẽ hiển thị tại đây khi mở bài kiểm tra.",
                              },
                            }))
                          }
                          placeholder="VD: Hoàn thành Post-test để đủ điều kiện cấp CME"
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}

            {/* GROUP 2: HERO */}
            {activeGroup === "hero" ? (
              <>
                <div ref={registerFieldRef("hero-image")} className={cardHighlight("hero-image")}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Ảnh nền Hero đầu trang</h3>
                    {activeFieldKey === "hero-image" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <div className="mb-3">
                    <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Kiểu hiển thị Hero
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: "overlay", label: "Ảnh nền + Chữ phủ", desc: "Phù hợp ảnh phong cảnh không chữ" },
                          { id: "kv_banner", label: "Hiển thị trọn ảnh KV", desc: "Không cắt xén, không đè chữ lên KV" },
                        ] as const
                      ).map((mode) => {
                        const selected = (draft.hero.displayMode ?? "overlay") === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            disabled={!canWrite}
                            onClick={() =>
                              updateDraft((cur) => ({
                                ...cur,
                                hero: { ...cur.hero, displayMode: mode.id },
                              }))
                            }
                            className={`rounded-lg border px-2.5 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                              selected
                                ? "border-sky-600 bg-sky-50 text-sky-950 ring-1 ring-sky-500/30"
                                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                            }`}
                          >
                            <span className="block text-xs font-extrabold">{mode.label}</span>
                            <span className="mt-0.5 block text-[10px] text-slate-500">{mode.desc}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <AssetUploadField
                    label="Tải ảnh nền riêng hoặc nhập URL"
                    hint="Khuyến nghị 1920×1080"
                    value={draft.hero.imageUrl}
                    slot="hero"
                    eventId={eventId}
                    disabled={!canWrite}
                    onChange={(url) =>
                      updateDraft((cur) => ({
                        ...cur,
                        hero: { ...cur.hero, imageUrl: url },
                      }))
                    }
                  />
                  <div className="mt-3">
                    <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Chọn nhanh ảnh mẫu HSCC (1 bấm)
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {HERO_ARTWORK_PRESETS.map((artwork) => {
                        const isSelected = draft.hero.imageUrl === artwork.url;
                        return (
                          <button
                            key={artwork.url}
                            type="button"
                            disabled={!canWrite}
                            onClick={() =>
                              updateDraft((cur) => ({
                                ...cur,
                                hero: { ...cur.hero, imageUrl: artwork.url },
                              }))
                            }
                            className={`group overflow-hidden rounded-lg border text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                              isSelected
                                ? "border-sky-600 ring-2 ring-sky-500/30"
                                : "border-slate-200 hover:border-slate-300"
                            }`}
                          >
                            <div className="relative aspect-[16/10] bg-slate-100">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={artwork.url}
                                alt={artwork.label}
                                className="h-full w-full object-cover"
                              />
                              {isSelected ? (
                                <span className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-white shadow">
                                  <Check className="h-3 w-3" />
                                </span>
                              ) : null}
                            </div>
                            <div className="truncate bg-white px-2 py-1 text-[10px] font-bold text-slate-700">
                              {artwork.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div ref={registerFieldRef("hero-eyebrow")} className={cardHighlight("hero-eyebrow")}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Dòng tiêu đề phụ (Eyebrow)</h3>
                    {activeFieldKey === "hero-eyebrow" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={draft.hero.eyebrow}
                    onChange={(e) =>
                      updateDraft((cur) => ({
                        ...cur,
                        hero: { ...cur.hero, eyebrow: e.target.value },
                      }))
                    }
                    placeholder="VD: HỘI NGHỊ KHOA HỌC THƯỜNG NIÊN LẦN THỨ XII"
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:bg-slate-50"
                  />
                </div>

                <div ref={registerFieldRef("hero-title")} className={cardHighlight("hero-title")}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Tiêu đề chính Hội nghị</h3>
                    {activeFieldKey === "hero-title" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <div className="space-y-3">
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Dòng 1 (Nổi bật lớn)</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.hero.titleLine1}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            hero: { ...cur.hero, titleLine1: e.target.value },
                          }))
                        }
                        placeholder="VD: HỘI NGHỊ KHOA HỌC THƯỜNG NIÊN 2026"
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Dòng 2 (Chủ đề / phụ đề)</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.hero.titleLine2}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            hero: { ...cur.hero, titleLine2: e.target.value },
                          }))
                        }
                        placeholder="VD: CẬP NHẬT THỰC HÀNH LÂM SÀNG & CME"
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:bg-slate-50"
                      />
                    </label>
                  </div>
                </div>

                <div ref={registerFieldRef("hero-description")} className={cardHighlight("hero-description")}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Mô tả ngắn Hero</h3>
                    {activeFieldKey === "hero-description" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <textarea
                    rows={3}
                    disabled={!canWrite}
                    value={draft.hero.description}
                    onChange={(e) =>
                      updateDraft((cur) => ({
                        ...cur,
                        hero: { ...cur.hero, description: e.target.value },
                      }))
                    }
                    placeholder="Giới thiệu ngắn gọn mục tiêu hội nghị, quyền lợi đại biểu và chứng chỉ CME..."
                    className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-6 text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:bg-slate-50"
                  />
                </div>

                <div ref={registerFieldRef("hero-countdown")} className={cardHighlight("hero-countdown")}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-black text-slate-950">Đồng hồ đếm ngược</h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Hiển thị số ngày, giờ, phút, giây tới giờ khai mạc.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.hero.showCountdown}
                      aria-label="Bật hoặc tắt đồng hồ đếm ngược"
                      disabled={!canWrite}
                      onClick={() =>
                        updateDraft((cur) => ({
                          ...cur,
                          hero: { ...cur.hero, showCountdown: !cur.hero.showCountdown },
                        }))
                      }
                      className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                        draft.hero.showCountdown ? "bg-teal-600" : "bg-slate-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                          draft.hero.showCountdown ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  {draft.hero.showCountdown ? (
                    <label className="mt-3 block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">
                        Ngày & giờ khai mạc (Giờ Việt Nam GMT+7)
                      </span>
                      <input
                        type="datetime-local"
                        disabled={!canWrite}
                        value={isoToVietnamLocalInput(draft.hero.countdownTargetIso)}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            hero: {
                              ...cur.hero,
                              countdownTargetIso: vietnamLocalInputToIso(
                                e.target.value,
                                cur.hero.startDate,
                              ),
                            },
                          }))
                        }
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>
                  ) : null}
                </div>
              </>
            ) : null}

            {/* GROUP 3: DATE & VENUE META */}
            {activeGroup === "meta" ? (
              <div ref={registerFieldRef("hero-meta")} className={cardHighlight("hero-meta")}>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-black text-slate-950">Thời gian & Địa điểm hội nghị</h3>
                  {activeFieldKey === "hero-meta" ? (
                    <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      Đang chọn
                    </span>
                  ) : null}
                </div>
                <div className="space-y-3.5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Ngày bắt đầu</span>
                      <input
                        type="date"
                        disabled={!canWrite}
                        value={draft.hero.startDate}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          updateDraft((cur) => {
                            const prevAuto = formatVietnamDateRange(cur.hero.startDate, cur.hero.endDate);
                            const nextEnd =
                              cur.hero.endDate && cur.hero.endDate >= nextStart
                                ? cur.hero.endDate
                                : nextStart;
                            const shouldSyncLabel =
                              !cur.hero.dateLabel.trim() || cur.hero.dateLabel.trim() === prevAuto;
                            return {
                              ...cur,
                              hero: {
                                ...cur.hero,
                                startDate: nextStart,
                                endDate: nextEnd,
                                dateLabel: shouldSyncLabel
                                  ? formatVietnamDateRange(nextStart, nextEnd)
                                  : cur.hero.dateLabel,
                                countdownTargetIso: nextStart
                                  ? `${nextStart}T08:00:00+07:00`
                                  : cur.hero.countdownTargetIso,
                              },
                            };
                          });
                        }}
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Ngày kết thúc</span>
                      <input
                        type="date"
                        disabled={!canWrite}
                        min={draft.hero.startDate || undefined}
                        value={draft.hero.endDate}
                        onChange={(e) => {
                          const nextEnd = e.target.value;
                          updateDraft((cur) => {
                            const prevAuto = formatVietnamDateRange(cur.hero.startDate, cur.hero.endDate);
                            const shouldSyncLabel =
                              !cur.hero.dateLabel.trim() || cur.hero.dateLabel.trim() === prevAuto;
                            return {
                              ...cur,
                              hero: {
                                ...cur.hero,
                                endDate: nextEnd,
                                dateLabel: shouldSyncLabel
                                  ? formatVietnamDateRange(cur.hero.startDate, nextEnd)
                                  : cur.hero.dateLabel,
                              },
                            };
                          });
                        }}
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label htmlFor="hscc-date-label" className="text-xs font-bold text-slate-700">
                        Nhãn thời gian hiển thị trên Hero
                      </label>
                      {canWrite ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((cur) => ({
                              ...cur,
                              hero: {
                                ...cur.hero,
                                dateLabel: formatVietnamDateRange(
                                  cur.hero.startDate,
                                  cur.hero.endDate,
                                ),
                              },
                            }))
                          }
                          className="text-[11px] font-bold text-sky-700 hover:underline"
                        >
                          Tạo từ ngày
                        </button>
                      ) : null}
                    </div>
                    <input
                      id="hscc-date-label"
                      type="text"
                      disabled={!canWrite}
                      value={draft.hero.dateLabel}
                      onChange={(e) =>
                        updateDraft((cur) => ({
                          ...cur,
                          hero: { ...cur.hero, dateLabel: e.target.value },
                        }))
                      }
                      placeholder="VD: 20 - 21/08/2026"
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                    />
                  </div>

                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-700">Tên địa điểm / Khách sạn</span>
                    <input
                      type="text"
                      disabled={!canWrite}
                      value={draft.hero.venueName}
                      onChange={(e) =>
                        updateDraft((cur) => ({
                          ...cur,
                          hero: { ...cur.hero, venueName: e.target.value },
                        }))
                      }
                      placeholder="VD: Trung tâm Hội nghị GEM Center"
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-700">Thành phố / Tỉnh</span>
                    <input
                      type="text"
                      disabled={!canWrite}
                      value={draft.hero.venueCity}
                      onChange={(e) =>
                        updateDraft((cur) => ({
                          ...cur,
                          hero: { ...cur.hero, venueCity: e.target.value },
                        }))
                      }
                      placeholder="VD: TP. Hồ Chí Minh"
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-700">Địa chỉ chi tiết</span>
                    <input
                      type="text"
                      disabled={!canWrite}
                      value={draft.hero.venueAddress}
                      onChange={(e) =>
                        updateDraft((cur) => ({
                          ...cur,
                          hero: { ...cur.hero, venueAddress: e.target.value },
                        }))
                      }
                      placeholder="VD: 08 Nguyễn Bỉnh Khiêm, Phường Đa Kao, Quận 1"
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                    />
                  </label>

                  {canWrite ? (
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((cur) => {
                          const dateStr =
                            cur.hero.dateLabel.trim() ||
                            formatVietnamDateRange(cur.hero.startDate, cur.hero.endDate);
                          const venueStr = [cur.hero.venueName.trim(), cur.hero.venueCity.trim()]
                            .filter(Boolean)
                            .join(" - ");
                          return {
                            ...cur,
                            footer: {
                              ...cur.footer,
                              metaLine: [dateStr, venueStr].filter(Boolean).join(" · "),
                            },
                          };
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-teal-700" />
                      Đồng bộ dòng thời gian & địa điểm xuống Chân trang
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* GROUP 4: SECTIONS, REGISTRATION, SPONSORS & FOOTER */}
            {activeGroup === "sections" ? (
              <>
                <div ref={registerFieldRef("sections-toggles")} className={cardHighlight("sections-toggles")}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Bật / Tắt các mục trên trang chủ</h3>
                    {activeFieldKey === "sections-toggles" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {SECTION_TOGGLE_ITEMS.map((item) => {
                      const checked = draft.sections[item.key];
                      return (
                        <div
                          key={item.key}
                          className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900">{item.label}</p>
                            <p className="mt-0.5 text-[11px] leading-4 text-slate-500">{item.desc}</p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            aria-label={item.label}
                            disabled={!canWrite}
                            onClick={() =>
                              updateDraft((cur) => ({
                                ...cur,
                                sections: { ...cur.sections, [item.key]: !checked },
                              }))
                            }
                            className={`relative mt-0.5 inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                              checked ? "bg-teal-600" : "bg-slate-300"
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                                checked ? "translate-x-5" : "translate-x-1"
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    <Link
                      href={`/admin/events/${eventId}/portal/speakers`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                    >
                      Quản lý Diễn giả →
                    </Link>
                    <Link
                      href={`/admin/events/${eventId}/portal/schedule`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                    >
                      Quản lý Lịch trình →
                    </Link>
                  </div>
                </div>

                {/* Registration Config Card */}
                <div
                  ref={registerFieldRef("registration-section")}
                  className={cardHighlight("registration-section")}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Khu vực Đăng ký tham dự</h3>
                    {activeFieldKey === "registration-section" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-3">
                    <div>
                      <span className="mb-1.5 block text-xs font-bold text-slate-700">Chế độ đăng ký</span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() =>
                            updateDraft((cur) => ({
                              ...cur,
                              registration: { ...cur.registration, mode: "embedded_form" },
                            }))
                          }
                          className={`rounded-lg border px-3 py-2 text-left text-xs font-bold transition disabled:opacity-60 ${
                            draft.registration.mode === "embedded_form"
                              ? "border-teal-600 bg-teal-50 text-teal-900"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          Form tích hợp + PayOS
                          <span className="mt-0.5 block text-[10px] font-medium opacity-80">
                            QR tự động & thanh toán VietQR
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() =>
                            updateDraft((cur) => ({
                              ...cur,
                              registration: { ...cur.registration, mode: "external_url" },
                            }))
                          }
                          className={`rounded-lg border px-3 py-2 text-left text-xs font-bold transition disabled:opacity-60 ${
                            draft.registration.mode === "external_url"
                              ? "border-teal-600 bg-teal-50 text-teal-900"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          Liên kết ngoài (URL)
                          <span className="mt-0.5 block text-[10px] font-medium opacity-80">
                            Google Form / trang riêng
                          </span>
                        </button>
                      </div>
                    </div>

                    {draft.registration.mode === "external_url" ? (
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">
                          Đường dẫn trang đăng ký ngoài
                        </span>
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={draft.registration.externalUrl}
                          onChange={(e) =>
                            updateDraft((cur) => ({
                              ...cur,
                              registration: { ...cur.registration, externalUrl: e.target.value },
                            }))
                          }
                          placeholder="https://forms.gle/..."
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                        />
                      </label>
                    ) : (
                      <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900">
                              Nhúng Form trực tiếp trên trang chủ
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Tắt để giữ gọn trang và mở form tại đường dẫn /dang-ky.
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={draft.registration.showInlineForm}
                            aria-label="Nhúng Form trực tiếp trên trang chủ"
                            disabled={!canWrite}
                            onClick={() =>
                              updateDraft((cur) => ({
                                ...cur,
                                registration: {
                                  ...cur.registration,
                                  showInlineForm: !cur.registration.showInlineForm,
                                },
                              }))
                            }
                            className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                              draft.registration.showInlineForm ? "bg-teal-600" : "bg-slate-300"
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                                draft.registration.showInlineForm ? "translate-x-5" : "translate-x-1"
                              }`}
                            />
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[11px]">
                          <span className="truncate text-slate-600">
                            Form đang liên kết:{" "}
                            <strong className="text-slate-900">
                              {data.primarySurveySummary?.title || "Chưa liên kết"}
                            </strong>
                          </span>
                          {canManageFormsPayos ? (
                            <Link
                              href={`/admin/events/${eventId}/portal/registrations`}
                              className="shrink-0 font-bold text-sky-700 hover:underline"
                            >
                              Đổi form →
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    )}

                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Tiêu đề mục đăng ký</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.registration.sectionTitle}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            registration: { ...cur.registration, sectionTitle: e.target.value },
                          }))
                        }
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Mô tả ngắn mục đăng ký</span>
                      <textarea
                        rows={2}
                        disabled={!canWrite}
                        value={draft.registration.sectionSubtitle}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            registration: { ...cur.registration, sectionSubtitle: e.target.value },
                          }))
                        }
                        className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Chữ trên nút CTA Đăng ký</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.registration.ctaLabel}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            registration: { ...cur.registration, ctaLabel: e.target.value },
                          }))
                        }
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">Hotline hỗ trợ</span>
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={draft.registration.hotline}
                          onChange={(e) =>
                            updateDraft((cur) => ({
                              ...cur,
                              registration: { ...cur.registration, hotline: e.target.value },
                            }))
                          }
                          placeholder="0901 234 567"
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">Email Ban Tổ chức</span>
                        <input
                          type="email"
                          disabled={!canWrite}
                          value={draft.registration.email}
                          onChange={(e) =>
                            updateDraft((cur) => ({
                              ...cur,
                              registration: { ...cur.registration, email: e.target.value },
                            }))
                          }
                          placeholder="btc@hoinghi.vn"
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                        />
                      </label>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px]">
                      <span className="font-semibold text-sky-900">
                        Tuỳ chỉnh ảnh bìa, màu sắc, ẩn/hiện thẻ trên trang /dang-ky?
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSelectGroup("register_card")}
                        className="shrink-0 font-extrabold text-sky-700 hover:underline"
                      >
                        Mở Card /dang-ky →
                      </button>
                    </div>
                  </div>
                </div>

                {/* Sponsors Card */}
                <div
                  ref={registerFieldRef("sponsors-section")}
                  className={cardHighlight("sponsors-section")}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Đơn vị đồng hành & Tài trợ</h3>
                    {activeFieldKey === "sponsors-section" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-3.5">
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Tiêu đề mục Tài trợ</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.sponsors.heading}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            sponsors: { ...cur.sponsors, heading: e.target.value },
                          }))
                        }
                        placeholder="Đơn vị đồng hành & Tài trợ"
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>

                    <AssetUploadField
                      label="Ảnh banner nhà tài trợ (toàn chiều ngang)"
                      hint="Tùy chọn"
                      value={draft.sponsors.bannerImageUrl}
                      slot="section"
                      eventId={eventId}
                      disabled={!canWrite}
                      onChange={(url) =>
                        updateDraft((cur) => ({
                          ...cur,
                          sponsors: { ...cur.sponsors, bannerImageUrl: url },
                        }))
                      }
                    />

                    <div className="border-t border-slate-100 pt-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800">
                          Danh sách logo nhà tài trợ ({draft.sponsors.items.length})
                        </span>
                        {canWrite && draft.sponsors.items.length < MAX_HSCC_SPONSORS ? (
                          <button
                            type="button"
                            onClick={handleAddSponsor}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                          >
                            <Plus className="h-3 w-3" />
                            Thêm logo
                          </button>
                        ) : null}
                      </div>

                      {draft.sponsors.items.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-500">
                          Chưa có logo nhà tài trợ riêng. Bạn có thể dùng ảnh banner ở trên hoặc thêm từng logo đơn vị tại đây.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {draft.sponsors.items.map((item, idx) => (
                            <div
                              key={item.id}
                              className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/80 p-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-extrabold text-slate-600">
                                  Nhà tài trợ #{idx + 1}
                                </span>
                                {canWrite ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => handleMoveSponsor(idx, -1)}
                                      aria-label="Lên trên"
                                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                                    >
                                      <ArrowUp className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === draft.sponsors.items.length - 1}
                                      onClick={() => handleMoveSponsor(idx, 1)}
                                      aria-label="Xuống dưới"
                                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                                    >
                                      <ArrowDown className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveSponsor(item.id)}
                                      aria-label="Xóa nhà tài trợ"
                                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                ) : null}
                              </div>

                              <div className="grid gap-2 sm:grid-cols-2">
                                <input
                                  type="text"
                                  disabled={!canWrite}
                                  value={item.name}
                                  onChange={(e) =>
                                    handleUpdateSponsor(item.id, { name: e.target.value })
                                  }
                                  placeholder="Tên nhà tài trợ"
                                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-100"
                                />
                                <input
                                  type="text"
                                  disabled={!canWrite}
                                  value={item.tier ?? ""}
                                  onChange={(e) =>
                                    handleUpdateSponsor(item.id, { tier: e.target.value })
                                  }
                                  placeholder="Hạng (VD: Kim cương)"
                                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-100"
                                />
                              </div>

                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  disabled={!canWrite}
                                  value={item.logoUrl}
                                  onChange={(e) =>
                                    handleUpdateSponsor(item.id, { logoUrl: e.target.value })
                                  }
                                  placeholder="URL logo hoặc bấm Tải lên"
                                  className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-100"
                                />
                                {canWrite ? (
                                  <label className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-bold text-slate-700 hover:bg-sky-50 hover:text-sky-800">
                                    {sponsorUploadingId === item.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Upload className="h-3 w-3" />
                                    )}
                                    <span>Logo</span>
                                    <input
                                      type="file"
                                      accept="image/png,image/jpeg,image/webp,image/gif"
                                      className="hidden"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = "";
                                        if (file) void handleUploadSponsorLogo(item.id, file);
                                      }}
                                    />
                                  </label>
                                ) : null}
                              </div>

                              <input
                                type="text"
                                disabled={!canWrite}
                                value={item.websiteUrl ?? ""}
                                onChange={(e) =>
                                  handleUpdateSponsor(item.id, { websiteUrl: e.target.value })
                                }
                                placeholder="Website (tùy chọn, VD: https://...)"
                                className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-100"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer Card */}
                <div
                  ref={registerFieldRef("footer-section")}
                  className={cardHighlight("footer-section")}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Chân trang (Footer)</h3>
                    {activeFieldKey === "footer-section" ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <div className="space-y-2.5">
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Tên hội nghị / đơn vị</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.footer.orgTitle}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            footer: { ...cur.footer, orgTitle: e.target.value },
                          }))
                        }
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Dòng thời gian & địa điểm</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.footer.metaLine}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            footer: { ...cur.footer, metaLine: e.target.value },
                          }))
                        }
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Dòng thông tin liên hệ</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.footer.contactLine}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            footer: { ...cur.footer, contactLine: e.target.value },
                          }))
                        }
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Dòng bản quyền</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.footer.copyright}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            footer: { ...cur.footer, copyright: e.target.value },
                          }))
                        }
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>
                  </div>
                </div>
              </>
            ) : null}

            {/* GROUP 5: REGISTRATION HEADER CARD (/dang-ky) */}
            {activeGroup === "register_card" ? (
              <div ref={registerFieldRef("register-header-card")}>
                <RegisterHeaderCardEditor
                  eventId={eventId}
                  draft={draft}
                  canWrite={canWrite}
                  isHighlighted={activeFieldKey === "register-header-card"}
                  onUpdateCard={handleUpdateRegisterCard}
                />
              </div>
            ) : null}

            {/* GROUP 6: THEME, ZALO SEO & CUSTOM DOMAIN */}
            {activeGroup === "theme_domain" ? (
              <>
                {/* Theme Palettes & 3 Simple Color Pickers */}
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-950">Bảng màu giao diện HSCC</h3>
                    {canWrite ? (
                      <button
                        type="button"
                        onClick={() => handleSelectThemePreset(draft.themePreset)}
                        className="text-[11px] font-bold text-sky-700 hover:underline"
                      >
                        Đặt lại màu gốc
                      </button>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {HSCC_THEME_PRESET_LIST.map((preset) => {
                      const isSelected = draft.themePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={!canWrite}
                          onClick={() => handleSelectThemePreset(preset.id)}
                          className={`rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                            isSelected
                              ? "border-slate-900 bg-slate-50 ring-2 ring-slate-900/15"
                              : "border-slate-200 bg-white hover:border-slate-300"
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            {preset.swatches.map((hex, i) => (
                              <span
                                key={`${preset.id}-${i}`}
                                className="h-4 w-4 rounded-full border border-black/10"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                            {isSelected ? (
                              <Check className="ml-auto h-3.5 w-3.5 text-slate-900" />
                            ) : null}
                          </div>
                          <p className="mt-2 text-xs font-extrabold text-slate-900">{preset.name}</p>
                          <p className="mt-0.5 line-clamp-2 text-[10px] leading-3.5 text-slate-500">
                            {preset.tagline}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                    <ColorPickerRow
                      label="Màu chủ đạo"
                      hint="Thanh tab, tiêu đề nhóm và chân trang"
                      value={draft.colors.primary}
                      disabled={!canWrite}
                      onChange={(hex) =>
                        updateDraft((cur) => ({
                          ...cur,
                          colors: { ...cur.colors, primary: hex },
                        }))
                      }
                    />
                    <ColorPickerRow
                      label="Màu nhấn tiêu đề"
                      hint="Tiêu đề H1 Hero và phiên đang chọn"
                      value={draft.colors.accentCrimson}
                      disabled={!canWrite}
                      onChange={(hex) =>
                        updateDraft((cur) => ({
                          ...cur,
                          colors: { ...cur.colors, accentCrimson: hex },
                        }))
                      }
                    />
                    <ColorPickerRow
                      label="Màu nút Đăng ký"
                      hint="Nút kêu gọi hành động (CTA)"
                      value={draft.colors.ctaBg}
                      disabled={!canWrite}
                      onChange={(hex) =>
                        updateDraft((cur) => ({
                          ...cur,
                          colors: { ...cur.colors, ctaBg: hex },
                        }))
                      }
                    />
                  </div>
                </div>

                {/* SEO & Zalo 1200x630 Share Card */}
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="text-sm font-black text-slate-950">
                    Chia sẻ Zalo & Facebook (1200×630)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Ảnh và mô tả hiển thị khi gửi link hội nghị qua Zalo, Messenger hoặc Facebook.
                  </p>
                  <div className="mt-3 space-y-3">
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Tiêu đề chia sẻ</span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={draft.seo.shareTitle}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            seo: { ...cur.seo, shareTitle: e.target.value },
                          }))
                        }
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">Mô tả chia sẻ</span>
                      <textarea
                        rows={2}
                        disabled={!canWrite}
                        value={draft.seo.shareDescription}
                        onChange={(e) =>
                          updateDraft((cur) => ({
                            ...cur,
                            seo: { ...cur.seo, shareDescription: e.target.value },
                          }))
                        }
                        className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </label>
                    <AssetUploadField
                      label="Ảnh đại diện chia sẻ (OG 1200×630)"
                      hint="Tỉ lệ 1.91:1"
                      value={draft.seo.shareImageUrl}
                      slot="og"
                      aspect="og"
                      eventId={eventId}
                      disabled={!canWrite}
                      onChange={(url) =>
                        updateDraft((cur) => ({
                          ...cur,
                          seo: { ...cur.seo, shareImageUrl: url },
                        }))
                      }
                    />

                    {/* Faithful HSCC Live Zalo Share Preview Card */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                        Xem trước thẻ chia sẻ Zalo
                      </p>
                      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
                        <div className="aspect-[1200/630] w-full bg-slate-100">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={draft.seo.shareImageUrl || HSCC_DEFAULT_ASSETS.shareImage}
                            alt="Xem trước ảnh chia sẻ Zalo"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="space-y-1 p-3">
                          <p className="truncate text-[10px] font-bold uppercase tracking-wide text-slate-400">
                            {publicShareHost}
                          </p>
                          <p className="line-clamp-2 text-sm font-black leading-snug text-slate-950">
                            {draft.seo.shareTitle || data.event.name}
                          </p>
                          <p className="line-clamp-2 text-xs leading-5 text-slate-600">
                            {draft.seo.shareDescription || draft.hero.description}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Public Slug & Custom Subdomain (hoithao.<domain>) */}
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-950">
                    <Globe className="h-4 w-4 text-teal-700" />
                    Đường dẫn công khai & Tên miền riêng
                  </h3>

                  {/* Slug */}
                  <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="hscc-slug-input" className="text-xs font-bold text-slate-700">
                        Đường dẫn sự kiện (/e/slug)
                      </label>
                      {canWrite ? (
                        <button
                          type="button"
                          onClick={() => setSlugOverride(slugifyVietnamese(data.event.name))}
                          className="text-[11px] font-bold text-sky-700 hover:underline"
                        >
                          Tạo từ tên sự kiện
                        </button>
                      ) : null}
                    </div>

                    <div className="flex items-center rounded-lg border border-slate-200 bg-white focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/20">
                      <span className="shrink-0 select-none border-r border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-500">
                        /e/
                      </span>
                      <input
                        id="hscc-slug-input"
                        type="text"
                        disabled={!canWrite}
                        value={slugInput}
                        onChange={(e) =>
                          setSlugOverride(e.target.value.toLowerCase().replace(/\s+/g, "-"))
                        }
                        placeholder="hoi-nghi-khoa-hoc-2026"
                        className="h-9 min-w-0 flex-1 bg-transparent px-2.5 font-mono text-xs text-slate-900 focus:outline-none disabled:bg-slate-50"
                      />
                    </div>

                    {!slugValidation.ok ? (
                      <p className="flex items-start gap-1.5 text-xs font-medium text-rose-600">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{slugValidation.error}</span>
                      </p>
                    ) : effectiveSlug ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px]">
                        <span className="truncate font-mono text-slate-600">
                          {buildPublicUrl(`/e/${effectiveSlug}`)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(buildPublicUrl(`/e/${effectiveSlug}`), "đường dẫn sự kiện")
                          }
                          className="inline-flex shrink-0 items-center gap-1 font-bold text-sky-700 hover:underline"
                        >
                          <Copy className="h-3 w-3" />
                          Chép
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {/* Custom Subdomain */}
                  <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="hscc-domain-input" className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                        <Link2 className="h-3.5 w-3.5 text-slate-500" />
                        Tên miền phụ (Subdomain)
                      </label>
                      {data.event.custom_domain ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                          Đã gắn
                        </span>
                      ) : null}
                    </div>

                    <input
                      id="hscc-domain-input"
                      type="text"
                      disabled={!canWrite}
                      value={domainInput}
                      onChange={(e) => {
                        setDomainOverride(e.target.value);
                        setVerifyResult(null);
                      }}
                      placeholder="hoithao.tenmien.vn"
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:bg-slate-50"
                    />

                    {!domainValidation.ok ? (
                      <p className="flex items-start gap-1.5 text-xs font-medium text-rose-600">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{domainValidation.error}</span>
                      </p>
                    ) : normalizedDomainValue ? (
                      <p className="text-[11px] text-slate-500">
                        Địa chỉ truy cập:{" "}
                        <strong className="font-mono text-slate-800">
                          https://{normalizedDomainValue}
                        </strong>
                      </p>
                    ) : null}

                    <button
                      type="button"
                      disabled={verifyingDns || !normalizedDomainValue}
                      onClick={() => void handleVerifyDomain()}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {verifyingDns ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Kiểm tra DNS ngay
                    </button>

                    {verifyResult ? (
                      <div
                        className={`rounded-lg border p-3 text-xs leading-5 ${
                          verifyResult.dnsValid
                            ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                            : "border-amber-200 bg-amber-50 text-amber-950"
                        }`}
                      >
                        <div className="flex items-start gap-2 font-bold">
                          {verifyResult.dnsValid ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          ) : (
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                          )}
                          <span>{verifyResult.message || verifyResult.error}</span>
                        </div>
                        {verifyResult.vercel?.note ? (
                          <p className="mt-1 text-[11px] opacity-85">{verifyResult.vercel.note}</p>
                        ) : null}
                        {verifyResult.records &&
                        (verifyResult.records.cname.length > 0 ||
                          verifyResult.records.a.length > 0) ? (
                          <div className="mt-2 rounded bg-white/85 px-2.5 py-1.5 font-mono text-[11px] text-slate-700">
                            {verifyResult.records.cname.length > 0 ? (
                              <div>CNAME: {verifyResult.records.cname.join(", ")}</div>
                            ) : null}
                            {verifyResult.records.a.length > 0 ? (
                              <div>A: {verifyResult.records.a.join(", ")}</div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Step-by-step DNS Guide */}
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
                      <p className="font-extrabold text-slate-800">
                        Hướng dẫn trỏ DNS tên miền phụ
                      </p>
                      <ol className="mt-1.5 list-decimal space-y-1.5 pl-4 leading-5">
                        <li>
                          Mở trang quản trị DNS (Cloudflare, Tenten, Mắt Bão, PA...) và tạo bản ghi{" "}
                          <strong className="text-slate-900">{isApexDomain ? "A" : "CNAME"}</strong>:
                          <div className="mt-1 space-y-1 rounded-md border border-slate-200 bg-white p-2 font-mono text-[11px]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500">Host / Tên:</span>
                              <button
                                type="button"
                                onClick={() => void copyText(dnsHostLabel, "Host DNS")}
                                className="inline-flex items-center gap-1 font-bold text-slate-900 hover:text-sky-700"
                              >
                                {dnsHostLabel}
                                <Copy className="h-3 w-3" />
                              </button>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500">Trỏ tới:</span>
                              <button
                                type="button"
                                onClick={() =>
                                  void copyText(
                                    isApexDomain ? "76.76.21.21" : "cname.vercel-dns.com",
                                    "giá trị DNS",
                                  )
                                }
                                className="inline-flex items-center gap-1 font-bold text-sky-700 hover:underline"
                              >
                                {isApexDomain ? "76.76.21.21" : "cname.vercel-dns.com"}
                                <Copy className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </li>
                        <li>
                          Lưu thay đổi (nút <strong>Lưu nháp</strong> hoặc <strong>Xuất bản</strong> ở thanh trên) và thêm tên miền vào{" "}
                          <strong>Vercel Project → Settings → Domains</strong>.
                        </li>
                        <li>
                          Bấm <strong>Kiểm tra DNS ngay</strong> để xác nhận SSL và truy cập trực tiếp.
                        </li>
                      </ol>
                    </div>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>

        {/* Right Column: Live Interactive Click-to-Edit HSCC Preview */}
        <div className="min-w-0 xl:sticky xl:top-32">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {/* Preview Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex min-w-0 max-w-full flex-1 items-center gap-2">
                <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full bg-sky-100 px-2.5 py-1 text-[11px] font-bold text-sky-900">
                  <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-sky-700" />
                  <span className="truncate">
                    Bấm trực tiếp vào bất kỳ phần tử nào trên trang bên phải để sửa ngay!
                  </span>
                </span>
                {activeElement ? (
                  <button
                    type="button"
                    onClick={() => setActiveElement(null)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                    title="Bỏ chọn phần tử"
                  >
                    <span>{HSCC_ELEMENT_LABELS[activeElement]}</span>
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-white p-0.5"
                  role="group"
                  aria-label="Chọn trang xem trước"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewPage("home")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition ${
                      previewPage === "home"
                        ? "bg-teal-700 text-white"
                        : "text-slate-600 hover:text-slate-950"
                    }`}
                  >
                    Trang chủ
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPage("register")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition ${
                      previewPage === "register"
                        ? "bg-teal-700 text-white"
                        : "text-slate-600 hover:text-slate-950"
                    }`}
                  >
                    Trang /dang-ky
                  </button>
                </div>

                <div
                  className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-white p-0.5"
                  role="group"
                  aria-label="Chế độ xem trước màn hình"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewDevice("desktop")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold transition ${
                      previewDevice === "desktop"
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:text-slate-950"
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice("mobile")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold transition ${
                      previewDevice === "mobile"
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:text-slate-950"
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Mobile
                  </button>
                </div>
              </div>
            </div>

            {/* Preview Viewport */}
            <div className="isolate bg-slate-200/75 p-2.5 sm:p-3">
              <div
                className={`mx-auto overflow-hidden rounded-lg border border-slate-300 bg-white shadow-md transition-[width] duration-200 ${
                  previewDevice === "mobile" ? "w-[390px] max-w-full" : "w-full"
                }`}
              >
                <div className="relative max-h-[calc(100dvh-13rem)] w-full overflow-y-auto overflow-x-hidden">
                  {previewPage === "register" ? (
                    <HsccRegisterPagePreview
                      eventId={eventId}
                      eventName={data.event.name}
                      config={draft}
                      basePath={`/e/${effectiveSlug || data.event.slug || ""}`}
                      primarySurvey={primarySurvey}
                      primarySurveyQuestions={primarySurveyQuestions}
                      canWrite={canWrite}
                      activeElement={activeElement}
                      onSelectElement={handleSelectElement}
                      onUpdateRegisterCard={handleUpdateRegisterCard}
                    />
                  ) : (
                    <HsccPublicSite
                      eventId={eventId}
                      eventSlug={effectiveSlug || data.event.slug || ""}
                      eventName={data.event.name}
                      config={draft}
                      speakers={data.speakers}
                      sessionGroups={data.sessionGroups}
                      sessions={data.sessions}
                      basePath={`/e/${effectiveSlug || data.event.slug || ""}`}
                      primarySurvey={primarySurvey}
                      primarySurveyQuestions={primarySurveyQuestions}
                      editMode
                      activeElement={activeElement}
                      onSelectElement={handleSelectElement}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
