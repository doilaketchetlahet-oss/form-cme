"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Loader2,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  createItemId,
  getContrastRatio,
  isWcagAaContrast,
  LANDING_FONT_PAIRINGS,
  LANDING_PRESET_LIST,
  MAX_CUSTOM_CSS_CHARS,
  pickReadableForeground,
  type LandingButtonStyle,
  type LandingConfig,
  type LandingDensity,
  type LandingFontPairingId,
  type LandingNavbarConfig,
  type LandingPresetId,
  type LandingRadiusScale,
  type LandingTheme,
  type LandingThemeColors,
} from "@/lib/landing";
import { useConfirm } from "@/lib/ui/confirm";

export interface ThemePanelProps {
  config: LandingConfig;
  readOnly: boolean;
  onApplyPreset: (presetId: LandingPresetId, mode: "theme_only" | "full_layout") => void;
  onUpdateTheme: (patch: Partial<LandingTheme>) => void;
  onUpdateThemeColors: (patch: Partial<LandingThemeColors>) => void;
  onUpdateNavbar: (patch: Partial<LandingNavbarConfig>) => void;
  onSetCustomCss: (css: string) => void;
  onUploadAsset: (file: File, slot?: string) => Promise<string>;
}

const COLOR_FIELDS: { key: keyof LandingThemeColors; label: string }[] = [
  { key: "primary", label: "Màu chủ đạo" },
  { key: "primaryFg", label: "Chữ trên màu chính" },
  { key: "accent", label: "Màu điểm nhấn" },
  { key: "accentFg", label: "Chữ trên điểm nhấn" },
  { key: "background", label: "Nền trang" },
  { key: "surface", label: "Nền thẻ (Surface)" },
  { key: "surfaceAlt", label: "Nền phụ (Alt)" },
  { key: "text", label: "Màu chữ chính" },
  { key: "muted", label: "Màu chữ phụ" },
  { key: "border", label: "Màu viền" },
];

const RADIUS_OPTIONS: { value: LandingRadiusScale; label: string }[] = [
  { value: "none", label: "Vuông" },
  { value: "sm", label: "Nhẹ" },
  { value: "md", label: "Vừa" },
  { value: "lg", label: "Bo lớn" },
  { value: "full", label: "Tròn" },
];

const DENSITY_OPTIONS: { value: LandingDensity; label: string }[] = [
  { value: "compact", label: "Gọn" },
  { value: "comfortable", label: "Cân đối" },
  { value: "spacious", label: "Thoáng" },
];

const BUTTON_STYLE_OPTIONS: { value: LandingButtonStyle; label: string }[] = [
  { value: "solid", label: "Đậm" },
  { value: "outline", label: "Viền" },
  { value: "soft", label: "Mềm" },
  { value: "pill", label: "Bo viên" },
];

function StudioToggle({
  checked,
  disabled,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-1">
      <span className="min-w-0">
        <span className="block text-xs font-medium text-slate-800">{label}</span>
        {hint && <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
        style={{ backgroundColor: checked ? "#0284c7" : "#cbd5e1" }}
      >
        <span
          className="inline-block h-3.5 w-3.5 rounded-full shadow-xs transition-transform"
          style={{
            backgroundColor: "#ffffff",
            transform: checked ? "translateX(19px)" : "translateX(3px)",
          }}
        />
      </button>
    </label>
  );
}

function LogoUploadControl({
  label,
  value,
  disabled,
  onChange,
  onUpload,
}: {
  label: string;
  value?: string | null;
  disabled?: boolean;
  onChange: (url: string | null) => void;
  onUpload: (file: File) => Promise<string>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const url = await onUpload(file);
      onChange(url);
      toast.success(`Đã tải lên ${label.toLowerCase()}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tải ảnh thất bại.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <span className="block text-[11px] font-medium text-slate-600">{label}</span>
      <div className="flex items-center gap-1.5">
        <input
          type="url"
          disabled={disabled}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value.trim() || null)}
          placeholder="https://... hoặc tải ảnh"
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
        />
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => void handleFile(e)}
        />
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
          title="Tải ảnh logo lên"
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
        </button>
        {value && !disabled && (
          <button
            type="button"
            onClick={() => onChange(null)}
            title="Xóa ảnh"
            aria-label={`Xóa ${label}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600"
          >
            <X size={13} />
          </button>
        )}
      </div>
      {value && (
        <div className="flex h-12 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 px-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt={label} className="max-h-9 max-w-full object-contain" />
        </div>
      )}
    </div>
  );
}

