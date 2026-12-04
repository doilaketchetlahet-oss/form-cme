"use client";

import React from "react";
import { AlignCenter, AlignLeft, ArrowLeftRight, Check, Image as ImageIcon } from "lucide-react";
import type {
  SectionAlign,
  SectionAnimation,
  SectionBackgroundType,
  SectionContainerWidth,
  SectionPadding,
  SectionStyle,
  SectionTextTone,
} from "@/lib/landing/types";
import {
  ColorField,
  ImageUploadField,
  InspectorGroup,
  NumberField,
  SegmentedControl,
  VariantCardsField,
} from "./InspectorFields";

export interface SectionStyleInspectorProps {
  style: SectionStyle;
  onChange: (patch: Partial<SectionStyle>) => void;
  onUploadAsset: (file: File, slot?: string) => Promise<string>;
}

const BG_OPTIONS: {
  value: SectionBackgroundType;
  label: string;
  swatchStyle: React.CSSProperties;
  isImage?: boolean;
}[] = [
  {
    value: "inherit",
    label: "Kế thừa",
    swatchStyle: {
      background:
        "repeating-linear-gradient(45deg, #f1f5f9, #f1f5f9 4px, #ffffff 4px, #ffffff 8px)",
    },
  },
  {
    value: "surface",
    label: "Nền chính",
    swatchStyle: { backgroundColor: "#FFFFFF" },
  },
  {
    value: "surfaceAlt",
    label: "Nền phụ",
    swatchStyle: { backgroundColor: "#EFF6FA" },
  },
  {
    value: "primary",
    label: "Màu chủ đạo",
    swatchStyle: { backgroundColor: "#0F4C5C" },
  },
  {
    value: "dark",
    label: "Nền tối",
    swatchStyle: { backgroundColor: "#0B1220" },
  },
  {
    value: "custom_color",
    label: "Màu riêng",
    swatchStyle: {
      background: "conic-gradient(#0ea5e9, #6366f1, #f59e0b, #10b981, #0ea5e9)",
    },
  },
  {
    value: "gradient",
    label: "Gradient",
    swatchStyle: { background: "linear-gradient(135deg, #0F4C5C 0%, #0284C7 100%)" },
  },
  {
    value: "image",
    label: "Ảnh nền",
    swatchStyle: { background: "linear-gradient(135deg, #334155 0%, #64748B 100%)" },
    isImage: true,
  },
];

const QUICK_BG_COLORS = [
  "#FFFFFF",
  "#F8FAFC",
  "#EFF6FA",
  "#FAF9F6",
  "#0F4C5C",
  "#0F2942",
  "#0B0E14",
  "#111827",
];

const QUICK_GRADIENT_PRESETS: { label: string; from: string; to: string }[] = [
  { label: "Y khoa", from: "#0F4C5C", to: "#0B3240" },
  { label: "Hải quân", from: "#0F2942", to: "#1E3A5F" },
  { label: "Gala tối", from: "#0B0E14", to: "#1E293B" },
  { label: "Công nghệ", from: "#090F1A", to: "#164E63" },
];

