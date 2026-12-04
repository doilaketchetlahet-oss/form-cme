"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import {
  getBlockCatalogItem,
  MAX_LANDING_SECTIONS,
  type LandingSection,
} from "@/lib/landing";
import { LandingIcon } from "@/lib/landing/icons";

function getSectionDisplayTitle(section: LandingSection): string {
  const catalog = getBlockCatalogItem(section.type);
  if (section.navLabel?.trim()) return section.navLabel.trim();

  switch (section.type) {
    case "hero":
      return section.data.headline?.trim() || catalog.shortLabel;
    case "countdown":
      return section.data.title?.trim() || catalog.shortLabel;
    case "footer":
      return section.data.organizerName?.trim() || catalog.shortLabel;
    case "highlights":
    case "about":
    case "agenda":
    case "speakers":
    case "tickets":
    case "registration":
    case "venue":
    case "sponsors":
    case "gallery":
    case "faq":
    case "cta_banner":
    case "custom_block":
      return section.data.heading?.trim() || catalog.shortLabel;
  }
}

interface SortableLayerRowProps {
  section: LandingSection;
  index: number;
  total: number;
  selected: boolean;
  readOnly: boolean;
  canDuplicate: boolean;
  onSelect: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  onMove: (id: string, dir: "up" | "down") => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}

function SortableLayerRow({
  section,
  index,
  total,
  selected,
  readOnly,
  canDuplicate,
  onSelect,
  onToggleVisibility,
  onMove,
  onDuplicate,
  onDelete,
}: SortableLayerRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section.id, disabled: readOnly });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : undefined,
  };

  const catalog = getBlockCatalogItem(section.type);
  const title = getSectionDisplayTitle(section);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative rounded-xl border transition-colors ${
        isDragging
          ? "border-sky-400 bg-white shadow-lg ring-2 ring-sky-500/20"
          : selected
            ? "border-sky-500 bg-sky-50/75 ring-1 ring-sky-500/20"
            : "border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/70"
      } ${!section.visible ? "opacity-60" : ""}`}
    >
      <div className="flex items-center gap-1.5 px-2 py-2">
        {/* Drag Handle */}
        <button
          type="button"
          {...attributes}
          {...listeners}
          disabled={readOnly}
          aria-label={`Kéo để sắp xếp ${catalog.shortLabel}`}
          className="flex h-6 w-5 shrink-0 cursor-grab items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing disabled:cursor-default disabled:opacity-30"
        >
          <GripVertical size={14} />
        </button>

        {/* Selectable Info */}
        <button
          type="button"
          onClick={() => onSelect(section.id)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
              selected
                ? "border-sky-200 bg-sky-100 text-sky-700"
                : "border-slate-200 bg-slate-50 text-slate-600"
            }`}
          >
            <LandingIcon name={catalog.icon} size={14} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-slate-900">
              {catalog.shortLabel}
            </span>
            <span className="block truncate text-[11px] text-slate-500">
              {title !== catalog.shortLabel ? title : `#${section.anchor}`}
            </span>
          </span>
        </button>

        {/* Eye Toggle */}
        <button
          type="button"
          disabled={readOnly}
          onClick={() => onToggleVisibility(section.id)}
          title={section.visible ? "Ẩn khối này" : "Hiện khối này"}
          aria-label={section.visible ? `Ẩn ${catalog.shortLabel}` : `Hiện ${catalog.shortLabel}`}
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors ${
            section.visible
              ? "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              : "bg-slate-100 text-slate-500 hover:bg-slate-200"
          } disabled:cursor-not-allowed disabled:opacity-40`}
        >
          {section.visible ? <Eye size={13} /> : <EyeOff size={13} />}
        </button>
      </div>

      {/* Action Bar: visible on selected or hover/focus-within (accessible single-pointer Up/Down/Duplicate/Delete) */}
      {!readOnly && (
        <div
          className={`items-center justify-between border-t border-slate-100 px-2 py-1 ${
            selected ? "flex" : "hidden group-hover:flex group-focus-within:flex"
          }`}
        >
          <span className="truncate font-mono text-[10px] text-slate-400">#{section.anchor}</span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => onMove(section.id, "up")}
              title="Di chuyển lên"
              aria-label={`Di chuyển ${catalog.shortLabel} lên`}
              className="flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              disabled={index === total - 1}
              onClick={() => onMove(section.id, "down")}
              title="Di chuyển xuống"
              aria-label={`Di chuyển ${catalog.shortLabel} xuống`}
              className="flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              disabled={!canDuplicate}
              onClick={() => onDuplicate(section.id)}
              title="Nhân bản khối"
              aria-label={`Nhân bản ${catalog.shortLabel}`}
              className="flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <Copy size={12} />
            </button>
            <button
              type="button"
              onClick={() => onDelete(section.id)}
              title="Xóa khối"
              aria-label={`Xóa ${catalog.shortLabel}`}
              className="flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export interface LayersPanelProps {
  sections: LandingSection[];
  selectedSectionId: string | null;
  readOnly: boolean;
  onSelectSection: (sectionId: string) => void;
  onReorderSections: (activeId: string, overId: string) => void;
  onMoveSection: (sectionId: string, direction: "up" | "down") => void;
  onDuplicateSection: (sectionId: string) => void;
  onDeleteSection: (sectionId: string) => void;
  onToggleVisibility: (sectionId: string) => void;
  onOpenCatalog: () => void;
}

export function LayersPanel({
  sections,
  selectedSectionId,
  readOnly,
  onSelectSection,
  onReorderSections,
  onMoveSection,
  onDuplicateSection,
  onDeleteSection,
  onToggleVisibility,
  onOpenCatalog,
}: LayersPanelProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onReorderSections(String(active.id), String(over.id));
  };

  const canAddMore = sections.length < MAX_LANDING_SECTIONS;

  return (
    <div className="flex h-full flex-col">
      {/* Header summary */}
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Cấu trúc trang
        </span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
          {sections.length}/{MAX_LANDING_SECTIONS}
        </span>
      </div>

      {/* Sortable Layers List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2.5">
        {sections.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
            <p className="text-xs font-semibold text-slate-700">Chưa có khối nội dung nào</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Bấm nút “+ Thêm khối module” bên dưới để bắt đầu xây dựng trang sự kiện.
            </p>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[restrictToVerticalAxis, restrictToParentElement]}
            onDragEnd={handleDragEnd}
          >
            {/* Sortable items MUST be direct children of this flex container for restrictToParentElement */}
            <div className="flex flex-col gap-1.5">
              <SortableContext
                items={sections.map((s) => s.id)}
                strategy={verticalListSortingStrategy}
              >
                {sections.map((section, index) => (
                  <SortableLayerRow
                    key={section.id}
                    section={section}
                    index={index}
                    total={sections.length}
                    selected={selectedSectionId === section.id}
                    readOnly={readOnly}
                    canDuplicate={canAddMore}
                    onSelect={onSelectSection}
                    onToggleVisibility={onToggleVisibility}
                    onMove={onMoveSection}
                    onDuplicate={onDuplicateSection}
                    onDelete={onDeleteSection}
                  />
                ))}
              </SortableContext>
            </div>
          </DndContext>
        )}
      </div>

      {/* Sticky Add Module Button */}
      {!readOnly && (
        <div className="shrink-0 border-t border-slate-200 bg-white p-2.5">
          <button
            type="button"
            disabled={!canAddMore}
            onClick={onOpenCatalog}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2.5 text-xs font-semibold text-on-brand shadow-xs transition-colors hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={15} />
            Thêm khối module
          </button>
        </div>
      )}
    </div>
  );
}