export function ThemePanel({
  config,
  readOnly,
  onApplyPreset,
  onUpdateTheme,
  onUpdateThemeColors,
  onUpdateNavbar,
  onSetCustomCss,
  onUploadAsset,
}: ThemePanelProps) {
  const confirm = useConfirm();
  const [cssOpen, setCssOpen] = useState(Boolean(config.customCss?.trim()));

  const { theme, navbar } = config;
  const { colors } = theme;

  const contrastChecks = [
    {
      label: "Chữ / Nền",
      fg: colors.text,
      bg: colors.background,
      ratio: getContrastRatio(colors.text, colors.background),
      pass: isWcagAaContrast(colors.text, colors.background),
    },
    {
      label: "Nút chính",
      fg: colors.primaryFg,
      bg: colors.primary,
      ratio: getContrastRatio(colors.primaryFg, colors.primary),
      pass: isWcagAaContrast(colors.primaryFg, colors.primary),
    },
    {
      label: "Nút nhấn",
      fg: colors.accentFg,
      bg: colors.accent,
      ratio: getContrastRatio(colors.accentFg, colors.accent),
      pass: isWcagAaContrast(colors.accentFg, colors.accent),
    },
    {
      label: "Chữ phụ / Thẻ",
      fg: colors.muted,
      bg: colors.surface,
      ratio: getContrastRatio(colors.muted, colors.surface),
      pass: isWcagAaContrast(colors.muted, colors.surface),
    },
  ];
  const hasContrastWarning = contrastChecks.some((c) => !c.pass);

  const handleModeSwitch = (nextMode: "light" | "dark") => {
    if (readOnly || theme.mode === nextMode) return;
    if (nextMode === "dark") {
      onUpdateTheme({
        mode: "dark",
        colors: {
          ...colors,
          background: "#0B1120",
          surface: "#131C2E",
          surfaceAlt: "#1B263B",
          text: "#F1F5F9",
          muted: "#A3B3C9",
          border: "#273549",
          primaryFg: pickReadableForeground(colors.primary, "#FFFFFF", "#0B1120"),
          accentFg: pickReadableForeground(colors.accent, "#FFFFFF", "#0B1120"),
        },
      });
    } else {
      onUpdateTheme({
        mode: "light",
        colors: {
          ...colors,
          background: "#F8FAFC",
          surface: "#FFFFFF",
          surfaceAlt: "#EFF6FA",
          text: "#0F172A",
          muted: "#475569",
          border: "#DCE7F0",
          primaryFg: pickReadableForeground(colors.primary, "#FFFFFF", "#0F172A"),
          accentFg: pickReadableForeground(colors.accent, "#FFFFFF", "#0F172A"),
        },
      });
    }
  };

  const handleAutoFixContrast = () => {
    if (readOnly) return;
    const isDark = theme.mode === "dark";
    onUpdateThemeColors({
      primaryFg: pickReadableForeground(colors.primary, "#FFFFFF", "#0F172A"),
      accentFg: pickReadableForeground(colors.accent, "#FFFFFF", "#0F172A"),
      text: pickReadableForeground(colors.background, "#F8FAFC", "#0F172A"),
      muted: isDark ? "#B4BDCE" : "#475569",
    });
    toast.success("Đã tự động cân bằng độ tương phản chữ chuẩn WCAG AA.");
  };

  const handlePresetClick = async (presetId: LandingPresetId, mode: "theme_only" | "full_layout") => {
    if (readOnly) return;
    if (mode === "full_layout") {
      const ok = await confirm({
        title: "Áp dụng cả bố cục mẫu?",
        description:
          "Danh sách các khối hiện tại sẽ được thay bằng bố cục mặc định của mẫu này (logo, SEO và form đăng ký chính được giữ lại). Bạn có thể Hoàn tác (Ctrl+Z) nếu cần.",
        confirmText: "Áp dụng bố cục mẫu",
        cancelText: "Hủy",
      });
      if (!ok) return;
    }
    onApplyPreset(presetId, mode);
    toast.success(mode === "theme_only" ? "Đã cập nhật bảng màu & phông chữ." : "Đã áp dụng toàn bộ bố cục mẫu.");
  };

  const handleAddCustomNavLink = () => {
    if (readOnly) return;
    onUpdateNavbar({
      customLinks: [
        ...navbar.customLinks,
        { id: createItemId("nav"), label: "Liên kết mới", href: "#gioi-thieu" },
      ],
    });
  };

  const handleUpdateNavLink = (id: string, patch: { label?: string; href?: string }) => {
    if (readOnly) return;
    onUpdateNavbar({
      customLinks: navbar.customLinks.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    });
  };

  const handleDeleteNavLink = (id: string) => {
    if (readOnly) return;
    onUpdateNavbar({
      customLinks: navbar.customLinks.filter((item) => item.id !== id),
    });
  };

  return (
    <div className="h-full overflow-y-auto px-3 py-3">
      <div className="space-y-5 pb-6">
        {/* 1. Curated Preset Gallery */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Bộ giao diện mẫu
            </h3>
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-700">
              <Sparkles size={11} />5 mẫu chuẩn AA
            </span>
          </div>

          <div className="space-y-2">
            {LANDING_PRESET_LIST.map((preset) => {
              const active = config.presetId === preset.id;
              return (
                <div
                  key={preset.id}
                  className={`rounded-xl border p-2.5 transition-colors ${
                    active
                      ? "border-sky-500 bg-sky-50/50 ring-1 ring-sky-500/20"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-slate-900">
                          {preset.name}
                        </span>
                        {active && (
                          <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[9px] font-semibold text-on-brand">
                            Đang chọn
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">{preset.tagline}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 pt-0.5">
                      {preset.previewSwatches.map((hex, i) => (
                        <span
                          key={`${preset.id}-sw-${i}`}
                          className="h-3.5 w-3.5 rounded-full border border-slate-300/90"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                  {!readOnly && (
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handlePresetClick(preset.id, "theme_only")}
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800"
                      >
                        Áp dụng màu & font
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePresetClick(preset.id, "full_layout")}
                        className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900"
                      >
                        Cả bố cục mẫu
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 2. Light / Dark Mode */}
        <section className="space-y-2 border-t border-slate-100 pt-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Chế độ sáng / tối
          </h3>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              disabled={readOnly}
              onClick={() => handleModeSwitch("light")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                theme.mode === "light"
                  ? "bg-white text-sky-700 shadow-xs ring-1 ring-slate-200"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Sun size={14} />
              Nền sáng
            </button>
            <button
              type="button"
              disabled={readOnly}
              onClick={() => handleModeSwitch("dark")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                theme.mode === "dark"
                  ? "bg-slate-900 text-on-brand shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Moon size={14} />
              Nền tối
            </button>
          </div>
        </section>

        {/* 3. Palette + WCAG AA Contrast Checker */}
        <section className="space-y-2.5 border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Bảng màu & Tương phản AA
            </h3>
            {hasContrastWarning && !readOnly && (
              <button
                type="button"
                onClick={handleAutoFixContrast}
                className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
              >
                <Wand2 size={11} />
                Tự cân bằng
              </button>
            )}
          </div>

          {/* Live WCAG AA Badges */}
          <div className="grid grid-cols-2 gap-1.5">
            {contrastChecks.map((item) => (
              <div
                key={item.label}
                className={`flex items-center justify-between rounded-lg border px-2 py-1.5 text-[11px] ${
                  item.pass
                    ? "border-emerald-200/80 bg-emerald-50/70 text-emerald-800"
                    : "border-amber-300 bg-amber-50 text-amber-900"
                }`}
              >
                <span className="truncate font-medium">{item.label}</span>
                <span className="ml-1 inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] font-semibold tabular-nums">
                  {item.pass ? <Check size={11} /> : <AlertTriangle size={11} />}
                  {item.ratio.toFixed(1)}:1
                </span>
              </div>
            ))}
          </div>

          {/* 10 Color Pickers */}
          <div className="grid grid-cols-2 gap-2">
            {COLOR_FIELDS.map(({ key, label }) => {
              const val = colors[key];
              return (
                <label
                  key={key}
                  className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2"
                >
                  <span className="truncate text-[11px] font-medium text-slate-600">{label}</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      disabled={readOnly}
                      value={/^#[0-9a-fA-F]{6}$/.test(val) ? val : "#0F4C5C"}
                      onChange={(e) => onUpdateThemeColors({ [key]: e.target.value })}
                      className="h-6 w-7 shrink-0 cursor-pointer rounded border border-slate-200 bg-transparent p-0 disabled:cursor-not-allowed"
                    />
                    <input
                      type="text"
                      disabled={readOnly}
                      value={val}
                      onChange={(e) => onUpdateThemeColors({ [key]: e.target.value })}
                      className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] uppercase text-slate-800 focus:border-sky-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                </label>
              );
            })}
          </div>
        </section>

        {/* 4. Vietnamese Font Pairing Selector */}
        <section className="space-y-2 border-t border-slate-100 pt-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Cặp phông chữ tiếng Việt
          </h3>
          <div className="space-y-1.5">
            {(Object.keys(LANDING_FONT_PAIRINGS) as LandingFontPairingId[]).map((id) => {
              const meta = LANDING_FONT_PAIRINGS[id];
              const active = theme.fontPairing === id;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={readOnly}
                  onClick={() => onUpdateTheme({ fontPairing: id })}
                  className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                    active
                      ? "border-sky-500 bg-sky-50/60 ring-1 ring-sky-500/20"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  } disabled:cursor-not-allowed`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{meta.label}</span>
                    {active && <Check size={14} className="shrink-0 text-sky-600" />}
                  </div>
                  <p
                    className="mt-1 truncate text-sm font-semibold text-slate-800"
                    style={{ fontFamily: meta.headingStack }}
                  >
                    {meta.sampleHeadline}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{meta.description}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. Radius, Spacing Density, Button Style & Animations */}
        <section className="space-y-3 border-t border-slate-100 pt-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Bo góc, mật độ & nút bấm
          </h3>

          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-slate-600">Độ bo góc</span>
            <div className="grid grid-cols-5 gap-1">
              {RADIUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={readOnly}
                  onClick={() => onUpdateTheme({ radius: opt.value })}
                  className={`rounded-lg border py-1.5 text-[11px] font-medium transition-colors ${
                    theme.radius === opt.value
                      ? "border-sky-500 bg-sky-50 font-semibold text-sky-800"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-slate-600">
              Khoảng thở giữa các khối
            </span>
            <div className="grid grid-cols-3 gap-1">
              {DENSITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={readOnly}
                  onClick={() => onUpdateTheme({ density: opt.value })}
                  className={`rounded-lg border py-1.5 text-[11px] font-medium transition-colors ${
                    theme.density === opt.value
                      ? "border-sky-500 bg-sky-50 font-semibold text-sky-800"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-slate-600">Kiểu nút bấm CTA</span>
            <div className="grid grid-cols-4 gap-1">
              {BUTTON_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={readOnly}
                  onClick={() => onUpdateTheme({ buttonStyle: opt.value })}
                  className={`rounded-lg border py-1.5 text-[11px] font-medium transition-colors ${
                    theme.buttonStyle === opt.value
                      ? "border-sky-500 bg-sky-50 font-semibold text-sky-800"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <StudioToggle
            label="Hiệu ứng xuất hiện khi cuộn"
            hint="Tự động tắt nếu thiết bị khách bật giảm chuyển động."
            checked={theme.animationsEnabled}
            disabled={readOnly}
            onChange={(animationsEnabled) => onUpdateTheme({ animationsEnabled })}
          />
        </section>

        {/* 6. Navbar Editor */}
        <section className="space-y-2.5 border-t border-slate-100 pt-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Thanh điều hướng (Navbar)
          </h3>

          <StudioToggle
            label="Hiển thị thanh điều hướng"
            checked={navbar.enabled}
            disabled={readOnly}
            onChange={(enabled) => onUpdateNavbar({ enabled })}
          />

          {navbar.enabled && (
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <StudioToggle
                label="Ghim thanh điều hướng khi cuộn"
                checked={navbar.sticky}
                disabled={readOnly}
                onChange={(sticky) => onUpdateNavbar({ sticky })}
              />
              <StudioToggle
                label="Trong suốt trên phần Hero"
                checked={navbar.transparentOnHero}
                disabled={readOnly}
                onChange={(transparentOnHero) => onUpdateNavbar({ transparentOnHero })}
              />

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600">
                  Tên thương hiệu / Hội nghị
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={navbar.brandName}
                  onChange={(e) => onUpdateNavbar({ brandName: e.target.value })}
                  placeholder="VD: Hội nghị Tim mạch 2026"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-50"
                />
              </div>

              <LogoUploadControl
                label="Logo chính (Ban Tổ chức)"
                value={navbar.logoUrl}
                disabled={readOnly}
                onChange={(logoUrl) => onUpdateNavbar({ logoUrl })}
                onUpload={(file) => onUploadAsset(file, "logo")}
              />

              <LogoUploadControl
                label="Logo phụ (Đơn vị đồng tổ chức / Hiệp hội)"
                value={navbar.secondaryLogoUrl}
                disabled={readOnly}
                onChange={(secondaryLogoUrl) => onUpdateNavbar({ secondaryLogoUrl })}
                onUpload={(file) => onUploadAsset(file, "logo")}
              />

              <StudioToggle
                label="Tự động đồng bộ menu từ các khối"
                hint="Lấy mục menu từ các khối đang hiện có nhãn điều hướng."
                checked={navbar.autoSyncNav}
                disabled={readOnly}
                onChange={(autoSyncNav) => onUpdateNavbar({ autoSyncNav })}
              />

              {/* Custom Nav Links */}
              <div className="space-y-1.5 border-t border-slate-200/80 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-600">
                    Liên kết menu bổ sung ({navbar.customLinks.length})
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={handleAddCustomNavLink}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-50"
                    >
                      <Plus size={11} />
                      Thêm
                    </button>
                  )}
                </div>
                {navbar.customLinks.map((link) => (
                  <div
                    key={link.id}
                    className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1.5"
                  >
                    <input
                      type="text"
                      disabled={readOnly}
                      value={link.label}
                      onChange={(e) => handleUpdateNavLink(link.id, { label: e.target.value })}
                      placeholder="Nhãn"
                      className="w-24 rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      disabled={readOnly}
                      value={link.href}
                      onChange={(e) => handleUpdateNavLink(link.id, { href: e.target.value })}
                      placeholder="#chuong-trinh hoặc https://..."
                      className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => handleDeleteNavLink(link.id)}
                        aria-label="Xóa liên kết"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Navbar CTA */}
              <div className="space-y-2 border-t border-slate-200/80 pt-2">
                <StudioToggle
                  label="Hiện nút CTA trên thanh menu"
                  checked={navbar.showCta}
                  disabled={readOnly}
                  onChange={(showCta) => onUpdateNavbar({ showCta })}
                />
                {navbar.showCta && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      disabled={readOnly}
                      value={navbar.ctaLabel}
                      onChange={(e) => onUpdateNavbar({ ctaLabel: e.target.value })}
                      placeholder="Đăng ký ngay"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      disabled={readOnly}
                      value={navbar.ctaHref}
                      onChange={(e) => onUpdateNavbar({ ctaHref: e.target.value })}
                      placeholder="#dang-ky"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 7. Collapsible Scoped Custom CSS */}
        <section className="border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => setCssOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <Code2 size={13} />
              CSS tùy chỉnh nâng cao
            </span>
            {cssOpen ? (
              <ChevronDown size={14} className="text-slate-400" />
            ) : (
              <ChevronRight size={14} className="text-slate-400" />
            )}
          </button>

          {cssOpen && (
            <div className="mt-2 space-y-1.5">
              <textarea
                rows={6}
                disabled={readOnly}
                value={config.customCss ?? ""}
                maxLength={MAX_CUSTOM_CSS_CHARS}
                onChange={(e) => onSetCustomCss(e.target.value)}
                placeholder={`.hero-title {\n  letter-spacing: -0.02em;\n}`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] leading-relaxed text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none disabled:opacity-60"
              />
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>Tự động cô lập trong [data-lp-root] và chặn @import/script.</span>
                <span className="tabular-nums">
                  {(config.customCss ?? "").length}/{MAX_CUSTOM_CSS_CHARS}
                </span>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
