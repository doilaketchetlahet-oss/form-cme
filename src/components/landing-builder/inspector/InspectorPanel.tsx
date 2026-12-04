"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Hash,
  Layers,
  Lock,
  MousePointerClick,
  Palette,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { LandingIcon } from "@/lib/landing/icons";
import { getBlockCatalogItem } from "@/lib/landing/presets";
import { slugifyAnchor } from "@/lib/landing/slug";
import type {
  LandingSection,
  LandingSurveySummary,
  SectionStyle,
} from "@/lib/landing/types";
import {
  ContentInspectorsA,
  type BlockGroupASection,
} from "./ContentInspectorsA";
import {
  ContentInspectorsB,
  type BlockGroupBSection,
} from "./ContentInspectorsB";
import {
  InspectorGroup,
  TextField,
  ToggleField,
} from "./InspectorFields";
import { SectionStyleInspector } from "./SectionStyleInspector";

export interface InspectorPanelProps {
  eventId: string;
  section: LandingSection | null;
  surveys: LandingSurveySummary[];
  primarySurveyId: string | null;
  onUpdateSection: (
    sectionId: string,
    updater: (prev: LandingSection) => LandingSection,
  ) => void;
  onDuplicateSection: (sectionId: string) => void;
  onDeleteSection: (sectionId: string) => void;
  onToggleVisibility: (sectionId: string) => void;
  onUploadAsset: (file: File, slot?: string) => Promise<string>;
  onQuickCreateForm?: () => Promise<void> | void;
  onCloseMobile?: () => void;
}

type InspectorTab = "content" | "style" | "display";

function isBlockGroupA(section: LandingSection): section is BlockGroupASection {
  switch (section.type) {
    case "hero":
    case "countdown":
    case "highlights":
    case "about":
    case "agenda":
    case "speakers":
    case "tickets":
    case "registration":
      return true;
    default:
      return false;
  }
}

function getSectionHeadingHint(section: LandingSection): string {
  switch (section.type) {
    case "hero":
      return section.data.headline;
    case "countdown":
      return section.data.title;
    case "footer":
      return section.data.organizerName;
    default:
      return section.data.heading;
  }
}

// ─── Display & Anchor Tab (Keyed by section.id so local draft stays clean) ───

