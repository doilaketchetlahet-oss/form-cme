"use client";

import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { normalizeSearchText } from "@/lib/hscc/program";

export type ComboboxOption = {
  value: string;
  label: string;
  description?: string;
};

export type HsccComboboxProps = {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  /**
   * When true, typed text is itself a valid value (free entry).
   * When false, only picking a suggestion commits a value.
   */
  allowCustom?: boolean;
  /** Clear the input text right after picking an option (useful for multi-chip pickers). */
  resetOnSelect?: boolean;
  /** Show an inline clear button when a non-empty value is present. */
  clearable?: boolean;
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  disabled?: boolean;
  emptyText?: string;
  className?: string;
};

export function HsccCombobox({
  options,
  value,
  onChange,
  allowCustom = false,
  resetOnSelect = false,
  clearable = false,
  placeholder,
  id,
  ariaLabel,
  ariaInvalid,
  disabled = false,
  emptyText = "Không có kết quả phù hợp.",
  className = "",
}: HsccComboboxProps) {
  const reactId = useId();
  const listId = `${reactId}-list`;

  const selectedLabel = useMemo(() => {
    const found = options.find((option) => option.value === value);
    if (found) return found.label;
    return allowCustom ? value : "";
  }, [options, value, allowCustom]);

  const [isFocused, setIsFocused] = useState(false);
  const [draftQuery, setDraftQuery] = useState(selectedLabel);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  // Until the user types after focusing, show ALL options so a pre-filled value doesn't hide choices.
  const [typed, setTyped] = useState(false);
  const activeOptionRef = useRef<HTMLLIElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const displayValue = isFocused ? draftQuery : selectedLabel;

  const filtered = useMemo(() => {
    const q = typed ? normalizeSearchText(draftQuery) : "";
    const base = q
      ? options.filter(
          (option) =>
            normalizeSearchText(option.label).includes(q) ||
            (option.description ? normalizeSearchText(option.description).includes(q) : false),
        )
      : options;
    return base.slice(0, 60);
  }, [draftQuery, options, typed]);

  const safeHighlighted = filtered.length > 0 ? Math.min(highlighted, filtered.length - 1) : 0;

  useEffect(() => {
    if (open) {
      activeOptionRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [safeHighlighted, open]);

  const commit = (option: ComboboxOption) => {
    onChange(option.value);
    setDraftQuery(resetOnSelect ? "" : option.label);
    setTyped(false);
    setOpen(false);
    setHighlighted(0);
  };

  const handleClear = () => {
    if (disabled) return;
    onChange("");
    setDraftQuery("");
    setTyped(false);
    setOpen(false);
    setHighlighted(0);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setHighlighted((index) => Math.min(index + 1, Math.max(0, filtered.length - 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setHighlighted((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      if (open && filtered[safeHighlighted]) {
        event.preventDefault();
        commit(filtered[safeHighlighted]);
      } else if (open && allowCustom) {
        event.preventDefault();
        setOpen(false);
        setTyped(false);
      }
    } else if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        event.stopPropagation();
      }
      setOpen(false);
      setTyped(false);
      if (!allowCustom) {
        setDraftQuery(selectedLabel);
      }
    }
  };

  const showClear = clearable && !disabled && Boolean(displayValue);

  return (
    <div className={`relative ${className}`}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          open && filtered[safeHighlighted] ? `${listId}-opt-${safeHighlighted}` : undefined
        }
        aria-invalid={ariaInvalid || undefined}
        autoComplete="off"
        disabled={disabled}
        className={`h-11 w-full rounded-lg border bg-white pl-10 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${
          showClear ? "pr-16" : "pr-9"
        } ${
          ariaInvalid
            ? "border-rose-400 focus:border-rose-600 focus:ring-2 focus:ring-rose-600/20"
            : "border-slate-200 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
        }`}
        placeholder={placeholder}
        value={displayValue}
        onChange={(event) => {
          const next = event.target.value;
          setDraftQuery(next);
          setTyped(true);
          setOpen(true);
          setHighlighted(0);
          if (allowCustom) {
            onChange(next);
          }
        }}
        onClick={() => {
          if (!disabled && !open) {
            setOpen(true);
          }
        }}
        onFocus={(event) => {
          if (disabled) return;
          setIsFocused(true);
          setDraftQuery(selectedLabel);
          setTyped(false);
          setOpen(true);
          setHighlighted(0);
          event.currentTarget.select();
        }}
        onBlur={() => {
          setIsFocused(false);
          setTyped(false);
          setOpen(false);
        }}
        onKeyDown={handleKeyDown}
      />

      {showClear ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Xóa giá trị đã chọn"
          onMouseDown={(event) => event.preventDefault()}
          onClick={handleClear}
          className="absolute right-8 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}

      <ChevronDown
        className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform ${
          open ? "rotate-180" : ""
        }`}
        aria-hidden="true"
      />

      {open && !disabled ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl"
        >
          {filtered.length > 0 ? (
            filtered.map((option, index) => {
              const isActive = index === safeHighlighted;
              const isSelected = option.value === value;
              return (
                <li
                  key={option.value}
                  role="option"
                  id={`${listId}-opt-${index}`}
                  aria-selected={isSelected}
                  ref={isActive ? activeOptionRef : null}
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setHighlighted(index)}
                    onClick={() => commit(option)}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left transition ${
                      isActive ? "bg-blue-50" : "bg-white hover:bg-slate-50"
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">
                        {option.label}
                      </span>
                      {option.description ? (
                        <span className="block truncate text-xs text-slate-500">
                          {option.description}
                        </span>
                      ) : null}
                    </span>
                    {isSelected ? (
                      <Check className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
                    ) : null}
                  </button>
                </li>
              );
            })
          ) : (
            <li className="px-3 py-3 text-sm text-slate-500">
              {allowCustom && draftQuery.trim()
                ? `Dùng giá trị tùy chỉnh: “${draftQuery.trim()}”`
                : emptyText}
            </li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
