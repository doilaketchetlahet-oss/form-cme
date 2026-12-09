"use client";

import { useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Image as ImageIcon,
  Loader2,
  Palette,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildDefaultHsccRegisterCardConfig,
  formatVietnamDateRange,
  HSCC_DEFAULT_ASSETS,
  MAX_HSCC_REGISTER_CARD_BADGES,
  resolveRegisterCardPillOrder,
  type HsccRegisterCardBadge,
  type HsccRegisterCardBadgeIcon,
  type HsccRegisterCardBannerHeight,
  type HsccRegisterCardConfig,
  type HsccRegisterCardLayout,
  type HsccRegisterCardPillsLayout,
  type HsccRegisterCardPillsPosition,
  type HsccSiteConfig,
} from "@/lib/hscc";
import { uploadPortalAsset } from "./portal-api";

export interface RegisterHeaderCardEditorProps {
  eventId: string;
  draft: HsccSiteConfig;
  canWrite: boolean;
  isHighlighted?: boolean;
  onUpdateCard: (updater: (current: HsccRegisterCardConfig) => HsccRegisterCardConfig) => void;
}

const LAYOUT_OPTIONS: Array<{
  id: HsccRegisterCardLayout;
  label: string;
  desc: string;
}> = [
  {
    id: "classic",
    label: "Thẻ chữ cổ điển",
    desc: "Nền màu / gradient, chữ rõ ràng",
  },
  {
    id: "banner_top",
    label: "Banner trên + Chữ dưới",
    desc: "Ảnh bìa phía trên kiểu Google Form",
  },
  {
    id: "cover_overlay",
    label: "Ảnh nền phủ mờ",
    desc: "Ảnh phủ toàn thẻ, chữ nổi bên trên",
  },
  {
    id: "banner_only",
    label: "Chỉ hiển thị ảnh banner",
    desc: "Dành cho ảnh thiết kế sẵn đủ chữ",
  },
];

const BANNER_HEIGHT_OPTIONS: Array<{
  id: HsccRegisterCardBannerHeight;
  label: string;
}> = [
  { id: "auto", label: "Tỉ lệ gốc (không cắt)" },
  { id: "compact", label: "Gọn" },
  { id: "medium", label: "Vừa" },
  { id: "tall", label: "Cao" },
];

const PILLS_POSITION_OPTIONS: Array<{
  id: HsccRegisterCardPillsPosition;
  label: string;
}> = [
  { id: "above_title", label: "Trên tiêu đề" },
  { id: "above_subtitle", label: "Giữa tiêu đề & mô tả" },
  { id: "below_subtitle", label: "Dưới mô tả" },
];

const PILLS_LAYOUT_OPTIONS: Array<{
  id: HsccRegisterCardPillsLayout;
  label: string;
}> = [
  { id: "wrap", label: "Tự xuống dòng" },
  { id: "compact_row", label: "1 hàng gọn" },
  { id: "stack", label: "Xếp dọc" },
  { id: "grid_2", label: "Lưới 2 cột" },
];

const BADGE_ICON_OPTIONS: Array<{
  id: HsccRegisterCardBadgeIcon;
  label: string;
}> = [
  { id: "award", label: "Chứng chỉ / CME" },
  { id: "calendar", label: "Lịch / Ngày" },
  { id: "clock", label: "Đồng hồ / Giờ" },
  { id: "map_pin", label: "Địa điểm" },
  { id: "phone", label: "Điện thoại" },
  { id: "mail", label: "Email" },
  { id: "info", label: "Thông tin" },
  { id: "link", label: "Liên kết" },
  { id: "sparkles", label: "Nổi bật" },
  { id: "none", label: "Không icon" },
];

const BANNER_PRESETS = [
  { label: "Thư mời HSCC", url: HSCC_DEFAULT_ASSETS.heroImage },
  { label: "Hội nghị Y khoa", url: HSCC_DEFAULT_ASSETS.shareImage },
  { label: "Lâm sàng", url: HSCC_DEFAULT_ASSETS.introImage },
] as const;

