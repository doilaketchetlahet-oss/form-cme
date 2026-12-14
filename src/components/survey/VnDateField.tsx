"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  autoMaskVnDateInput,
  formatDateIso,
  formatDateVn,
  parseDateInput,
  validateDateField,
  type ParsedDateParts,
} from "@/lib/field-validation";

export interface VnDateFieldProps {
  questionId: string;
  ariaLabel: string;
  value: string;
  required: boolean;
  /** "vn" stores "dd/mm/yyyy" (for text date-of-birth fields); "iso" stores "yyyy-mm-dd" (for type="date"). */
  outputFormat: "vn" | "iso";
  disallowFuture?: boolean;
  showValidation?: boolean;
  /** Suppress the bottom inline error when the parent card is already showing its top error banner. */
  hideInlineError?: boolean;
  isDark?: boolean;
  accentColor?: string;
  inputSurfaceStyle?: CSSProperties;
  onChange: (nextValue: string) => void;
}

const WEEKDAYS_VI = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;
const MONTHS_VI = [
  "Tháng 1",
  "Tháng 2",
  "Tháng 3",
  "Tháng 4",
  "Tháng 5",
  "Tháng 6",
  "Tháng 7",
  "Tháng 8",
  "Tháng 9",
  "Tháng 10",
  "Tháng 11",
  "Tháng 12",
] as const;

function toDisplayDate(raw: string): string {
  const parsed = parseDateInput(raw);
  return parsed ? formatDateVn(parsed) : raw;
}