function DisplayAndLinkTab({
  section,
  defaultAnchor,
  defaultNavLabel,
  onUpdateSection,
  onToggleVisibility,
  onDuplicateSection,
  onDeleteSection,
}: {
  section: LandingSection;
  defaultAnchor: string;
  defaultNavLabel: string;
  onUpdateSection: (updater: (prev: LandingSection) => LandingSection) => void;
  onToggleVisibility: () => void;
  onDuplicateSection: () => void;
  onDeleteSection: () => void;
}) {
  const [editingAnchor, setEditingAnchor] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const anchorDisplay = editingAnchor ?? section.anchor;
  const normalizedPreview = slugifyAnchor(anchorDisplay, defaultAnchor);

  const commitAnchor = (raw: string) => {
    const clean = slugifyAnchor(raw, defaultAnchor);
    setEditingAnchor(null);
    if (clean !== section.anchor) {
      onUpdateSection((prev) => ({ ...prev, anchor: clean }));
    }
  };

  const handleCopyAnchor = async () => {
    const clean = slugifyAnchor(anchorDisplay, defaultAnchor);
    setEditingAnchor(null);
    if (clean !== section.anchor) {
      onUpdateSection((prev) => ({ ...prev, anchor: clean }));
    }
    try {
      await navigator.clipboard.writeText(`#${clean}`);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts; ignore silently.
    }
  };

  const headingHint = getSectionHeadingHint(section);

  return (
    <div className="space-y-3">
      <InspectorGroup title="Trạng thái hiển thị">
        <ToggleField
          label="Hiển thị khối trên Landing Page"
          description="Khi tắt, khối vẫn được giữ lại trong bản nháp nhưng ẩn khỏi khách truy cập."
          checked={section.visible}
          onChange={() => onToggleVisibility()}
        />
      </InspectorGroup>

      <InspectorGroup
        title="Liên kết neo (Anchor #id)"
        description="Dùng để cuộn nhanh từ menu hoặc nút CTA tới đúng khối này"
      >
        <TextField
          label="Mã neo URL"
          prefix="#"
          value={anchorDisplay}
          onChange={(val) => {
            setEditingAnchor(val);
            const slugged = slugifyAnchor(val, defaultAnchor);
            if (val === slugged) {
              onUpdateSection((prev) => ({ ...prev, anchor: slugged }));
            }
          }}
          onBlur={() => commitAnchor(anchorDisplay)}
          placeholder={defaultAnchor}
          maxLength={64}
          rightSlot={
            <button
              type="button"
              onClick={handleCopyAnchor}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-[#0284C7] hover:bg-sky-50 hover:text-[#0284C7]"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-700" />
                  <span className="text-emerald-700">Đã sao chép</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Sao chép #{normalizedPreview}</span>
                </>
              )}
            </button>
          }
          hint={`Đường dẫn chuẩn hóa: #${normalizedPreview} (tự bỏ dấu tiếng Việt & khoảng trắng).`}
        />

        <div className="flex flex-wrap gap-1.5">
          {headingHint.trim() && (
            <button
              type="button"
              onClick={() => commitAnchor(headingHint)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0284C7] hover:text-[#0284C7]"
            >
              <Sparkles className="h-3 w-3 text-[#0284C7]" />
              Tạo từ tiêu đề khối
            </button>
          )}
          <button
            type="button"
            onClick={() => commitAnchor(defaultAnchor)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0284C7] hover:text-[#0284C7]"
          >
            <Hash className="h-3 w-3" />
            Mặc định (#{defaultAnchor})
          </button>
        </div>
      </InspectorGroup>

      <InspectorGroup
        title="Thanh điều hướng (Navbar)"
        description="Tên rút gọn hiển thị trên menu đầu trang khi bật Tự đồng bộ"
      >
        <TextField
          label="Nhãn hiển thị trên Menu"
          value={section.navLabel ?? ""}
          onChange={(navLabel) =>
            onUpdateSection((prev) => ({ ...prev, navLabel }))
          }
          placeholder={defaultNavLabel || "Để trống để ẩn khỏi thanh menu"}
          maxLength={40}
          rightSlot={
            section.navLabel ? (
              <button
                type="button"
                onClick={() =>
                  onUpdateSection((prev) => ({ ...prev, navLabel: "" }))
                }
                className="text-[11px] font-medium text-slate-500 hover:text-rose-600"
              >
                Ẩn khỏi menu
              </button>
            ) : defaultNavLabel ? (
              <button
                type="button"
                onClick={() =>
                  onUpdateSection((prev) => ({ ...prev, navLabel: defaultNavLabel }))
                }
                className="text-[11px] font-medium text-[#0284C7] hover:underline"
              >
                Dùng “{defaultNavLabel}”
              </button>
            ) : undefined
          }
          hint="Để trống nếu không muốn khối này xuất hiện trên thanh điều hướng trên cùng."
        />
      </InspectorGroup>

      <InspectorGroup title="Thao tác với khối">
        <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2 text-[11px] text-slate-600">
          <span>Mã khối (ID)</span>
          <code className="font-mono text-[11px] text-slate-800">{section.id}</code>
        </div>
        {section.locked && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-[11px] text-amber-800">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>Khối này đang được khóa nên không thể xóa.</span>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onDuplicateSection}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-medium text-slate-800 transition-colors hover:border-[#0284C7] hover:bg-sky-50/60 hover:text-[#0284C7]"
          >
            <Copy className="h-3.5 w-3.5" />
            Nhân bản khối
          </button>
          <button
            type="button"
            disabled={Boolean(section.locked)}
            onClick={onDeleteSection}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/60 px-3 text-[12px] font-medium text-rose-600 transition-colors hover:bg-rose-100/70 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Xóa khối
          </button>
        </div>
      </InspectorGroup>
    </div>
  );
}

// ─── Main InspectorPanel ─────────────────────────────────────────────────────

export function InspectorPanel({
  eventId,
  section,
  surveys,
  primarySurveyId,
  onUpdateSection,
  onDuplicateSection,
  onDeleteSection,
  onToggleVisibility,
  onUploadAsset,
  onQuickCreateForm,
  onCloseMobile,
}: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>("content");

  if (!section) {
    return (
      <aside
        data-event-id={eventId}
        aria-label="Trình tùy chỉnh thuộc tính khối"
        className="flex h-full flex-col bg-slate-50/70 text-slate-900"
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200/90 bg-white px-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#0284C7]" />
            <h2 className="text-[13px] font-semibold text-slate-900">
              Thuộc tính khối
            </h2>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Đóng bảng thuộc tính"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-100 bg-sky-50 text-[#0284C7]">
            <MousePointerClick className="h-5 w-5" />
          </div>
          <h3 className="text-[14px] font-semibold text-slate-900">
            Chưa chọn khối nào
          </h3>
          <p className="mt-1.5 max-w-[240px] text-[12px] leading-relaxed text-slate-600">
            Chọn một khối trên khung xem trước hoặc cột Bố cục để tùy chỉnh chi tiết.
          </p>
          <div className="mt-5 w-full max-w-[260px] space-y-2 rounded-xl border border-slate-200/90 bg-white p-3 text-left text-[11px] text-slate-600">
            <div className="flex items-start gap-2">
              <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0284C7]" />
              <span>Bấm vào bất kỳ khối nào ở giữa để sửa nội dung tức thì.</span>
            </div>
            <div className="flex items-start gap-2">
              <Palette className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0284C7]" />
              <span>Đổi màu nền, gradient, ảnh nền và hiệu ứng ở thẻ Kiểu &amp; Bố cục.</span>
            </div>
            <div className="flex items-start gap-2">
              <Hash className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0284C7]" />
              <span>Tùy chỉnh nhãn menu và liên kết #anchor để điều hướng mượt mà.</span>
            </div>
          </div>
        </div>
      </aside>
    );
  }

  const catalog = getBlockCatalogItem(section.type);

  const handleUpdateCurrent = (updater: (prev: LandingSection) => LandingSection) => {
    onUpdateSection(section.id, updater);
  };

  const handleStylePatch = (patch: Partial<SectionStyle>) => {
    onUpdateSection(section.id, (prev) => ({
      ...prev,
      style: { ...prev.style, ...patch },
    }));
  };

  const tabs: { id: InspectorTab; label: string }[] = [
    { id: "content", label: "Nội dung" },
    { id: "style", label: "Kiểu & Bố cục" },
    { id: "display", label: "Hiển thị & Liên kết" },
  ];

  return (
    <aside
      data-event-id={eventId}
      aria-label={`Tùy chỉnh khối ${catalog.label}`}
      className="flex h-full flex-col bg-slate-50/75 text-slate-900"
    >
      {/* Inspector Header */}
      <div className="shrink-0 border-b border-slate-200/90 bg-white px-3.5 pt-3 pb-0">
        <div className="flex items-start justify-between gap-2 pb-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-200/80 bg-sky-50 text-[#0284C7]">
              <LandingIcon name={catalog.icon} size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-[13px] font-semibold text-slate-900">
                  {catalog.label}
                </h2>
                {!section.visible && (
                  <span className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.2 text-[10px] font-semibold text-amber-700">
                    Đang ẩn
                  </span>
                )}
              </div>
              <p className="truncate font-mono text-[11px] text-slate-500">
                #{section.anchor}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleVisibility(section.id)}
              title={section.visible ? "Ẩn khối này" : "Hiện lại khối này"}
              aria-label={section.visible ? "Ẩn khối này" : "Hiện lại khối này"}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                section.visible
                  ? "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
                  : "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
              }`}
            >
              {section.visible ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onDuplicateSection(section.id)}
              title="Nhân bản khối"
              aria-label="Nhân bản khối"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:border-[#0284C7] hover:bg-sky-50 hover:text-[#0284C7]"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={Boolean(section.locked)}
              onClick={() => onDeleteSection(section.id)}
              title={section.locked ? "Khối đang khóa" : "Xóa khối"}
              aria-label="Xóa khối"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                title="Đóng bảng thuộc tính"
                aria-label="Đóng bảng thuộc tính"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* 3 Studio Tabs */}
        <div
          role="tablist"
          aria-label="Nhóm thuộc tính khối"
          className="-mx-3.5 flex border-t border-slate-100 px-2"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex-1 px-2 py-2.5 text-center text-[12px] transition-colors ${
                  active
                    ? "font-semibold text-[#0284C7]"
                    : "font-medium text-slate-600 hover:text-slate-900"
                }`}
              >
                <span className="block truncate">{tab.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute right-2 bottom-0 left-2 h-[2px] rounded-full bg-[#0284C7]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3.5">
        {activeTab === "content" && (
          <div key={section.id}>
            {isBlockGroupA(section) ? (
              <ContentInspectorsA
                section={section}
                surveys={surveys}
                primarySurveyId={primarySurveyId}
                onUpdateSection={handleUpdateCurrent}
                onUploadAsset={onUploadAsset}
                onQuickCreateForm={onQuickCreateForm}
              />
            ) : (
              <ContentInspectorsB
                section={section as BlockGroupBSection}
                onUpdateSection={handleUpdateCurrent}
                onUploadAsset={onUploadAsset}
              />
            )}
          </div>
        )}

        {activeTab === "style" && (
          <div key={`${section.id}-style`}>
            <SectionStyleInspector
              style={section.style}
              onChange={handleStylePatch}
              onUploadAsset={onUploadAsset}
            />
          </div>
        )}

        {activeTab === "display" && (
          <DisplayAndLinkTab
            key={`${section.id}-display`}
            section={section}
            defaultAnchor={catalog.defaultAnchor}
            defaultNavLabel={catalog.defaultNavLabel}
            onUpdateSection={handleUpdateCurrent}
            onToggleVisibility={() => onToggleVisibility(section.id)}
            onDuplicateSection={() => onDuplicateSection(section.id)}
            onDeleteSection={() => onDeleteSection(section.id)}
          />
        )}
      </div>
    </aside>
  );
}

export default InspectorPanel;
