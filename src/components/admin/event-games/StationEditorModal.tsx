"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Image as ImageIcon,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  DEFAULT_MEMORY_IMAGE_URL,
  type GameType,
  type LuckyEnvelopeConfig,
  type LuckyReward,
  type MemoryQuizConfig,
  type MultiplierScope,
  type QuizConfig,
  type QuizQuestion,
  type ScoringMode,
  type StationConfig,
  type StationStatus,
} from "@/lib/event-games/types";

/** Giá trị form chỉnh sửa một game (station). `id` trống = game mới. */
export type StationFormValue = {
  id?: string;
  slug: string;
  title: string;
  subtitle: string;
  game_type: GameType;
  sort_order: number;
  status: StationStatus;
  config: StationConfig;
};

export const STATION_STATUS_LABELS: Record<StationStatus, string> = {
  open: "Mở",
  paused: "Tạm dừng",
  closed: "Đóng",
};

export const GAME_TYPE_LABELS: Record<GameType, string> = {
  quiz: "Trắc nghiệm nhanh (Quiz)",
  lucky_envelope: "Săn lì xì",
  memory_quiz: "Thử tài ghi nhớ",
};

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20";

const TEXTAREA_CLASS =
  "w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20";

const BTN_PRIMARY =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-600 px-3.5 text-sm font-medium text-white transition-colors hover:bg-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation]";

const BTN_SECONDARY =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50 [touch-action:manipulation]";

