"use client";

import React, { useId, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { LANDING_ICON_OPTIONS, LandingIcon } from "@/lib/landing/icons";
import type { LandingCtaLink, LandingIconName } from "@/lib/landing/types";

// ─── Shared Input Styling Constants ──────────────────────────────────────────

export const STUDIO_INPUT_CLASS =
  "w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13px] leading-snug text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500";

export const STUDIO_LABEL_CLASS =
  "block text-[12px] font-medium text-slate-800 leading-tight";

export const STUDIO_HINT_CLASS =
  "mt-1 text-[11px] leading-relaxed text-slate-500";

// ─── Section Group Card ──────────────────────────────────────────────────────

export interface InspectorGroupProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  defaultOpen?: boolean;
  collapsible?: boolean;
  children: React.ReactNode;
}

export function InspectorGroup({
  title,
  description,
  action,
  defaultOpen = true,
  collapsible = false,
  children,
}: InspectorGroupProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5">
        {collapsible ? (
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
            aria-expanded={open}
          >
            {open ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            )}
            <div className="min-w-0">
              <h3 className="truncate text-[12px] font-semibold tracking-tight text-slate-900">
                {title}
              </h3>
              {description && (
                <p className="truncate text-[11px] text-slate-500">{description}</p>
              )}
            </div>
          </button>
        ) : (
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[12px] font-semibold tracking-tight text-slate-900">
              {title}
            </h3>
            {description && (
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{description}</p>
            )}
          </div>
        )}
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {(!collapsible || open) && (
        <div className="space-y-3 p-3">{children}</div>
      )}
    </section>
  );
}

// ─── TextField ───────────────────────────────────────────────────────────────

export interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  type?: "text" | "url" | "email" | "tel";
  maxLength?: number;
  disabled?: boolean;
  prefix?: string;
  onBlur?: () => void;
  rightSlot?: React.ReactNode;
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  hint,
  type = "text",
  maxLength,
  disabled,
  prefix,
  onBlur,
  rightSlot,
}: TextFieldProps) {
  const id = useId();
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={id} className={STUDIO_LABEL_CLASS}>
          {label}
        </label>
        {rightSlot}
      </div>
      <div className="relative flex items-center">
        {prefix && (
          <span className="pointer-events-none absolute left-2.5 select-none text-[13px] font-medium text-slate-500">
            {prefix}
          </span>
        )}
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={placeholder}
          maxLength={maxLength}
          disabled={disabled}
          className={`${STUDIO_INPUT_CLASS} h-9 ${prefix ? "pl-6" : ""}`}
        />
      </div>
      {hint && <p className={STUDIO_HINT_CLASS}>{hint}</p>}
    </div>
  );
}

// ─── TextAreaField ───────────────────────────────────────────────────────────

export interface TextAreaFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  rows?: number;
  maxLength?: number;
  disabled?: boolean;
}

export function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  hint,
  rows = 3,
  maxLength,
  disabled,
}: TextAreaFieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={`${STUDIO_LABEL_CLASS} mb-1`}>
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        maxLength={maxLength}
        disabled={disabled}
        className={`${STUDIO_INPUT_CLASS} resize-y`}
      />
      {hint && <p className={STUDIO_HINT_CLASS}>{hint}</p>}
    </div>
  );
}

// ─── SelectField ─────────────────────────────────────────────────────────────

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  hint?: string;
  disabled?: boolean;
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder,
  hint,
  disabled,
}: SelectFieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={`${STUDIO_LABEL_CLASS} mb-1`}>
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className={`${STUDIO_INPUT_CLASS} admin-dark-select h-9 appearance-none pr-8`}
        >
          {placeholder !== undefined && (
            <option value="">{placeholder}</option>
          )}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
      </div>
      {hint && <p className={STUDIO_HINT_CLASS}>{hint}</p>}
    </div>
  );
}

// ─── SegmentedControl ────────────────────────────────────────────────────────

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
  icon?: React.ReactNode;
}

