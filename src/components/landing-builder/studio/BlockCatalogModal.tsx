"use client";

import { useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Plus, Search, X } from "lucide-react";
import {
  BLOCK_CATALOG,
  BLOCK_CATEGORY_LABELS,
  MAX_LANDING_SECTIONS,
  type BlockCategoryId,
  type LandingSectionType,
} from "@/lib/landing";
import { LandingIcon } from "@/lib/landing/icons";

const CATEGORY_ORDER: BlockCategoryId[] = ["opening", "program", "conversion", "trust"];

export interface BlockCatalogModalProps {
  open: boolean;
  onClose: () => void;
  onSelectBlock: (type: LandingSectionType) => void;
  currentCount: number;
  insertAfterLabel?: string | null;
}

export function BlockCatalogModal({
  open,
  onClose,
  onSelectBlock,
  currentCount,
  insertAfterLabel,
}: BlockCatalogModalProps) {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<BlockCategoryId | "all">("all");

  const atLimit = currentCount >= MAX_LANDING_SECTIONS;

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const categories = activeCategory === "all" ? CATEGORY_ORDER : [activeCategory];
    return categories
      .map((category) => {
        const items = BLOCK_CATALOG.filter((item) => {
          if (item.category !== category) return false;
          if (!q) return true;
          return (
            item.label.toLowerCase().includes(q) ||
            item.shortLabel.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            item.type.toLowerCase().includes(q)
          );
        });
        return { category, label: BLOCK_CATEGORY_LABELS[category], items };
      })
      .filter((group) => group.items.length > 0);
  }, [activeCategory, query]);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setQuery("");
      setActiveCategory("all");
      onClose();
    }
  };

  const handlePick = (type: LandingSectionType) => {
    if (atLimit) return;
    onSelectBlock(type);
    setQuery("");
    setActiveCategory("all");
  };

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-slate-900/45 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby="block-catalog-desc"
          className="fixed left-1/2 top-1/2 z-[81] flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="text-base font-semibold text-slate-900">
                Thêm khối module vào Landing Page
              </Dialog.Title>
              <Dialog.Description id="block-catalog-desc" className="mt-0.5 text-xs text-slate-500">
                {insertAfterLabel
                  ? `Khối mới sẽ được chèn ngay bên dưới “${insertAfterLabel}”.`
                  : "Chọn một khối có sẵn mẫu tiếng Việt để thêm vào cuối trang. Kéo thả hoặc bấm lên/xuống để sắp xếp lại."}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Đóng danh mục khối"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                <X size={16} />
              </button>
            </Dialog.Close>
          </div>

          {/* Search & Category Tabs */}
          <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm khối: Hero, Diễn giả, Chương trình, Gói phí, PayOS, Bản đồ..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/15"
                  autoFocus
                />
              </div>
              <span className="shrink-0 text-xs font-medium text-slate-500 tabular-nums">
                {currentCount}/{MAX_LANDING_SECTIONS} khối
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5" role="tablist" aria-label="Nhóm khối module">
              <button
                type="button"
                role="tab"
                aria-selected={activeCategory === "all"}
                onClick={() => setActiveCategory("all")}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeCategory === "all"
                    ? "bg-sky-600 text-on-brand"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
                }`}
              >
                Tất cả ({BLOCK_CATALOG.length})
              </button>
              {CATEGORY_ORDER.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    activeCategory === cat
                      ? "bg-sky-600 text-on-brand"
                      : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
                  }`}
                >
                  {BLOCK_CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          {/* Limit Notice */}
          {atLimit && (
            <div className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs font-medium text-amber-800">
              Trang đã đạt giới hạn tối đa {MAX_LANDING_SECTIONS} khối. Hãy xóa bớt khối không dùng trước khi thêm mới.
            </div>
          )}

          {/* Catalog Grid */}
          <div className="flex-1 overflow-y-auto px-5 py-4">
            {filteredGroups.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-12 text-center">
                <p className="text-sm font-medium text-slate-700">Không tìm thấy khối phù hợp</p>
                <p className="mt-1 text-xs text-slate-500">Thử từ khóa khác hoặc chọn nhóm “Tất cả”.</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setActiveCategory("all");
                  }}
                  className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Đặt lại bộ lọc
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                {filteredGroups.map((group) => (
                  <section key={group.category} aria-label={group.label}>
                    <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      {group.label}
                    </h3>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {group.items.map((item) => (
                        <button
                          key={item.type}
                          type="button"
                          disabled={atLimit}
                          onClick={() => handlePick(item.type)}
                          className="group flex flex-col items-start rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-all hover:border-sky-400 hover:bg-sky-50/40 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-100 bg-sky-50 text-sky-700 transition-colors group-hover:border-sky-200 group-hover:bg-sky-100">
                              <LandingIcon name={item.icon} size={18} />
                            </div>
                            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 transition-colors group-hover:border-sky-300 group-hover:bg-sky-600 group-hover:text-on-brand">
                              <Plus size={12} />
                              Thêm
                            </span>
                          </div>
                          <div className="mt-2.5 text-sm font-semibold text-slate-900">
                            {item.label}
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                            {item.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
