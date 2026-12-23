import type { PaymentMethod } from "./surveys";

/**
 * Hội nghị Thường niên Hội TMH TP.HCM 2027 (tmh2027.philao.vn).
 *
 * Only on this form: when the guest answers "Có xuất hóa đơn", checkout goes to
 * PayOS (QR) instead of the form's configured gateway (VNPAY). Every other form
 * keeps its configured payment method unchanged.
 */
export const TMH2027_SURVEY_ID = "d247299d-cdd9-4e2e-8de7-66bbcf0dcf29";

/** Deterministic id used by scripts/add-tmh2027-invoice-question.cjs. */
export const TMH2027_INVOICE_QUESTION_ID = "e2027a15-4c7e-4b15-9f15-000000000015";

export const TMH2027_INVOICE_OPTIONS = [
  "Không xuất hóa đơn",
  "Có xuất hóa đơn (thanh toán qua mã QR PayOS)",
] as const;

type QuestionLike = { id: string; text?: string | null; options?: unknown };

function fold(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function isTmh2027Survey(surveyId: string | null | undefined): boolean {
  return surveyId === TMH2027_SURVEY_ID;
}

/** Finds the invoice question by its fixed id, or by its text if an admin re-created it. */
export function findTmh2027InvoiceQuestion<Q extends QuestionLike>(questions: readonly Q[] | null | undefined): Q | null {
  const list = questions ?? [];
  return (
    list.find((q) => q.id === TMH2027_INVOICE_QUESTION_ID)
    // Fallback: a choice question (Có/Không) mentioning "xuất hóa đơn" — not the invoice detail text fields.
    ?? list.find((q) => fold(q.text).includes("xuat hoa don") && Array.isArray(q.options) && q.options.length >= 2)
    ?? null
  );
}

/** True when the stored/submitted answer for the invoice question is the "Có ..." option. */
export function wantsTmh2027Invoice(question: QuestionLike, answers: Record<string, unknown> | null | undefined): boolean {
  const raw = answers?.[question.id];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined || value === null || String(value).trim() === "") return false;

  const options = Array.isArray(question.options) ? question.options.map((o) => String(o)) : [];
  let label = String(value);
  const index = Number(value);
  if (Number.isInteger(index) && index >= 0 && index < options.length) label = options[index];

  return fold(label).startsWith("co");
}

/**
 * The payment gateway a registration should use. Non-TMH forms, bank-transfer forms and
 * TMH guests who did not ask for an invoice get `configured` back unchanged.
 */
export function resolveTmh2027PaymentMethod(
  surveyId: string | null | undefined,
  configured: PaymentMethod,
  questions: readonly QuestionLike[] | null | undefined,
  answers: Record<string, unknown> | null | undefined,
): PaymentMethod {
  if (!isTmh2027Survey(surveyId) || configured === "bank_transfer") return configured;
  const question = findTmh2027InvoiceQuestion(questions);
  if (!question) return configured;
  return wantsTmh2027Invoice(question, answers) ? "payos" : configured;
}

/**
 * For an existing unpaid registration being re-submitted: copy only the invoice answer
 * from the new submission onto the stored answers (nothing else is overwritten).
 * Returns null when nothing needs to change.
 */
export function patchTmh2027InvoiceAnswer(
  surveyId: string | null | undefined,
  questions: readonly QuestionLike[] | null | undefined,
  stored: Record<string, unknown> | null | undefined,
  submitted: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!isTmh2027Survey(surveyId)) return null;
  const question = findTmh2027InvoiceQuestion(questions);
  if (!question || !submitted || !(question.id in submitted)) return null;
  const next = submitted[question.id];
  if ((stored ?? {})[question.id] === next) return null;
  return { ...(stored ?? {}), [question.id]: next };
}