export interface SegmentedControlProps<T extends string | number> {
  label?: string;
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  hint?: string;
}

export function SegmentedControl<T extends string | number>({
  label,
  value,
  onChange,
  options,
  hint,
}: SegmentedControlProps<T>) {
  return (
    <div>
      {label && <span className={`${STUDIO_LABEL_CLASS} mb-1.5`}>{label}</span>}
      <div
        role="radiogroup"
        aria-label={label}
        className="grid gap-1 rounded-lg border border-slate-200/80 bg-slate-100/90 p-1"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))` }}
      >
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={String(opt.value)}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.value)}
              className={`flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[12px] leading-tight transition-all ${
                active
                  ? "bg-white font-semibold text-[#0284C7] shadow-xs ring-1 ring-slate-200/90"
                  : "font-medium text-slate-600 hover:bg-white/60 hover:text-slate-900"
              }`}
            >
              {opt.icon}
              <span className="truncate">{opt.label}</span>
            </button>
          );
        })}
      </div>
      {hint && <p className={STUDIO_HINT_CLASS}>{hint}</p>}
    </div>
  );
}

// ─── VariantCardsField ───────────────────────────────────────────────────────

export interface VariantCardOption<T extends string> {
  value: T;
  label: string;
  description?: string;
}

export interface VariantCardsFieldProps<T extends string> {
  label?: string;
  value: T;
  onChange: (value: T) => void;
  options: VariantCardOption<T>[];
  columns?: 2 | 3;
}

export function VariantCardsField<T extends string>({
  label = "Kiểu hiển thị",
  value,
  onChange,
  options,
  columns = 2,
}: VariantCardsFieldProps<T>) {
  return (
    <div>
      {label && <span className={`${STUDIO_LABEL_CLASS} mb-1.5`}>{label}</span>}
      <div
        role="radiogroup"
        aria-label={label}
        className={`grid gap-1.5 ${columns === 3 ? "grid-cols-3" : "grid-cols-2"}`}
      >
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.value)}
              className={`group relative rounded-lg border px-2.5 py-2 text-left transition-all ${
                active
                  ? "border-[#0284C7] bg-sky-50/70 ring-1 ring-[#0284C7]/25"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`truncate text-[12px] font-semibold ${
                    active ? "text-[#0284C7]" : "text-slate-800"
                  }`}
                >
                  {opt.label}
                </span>
                {active && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#0284C7]" />
                )}
              </div>
              {opt.description && (
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                  {opt.description}
                </p>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── ToggleField ─────────────────────────────────────────────────────────────

export interface ToggleFieldProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function ToggleField({
  label,
  description,
  checked,
  onChange,
  disabled,
}: ToggleFieldProps) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-3 py-0.5">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer select-none">
        <span className="block text-[12px] font-medium text-slate-800 leading-snug">
          {label}
        </span>
        {description && (
          <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">
            {description}
          </span>
        )}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 disabled:cursor-not-allowed disabled:opacity-50 ${
          checked ? "bg-[#0284C7]" : "bg-slate-200"
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full shadow-xs transition-transform ${
            checked ? "translate-x-[18px]" : "translate-x-[2px]"
          }`}
          style={{ backgroundColor: "#ffffff" }}
        />
      </button>
    </div>
  );
}

// ─── ColorField ──────────────────────────────────────────────────────────────

const HEX_SHORT_OR_FULL_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  fallback?: string;
  hint?: string;
  presets?: string[];
}

function normalizeColorForPicker(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

export function ColorField({
  label,
  value,
  onChange,
  fallback = "#0F4C5C",
  hint,
  presets,
}: ColorFieldProps) {
  const id = useId();
  const safeHex = normalizeColorForPicker(value || fallback, fallback);

  return (
    <div>
      <label htmlFor={id} className={`${STUDIO_LABEL_CLASS} mb-1`}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <label className="relative flex h-9 w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs">
          <span
            className="h-6 w-6 rounded-md border border-slate-900/10"
            style={{ backgroundColor: safeHex }}
          />
          <input
            type="color"
            value={safeHex}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            aria-label={`Chọn màu cho ${label}`}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next);
          }}
          onBlur={() => {
            const trimmed = value.trim();
            if (!HEX_SHORT_OR_FULL_RE.test(trimmed)) {
              onChange(safeHex.toUpperCase());
            } else {
              onChange(trimmed.toUpperCase());
            }
          }}
          placeholder={fallback}
          maxLength={9}
          className={`${STUDIO_INPUT_CLASS} h-9 font-mono text-[12px] uppercase`}
        />
      </div>
      {presets && presets.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {presets.map((presetHex) => {
            const isActive = safeHex.toLowerCase() === presetHex.toLowerCase();
            return (
              <button
                key={presetHex}
                type="button"
                title={presetHex}
                aria-label={`Màu nhanh ${presetHex}`}
                onClick={() => onChange(presetHex)}
                className={`h-5 w-5 rounded-md border transition-transform hover:scale-110 ${
                  isActive
                    ? "border-[#0284C7] ring-2 ring-[#0284C7]/30"
                    : "border-slate-300"
                }`}
                style={{ backgroundColor: presetHex }}
              />
            );
          })}
        </div>
      )}
      {hint && <p className={STUDIO_HINT_CLASS}>{hint}</p>}
    </div>
  );
}

// ─── NumberField ─────────────────────────────────────────────────────────────

export interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  hint?: string;
  showSlider?: boolean;
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  hint,
  showSlider = false,
}: NumberFieldProps) {
  const id = useId();
  const safeValue = Number.isFinite(value) ? value : (min ?? 0);

  const clampAndEmit = (raw: number) => {
    if (!Number.isFinite(raw)) return;
    let next = raw;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    onChange(next);
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={id} className={STUDIO_LABEL_CLASS}>
          {label}
        </label>
        {showSlider && (
          <span className="text-[12px] font-semibold tabular-nums text-[#0284C7]">
            {safeValue}
            {suffix ?? ""}
          </span>
        )}
      </div>
      {showSlider ? (
        <div className="flex items-center gap-2.5">
          <input
            type="range"
            min={min ?? 0}
            max={max ?? 100}
            step={step}
            value={safeValue}
            onChange={(e) => clampAndEmit(Number(e.target.value))}
            aria-label={label}
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-200 accent-[#0284C7]"
          />
          <div className="relative w-18 shrink-0">
            <input
              id={id}
              type="number"
              min={min}
              max={max}
              step={step}
              value={safeValue}
              onChange={(e) => clampAndEmit(Number(e.target.value))}
              className={`${STUDIO_INPUT_CLASS} h-8 px-2 text-right tabular-nums ${suffix ? "pr-6" : ""}`}
            />
            {suffix && (
              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-500">
                {suffix}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="relative">
          <input
            id={id}
            type="number"
            min={min}
            max={max}
            step={step}
            value={safeValue}
            onChange={(e) => clampAndEmit(Number(e.target.value))}
            className={`${STUDIO_INPUT_CLASS} h-9 tabular-nums ${suffix ? "pr-10" : ""}`}
          />
          {suffix && (
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-slate-500">
              {suffix}
            </span>
          )}
        </div>
      )}
      {hint && <p className={STUDIO_HINT_CLASS}>{hint}</p>}
    </div>
  );
}

// ─── DateTimeIsoField (Vietnam GMT+7) ────────────────────────────────────────

function isoToVietnamLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const vnDate = new Date(ms + 7 * 3600 * 1000);
  const yyyy = vnDate.getUTCFullYear();
  const mm = String(vnDate.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(vnDate.getUTCDate()).padStart(2, "0");
  const hh = String(vnDate.getUTCHours()).padStart(2, "0");
  const mi = String(vnDate.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

function vietnamLocalInputToIso(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00+07:00`;
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

export interface DateTimeIsoFieldProps {
  label: string;
  value: string | null | undefined;
  onChange: (iso: string | null) => void;
  hint?: string;
}

export function DateTimeIsoField({
  label,
  value,
  onChange,
  hint = "Múi giờ Việt Nam (GMT+7)",
}: DateTimeIsoFieldProps) {
  const id = useId();
  const localVal = isoToVietnamLocalInput(value);

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={id} className={STUDIO_LABEL_CLASS}>
          {label}
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-[11px] font-medium text-slate-500 hover:text-rose-600"
          >
            Xóa mốc giờ
          </button>
        )}
      </div>
      <input
        id={id}
        type="datetime-local"
        value={localVal}
        onChange={(e) => onChange(vietnamLocalInputToIso(e.target.value))}
        className={`${STUDIO_INPUT_CLASS} h-9`}
      />
      {hint && <p className={STUDIO_HINT_CLASS}>{hint}</p>}
    </div>
  );
}

