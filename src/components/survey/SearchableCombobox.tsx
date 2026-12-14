"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Search, X } from "lucide-react";
import { matchesVnSearch } from "@/lib/provinces";

export interface SearchableComboboxOption {
  value: string;
  label: string;
  /** Subtle secondary hint (e.g. former merged provinces) */
  hint?: string;
  /** Extra diacritic-free search aliases (e.g. ["hcm", "sai gon", "binh duong"]) */
  aliases?: string[];
  /** Group label for pinned items vs rest */
  group?: "pinned" | "regular";
}

export interface SearchableComboboxProps {
  value: string;
  options: SearchableComboboxOption[];
  onChange: (value: string) => void;
  placeholder: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  loading?: boolean;
  emptyText?: string;
  pinnedGroupLabel?: string;
  regularGroupLabel?: string;
  ariaLabel: string;
  isDark?: boolean;
  accentColor?: string;
  invalid?: boolean;
  onInteract?: () => void;
  testId?: string;
}

export function SearchableCombobox({
  value,
  options,
  onChange,
  placeholder,
  searchPlaceholder = "Gõ để tìm nhanh (không cần dấu)...",
  disabled = false,
  loading = false,
  emptyText = "Không tìm thấy kết quả phù hợp",
  pinnedGroupLabel = "Thành phố lớn",
  regularGroupLabel = "Các tỉnh, thành khác",
  ariaLabel,
  isDark = false,
  accentColor = "#0b6b35",
  invalid = false,
  onInteract,
  testId,
}: SearchableComboboxProps) {
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filtered = useMemo(() => {
    if (!query.trim()) return options;
    return options.filter((opt) =>
      matchesVnSearch(opt.label, query, opt.aliases, opt.hint),
    );
  }, [options, query]);

  const hasPinnedSplit = useMemo(() => {
    if (query.trim()) return false;
    let hasPinned = false;
    let hasRegular = false;
    for (const opt of filtered) {
      if (opt.group === "pinned") hasPinned = true;
      else hasRegular = true;
      if (hasPinned && hasRegular) return true;
    }
    return false;
  }, [filtered, query]);

  const isOpen = open && !disabled;

  const clampedActiveIndex =
    filtered.length === 0 ? -1 : Math.max(0, Math.min(activeIndex, filtered.length - 1));

  // Auto-focus search input when opened
  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    }, 10);
    return () => window.clearTimeout(t);
  }, [isOpen]);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [isOpen]);

  // Keep active keyboard item scrolled into view
  useEffect(() => {
    if (!isOpen || clampedActiveIndex < 0 || !listRef.current) return;
    const item = listRef.current.querySelector<HTMLElement>(
      `[data-option-idx="${clampedActiveIndex}"]`,
    );
    item?.scrollIntoView({ block: "nearest" });
  }, [isOpen, clampedActiveIndex]);

  const handleOpenToggle = () => {
    if (disabled) return;
    onInteract?.();
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setQuery("");
        const currentIdx = options.findIndex((o) => o.value === value);
        setActiveIndex(currentIdx >= 0 ? currentIdx : 0);
      } else {
        setQuery("");
      }
      return next;
    });
  };

  const handleSelect = (opt: SearchableComboboxOption) => {
    onChange(opt.value);
    setOpen(false);
    setQuery("");
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    onChange("");
    setQuery("");
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!isOpen) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleOpenToggle();
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      setQuery("");
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (clampedActiveIndex >= 0 && filtered[clampedActiveIndex]) {
        handleSelect(filtered[clampedActiveIndex]);
      }
    }
  };

  const triggerBorderColor = invalid
    ? "#ef4444"
    : isOpen
      ? accentColor
      : value
        ? `${accentColor}99`
        : isDark
          ? "rgba(148, 163, 184, 0.32)"
          : "#cbd5e1";

  return (
    <div
      ref={rootRef}
      className="relative w-full min-w-0"
      data-combobox={testId}
      onMouseEnter={() => {
        if (!disabled) onInteract?.();
      }}
    >
      <button
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={handleOpenToggle}
        onKeyDown={handleKeyDown}
        onFocus={() => {
          if (!disabled) onInteract?.();
        }}
        data-combobox-trigger={testId}
        className="flex min-h-[44px] w-full min-w-0 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-base transition-all focus:outline-none disabled:cursor-not-allowed sm:text-sm"
        style={{
          backgroundColor: disabled
            ? isDark
              ? "rgba(30, 41, 59, 0.55)"
              : "#f1f5f9"
            : isDark
              ? "rgba(15, 23, 42, 0.9)"
              : "#f8fafc",
          borderColor: triggerBorderColor,
          color: disabled
            ? isDark
              ? "#64748b"
              : "#94a3b8"
            : value
              ? isDark
                ? "#f8fafc"
                : "#0f172a"
              : isDark
                ? "#94a3b8"
                : "#64748b",
          boxShadow: isOpen ? `0 0 0 2px ${accentColor}26` : undefined,
        }}
      >
        <span className={`min-w-0 flex-1 truncate ${value ? "font-semibold" : "font-normal"}`}>
          {selectedOption?.label || value || placeholder}
        </span>

        <span className="flex shrink-0 items-center gap-1">
          {loading ? (
            <Loader2 size={15} className="animate-spin text-slate-400" aria-hidden="true" />
          ) : value && !disabled ? (
            <span
              role="button"
              tabIndex={-1}
              aria-label={`Xóa ${ariaLabel}`}
              onClick={handleClear}
              className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200/80 hover:text-slate-700 sm:h-6 sm:w-6"
            >
              <X size={15} />
            </span>
          ) : null}
          <ChevronDown
            size={16}
            aria-hidden="true"
            className={`transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`}
            style={{ color: isDark ? "#94a3b8" : "#64748b" }}
          />
        </span>
      </button>

      {isOpen && (
        <div
          className="absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border shadow-xl"
          style={{
            backgroundColor: isDark ? "#0f172a" : "#ffffff",
            borderColor: isDark ? "rgba(148, 163, 184, 0.3)" : "#cbd5e1",
          }}
        >
          {/* Sticky search input */}
          <div
            className="flex items-center gap-2 border-b px-3 py-2"
            style={{
              borderColor: isDark ? "rgba(148, 163, 184, 0.2)" : "#e2e8f0",
              backgroundColor: isDark ? "#1e293b" : "#f8fafc",
            }}
          >
            <Search
              size={15}
              className="shrink-0"
              style={{ color: isDark ? "#94a3b8" : "#64748b" }}
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              inputMode="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              data-combobox-search={testId}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder={searchPlaceholder}
              className="min-h-[40px] min-w-0 flex-1 bg-transparent text-base focus:outline-none sm:min-h-0 sm:text-sm"
              style={{ color: isDark ? "#f8fafc" : "#0f172a" }}
            />
            {query ? (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(0);
                  searchInputRef.current?.focus();
                }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 sm:h-6 sm:w-6"
              >
                <X size={15} />
              </button>
            ) : null}
          </div>

          {/* Options list */}
          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            className="max-h-64 overflow-y-auto overscroll-contain p-1.5"
          >
            {loading && options.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                <Loader2 size={15} className="animate-spin" />
                Đang tải danh sách...
              </div>
            ) : filtered.length === 0 ? (
              <div
                className="px-3 py-6 text-center text-xs"
                style={{ color: isDark ? "#94a3b8" : "#64748b" }}
              >
                {emptyText}
              </div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === clampedActiveIndex;
                const showPinnedHeader = hasPinnedSplit && idx === 0 && opt.group === "pinned";
                const prevOpt = idx > 0 ? filtered[idx - 1] : null;
                const showRegularHeader =
                  hasPinnedSplit && opt.group !== "pinned" && prevOpt?.group === "pinned";

                return (
                  <div key={`${opt.value}-${idx}`}>
                    {showPinnedHeader && (
                      <div
                        className="px-2.5 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider"
                        style={{ color: isDark ? "#94a3b8" : "#64748b" }}
                      >
                        {pinnedGroupLabel}
                      </div>
                    )}
                    {showRegularHeader && (
                      <div
                        className="mt-1.5 border-t px-2.5 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider"
                        style={{
                          borderColor: isDark ? "rgba(148, 163, 184, 0.2)" : "#e2e8f0",
                          color: isDark ? "#94a3b8" : "#64748b",
                        }}
                      >
                        {regularGroupLabel}
                      </div>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-option-idx={idx}
                      data-combobox-option={opt.value}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(opt)}
                      className="flex min-h-[44px] w-full min-w-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2.5 text-left transition-colors sm:min-h-0 sm:items-start sm:py-2"
                      style={{
                        backgroundColor: isSelected
                          ? isDark
                            ? "rgba(56, 189, 248, 0.18)"
                            : `${accentColor}14`
                          : isActive
                            ? isDark
                              ? "rgba(148, 163, 184, 0.14)"
                              : "#f1f5f9"
                            : "transparent",
                        color: isDark ? "#f8fafc" : "#0f172a",
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm leading-snug ${isSelected ? "font-bold" : "font-medium"}`}>
                          {opt.label}
                        </span>
                        {opt.hint ? (
                          <span
                            className="mt-0.5 block text-[11px] leading-4"
                            style={{ color: isDark ? "#94a3b8" : "#64748b" }}
                          >
                            {opt.hint}
                          </span>
                        ) : null}
                      </span>
                      {isSelected ? (
                        <Check
                          size={15}
                          className="mt-0.5 shrink-0"
                          style={{ color: isDark ? "#38bdf8" : accentColor }}
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