export function SectionStyleInspector({
  style,
  onChange,
  onUploadAsset,
}: SectionStyleInspectorProps) {
  const gradientFrom = style.gradientFrom || "#0F4C5C";
  const gradientTo = style.gradientTo || "#0B3240";

  const handleSelectBgType = (nextType: SectionBackgroundType) => {
    const patch: Partial<SectionStyle> = { backgroundType: nextType };
    if (nextType === "custom_color" && !style.customBg) {
      patch.customBg = "#F8FAFC";
    }
    if (nextType === "gradient") {
      if (!style.gradientFrom) patch.gradientFrom = "#0F4C5C";
      if (!style.gradientTo) patch.gradientTo = "#0B3240";
    }
    if (nextType === "image" && style.overlayOpacity === undefined) {
      patch.overlayOpacity = 55;
    }
    onChange(patch);
  };

  return (
    <div className="space-y-3">
      {/* Background & Text Tone */}
      <InspectorGroup
        title="Nền & Tông chữ"
        description="Chọn nền cho khối và đảm bảo chữ luôn dễ đọc"
      >
        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-slate-800">
            Loại nền
          </span>
          <div
            role="radiogroup"
            aria-label="Loại nền"
            className="grid grid-cols-2 gap-1.5"
          >
            {BG_OPTIONS.map((opt) => {
              const active = style.backgroundType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectBgType(opt.value)}
                  className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-all ${
                    active
                      ? "border-[#0284C7] bg-sky-50/70 ring-1 ring-[#0284C7]/25"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                  }`}
                >
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-slate-900/15"
                    style={opt.swatchStyle}
                  >
                    {opt.isImage && (
                      <ImageIcon className="h-3 w-3" style={{ color: "#ffffff" }} />
                    )}
                  </span>
                  <span
                    className={`min-w-0 flex-1 truncate text-[12px] ${
                      active ? "font-semibold text-[#0284C7]" : "font-medium text-slate-700"
                    }`}
                  >
                    {opt.label}
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#0284C7]" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom color controls */}
        {style.backgroundType === "custom_color" && (
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5">
            <ColorField
              label="Màu nền tùy chỉnh"
              value={style.customBg ?? "#FFFFFF"}
              fallback="#FFFFFF"
              presets={QUICK_BG_COLORS}
              onChange={(hex) => onChange({ customBg: hex })}
            />
          </div>
        )}

        {/* Gradient controls */}
        {style.backgroundType === "gradient" && (
          <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div
                className="h-7 flex-1 rounded-md border border-slate-900/10"
                style={{
                  background: `linear-gradient(135deg, ${gradientFrom}, ${gradientTo})`,
                }}
              />
              <button
                type="button"
                onClick={() =>
                  onChange({ gradientFrom: gradientTo, gradientTo: gradientFrom })
                }
                title="Đảo hướng màu"
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:border-[#0284C7] hover:text-[#0284C7]"
              >
                <ArrowLeftRight className="h-3 w-3" />
                Đảo
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <ColorField
                label="Màu bắt đầu"
                value={gradientFrom}
                fallback="#0F4C5C"
                onChange={(hex) => onChange({ gradientFrom: hex })}
              />
              <ColorField
                label="Màu kết thúc"
                value={gradientTo}
                fallback="#0B3240"
                onChange={(hex) => onChange({ gradientTo: hex })}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_GRADIENT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    onChange({ gradientFrom: preset.from, gradientTo: preset.to })
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0284C7]"
                >
                  <span
                    className="h-3 w-3 rounded-sm border border-slate-900/10"
                    style={{
                      background: `linear-gradient(135deg, ${preset.from}, ${preset.to})`,
                    }}
                  />
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Background image controls */}
        {style.backgroundType === "image" && (
          <div className="space-y-3 rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5">
            <ImageUploadField
              label="Ảnh nền khối"
              value={style.backgroundImageUrl}
              onChange={(url) => onChange({ backgroundImageUrl: url })}
              onUploadAsset={onUploadAsset}
              slot="hero"
              hint="Khuyến nghị ảnh ngang chất lượng cao (tối thiểu 1600px)."
            />
            <NumberField
              label="Độ tối lớp phủ (Overlay)"
              value={style.overlayOpacity ?? 55}
              onChange={(val) => onChange({ overlayOpacity: val })}
              min={0}
              max={90}
              step={5}
              suffix="%"
              showSlider
              hint="Tăng độ phủ để chữ sáng nổi bật hơn trên ảnh nền."
            />
          </div>
        )}

        <SegmentedControl<SectionTextTone>
          label="Tông màu chữ"
          value={style.textTone ?? "auto"}
          onChange={(textTone) => onChange({ textTone })}
          options={[
            { value: "auto", label: "Tự động" },
            { value: "light", label: "Chữ sáng" },
            { value: "dark", label: "Chữ tối" },
          ]}
          hint="Tự động tính độ tương phản theo nền đang chọn."
        />
      </InspectorGroup>

      {/* Spacing & Container */}
      <InspectorGroup title="Khoảng cách & Bố cục">
        <SegmentedControl<SectionPadding>
          label="Đệm trên / dưới (Padding)"
          value={style.paddingY}
          onChange={(paddingY) => onChange({ paddingY })}
          options={[
            { value: "none", label: "0" },
            { value: "sm", label: "Nhỏ" },
            { value: "md", label: "Vừa" },
            { value: "lg", label: "Lớn" },
            { value: "xl", label: "Rất lớn" },
          ]}
        />

        <SegmentedControl<SectionContainerWidth>
          label="Độ rộng khung nội dung"
          value={style.containerWidth}
          onChange={(containerWidth) => onChange({ containerWidth })}
          options={[
            { value: "narrow", label: "Hẹp" },
            { value: "default", label: "Chuẩn" },
            { value: "wide", label: "Rộng" },
            { value: "full", label: "Tràn viền" },
          ]}
        />

        <SegmentedControl<SectionAlign>
          label="Căn lề tiêu đề khối"
          value={style.align}
          onChange={(align) => onChange({ align })}
          options={[
            { value: "left", label: "Canh trái", icon: <AlignLeft className="h-3.5 w-3.5" /> },
            { value: "center", label: "Canh giữa", icon: <AlignCenter className="h-3.5 w-3.5" /> },
          ]}
        />
      </InspectorGroup>

      {/* Entrance Animation */}
      <InspectorGroup title="Hiệu ứng hiển thị">
        <VariantCardsField<SectionAnimation>
          label="Hiệu ứng khi cuộn tới khối"
          value={style.animation}
          onChange={(animation) => onChange({ animation })}
          options={[
            { value: "none", label: "Không hiệu ứng", description: "Hiển thị ngay lập tức" },
            { value: "fade-up", label: "Trượt lên nhẹ", description: "Chuyên nghiệp, mượt mà" },
            { value: "fade-in", label: "Hiện mờ dần", description: "Tinh tế, tối giản" },
            { value: "scale-in", label: "Phóng nhẹ", description: "Tạo điểm nhấn thu hút" },
          ]}
        />
      </InspectorGroup>
    </div>
  );
}