function buildMonthGrid(year: number, month: number): Array<number | null> {
  // Monday-first Vietnamese calendar (Mon=0 ... Sun=6)
  const firstDay = new Date(year, month - 1, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells: Array<number | null> = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function VnDateField({
  questionId,
  ariaLabel,
  value,
  required,
  outputFormat,
  disallowFuture = false,
  showValidation = false,
  hideInlineError = false,
  isDark = false,
  accentColor = "#0b6b35",
  inputSurfaceStyle,
  onChange,
}: VnDateFieldProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [now] = useState<Date>(() => new Date());
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();

  const [syncedValue, setSyncedValue] = useState(value);
  const [textInput, setTextInput] = useState(() => toDisplayDate(value));
  const [touched, setTouched] = useState(false);
  const [open, setOpen] = useState(false);

  // Render-time external prop sync (React 19 safe, avoids setState in useEffect)
  if (value !== syncedValue) {
    setSyncedValue(value);
    const parsedIncoming = parseDateInput(value);
    const parsedCurrent = parseDateInput(textInput);
    const matchesCurrent =
      value === textInput ||
      (parsedIncoming !== null &&
        parsedCurrent !== null &&
        parsedIncoming.year === parsedCurrent.year &&
        parsedIncoming.month === parsedCurrent.month &&
        parsedIncoming.day === parsedCurrent.day);
    if (!matchesCurrent) {
      setTextInput(toDisplayDate(value));
    }
  }

  const parsedSelected = useMemo(() => parseDateInput(textInput), [textInput]);

  // Default calendar view year: selected year, or 1990 for birth-date fields, or current year
  const [viewYear, setViewYear] = useState<number>(
    () => parsedSelected?.year ?? (disallowFuture ? Math.min(1990, currentYear - 18) : currentYear),
  );
  const [viewMonth, setViewMonth] = useState<number>(
    () => parsedSelected?.month ?? currentMonth,
  );

  // Close popover on click-outside or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        inputRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const minYear = 1900;
  const maxYear = disallowFuture ? currentYear : currentYear + 20;

  const yearOptions = useMemo(() => {
    const years: number[] = [];
    for (let y = maxYear; y >= minYear; y--) years.push(y);
    return years;
  }, [minYear, maxYear]);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const validationError = useMemo(
    () =>
      validateDateField(textInput, {
        required,
        disallowFuture,
        minYear,
        maxYear,
        today: now,
      }),
    [textInput, required, disallowFuture, minYear, maxYear, now],
  );

  const showError = Boolean(validationError) && (touched || showValidation);

  const emitValidParts = (parts: ParsedDateParts) => {
    const display = formatDateVn(parts);
    const out = outputFormat === "iso" ? formatDateIso(parts) : display;
    setTextInput(display);
    setSyncedValue(out);
    setTouched(true);
    onChange(out);
  };

  const handleTextChange = (rawNext: string) => {
    const masked = autoMaskVnDateInput(rawNext, textInput);
    setTextInput(masked);

    const trimmed = masked.trim();
    if (!trimmed) {
      setSyncedValue("");
      onChange("");
      return;
    }

    const parsed = parseDateInput(trimmed);
    if (parsed) {
      const out = outputFormat === "iso" ? formatDateIso(parsed) : formatDateVn(parsed);
      setSyncedValue(out);
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
      onChange(out);
    } else {
      // Emit raw incomplete/invalid string so parent validation knows user entered something invalid
      setSyncedValue(trimmed);
      onChange(trimmed);
    }
  };

  const handleBlur = () => {
    setTouched(true);
    const parsed = parseDateInput(textInput);
    if (parsed) {
      const normalized = formatDateVn(parsed);
      if (normalized !== textInput) {
        setTextInput(normalized);
      }
      const out = outputFormat === "iso" ? formatDateIso(parsed) : normalized;
      if (out !== value) {
        setSyncedValue(out);
        onChange(out);
      }
    }
  };

  const handleToggleCalendar = () => {
    if (!open && parsedSelected) {
      setViewYear(parsedSelected.year);
      setViewMonth(parsedSelected.month);
    }
    setOpen((prev) => !prev);
  };

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      if (viewYear > minYear) {
        setViewYear((y) => y - 1);
        setViewMonth(12);
      }
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      if (viewYear < maxYear) {
        setViewYear((y) => y + 1);
        setViewMonth(1);
      }
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const isFutureDay = (y: number, m: number, d: number): boolean => {
    if (!disallowFuture) return false;
    if (y > currentYear) return true;
    if (y < currentYear) return false;
    if (m > currentMonth) return true;
    if (m < currentMonth) return false;
    return d > currentDay;
  };

  const handleSelectDay = (day: number) => {
    if (isFutureDay(viewYear, viewMonth, day)) return;
    emitValidParts({ year: viewYear, month: viewMonth, day });
    setOpen(false);
  };

  const handleClear = () => {
    setTextInput("");
    setSyncedValue("");
    setTouched(true);
    onChange("");
    setOpen(false);
    inputRef.current?.focus();
  };

  const handlePickToday = () => {
    const todayParts = { year: currentYear, month: currentMonth, day: currentDay };
    setViewYear(currentYear);
    setViewMonth(currentMonth);
    emitValidParts(todayParts);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative" data-vn-date={questionId}>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="bday"
          aria-label={ariaLabel}
          aria-invalid={showError || undefined}
          value={textInput}
          maxLength={10}
          placeholder="dd/mm/yyyy (VD: 15/08/1985)"
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={(e) => {
            if (e.altKey && e.key === "ArrowDown") {
              e.preventDefault();
              handleToggleCalendar();
            }
          }}
          style={{
            ...inputSurfaceStyle,
            ...(showError ? { borderColor: "#ef4444" } : {}),
          }}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-4 pr-20 text-sm font-medium tabular-nums text-slate-800 placeholder:font-normal placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500/20 transition-all"
        />

        <div className="absolute right-2 flex items-center gap-1">
          {textInput ? (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Xóa ngày đã nhập"
              title="Xóa ngày"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition ${
                isDark
                  ? "text-slate-400 hover:bg-white/10 hover:text-slate-200"
                  : "text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              }`}
            >
              <X size={15} />
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleToggleCalendar}
            aria-label="Mở lịch chọn ngày"
            aria-expanded={open}
            title="Bấm để chọn ngày trên lịch"
            data-vn-date-toggle={questionId}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
              open
                ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                : isDark
                  ? "border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
                  : "border-slate-200 bg-white text-slate-600 hover:border-emerald-400 hover:bg-emerald-50/70 hover:text-emerald-700"
            }`}
          >
            <CalendarDays size={16} />
          </button>
        </div>
      </div>

      {/* Subtle hint when untouched */}
      {!showError && !textInput ? (
        <p
          className="mt-1.5 text-[11px]"
          style={{ color: isDark ? "#94a3b8" : "#64748b" }}
        >
          Gõ trực tiếp theo dạng <strong>ngày/tháng/năm</strong> (VD: 15/08/1985) hoặc bấm biểu tượng lịch để chọn.
        </p>
      ) : null}

      {/* Inline validation error */}
      {showError && !hideInlineError && validationError ? (
        <p
          role="alert"
          data-vn-date-error={questionId}
          className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-500"
        >
          <AlertCircle size={13} className="shrink-0" />
          <span>{validationError}</span>
        </p>
      ) : null}

      {/* Google-Form-Style Interactive Calendar Popover */}
      {open ? (
        <div
          role="dialog"
          aria-label="Chọn ngày trên lịch"
          data-vn-date-popover={questionId}
          className={`absolute left-0 top-full z-50 mt-2 w-full max-w-[320px] rounded-2xl border p-3.5 shadow-xl ${
            isDark
              ? "border-slate-700 bg-slate-900 text-slate-100"
              : "border-slate-200 bg-white text-slate-900"
          }`}
        >
          {/* Month / Year quick selector bar */}
          <div className="mb-3 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Tháng trước"
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
                isDark
                  ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <ChevronLeft size={15} />
            </button>

            <div className="flex min-w-0 flex-1 items-center justify-center gap-1">
              <select
                aria-label="Chọn tháng"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className={`h-8 min-w-0 flex-1 whitespace-nowrap rounded-lg border px-1.5 text-xs font-bold focus:outline-none ${
                  isDark
                    ? "border-slate-700 bg-slate-800 text-slate-100"
                    : "border-slate-200 bg-white text-slate-800"
                }`}
              >
                {MONTHS_VI.map((label, idx) => (
                  <option key={label} value={idx + 1}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Chọn năm"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className={`h-8 w-[72px] shrink-0 whitespace-nowrap rounded-lg border px-1.5 text-xs font-bold tabular-nums focus:outline-none ${
                  isDark
                    ? "border-slate-700 bg-slate-800 text-slate-100"
                    : "border-slate-200 bg-white text-slate-800"
                }`}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Tháng sau"
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
                isDark
                  ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <ChevronRight size={15} />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="mb-1 grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS_VI.map((wd) => (
              <span
                key={wd}
                className={`py-1 text-[11px] font-bold ${
                  isDark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                {wd}
              </span>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, idx) => {
              if (day === null) {
                return <span key={`empty-${idx}`} className="h-9" />;
              }
              const disabled = isFutureDay(viewYear, viewMonth, day);
              const isSelected =
                parsedSelected !== null &&
                parsedSelected.year === viewYear &&
                parsedSelected.month === viewMonth &&
                parsedSelected.day === day;
              const isToday =
                viewYear === currentYear && viewMonth === currentMonth && day === currentDay;

              return (
                <button
                  key={`day-${day}`}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectDay(day)}
                  style={
                    isSelected
                      ? { backgroundColor: accentColor, color: "#ffffff" }
                      : isToday
                        ? { borderColor: accentColor, color: accentColor }
                        : undefined
                  }
                  className={`flex h-9 w-full items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition ${
                    disabled
                      ? "cursor-not-allowed opacity-30"
                      : isSelected
                        ? "font-bold shadow-xs"
                        : isToday
                          ? "border font-bold"
                          : isDark
                            ? "text-slate-200 hover:bg-slate-800"
                            : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer actions */}
          <div
            className={`mt-3 flex items-center justify-between border-t pt-2.5 text-xs font-semibold ${
              isDark ? "border-slate-800" : "border-slate-100"
            }`}
          >
            <button
              type="button"
              onClick={handleClear}
              className="rounded-md px-2 py-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              Xóa
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePickToday}
                style={{ color: accentColor }}
                className="rounded-md px-2 py-1 transition hover:bg-emerald-50"
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className={`rounded-md px-2.5 py-1 transition ${
                  isDark
                    ? "bg-slate-800 text-slate-200 hover:bg-slate-700"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