function newBadgeId(): string {
  return `bdg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function OptionalColorField({
  label,
  value,
  fallbackHex,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  fallbackHex: string;
  disabled: boolean;
  onChange: (nextHex: string) => void;
}) {
  const pickerHex = /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallbackHex;
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
      <span className="truncate text-[11px] font-bold text-slate-700">{label}</span>
      <div className="flex shrink-0 items-center gap-1.5">
        <input
          type="color"
          aria-label={label}
          disabled={disabled}
          value={pickerHex}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-7 cursor-pointer rounded border border-slate-200 bg-white p-0.5 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <input
          type="text"
          aria-label={`Mã màu ${label}`}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Theo theme"
          maxLength={7}
          className="h-7 w-[78px] rounded border border-slate-200 bg-slate-50 px-1.5 font-mono text-[11px] text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none disabled:opacity-50"
        />
        {value ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange("")}
            title="Dùng lại màu mặc định theo Theme"
            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  desc,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  desc?: string;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs font-bold text-slate-900">{label}</p>
        {desc ? <p className="text-[11px] text-slate-500">{desc}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={onToggle}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
          checked ? "bg-teal-600" : "bg-slate-300"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-[18px]" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

export function RegisterHeaderCardEditor({
  eventId,
  draft,
  canWrite,
  isHighlighted = false,
  onUpdateCard,
}: RegisterHeaderCardEditorProps) {
  const card = draft.registration.headerCard ?? buildDefaultHsccRegisterCardConfig();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [showColorSection, setShowColorSection] = useState(
    Boolean(
      card.bgColor ||
        card.bgGradientTo ||
        card.borderColor ||
        card.eyebrowColor ||
        card.titleColor ||
        card.subtitleColor ||
        card.pillBgColor ||
        card.pillTextColor,
    ),
  );

  const inheritedDate =
    draft.hero.dateLabel?.trim() || formatVietnamDateRange(draft.hero.startDate, draft.hero.endDate);
  const inheritedVenue = [draft.hero.venueName?.trim(), draft.hero.venueCity?.trim()]
    .filter(Boolean)
    .join(" - ");
  const inheritedEyebrow = draft.hero.eyebrow?.trim() || "";
  const inheritedTitle = draft.registration.sectionTitle?.trim() || "Đăng ký tham dự hội nghị";
  const inheritedSubtitle = draft.registration.sectionSubtitle?.trim() || "";

  const usesBanner =
    card.layout === "banner_top" ||
    card.layout === "cover_overlay" ||
    card.layout === "banner_only";
  const isBannerOnly = card.layout === "banner_only";

  const pillOrder = resolveRegisterCardPillOrder(card.pillOrder, card.customBadges);
  const customBadgeMap = new Map(card.customBadges.map((b) => [`badge:${b.id}`, b]));

  const handleUploadBanner = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !canWrite) return;
    setUploadingBanner(true);
    try {
      const url = await uploadPortalAsset(eventId, file, "hero");
      onUpdateCard((cur) => ({ ...cur, bannerImageUrl: url }));
      toast.success("Đã tải ảnh banner cho card /dang-ky.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tải ảnh banner thất bại.");
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleMovePill = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= pillOrder.length) return;
    onUpdateCard((cur) => {
      const normalized = resolveRegisterCardPillOrder(cur.pillOrder, cur.customBadges);
      const next = [...normalized];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...cur, pillOrder: next };
    });
  };

  const handleAddBadge = () => {
    if (!canWrite || card.customBadges.length >= MAX_HSCC_REGISTER_CARD_BADGES) return;
    const next: HsccRegisterCardBadge = {
      id: newBadgeId(),
      icon: "award",
      text: "Cấp chứng chỉ CME",
    };
    onUpdateCard((cur) => {
      const nextBadges = [...cur.customBadges, next];
      const nextOrder = [
        ...resolveRegisterCardPillOrder(cur.pillOrder, cur.customBadges),
        `badge:${next.id}`,
      ];
      return {
        ...cur,
        customBadges: nextBadges,
        pillOrder: nextOrder,
      };
    });
  };

  const handleUpdateBadge = (
    id: string,
    patch: Partial<HsccRegisterCardBadge>,
  ) => {
    onUpdateCard((cur) => ({
      ...cur,
      customBadges: cur.customBadges.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
  };

  const handleRemoveBadge = (id: string) => {
    onUpdateCard((cur) => {
      const nextBadges = cur.customBadges.filter((b) => b.id !== id);
      const nextOrder = resolveRegisterCardPillOrder(cur.pillOrder, nextBadges).filter(
        (key) => key !== `badge:${id}`,
      );
      return {
        ...cur,
        customBadges: nextBadges,
        pillOrder: nextOrder,
      };
    });
  };

  const resetCustomColors = () => {
    onUpdateCard((cur) => ({
      ...cur,
      bgColor: "",
      bgGradientTo: "",
      borderColor: "",
      eyebrowColor: "",
      titleColor: "",
      subtitleColor: "",
      pillBgColor: "",
      pillTextColor: "",
    }));
    toast.success("Đã khôi phục màu card về mặc định theo Theme.");
  };

  const resetAllCard = () => {
    onUpdateCard(() => buildDefaultHsccRegisterCardConfig());
    toast.success("Đã đặt lại toàn bộ cấu hình Card đầu trang /dang-ky về mặc định.");
  };

  return (
    <div className="space-y-4">
      {/* 1. Visibility & Layout */}
      <div
        className={`rounded-xl border bg-white p-4 shadow-sm transition ${
          isHighlighted
            ? "border-sky-500 ring-2 ring-sky-200"
            : "border-slate-200"
        }`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-950">Card đầu trang /dang-ky</h3>
            <p className="text-[11px] text-slate-500">
              Bạn có thể bấm gõ trực tiếp chữ (Enter để xuống dòng) hoặc kéo thả thẻ ngay trên khung xem trước bên phải.
            </p>
          </div>
          <button
            type="button"
            disabled={!canWrite}
            onClick={resetAllCard}
            title="Đặt lại card về mặc định"
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" />
            Mặc định
          </button>
        </div>

        <div className="space-y-2.5">
          <ToggleRow
            label="Hiển thị Card đầu trang /dang-ky"
            desc="Tắt nếu muốn khách truy cập thấy thẳng biểu mẫu đăng ký ngay đầu trang."
            checked={card.visible}
            disabled={!canWrite}
            onToggle={() => onUpdateCard((cur) => ({ ...cur, visible: !cur.visible }))}
          />

          <ToggleRow
            label="Hiển thị nút quay lại trang hội nghị"
            checked={card.showBackButton}
            disabled={!canWrite}
            onToggle={() =>
              onUpdateCard((cur) => ({ ...cur, showBackButton: !cur.showBackButton }))
            }
          />

          {card.showBackButton ? (
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-700">
                Chữ trên nút quay lại
              </span>
              <input
                type="text"
                disabled={!canWrite}
                value={card.backButtonLabel}
                onChange={(e) =>
                  onUpdateCard((cur) => ({ ...cur, backButtonLabel: e.target.value }))
                }
                placeholder="Về trang hội nghị"
                maxLength={60}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
              />
            </label>
          ) : null}
        </div>

        {card.visible ? (
          <div className="mt-4 space-y-3 border-t border-slate-200 pt-3.5">
            <div>
              <span className="mb-1.5 block text-xs font-bold text-slate-700">
                Kiểu bố cục Card
              </span>
              <div className="grid grid-cols-2 gap-2">
                {LAYOUT_OPTIONS.map((opt) => {
                  const selected = card.layout === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!canWrite}
                      onClick={() => onUpdateCard((cur) => ({ ...cur, layout: opt.id }))}
                      className={`rounded-lg border px-2.5 py-2 text-left transition disabled:opacity-60 ${
                        selected
                          ? "border-teal-600 bg-teal-50 text-teal-950 ring-1 ring-teal-200"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span className="block text-xs font-extrabold">{opt.label}</span>
                      <span className="mt-0.5 block text-[10px] leading-4 opacity-80">
                        {opt.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Banner Image Upload */}
            {usesBanner ? (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                    <ImageIcon className="h-3.5 w-3.5 text-teal-700" />
                    Ảnh banner / Ảnh bìa
                  </span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleUploadBanner(e)}
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canWrite || uploadingBanner}
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-teal-600 bg-teal-600 px-2.5 text-[11px] font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                    >
                      {uploadingBanner ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Upload className="h-3 w-3" />
                      )}
                      Tải ảnh
                    </button>
                    {card.bannerImageUrl ? (
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() =>
                          onUpdateCard((cur) => ({ ...cur, bannerImageUrl: "" }))
                        }
                        className="inline-flex h-7 items-center rounded-md border border-slate-200 bg-white px-2 text-[11px] font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                      >
                        Xoá
                      </button>
                    ) : null}
                  </div>
                </div>

                <input
                  type="text"
                  disabled={!canWrite}
                  value={card.bannerImageUrl}
                  onChange={(e) =>
                    onUpdateCard((cur) => ({ ...cur, bannerImageUrl: e.target.value }))
                  }
                  placeholder="https://... hoặc bấm Tải ảnh (tỉ lệ khuyên dùng 16:5 hoặc 3:1)"
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-100"
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-slate-500">Ảnh mẫu:</span>
                  {BANNER_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      disabled={!canWrite}
                      onClick={() =>
                        onUpdateCard((cur) => ({ ...cur, bannerImageUrl: preset.url }))
                      }
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:border-teal-400 hover:text-teal-800 disabled:opacity-50"
                    >
                      {preset.label}
                    </button>
                  ))}
                  {draft.hero.imageUrl ? (
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() =>
                        onUpdateCard((cur) => ({ ...cur, bannerImageUrl: draft.hero.imageUrl }))
                      }
                      className="rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                    >
                      Dùng ảnh Hero
                    </button>
                  ) : null}
                </div>

                {card.layout === "banner_top" || card.layout === "banner_only" ? (
                  <div>
                    <span className="mb-1 block text-[11px] font-bold text-slate-700">
                      Chiều cao khung banner
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {BANNER_HEIGHT_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!canWrite}
                          onClick={() =>
                            onUpdateCard((cur) => ({ ...cur, bannerHeight: opt.id }))
                          }
                          className={`rounded-md border px-2 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                            card.bannerHeight === opt.id
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {card.layout === "cover_overlay" ? (
                  <label className="block">
                    <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-700">
                      <span>Độ tối lớp phủ chữ nổi</span>
                      <span className="tabular-nums text-teal-700">{card.overlayOpacity}%</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={85}
                      step={5}
                      disabled={!canWrite}
                      value={card.overlayOpacity}
                      onChange={(e) =>
                        onUpdateCard((cur) => ({
                          ...cur,
                          overlayOpacity: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-teal-600"
                    />
                  </label>
                ) : null}
              </div>
            ) : null}

            {/* Alignment & Accent Bar */}
            {!isBannerOnly ? (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <span className="mb-1 block text-xs font-bold text-slate-700">Căn lề nội dung</span>
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => onUpdateCard((cur) => ({ ...cur, align: "left" }))}
                      className={`inline-flex h-7 items-center justify-center gap-1 rounded-md text-xs font-bold transition ${
                        card.align === "left"
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <AlignLeft className="h-3.5 w-3.5" />
                      Trái
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => onUpdateCard((cur) => ({ ...cur, align: "center" }))}
                      className={`inline-flex h-7 items-center justify-center gap-1 rounded-md text-xs font-bold transition ${
                        card.align === "center"
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <AlignCenter className="h-3.5 w-3.5" />
                      Giữa
                    </button>
                  </div>
                </div>

                {card.layout !== "cover_overlay" ? (
                  <div>
                    <span className="mb-1 block text-xs font-bold text-slate-700">Viền nhấn trên</span>
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() =>
                        onUpdateCard((cur) => ({ ...cur, showAccentBar: !cur.showAccentBar }))
                      }
                      className={`inline-flex h-9 w-full items-center justify-center rounded-lg border text-xs font-bold transition disabled:opacity-50 ${
                        card.showAccentBar
                          ? "border-teal-600 bg-teal-50 text-teal-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {card.showAccentBar ? "Đang bật dải màu trên" : "Bật dải màu trên"}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* 2. Content Overrides (with multi-line Enter support!) */}
      {card.visible && !isBannerOnly ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-black text-slate-950">Nội dung riêng cho trang /dang-ky</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Hỗ trợ nhấn <strong>Enter để xuống dòng</strong> ở mọi ô (hoặc bấm trực tiếp vào chữ trên khung xem trước bên phải để gõ).
          </p>

          <div className="mt-3 space-y-3">
            {/* Eyebrow */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">Dòng nhãn nhỏ (Eyebrow)</span>
                <div className="flex items-center gap-2">
                  {card.showEyebrow && !card.eyebrow && inheritedEyebrow ? (
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() =>
                        onUpdateCard((cur) => ({ ...cur, eyebrow: inheritedEyebrow }))
                      }
                      className="text-[11px] font-bold text-sky-700 hover:underline disabled:opacity-50"
                    >
                      Nạp chữ hiện tại
                    </button>
                  ) : null}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                    <input
                      type="checkbox"
                      disabled={!canWrite}
                      checked={card.showEyebrow}
                      onChange={(e) =>
                        onUpdateCard((cur) => ({ ...cur, showEyebrow: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded accent-teal-600"
                    />
                    Hiện
                  </label>
                </div>
              </div>
              {card.showEyebrow ? (
                <textarea
                  rows={1}
                  disabled={!canWrite}
                  value={card.eyebrow}
                  onChange={(e) => onUpdateCard((cur) => ({ ...cur, eyebrow: e.target.value }))}
                  placeholder={inheritedEyebrow || "VD: HỘI NGHỊ KHOA HỌC THƯỜNG NIÊN"}
                  maxLength={200}
                  className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                />
              ) : null}
            </div>

            {/* Title (multi-line textarea!) */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  Tiêu đề chính <span className="font-normal text-slate-400">(Enter xuống dòng)</span>
                </span>
                {!card.title && inheritedTitle ? (
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() =>
                      onUpdateCard((cur) => ({ ...cur, title: inheritedTitle }))
                    }
                    className="text-[11px] font-bold text-sky-700 hover:underline disabled:opacity-50"
                  >
                    Nạp tiêu đề hiện tại để sửa
                  </button>
                ) : null}
              </div>
              <textarea
                rows={2}
                disabled={!canWrite}
                value={card.title}
                onChange={(e) => onUpdateCard((cur) => ({ ...cur, title: e.target.value }))}
                placeholder={inheritedTitle}
                maxLength={260}
                className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold leading-5 text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
              />
            </div>

            {/* Subtitle */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">Mô tả / Hướng dẫn ngắn</span>
                <div className="flex items-center gap-2">
                  {card.showSubtitle && !card.subtitle && inheritedSubtitle ? (
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() =>
                        onUpdateCard((cur) => ({ ...cur, subtitle: inheritedSubtitle }))
                      }
                      className="text-[11px] font-bold text-sky-700 hover:underline disabled:opacity-50"
                    >
                      Nạp chữ hiện tại
                    </button>
                  ) : null}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                    <input
                      type="checkbox"
                      disabled={!canWrite}
                      checked={card.showSubtitle}
                      onChange={(e) =>
                        onUpdateCard((cur) => ({ ...cur, showSubtitle: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded accent-teal-600"
                    />
                    Hiện
                  </label>
                </div>
              </div>
              {card.showSubtitle ? (
                <textarea
                  rows={3}
                  disabled={!canWrite}
                  value={card.subtitle}
                  onChange={(e) => onUpdateCard((cur) => ({ ...cur, subtitle: e.target.value }))}
                  placeholder={
                    inheritedSubtitle || "Nhập mô tả ngắn hiển thị ngay dưới tiêu đề..."
                  }
                  maxLength={800}
                  className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                />
              ) : null}
            </div>

            {/* Optional Highlight Notice Box */}
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-700">
                Khung lưu ý nổi bật (tuỳ chọn)
              </span>
              <textarea
                rows={2}
                disabled={!canWrite}
                value={card.noticeText}
                onChange={(e) => onUpdateCard((cur) => ({ ...cur, noticeText: e.target.value }))}
                placeholder="VD: Quý công ty tài trợ vui lòng gửi danh sách đại biểu qua email Ban Tổ chức."
                maxLength={600}
                className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
              />
            </label>
          </div>
        </div>
      ) : null}

      {/* 3. Info Pills Position, Layout & Unified Ordering */}
      {card.visible && !isBannerOnly ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-950">Vị trí & Thứ tự các thẻ thông tin</h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Chọn vị trí khối thẻ, kiểu sắp xếp, bấm <strong>↑ ↓</strong> hoặc kéo thả trực tiếp trên bản xem trước để đổi thứ tự.
              </p>
            </div>
            <button
              type="button"
              disabled={!canWrite || card.customBadges.length >= MAX_HSCC_REGISTER_CARD_BADGES}
              onClick={handleAddBadge}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-bold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm thẻ
            </button>
          </div>

          {/* Position & Arrangement selectors */}
          <div className="mt-3 space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/80 p-3">
            <div>
              <span className="mb-1 block text-[11px] font-bold text-slate-700">
                Vị trí khối thẻ trên Card
              </span>
              <div className="grid grid-cols-3 gap-1">
                {PILLS_POSITION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => onUpdateCard((cur) => ({ ...cur, pillsPosition: opt.id }))}
                    className={`rounded-md border px-2 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                      (card.pillsPosition ?? "below_subtitle") === opt.id
                        ? "border-teal-600 bg-teal-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1 block text-[11px] font-bold text-slate-700">
                Kiểu sắp xếp các thẻ
              </span>
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                {PILLS_LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => onUpdateCard((cur) => ({ ...cur, pillsLayout: opt.id }))}
                    className={`rounded-md border px-2 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                      (card.pillsLayout ?? "wrap") === opt.id
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Unified Reorderable List of Built-in + Custom Pills */}
          <div className="mt-3 space-y-2">
            {pillOrder.map((key, idx) => {
              const reorderButtons = (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={!canWrite || idx === 0}
                    onClick={() => handleMovePill(idx, -1)}
                    title="Đưa lên trước"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={!canWrite || idx === pillOrder.length - 1}
                    onClick={() => handleMovePill(idx, 1)}
                    title="Đưa xuống sau"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </div>
              );

              if (key === "date") {
                return (
                  <div
                    key={key}
                    className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex min-w-0 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!canWrite}
                          checked={card.showDate}
                          onChange={(e) =>
                            onUpdateCard((cur) => ({ ...cur, showDate: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 shrink-0 rounded accent-teal-600"
                        />
                        <span className="truncate text-xs font-bold text-slate-900">
                          Thời gian
                        </span>
                        <span className="truncate text-[11px] text-slate-500">
                          ({card.customDateLabel.trim() || inheritedDate || "Chưa có"})
                        </span>
                      </label>
                      {reorderButtons}
                    </div>
                    {card.showDate ? (
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={card.customDateLabel}
                        onChange={(e) =>
                          onUpdateCard((cur) => ({ ...cur, customDateLabel: e.target.value }))
                        }
                        placeholder={`Ghi đè chữ thời gian (mặc định: ${inheritedDate})`}
                        maxLength={140}
                        className="h-7 w-full rounded-md border border-slate-200 bg-white px-2.5 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:bg-slate-100"
                      />
                    ) : null}
                  </div>
                );
              }

              if (key === "venue") {
                return (
                  <div
                    key={key}
                    className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex min-w-0 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!canWrite}
                          checked={card.showVenue}
                          onChange={(e) =>
                            onUpdateCard((cur) => ({ ...cur, showVenue: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 shrink-0 rounded accent-teal-600"
                        />
                        <span className="truncate text-xs font-bold text-slate-900">
                          Địa điểm
                        </span>
                        <span className="truncate text-[11px] text-slate-500">
                          ({card.customVenueLabel.trim() || inheritedVenue || "Chưa có"})
                        </span>
                      </label>
                      {reorderButtons}
                    </div>
                    {card.showVenue ? (
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={card.customVenueLabel}
                        onChange={(e) =>
                          onUpdateCard((cur) => ({ ...cur, customVenueLabel: e.target.value }))
                        }
                        placeholder={`Ghi đè chữ địa điểm (mặc định: ${inheritedVenue || "Địa điểm"})`}
                        maxLength={220}
                        className="h-7 w-full rounded-md border border-slate-200 bg-white px-2.5 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:bg-slate-100"
                      />
                    ) : null}
                  </div>
                );
              }

              if (key === "hotline") {
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2"
                  >
                    <label className="flex min-w-0 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={!canWrite}
                        checked={card.showHotline}
                        onChange={(e) =>
                          onUpdateCard((cur) => ({ ...cur, showHotline: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 shrink-0 rounded accent-teal-600"
                      />
                      <span className="truncate text-xs font-bold text-slate-900">Hotline BTC</span>
                      <span className="truncate text-[11px] text-slate-500">
                        ({draft.registration.hotline?.trim() || "Chưa cấu hình"})
                      </span>
                    </label>
                    {reorderButtons}
                  </div>
                );
              }

              if (key === "email") {
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2"
                  >
                    <label className="flex min-w-0 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={!canWrite}
                        checked={card.showEmail}
                        onChange={(e) =>
                          onUpdateCard((cur) => ({ ...cur, showEmail: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 shrink-0 rounded accent-teal-600"
                      />
                      <span className="truncate text-xs font-bold text-slate-900">Email BTC</span>
                      <span className="truncate text-[11px] text-slate-500">
                        ({draft.registration.email?.trim() || "Chưa cấu hình"})
                      </span>
                    </label>
                    {reorderButtons}
                  </div>
                );
              }

              const badge = customBadgeMap.get(key);
              if (!badge) return null;
              return (
                <div
                  key={key}
                  className="space-y-1.5 rounded-lg border border-teal-200 bg-teal-50/40 p-2.5"
                >
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Chọn icon thẻ"
                      disabled={!canWrite}
                      value={badge.icon}
                      onChange={(e) =>
                        handleUpdateBadge(badge.id, {
                          icon: e.target.value as HsccRegisterCardBadgeIcon,
                        })
                      }
                      className="h-7 rounded-md border border-slate-200 bg-white px-1.5 text-[11px] font-semibold text-slate-800 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                    >
                      {BADGE_ICON_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      disabled={!canWrite}
                      value={badge.text}
                      onChange={(e) =>
                        handleUpdateBadge(badge.id, { text: e.target.value })
                      }
                      placeholder="Nội dung thẻ..."
                      maxLength={120}
                      className="h-7 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-100"
                    />
                    {reorderButtons}
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => handleRemoveBadge(badge.id)}
                      title="Xoá thẻ"
                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={badge.href ?? ""}
                    onChange={(e) =>
                      handleUpdateBadge(badge.id, { href: e.target.value })
                    }
                    placeholder="Link khi bấm vào (tuỳ chọn, VD: https://..., tel:..., mailto:...)"
                    className="h-7 w-full rounded-md border border-slate-200 bg-white px-2.5 text-[11px] text-slate-700 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:bg-slate-100"
                  />
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* 4. Custom Card Colors */}
      {card.visible && !isBannerOnly ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowColorSection((v) => !v)}
              className="flex items-center gap-2 text-left"
            >
              <Palette className="h-4 w-4 text-teal-700" />
              <div>
                <h3 className="text-sm font-black text-slate-950">Màu sắc riêng của Card</h3>
                <p className="text-[11px] text-slate-500">
                  {showColorSection
                    ? "Bấm dấu × cạnh mã màu để dùng lại màu theo Theme sự kiện."
                    : "Mở rộng để tuỳ chỉnh màu nền, gradient, màu chữ và thẻ thông tin."}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setShowColorSection((v) => !v)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
            >
              {showColorSection ? "Thu gọn" : "Mở rộng"}
            </button>
          </div>

          {showColorSection ? (
            <div className="mt-3 space-y-2">
              {card.layout !== "cover_overlay" ? (
                <>
                  <OptionalColorField
                    label="Màu nền Card"
                    value={card.bgColor}
                    fallbackHex="#ffffff"
                    disabled={!canWrite}
                    onChange={(hex) => onUpdateCard((cur) => ({ ...cur, bgColor: hex }))}
                  />
                  <OptionalColorField
                    label="Màu Gradient đích (tuỳ chọn)"
                    value={card.bgGradientTo}
                    fallbackHex={draft.colors.pageBg}
                    disabled={!canWrite}
                    onChange={(hex) =>
                      onUpdateCard((cur) => ({
                        ...cur,
                        bgColor: cur.bgColor || "#ffffff",
                        bgGradientTo: hex,
                      }))
                    }
                  />
                </>
              ) : null}
              <OptionalColorField
                label="Màu viền Card"
                value={card.borderColor}
                fallbackHex={draft.colors.cardBorder}
                disabled={!canWrite}
                onChange={(hex) => onUpdateCard((cur) => ({ ...cur, borderColor: hex }))}
              />
              <OptionalColorField
                label="Màu dòng nhãn nhỏ"
                value={card.eyebrowColor}
                fallbackHex={draft.colors.accentBlue}
                disabled={!canWrite}
                onChange={(hex) => onUpdateCard((cur) => ({ ...cur, eyebrowColor: hex }))}
              />
              <OptionalColorField
                label="Màu tiêu đề chính"
                value={card.titleColor}
                fallbackHex={draft.colors.accentCrimson}
                disabled={!canWrite}
                onChange={(hex) => onUpdateCard((cur) => ({ ...cur, titleColor: hex }))}
              />
              <OptionalColorField
                label="Màu chữ mô tả"
                value={card.subtitleColor}
                fallbackHex="#1f2937"
                disabled={!canWrite}
                onChange={(hex) => onUpdateCard((cur) => ({ ...cur, subtitleColor: hex }))}
              />
              <OptionalColorField
                label="Màu nền thẻ thông tin (Pill)"
                value={card.pillBgColor}
                fallbackHex={draft.colors.pageBg}
                disabled={!canWrite}
                onChange={(hex) => onUpdateCard((cur) => ({ ...cur, pillBgColor: hex }))}
              />
              <OptionalColorField
                label="Màu chữ thẻ thông tin (Pill)"
                value={card.pillTextColor}
                fallbackHex={draft.colors.primaryDark}
                disabled={!canWrite}
                onChange={(hex) => onUpdateCard((cur) => ({ ...cur, pillTextColor: hex }))}
              />

              <button
                type="button"
                disabled={!canWrite}
                onClick={resetCustomColors}
                className="mt-1 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Khôi phục màu theo Theme sự kiện
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