// ─── ImageUploadField (Supports Images & PDF Brochure/Documents) ─────────────

function formatBytesLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export interface ImageUploadFieldProps {
  label: string;
  value: string | null | undefined;
  onChange: (url: string | null) => void;
  onUploadAsset?: (file: File, slot?: string) => Promise<string>;
  slot?: string;
  kind?: "image" | "pdf";
  accept?: string;
  placeholder?: string;
  hint?: string;
  onUploadedFileMeta?: (meta: { name: string; sizeLabel: string }) => void;
}

export function ImageUploadField({
  label,
  value,
  onChange,
  onUploadAsset,
  slot = "section",
  kind = "image",
  accept,
  placeholder,
  hint,
  onUploadedFileMeta,
}: ImageUploadFieldProps) {
  const id = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewFailedUrl, setPreviewFailedUrl] = useState<string | null>(null);

  const currentUrl = (value ?? "").trim();
  const isPdf = kind === "pdf";
  const resolvedAccept = accept ?? (isPdf ? "application/pdf,.pdf" : "image/png,image/jpeg,image/webp,image/gif");

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !onUploadAsset) return;

    setErrorMsg(null);
    setUploading(true);
    try {
      const uploadedUrl = await onUploadAsset(file, slot);
      if (uploadedUrl) {
        setPreviewFailedUrl(null);
        onChange(uploadedUrl);
        onUploadedFileMeta?.({
          name: file.name.replace(/\.[^/.]+$/, ""),
          sizeLabel: formatBytesLabel(file.size),
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : isPdf
            ? "Tải tệp PDF thất bại. Vui lòng thử lại."
            : "Tải ảnh thất bại. Vui lòng thử lại.";
      setErrorMsg(msg);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={id} className={STUDIO_LABEL_CLASS}>
          {label}
        </label>
        {currentUrl && (
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setPreviewFailedUrl(null);
              onChange(null);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-700"
          >
            <X className="h-3 w-3" />
            Gỡ bỏ
          </button>
        )}
      </div>

      {/* Preview box */}
      {currentUrl && (
        <div className="mb-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
          {isPdf ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-sky-50 text-[#0284C7]">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-medium text-slate-800">
                    Tài liệu PDF đã đính kèm
                  </p>
                  <p className="truncate text-[11px] text-slate-500">{currentUrl}</p>
                </div>
              </div>
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:border-[#0284C7] hover:text-[#0284C7]"
                title="Mở tệp trong tab mới"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          ) : (
            <div className="relative h-28 w-full bg-slate-100">
              {previewFailedUrl === currentUrl ? (
                <div className="flex h-full flex-col items-center justify-center gap-1 px-3 text-center text-[11px] text-slate-500">
                  <ImageIcon className="h-5 w-5 text-slate-400" />
                  <span>Không tải được ảnh xem trước từ liên kết này</span>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={currentUrl}
                  alt={label}
                  onError={() => setPreviewFailedUrl(currentUrl)}
                  className="h-full w-full object-contain p-1"
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* Upload + URL paste row */}
      <div className="flex items-center gap-1.5">
        {onUploadAsset && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept={resolvedAccept}
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-800 transition-colors hover:border-[#0284C7] hover:bg-sky-50/70 hover:text-[#0284C7] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0284C7]" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>{uploading ? "Đang tải..." : isPdf ? "Tải PDF" : "Tải ảnh"}</span>
            </button>
          </>
        )}
        <input
          id={id}
          type="url"
          value={value ?? ""}
          onChange={(e) => {
            setErrorMsg(null);
            setPreviewFailedUrl(null);
            const next = e.target.value;
            onChange(next.trim() ? next : null);
          }}
          placeholder={
            placeholder ??
            (isPdf ? "Hoặc dán liên kết PDF (https://...)" : "Hoặc dán URL ảnh (https://...)")
          }
          className={`${STUDIO_INPUT_CLASS} h-9 min-w-0 flex-1`}
        />
      </div>

      {errorMsg && (
        <p className="mt-1 text-[11px] font-medium text-rose-600" role="alert">
          {errorMsg}
        </p>
      )}
      {hint && <p className={STUDIO_HINT_CLASS}>{hint}</p>}
    </div>
  );
}

// ─── IconPickerField ─────────────────────────────────────────────────────────

export interface IconPickerFieldProps {
  label: string;
  value: LandingIconName;
  onChange: (icon: LandingIconName) => void;
  hint?: string;
}

export function IconPickerField({
  label,
  value,
  onChange,
  hint,
}: IconPickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selectedMeta = useMemo(
    () => LANDING_ICON_OPTIONS.find((item) => item.name === value) ?? LANDING_ICON_OPTIONS[0],
    [value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return LANDING_ICON_OPTIONS;
    return LANDING_ICON_OPTIONS.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.name.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <div>
      <span className={`${STUDIO_LABEL_CLASS} mb-1`}>{label}</span>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] text-slate-900 transition-colors hover:border-slate-300 focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/15"
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sky-50 text-[#0284C7]">
            <LandingIcon name={value} size={15} />
          </span>
          <span className="truncate font-medium">{selectedMeta.label}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50/80 p-2">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm biểu tượng..."
              className={`${STUDIO_INPUT_CLASS} h-8 pl-8 text-[12px]`}
            />
          </div>
          <div className="grid max-h-44 grid-cols-4 gap-1 overflow-y-auto pr-0.5">
            {filtered.map((opt) => {
              const active = opt.name === value;
              return (
                <button
                  key={opt.name}
                  type="button"
                  title={opt.label}
                  onClick={() => {
                    onChange(opt.name);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={`flex flex-col items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-center transition-colors ${
                    active
                      ? "border-[#0284C7] bg-sky-50 text-[#0284C7]"
                      : "border-transparent bg-white text-slate-700 hover:border-slate-200 hover:bg-white"
                  }`}
                >
                  <LandingIcon name={opt.name} size={16} />
                  <span className="w-full truncate text-[10px] leading-tight">
                    {opt.label}
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="col-span-4 py-3 text-center text-[11px] text-slate-500">
                Không tìm thấy biểu tượng phù hợp
              </p>
            )}
          </div>
        </div>
      )}
      {hint && <p className={STUDIO_HINT_CLASS}>{hint}</p>}
    </div>
  );
}

// ─── StringListField ─────────────────────────────────────────────────────────

export interface StringListFieldProps {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
  addLabel?: string;
  emptyText?: string;
  maxItems?: number;
  multiline?: boolean;
  hint?: string;
}

export function StringListField({
  label,
  items,
  onChange,
  placeholder = "Nhập nội dung...",
  addLabel = "Thêm dòng",
  emptyText = "Chưa có mục nào.",
  maxItems,
  multiline = false,
  hint,
}: StringListFieldProps) {
  const canAdd = maxItems === undefined || items.length < maxItems;

  const updateAt = (index: number, nextValue: string) => {
    const copy = [...items];
    copy[index] = nextValue;
    onChange(copy);
  };

  const removeAt = (index: number) => {
    onChange(items.filter((_, idx) => idx !== index));
  };

  const moveItem = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className={STUDIO_LABEL_CLASS}>
          {label}
          <span className="ml-1.5 font-normal text-slate-500">
            ({items.length}
            {maxItems !== undefined ? `/${maxItems}` : ""})
          </span>
        </span>
      </div>

      {items.length === 0 ? (
        <p className="mb-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-[12px] text-slate-500">
          {emptyText}
        </p>
      ) : (
        <div className="mb-2 space-y-1.5">
          {items.map((item, idx) => (
            <div key={idx} className="flex items-start gap-1">
              {multiline ? (
                <textarea
                  value={item}
                  onChange={(e) => updateAt(idx, e.target.value)}
                  placeholder={placeholder}
                  rows={3}
                  className={`${STUDIO_INPUT_CLASS} min-w-0 flex-1 resize-y`}
                />
              ) : (
                <input
                  type="text"
                  value={item}
                  onChange={(e) => updateAt(idx, e.target.value)}
                  placeholder={placeholder}
                  className={`${STUDIO_INPUT_CLASS} h-8 min-w-0 flex-1 py-1`}
                />
              )}
              <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveItem(idx, -1)}
                  aria-label="Di chuyển lên"
                  title="Di chuyển lên"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === items.length - 1}
                  onClick={() => moveItem(idx, 1)}
                  aria-label="Di chuyển xuống"
                  title="Di chuyển xuống"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeAt(idx)}
                  aria-label="Xóa mục"
                  title="Xóa mục"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {canAdd && (
        <button
          type="button"
          onClick={() => onChange([...items, ""])}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white px-2.5 text-[12px] font-medium text-[#0284C7] transition-colors hover:border-[#0284C7] hover:bg-sky-50/60"
        >
          <Plus className="h-3.5 w-3.5" />
          {addLabel}
        </button>
      )}
      {hint && <p className={STUDIO_HINT_CLASS}>{hint}</p>}
    </div>
  );
}

// ─── CtaLinkField (Required or Optional CTA Button Editor) ───────────────────

const QUICK_ANCHORS = [
  { label: "#dang-ky", title: "Khu vực Đăng ký" },
  { label: "#chuong-trinh", title: "Chương trình" },
  { label: "#goi-phi", title: "Gói phí" },
  { label: "#dia-diem", title: "Địa điểm" },
  { label: "#lien-he", title: "Liên hệ" },
];

export interface CtaLinkFieldProps {
  label: string;
  value: LandingCtaLink | null;
  onChange: (next: LandingCtaLink | null) => void;
  optional?: boolean;
  defaultValue?: LandingCtaLink;
}

export function CtaLinkField({
  label,
  value,
  onChange,
  optional = false,
  defaultValue = { label: "Đăng ký ngay", href: "#dang-ky" },
}: CtaLinkFieldProps) {
  const enabled = value !== null;

  return (
    <div className="rounded-lg border border-slate-200/90 bg-slate-50/60 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-800">
          <Link2 className="h-3.5 w-3.5 text-[#0284C7]" />
          {label}
        </span>
        {optional && (
          <ToggleField
            label=""
            checked={enabled}
            onChange={(checked) => onChange(checked ? { ...defaultValue } : null)}
          />
        )}
      </div>
      {enabled && value && (
        <div className="mt-2.5 space-y-2">
          <TextField
            label="Nhãn nút"
            value={value.label}
            onChange={(nextLabel) => onChange({ ...value, label: nextLabel })}
            placeholder="Ví dụ: Đăng ký tham dự"
            maxLength={80}
          />
          <TextField
            label="Liên kết đích (#anchor hoặc https://)"
            value={value.href}
            onChange={(nextHref) => onChange({ ...value, href: nextHref })}
            placeholder="#dang-ky"
          />
          <div className="flex flex-wrap gap-1">
            {QUICK_ANCHORS.map((anc) => (
              <button
                key={anc.label}
                type="button"
                title={anc.title}
                onClick={() => onChange({ ...value, href: anc.label })}
                className={`rounded-md border px-1.5 py-0.5 text-[11px] transition-colors ${
                  value.href === anc.label
                    ? "border-[#0284C7] bg-sky-50 font-medium text-[#0284C7]"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                {anc.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── RepeatableList (Add / Remove / Reorder / Collapsible Cards) ─────────────

export interface RepeatableListProps<T extends { id: string }> {
  label?: string;
  items: T[];
  onChange: (next: T[]) => void;
  createItem: () => T;
  renderItem: (item: T, index: number, update: (patch: Partial<T>) => void) => React.ReactNode;
  getItemTitle: (item: T, index: number) => string;
  getItemSubtitle?: (item: T, index: number) => string | undefined;
  addLabel?: string;
  emptyText?: string;
  maxItems?: number;
  defaultOpenFirst?: boolean;
  compact?: boolean;
}

export function RepeatableList<T extends { id: string }>({
  label,
  items,
  onChange,
  createItem,
  renderItem,
  getItemTitle,
  getItemSubtitle,
  addLabel = "Thêm mục",
  emptyText = "Chưa có mục nào. Nhấn nút bên dưới để thêm.",
  maxItems,
  defaultOpenFirst = false,
  compact = false,
}: RepeatableListProps<T>) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    if (defaultOpenFirst && items[0]) {
      return { [items[0].id]: true };
    }
    return {};
  });

  const canAdd = maxItems === undefined || items.length < maxItems;

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAdd = () => {
    if (!canAdd) return;
    const created = createItem();
    onChange([...items, created]);
    setExpandedIds((prev) => ({ ...prev, [created.id]: true }));
  };

  const handleRemove = (index: number) => {
    onChange(items.filter((_, idx) => idx !== index));
  };

  const handleMove = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange(next);
  };

  const handleUpdate = (index: number, patch: Partial<T>) => {
    const next = items.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
    onChange(next);
  };

  return (
    <div>
      {label && (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className={STUDIO_LABEL_CLASS}>
            {label}
            <span className="ml-1.5 font-normal text-slate-500">
              ({items.length}
              {maxItems !== undefined ? `/${maxItems}` : ""})
            </span>
          </span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="mb-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-3 text-center text-[12px] text-slate-500">
          {emptyText}
        </div>
      ) : (
        <div className="mb-2 space-y-1.5">
          {items.map((item, idx) => {
            const isOpen = Boolean(expandedIds[item.id]);
            const title = getItemTitle(item, idx);
            const subtitle = getItemSubtitle?.(item, idx);

            return (
              <div
                key={item.id}
                className={`overflow-hidden rounded-lg border transition-colors ${
                  isOpen
                    ? "border-[#0284C7]/45 bg-white shadow-2xs"
                    : "border-slate-200 bg-slate-50/50 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center gap-1.5 px-2 py-2">
                  <button
                    type="button"
                    onClick={() => toggleExpand(item.id)}
                    aria-expanded={isOpen}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#0284C7]" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    )}
                    <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-slate-200/80 px-1 text-[10px] font-semibold tabular-nums text-slate-700">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold text-slate-900">
                        {title || `Mục #${idx + 1}`}
                      </p>
                      {subtitle && (
                        <p className="truncate text-[11px] text-slate-500">{subtitle}</p>
                      )}
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      aria-label="Di chuyển lên"
                      title="Di chuyển lên"
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      aria-label="Di chuyển xuống"
                      title="Di chuyển xuống"
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      aria-label="Xóa mục"
                      title="Xóa mục"
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div
                    className={`border-t border-slate-100 bg-white ${
                      compact ? "space-y-2.5 p-2.5" : "space-y-3 p-3"
                    }`}
                  >
                    {renderItem(item, idx, (patch) => handleUpdate(idx, patch))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {canAdd && (
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white px-3 text-[12px] font-medium text-[#0284C7] transition-colors hover:border-[#0284C7] hover:bg-sky-50/70"
        >
          <Plus className="h-3.5 w-3.5" />
          {addLabel}
        </button>
      )}
    </div>
  );
}
