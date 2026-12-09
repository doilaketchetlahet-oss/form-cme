import type { CheckinTheme } from "./surveys";

export const CHOICE_OTHER_SUFFIX = "__other";

export function choiceOtherKey(questionId: string): string {
  return `${questionId}${CHOICE_OTHER_SUFFIX}`;
}

export function isChoiceOtherKey(key: string): boolean {
  return key.endsWith(CHOICE_OTHER_SUFFIX);
}

export function isChoiceOtherEnabled(
  theme: Pick<CheckinTheme, "choiceOtherEnabled"> | null | undefined,
  questionId: string,
): boolean {
  return Boolean(questionId && theme?.choiceOtherEnabled?.[questionId]);
}

export function getChoiceOtherOptionIndex(options: string[] | null | undefined): number {
  if (!Array.isArray(options) || options.length === 0) return -1;
  return options.length - 1;
}

export function isChoiceOtherSelected(
  answer: unknown,
  options: string[] | null | undefined,
): boolean {
  const otherIdx = getChoiceOtherOptionIndex(options);
  if (otherIdx < 0 || answer === undefined || answer === null || answer === "") return false;
  if (Array.isArray(answer)) {
    return answer.some((item) => {
      const n = typeof item === "number" ? item : /^\d+$/.test(String(item).trim()) ? Number(item) : NaN;
      return Number.isInteger(n) && n === otherIdx;
    });
  }
  const n =
    typeof answer === "number"
      ? answer
      : /^\d+$/.test(String(answer).trim())
        ? Number(answer)
        : NaN;
  return Number.isInteger(n) && n === otherIdx;
}

export function getChoiceOtherText(
  answers: Record<string, unknown> | null | undefined,
  questionId: string,
): string {
  if (!answers || !questionId) return "";
  const raw = answers[choiceOtherKey(questionId)];
  return typeof raw === "string" ? raw.trim() : "";
}

/**
 * Formats decoded choice option index(es), attaching the user-entered custom text
 * for the last ("Khác") option when present (e.g. `KHÁC: Dược sĩ CK1`).
 */
export function formatChoiceOptionsWithOther(
  indexes: number[],
  options: string[],
  otherText: string,
): string {
  const cleanOther = otherText.trim();
  const lastIdx = options.length - 1;
  return indexes
    .map((idx) => {
      const label = options[idx] ?? "";
      if (!label) return "";
      if (cleanOther && idx === lastIdx) {
        return `${label}: ${cleanOther}`;
      }
      return label;
    })
    .filter(Boolean)
    .join(", ");
}

/**
 * Returns true if an option label already represents "Khác" / "Other".
 */
export function isOtherLikeOptionLabel(label: string | null | undefined): boolean {
  const norm = String(label ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  return /^(?:khac|other|muc khac|lua chon khac|khac\s*\(.*\))$/.test(norm);
}