export function makeId(prefix: string) {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

export function emptyQuestion(): QuizQuestion {
  return { id: makeId("q"), text: "", options: ["", "", "", ""], correctIndex: 0, timeLimitSec: null };
}

/** Cấu hình mặc định khi thêm một game mới theo loại. */
export function defaultConfigFor(type: GameType): StationConfig {
  if (type === "quiz") {
    return {
      scoringMode: "fixed",
      timePerQuestionSec: 10,
      pointsPerCorrect: 100,
      speedBonusMax: 50,
      questions: [emptyQuestion()],
    } satisfies QuizConfig;
  }
  if (type === "lucky_envelope") {
    return {
      countdownSec: 10,
      allowShake: true,
      allowTap: true,
      interactionMode: "shake_or_tap",
      envelopeStyle: "tet-red",
      greetingText: "Chúc mừng năm mới — An khang thịnh vượng",
      instructionText: "Lắc điện thoại hoặc chạm vào bao lì xì để nhận quà",
      rewards: [
        { id: makeId("r"), label: "+100 Điểm", type: "points", value: 100, weight: 60, maxStock: null, color: "#DC2626" },
        { id: makeId("r"), label: "+500 Điểm", type: "points", value: 500, weight: 30, maxStock: 20, color: "#CA8A04" },
        {
          id: makeId("r"),
          label: "x2 Hệ số điểm",
          type: "multiplier",
          value: 2,
          multiplierScope: "all_points",
          weight: 10,
          maxStock: 5,
          color: "#BE123C",
        },
      ],
    } satisfies LuckyEnvelopeConfig;
  }
  return {
    imageUrl: DEFAULT_MEMORY_IMAGE_URL,
    imageCaption: "Quan sát kỹ các chi tiết trong bức tranh",
    observeDurationSec: 60,
    scoringMode: "fixed",
    timePerQuestionSec: 15,
    pointsPerCorrect: 100,
    speedBonusMax: 50,
    questions: [emptyQuestion()],
  } satisfies MemoryQuizConfig;
}

type Props = {
  open: boolean;
  initial: StationFormValue | null;
  onClose: () => void;
  onSave: (value: StationFormValue) => Promise<boolean>;
  uploadAsset: (file: File) => Promise<string | null>;
};

export function StationEditorModal({ open, initial, onClose, onSave, uploadAsset }: Props) {
  if (!open || !initial) return null;
  // key ép tạo lại state khi đổi game đang sửa.
  return (
    <StationEditorDialog
      key={initial.id ?? `new-${initial.game_type}-${initial.slug}`}
      initial={initial}
      onClose={onClose}
      onSave={onSave}
      uploadAsset={uploadAsset}
    />
  );
}

function StationEditorDialog({
  initial,
  onClose,
  onSave,
  uploadAsset,
}: Omit<Props, "open" | "initial"> & { initial: StationFormValue }) {
  const [value, setValue] = useState<StationFormValue>(() => structuredClone(initial));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose, saving]);

  const patchConfig = (partial: Partial<QuizConfig & LuckyEnvelopeConfig & MemoryQuizConfig>) =>
    setValue((prev) => ({ ...prev, config: { ...prev.config, ...partial } as StationConfig }));

  const handleSave = async () => {
    const error = validateStation(value);
    if (error) {
      toast.error(error);
      return;
    }
    setSaving(true);
    try {
      const rules = ((value.config as { rules?: string[] }).rules ?? []).map((r) => r.trim()).filter(Boolean);
      const ok = await onSave({ ...value, title: value.title.trim(), config: { ...value.config, rules } as StationConfig });
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-lp-root=""
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/40 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="station-editor-title"
        className="flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-xl border border-slate-200/80 bg-white shadow-xl sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/70 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500">{GAME_TYPE_LABELS[value.game_type]}</span>
              <span className="rounded-md border border-slate-200/80 bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                /{value.slug}
              </span>
            </div>
            <h2 id="station-editor-title" className="mt-1 truncate text-lg font-semibold text-slate-900">
              {value.id ? "Chỉnh sửa game" : "Thêm game mới"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            title="Đóng"
            aria-label="Đóng"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:opacity-40 [touch-action:manipulation]"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Tên game" className="sm:col-span-2">
              <input
                value={value.title}
                onChange={(e) => setValue({ ...value, title: e.target.value })}
                maxLength={120}
                className={INPUT_CLASS}
                placeholder="VD: Game 1 - Tết Quiz"
              />
            </Field>
            <Field label="Mô tả ngắn / luật chơi" className="sm:col-span-2">
              <textarea
                value={value.subtitle}
                onChange={(e) => setValue({ ...value, subtitle: e.target.value })}
                maxLength={400}
                rows={2}
                className={TEXTAREA_CLASS}
              />
            </Field>
            <Field label="Mã đường dẫn game (slug)">
              <input
                value={value.slug}
                onChange={(e) =>
                  setValue({
                    ...value,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40),
                  })
                }
                className={`${INPUT_CLASS} font-mono`}
              />
            </Field>
            <Field label="Trạng thái">
              <select
                value={value.status}
                onChange={(e) => setValue({ ...value, status: e.target.value as StationStatus })}
                className={INPUT_CLASS}
              >
                <option value="open">Mở — người chơi vào được</option>
                <option value="paused">Tạm dừng — chờ MC mở</option>
                <option value="closed">Đóng — kết thúc game</option>
              </select>
            </Field>
            <RulesEditor
              rules={(value.config as { rules?: string[] }).rules ?? []}
              onChange={(rules) => patchConfig({ rules })}
            />
          </section>

          {value.game_type === "quiz" && (
            <QuizSection config={value.config as QuizConfig} patch={patchConfig} />
          )}
          {value.game_type === "lucky_envelope" && (
            <EnvelopeSection config={value.config as LuckyEnvelopeConfig} patch={patchConfig} />
          )}
          {value.game_type === "memory_quiz" && (
            <MemorySection
              config={value.config as MemoryQuizConfig}
              patch={patchConfig}
              uploadAsset={uploadAsset}
            />
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200/70 bg-slate-50/80 px-5 py-3 sm:flex-row sm:justify-end sm:px-6">
          <button type="button" onClick={onClose} disabled={saving} className={BTN_SECONDARY}>
            Huỷ
          </button>
          <button type="button" onClick={() => void handleSave()} disabled={saving} className={BTN_PRIMARY}>
            {saving ? (
              <Loader2 size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
            ) : (
              <Save size={16} strokeWidth={1.75} aria-hidden="true" />
            )}
            Lưu game
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Validation ───────────────────────── */

export function validateStation(value: StationFormValue): string | null {
  if (!value.title.trim()) return "Vui lòng nhập tên game";
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(value.slug)) {
    return "Mã đường dẫn game chỉ gồm chữ thường, số và dấu gạch ngang";
  }
  if (value.game_type === "lucky_envelope") {
    const cfg = value.config as LuckyEnvelopeConfig;
    if (!(cfg.countdownSec >= 3)) return "Thời gian đếm ngược tối thiểu 3 giây";
    if (!cfg.rewards.length) return "Cần ít nhất 1 phần thưởng";
    for (const [i, r] of cfg.rewards.entries()) {
      if (!r.label.trim()) return `Phần thưởng #${i + 1} chưa có nhãn`;
      if (!(r.value > 0)) return `Phần thưởng #${i + 1}: giá trị phải lớn hơn 0`;
      if (!(r.weight >= 0)) return `Phần thưởng #${i + 1}: tỷ trọng không hợp lệ`;
      if (r.maxStock !== null && !(r.maxStock >= 0)) return `Phần thưởng #${i + 1}: số lượng không hợp lệ`;
    }
    if (!cfg.rewards.some((r) => r.weight > 0)) return "Cần ít nhất 1 phần thưởng có tỷ trọng lớn hơn 0";
    return null;
  }
  const cfg = value.config as QuizConfig | MemoryQuizConfig;
  if (!(cfg.timePerQuestionSec >= 3)) return "Thời gian mỗi câu tối thiểu 3 giây";
  if (!(cfg.pointsPerCorrect >= 0)) return "Điểm mỗi câu đúng không hợp lệ";
  if (value.game_type === "memory_quiz") {
    const mem = cfg as MemoryQuizConfig;
    if (!mem.imageUrl) return "Vui lòng chọn bức tranh quan sát";
    if (!(mem.observeDurationSec >= 5)) return "Thời gian quan sát tối thiểu 5 giây";
  }
  if (!cfg.questions.length) return "Cần ít nhất 1 câu hỏi";
  for (const [i, q] of cfg.questions.entries()) {
    if (!q.text.trim()) return `Câu ${i + 1} chưa có nội dung`;
    if (q.options.length !== 4 || q.options.some((o) => !o.trim())) return `Câu ${i + 1} cần đủ 4 đáp án`;
    if (!(q.correctIndex >= 0 && q.correctIndex <= 3)) return `Câu ${i + 1} chưa chọn đáp án đúng`;
    if (q.timeLimitSec != null && !(q.timeLimitSec >= 3)) return `Câu ${i + 1}: thời gian riêng tối thiểu 3 giây`;
  }
  return null;
}

/* ───────────────────────── Shared bits ───────────────────────── */

function Field({
  label,
  hint,
  className = "",
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

function NumberInput({
  value,
  onChange,
  min,
  max,
  step,
  placeholder,
  allowEmpty,
}: {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  allowEmpty?: boolean;
}) {
  return (
    <input
      type="number"
      inputMode="decimal"
      value={value ?? ""}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === "") {
          onChange(allowEmpty ? null : 0);
          return;
        }
        const num = Number(raw);
        if (Number.isFinite(num)) onChange(num);
      }}
      className={`${INPUT_CLASS} tabular-nums`}
    />
  );
}

function RulesEditor({ rules, onChange }: { rules: string[]; onChange: (rules: string[]) => void }) {
  return (
    <div className="sm:col-span-2">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600 tabular-nums">
          Luật chơi hiển thị cho người chơi ({rules.length})
        </span>
        <button
          type="button"
          onClick={() => onChange([...rules, ""])}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation]"
        >
          <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Thêm dòng
        </button>
      </div>
      {rules.length === 0 ? (
        <p className="rounded-lg border border-slate-200/70 bg-slate-50/80 px-3 py-2 text-xs text-slate-500">
          Chưa có luật chơi riêng
        </p>
      ) : (
        <ul className="space-y-2">
          {rules.map((rule, index) => (
            <li key={index} className="flex items-center gap-2">
              <span className="w-6 text-center font-mono text-xs text-slate-400 tabular-nums">{index + 1}</span>
              <input
                value={rule}
                onChange={(e) => onChange(rules.map((r, i) => (i === index ? e.target.value : r)))}
                maxLength={200}
                aria-label={`Luật chơi ${index + 1}`}
                className={`${INPUT_CLASS} h-9 flex-1`}
              />
              <IconButton label="Xoá dòng" danger onClick={() => onChange(rules.filter((_, i) => i !== index))}>
                <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-slate-900">{children}</h3>
      {aside}
    </div>
  );
}

function ScoringFields({
  config,
  patch,
}: {
  config: QuizConfig | MemoryQuizConfig;
  patch: (p: Partial<QuizConfig>) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Cách tính điểm">
        {(
          [
            ["fixed", "Điểm cố định", "Mỗi câu đúng nhận đúng số điểm cấu hình"],
            ["speed", "Điểm + Thưởng tốc độ", "Trả lời càng nhanh, điểm thưởng càng cao"],
          ] as [ScoringMode, string, string][]
        ).map(([mode, label, hint]) => {
          const active = config.scoringMode === mode;
          return (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => patch({ scoringMode: mode })}
              className={`cursor-pointer rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 [touch-action:manipulation] ${
                active
                  ? "border-sky-600 bg-sky-50/60 ring-1 ring-sky-600/20"
                  : "border-slate-200/80 bg-white hover:border-slate-300"
              }`}
            >
              <span className="block text-sm font-medium text-slate-900">{label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Điểm mỗi câu đúng">
          <NumberInput value={config.pointsPerCorrect} min={0} max={100000} onChange={(v) => patch({ pointsPerCorrect: v ?? 0 })} />
        </Field>
        <Field
          label="Thưởng tốc độ tối đa"
          hint={config.scoringMode === "speed" ? "Cộng thêm khi trả lời ngay lập tức" : "Chỉ dùng ở chế độ tốc độ"}
        >
          <NumberInput value={config.speedBonusMax} min={0} max={100000} onChange={(v) => patch({ speedBonusMax: v ?? 0 })} />
        </Field>
        <Field label="Thời gian mỗi câu (giây)">
          <NumberInput value={config.timePerQuestionSec} min={3} max={600} onChange={(v) => patch({ timePerQuestionSec: v ?? 0 })} />
        </Field>
      </div>
    </div>
  );
}

/* ───────────────────────── Question list ───────────────────────── */

/** Phân tích dữ liệu dán: mỗi dòng "Câu hỏi | A | B | C | D | Đáp án" (hoặc tab từ Excel). */
export function parsePastedQuestions(text: string): { questions: QuizQuestion[]; errors: string[] } {
  const questions: QuizQuestion[] = [];
  const errors: string[] = [];
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line, index) => {
      const parts = (line.includes("\t") ? line.split("\t") : line.split("|")).map((p) => p.trim());
      if (parts.length < 6) {
        errors.push(`Dòng ${index + 1}: cần 6 cột (câu hỏi, 4 đáp án, đáp án đúng)`);
        return;
      }
      const [prompt, a, b, c, d, answerRaw, timeRaw] = parts;
      const answer = answerRaw.toUpperCase().replace(/[^A-D1-4]/g, "");
      let correctIndex = OPTION_LETTERS.indexOf(answer as (typeof OPTION_LETTERS)[number]);
      if (correctIndex < 0 && /^[1-4]$/.test(answer)) correctIndex = Number(answer) - 1;
      if (!prompt || ![a, b, c, d].every(Boolean) || correctIndex < 0) {
        errors.push(`Dòng ${index + 1}: thiếu nội dung hoặc đáp án đúng không phải A–D`);
        return;
      }
      const time = Number(timeRaw);
      questions.push({
        id: makeId("q"),
        text: prompt,
        options: [a, b, c, d],
        correctIndex,
        timeLimitSec: Number.isFinite(time) && time >= 3 ? time : null,
      });
    });
  return { questions, errors };
}

function QuestionListEditor({
  questions,
  defaultTime,
  onChange,
}: {
  questions: QuizQuestion[];
  defaultTime: number;
  onChange: (questions: QuizQuestion[]) => void;
}) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");

  const update = (index: number, partial: Partial<QuizQuestion>) =>
    onChange(questions.map((q, i) => (i === index ? { ...q, ...partial } : q)));

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const applyPaste = (mode: "append" | "replace") => {
    const { questions: parsed, errors } = parsePastedQuestions(pasteText);
    if (!parsed.length) {
      toast.error(errors[0] ?? "Không đọc được câu hỏi nào");
      return;
    }
    onChange(mode === "replace" ? parsed : [...questions, ...parsed]);
    toast.success(`Đã thêm ${parsed.length} câu hỏi${errors.length ? ` (bỏ qua ${errors.length} dòng lỗi)` : ""}`);
    setPasteText("");
    setPasteOpen(false);
  };

  return (
    <section>
      <SectionTitle
        aside={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setPasteOpen((v) => !v)} className={BTN_SECONDARY}>
              <ClipboardPaste size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" /> Dán nhanh
            </button>
            <button type="button" onClick={() => onChange([...questions, emptyQuestion()])} className={BTN_SECONDARY}>
              <Plus size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" /> Thêm câu hỏi
            </button>
          </div>
        }
      >
        <span className="tabular-nums">Câu hỏi ({questions.length})</span>
      </SectionTitle>

      {pasteOpen && (
        <div className="mb-4 rounded-lg border border-dashed border-slate-300 bg-slate-50/80 p-4">
          <p className="mb-2 text-xs leading-5 text-slate-600">
            Mỗi dòng một câu:{" "}
            <code className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-xs text-slate-700">
              Câu hỏi | Đáp án A | B | C | D | Đáp án đúng (A–D) | Giây (tuỳ chọn)
            </code>
            . Có thể copy trực tiếp các cột từ Excel (phân tách bằng tab).
          </p>
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={5}
            placeholder="Hoa đặc trưng Tết miền Bắc? | Mai | Đào | Cúc | Sen | B"
            className={`${TEXTAREA_CLASS} font-mono text-xs`}
          />
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => applyPaste("replace")} className={BTN_SECONDARY}>
              Thay toàn bộ
            </button>
            <button type="button" onClick={() => applyPaste("append")} className={BTN_PRIMARY}>
              Thêm vào cuối
            </button>
          </div>
        </div>
      )}

      <ol className="space-y-3">
        {questions.map((q, index) => (
          <li key={q.id} className="rounded-lg border border-slate-200/80 bg-white p-4">
            <div className="mb-3 flex items-center gap-2">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200/80 bg-slate-100 font-mono text-xs font-medium text-slate-700 tabular-nums">
                {index + 1}
              </span>
              <input
                value={q.text}
                onChange={(e) => update(index, { text: e.target.value })}
                placeholder="Nội dung câu hỏi"
                aria-label={`Nội dung câu ${index + 1}`}
                maxLength={400}
                className={`${INPUT_CLASS} min-w-0 flex-1 font-medium`}
              />
              <div className="flex shrink-0 items-center gap-1">
                <IconButton label="Chuyển lên" onClick={() => move(index, -1)} disabled={index === 0}>
                  <ArrowUp size={16} strokeWidth={1.75} aria-hidden="true" />
                </IconButton>
                <IconButton label="Chuyển xuống" onClick={() => move(index, 1)} disabled={index === questions.length - 1}>
                  <ArrowDown size={16} strokeWidth={1.75} aria-hidden="true" />
                </IconButton>
                <IconButton
                  label="Xoá câu hỏi"
                  danger
                  onClick={() => onChange(questions.filter((_, i) => i !== index))}
                  disabled={questions.length <= 1}
                >
                  <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                </IconButton>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label={`Đáp án đúng câu ${index + 1}`}>
              {OPTION_LETTERS.map((letter, optionIndex) => {
                const correct = q.correctIndex === optionIndex;
                return (
                  <div
                    key={letter}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 transition-colors ${
                      correct ? "border-emerald-300 bg-emerald-50/70" : "border-slate-200/80 bg-slate-50/60"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`correct-${q.id}`}
                      checked={correct}
                      onChange={() => update(index, { correctIndex: optionIndex })}
                      aria-label={`Đáp án ${letter} đúng`}
                      className="h-4 w-4 cursor-pointer accent-emerald-600"
                    />
                    <span
                      className={`w-4 font-mono text-xs font-medium ${
                        correct ? "text-emerald-700" : "text-slate-500"
                      }`}
                    >
                      {letter}
                    </span>
                    <input
                      value={q.options[optionIndex] ?? ""}
                      onChange={(e) => {
                        const options = [...q.options];
                        while (options.length < 4) options.push("");
                        options[optionIndex] = e.target.value;
                        update(index, { options });
                      }}
                      placeholder={`Đáp án ${letter}`}
                      maxLength={200}
                      className="min-w-0 flex-1 bg-transparent py-1 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>Thời gian riêng (giây)</span>
              <input
                type="number"
                min={3}
                max={600}
                value={q.timeLimitSec ?? ""}
                placeholder={`${defaultTime}s (mặc định)`}
                onChange={(e) => update(index, { timeLimitSec: e.target.value === "" ? null : Number(e.target.value) })}
                aria-label={`Thời gian riêng câu ${index + 1}`}
                className="h-8 w-36 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
              <span className="font-medium text-emerald-700">Đáp án đúng: {OPTION_LETTERS[q.correctIndex] ?? "?"}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-30 [touch-action:manipulation] ${
        danger
          ? "text-rose-600 hover:bg-rose-50 hover:text-rose-700"
          : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
      }`}
    >
      {children}
    </button>
  );
}

/* ───────────────────────── Game sections ───────────────────────── */

function QuizSection({ config, patch }: { config: QuizConfig; patch: (p: Partial<QuizConfig>) => void }) {
  return (
    <>
      <section className="rounded-lg border border-slate-200/70 bg-slate-50/80 p-4">
        <SectionTitle>Cách tính điểm & thời gian</SectionTitle>
        <ScoringFields config={config} patch={patch} />
      </section>
      <QuestionListEditor
        questions={config.questions}
        defaultTime={config.timePerQuestionSec}
        onChange={(questions) => patch({ questions })}
      />
    </>
  );
}

function MemorySection({
  config,
  patch,
  uploadAsset,
}: {
  config: MemoryQuizConfig;
  patch: (p: Partial<MemoryQuizConfig>) => void;
  uploadAsset: (file: File) => Promise<string | null>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const isDefault = config.imageUrl === DEFAULT_MEMORY_IMAGE_URL;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      toast.error("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP");
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      toast.error("Ảnh tối đa 6MB");
      return;
    }
    setUploading(true);
    try {
      const url = await uploadAsset(file);
      if (url) {
        patch({ imageUrl: url });
        toast.success("Đã tải bức tranh lên");
      }
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <>
      <section className="rounded-lg border border-slate-200/70 bg-slate-50/80 p-4">
        <SectionTitle>Bức tranh quan sát</SectionTitle>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="relative aspect-[3/2] overflow-hidden rounded-lg border border-slate-200/80 bg-white">
            {config.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={config.imageUrl} alt="Bức tranh quan sát" className="h-full w-full object-contain" />
            ) : (
              <div className="flex h-full items-center justify-center text-slate-400">
                <ImageIcon size={16} strokeWidth={1.75} aria-hidden="true" />
              </div>
            )}
            {uploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/75">
                <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-sky-600" aria-hidden="true" />
              </div>
            )}
            {isDefault && (
              <span className="absolute top-2 left-2 rounded-md border border-slate-200/80 bg-white/95 px-2 py-0.5 text-xs font-medium text-slate-700">
                Tranh Tết mặc định
              </span>
            )}
          </div>
          <div className="space-y-3">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={uploading}
                className={BTN_PRIMARY}
              >
                <Upload size={16} strokeWidth={1.75} aria-hidden="true" /> Tải tranh mới
              </button>
              {!isDefault && (
                <button
                  type="button"
                  onClick={() => patch({ imageUrl: DEFAULT_MEMORY_IMAGE_URL })}
                  className={BTN_SECONDARY}
                >
                  <RotateCcw size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" /> Dùng tranh mặc định
                </button>
              )}
            </div>
            <p className="text-xs leading-5 text-slate-500">
              JPG, PNG hoặc WebP tối đa 6MB, tự nén về 1920px. Nếu đổi tranh, nhớ cập nhật câu hỏi cho khớp chi tiết mới.
            </p>
            <Field label="Lời nhắc khi quan sát">
              <input
                value={config.imageCaption ?? ""}
                onChange={(e) => patch({ imageCaption: e.target.value })}
                maxLength={240}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Thời gian quan sát (giây)" hint="Mặc định 60 giây, tải lại trang không reset đồng hồ">
              <NumberInput
                value={config.observeDurationSec}
                min={5}
                max={600}
                onChange={(v) => patch({ observeDurationSec: v ?? 0 })}
              />
            </Field>
          </div>
        </div>
      </section>
      <section className="rounded-lg border border-slate-200/70 bg-slate-50/80 p-4">
        <SectionTitle>Cách tính điểm & thời gian</SectionTitle>
        <ScoringFields config={config} patch={patch} />
      </section>
      <QuestionListEditor
        questions={config.questions}
        defaultTime={config.timePerQuestionSec}
        onChange={(questions) => patch({ questions })}
      />
    </>
  );
}

function EnvelopeSection({
  config,
  patch,
}: {
  config: LuckyEnvelopeConfig;
  patch: (p: Partial<LuckyEnvelopeConfig>) => void;
}) {
  const mode = config.interactionMode ?? "shake_or_tap";
  const shake = config.allowShake ?? mode !== "tap_only";
  const tap = config.allowTap ?? mode !== "shake_only";
  const setInteraction = (nextShake: boolean, nextTap: boolean) => {
    if (!nextShake && !nextTap) {
      toast.error("Cần bật ít nhất một cách mở bao");
      return;
    }
    patch({
      allowShake: nextShake,
      allowTap: nextTap,
      interactionMode: nextShake && nextTap ? "shake_or_tap" : nextShake ? "shake_only" : "tap_only",
    });
  };

  const totalWeight = useMemo(
    () => config.rewards.reduce((sum, r) => sum + (r.weight > 0 ? r.weight : 0), 0),
    [config.rewards],
  );

  const updateReward = (index: number, partial: Partial<LuckyReward>) =>
    patch({ rewards: config.rewards.map((r, i) => (i === index ? { ...r, ...partial } : r)) });

  return (
    <>
      <section className="rounded-lg border border-slate-200/70 bg-slate-50/80 p-4">
        <SectionTitle>Cách chơi</SectionTitle>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Đếm ngược (giây)">
            <NumberInput value={config.countdownSec} min={3} max={120} onChange={(v) => patch({ countdownSec: v ?? 0 })} />
          </Field>
          <label className="flex h-10 cursor-pointer items-center gap-2 self-end rounded-lg border border-slate-200 bg-white px-3 transition-colors hover:bg-slate-50">
            <input
              type="checkbox"
              checked={shake}
              onChange={(e) => setInteraction(e.target.checked, tap)}
              className="h-4 w-4 cursor-pointer accent-sky-600"
            />
            <span className="text-sm font-medium text-slate-700">Lắc điện thoại</span>
          </label>
          <label className="flex h-10 cursor-pointer items-center gap-2 self-end rounded-lg border border-slate-200 bg-white px-3 transition-colors hover:bg-slate-50">
            <input
              type="checkbox"
              checked={tap}
              onChange={(e) => setInteraction(shake, e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-sky-600"
            />
            <span className="text-sm font-medium text-slate-700">Chạm mở bao</span>
          </label>
          <Field label="Lời chúc khi mở bao" className="sm:col-span-3">
            <input
              value={config.greetingText ?? ""}
              onChange={(e) => patch({ greetingText: e.target.value })}
              maxLength={200}
              placeholder="Chúc mừng năm mới — An khang thịnh vượng"
              className={INPUT_CLASS}
            />
          </Field>
          <Field label="Hướng dẫn trước khi mở" className="sm:col-span-3">
            <textarea
              value={config.instructionText ?? ""}
              onChange={(e) => patch({ instructionText: e.target.value })}
              rows={2}
              maxLength={300}
              className={TEXTAREA_CLASS}
            />
          </Field>
        </div>
      </section>

      <section>
        <SectionTitle
          aside={
            <button
              type="button"
              onClick={() =>
                patch({
                  rewards: [
                    ...config.rewards,
                    { id: makeId("r"), label: "+100 Điểm", type: "points", value: 100, weight: 10, maxStock: null, color: "#DC2626" },
                  ],
                })
              }
              className={BTN_SECONDARY}
            >
              <Plus size={16} strokeWidth={1.75} className="text-slate-500" aria-hidden="true" /> Thêm phần thưởng
            </button>
          }
        >
          <span className="tabular-nums">Danh sách phần thưởng ({config.rewards.length})</span>
        </SectionTitle>
        <p className="mb-3 text-xs leading-5 text-slate-500">
          Tỷ lệ hiển thị được tính tự động từ tỷ trọng. Để trống mục Số lượng nếu không giới hạn; khi hết số lượng, phần thưởng sẽ tự loại khỏi vòng bốc.
        </p>
        <ul className="space-y-3">
          {config.rewards.map((reward, index) => {
            const percent = reward.weight > 0 && totalWeight > 0 ? (reward.weight / totalWeight) * 100 : 0;
            return (
              <li key={reward.id} className="rounded-lg border border-slate-200/80 bg-white p-4">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={reward.color || "#DC2626"}
                    onChange={(e) => updateReward(index, { color: e.target.value })}
                    aria-label="Màu phần thưởng"
                    className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
                  />
                  <input
                    value={reward.label}
                    onChange={(e) => updateReward(index, { label: e.target.value })}
                    placeholder="VD: +500 Point hoặc x2 Hệ số"
                    aria-label={`Nhãn phần thưởng ${index + 1}`}
                    maxLength={60}
                    className={`${INPUT_CLASS} min-w-0 flex-1 font-medium`}
                  />
                  <IconButton
                    label="Xoá phần thưởng"
                    danger
                    disabled={config.rewards.length <= 1}
                    onClick={() => patch({ rewards: config.rewards.filter((_, i) => i !== index) })}
                  >
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                  </IconButton>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <Field label="Loại">
                    <select
                      value={reward.type}
                      onChange={(e) => {
                        const type = e.target.value === "multiplier" ? "multiplier" : "points";
                        updateReward(index, {
                          type,
                          value: type === "multiplier" ? (reward.value > 10 ? 2 : reward.value) : reward.value < 10 ? 100 : reward.value,
                          multiplierScope: type === "multiplier" ? reward.multiplierScope ?? "all_points" : undefined,
                        });
                      }}
                      className={INPUT_CLASS}
                    >
                      <option value="points">Cộng điểm</option>
                      <option value="multiplier">Hệ số nhân</option>
                    </select>
                  </Field>
                  <Field label={reward.type === "multiplier" ? "Hệ số (x)" : "Số điểm"}>
                    <NumberInput
                      value={reward.value}
                      min={1}
                      step={reward.type === "multiplier" ? 0.1 : 10}
                      onChange={(v) => updateReward(index, { value: v ?? 0 })}
                    />
                  </Field>
                  {reward.type === "multiplier" ? (
                    <Field label="Áp dụng cho">
                      <select
                        value={reward.multiplierScope ?? "all_points"}
                        onChange={(e) => updateReward(index, { multiplierScope: e.target.value as MultiplierScope })}
                        className={INPUT_CLASS}
                      >
                        <option value="all_points">Tổng tất cả game</option>
                        <option value="previous_games">Các game trước đó</option>
                      </select>
                    </Field>
                  ) : (
                    <div className="hidden sm:block" />
                  )}
                  <Field label="Tỷ trọng">
                    <NumberInput value={reward.weight} min={0} step={1} onChange={(v) => updateReward(index, { weight: v ?? 0 })} />
                  </Field>
                  <Field label="Số lượng">
                    <NumberInput
                      value={reward.maxStock}
                      min={0}
                      allowEmpty
                      placeholder="Không giới hạn"
                      onChange={(v) => updateReward(index, { maxStock: v === null ? null : Math.trunc(v) })}
                    />
                  </Field>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.min(100, percent)}%`, background: reward.color || "#0284c7" }}
                    />
                  </div>
                  <span className="w-14 text-right font-mono text-xs font-medium text-slate-700 tabular-nums">
                    {percent.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
