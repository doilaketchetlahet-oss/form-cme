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

export const TMH2027_INVOICE_OPTIONS = ["Không xuất hóa đơn", "Có xuất hóa đơn"] as const;

/** Invoice detail fields (shown only when "Có xuất hóa đơn"); ids used by the setup script. */
export const TMH2027_INVOICE_TAX_CODE_QUESTION_ID = "e2027a17-4c7e-4b17-9f17-000000000017";
export const TMH2027_INVOICE_COMPANY_QUESTION_ID = "e2027a16-4c7e-4b16-9f16-000000000016";
export const TMH2027_INVOICE_ADDRESS_QUESTION_ID = "e2027a18-4c7e-4b18-9f18-000000000018";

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

// ---------------------------------------------------------------------------
// Tax code (MST) lookup — TMH 2027 form only.
// The guest's browser calls VietQR's free business endpoint directly (CORS "*").
// It is rate-limited per caller IP (~5 requests/minute), so calling it from our
// server would make every guest share one quota.
// ---------------------------------------------------------------------------

export type Tmh2027InvoiceDetailIds = {
  taxCodeId: string | null;
  companyId: string | null;
  addressId: string | null;
};

/** Finds the MST / company name / company address questions by fixed id, else by text. */
export function findTmh2027InvoiceDetailQuestions(
  questions: readonly QuestionLike[] | null | undefined,
): Tmh2027InvoiceDetailIds {
  const list = questions ?? [];
  const byId = (id: string) => list.find((q) => q.id === id)?.id ?? null;
  const byText = (test: (text: string) => boolean) =>
    list.find((q) => !Array.isArray(q.options) && test(fold(q.text)))?.id ?? null;
  return {
    taxCodeId: byId(TMH2027_INVOICE_TAX_CODE_QUESTION_ID) ?? byText((t) => t.includes("ma so thue")),
    companyId:
      byId(TMH2027_INVOICE_COMPANY_QUESTION_ID)
      ?? byText((t) => t.includes("ten don vi") && t.includes("hoa don")),
    addressId:
      byId(TMH2027_INVOICE_ADDRESS_QUESTION_ID)
      ?? byText((t) => t.includes("dia chi don vi") && t.includes("hoa don")),
  };
}

/** "0312 345 678" -> "0312345678"; "0312345678001" / "0312345678-001" -> "0312345678-001"; else null. */
export function normalizeVnTaxCode(raw: unknown): string | null {
  const compact = String(raw ?? "").replace(/[\s.]/g, "");
  if (/^\d{10}$/.test(compact)) return compact;
  const branch = compact.match(/^(\d{10})-?(\d{3})$/);
  return branch ? `${branch[1]}-${branch[2]}` : null;
}

export type VnTaxLookupResult =
  | { kind: "found"; taxCode: string; name: string; address: string; status: string | null }
  | { kind: "not_found" }
  | { kind: "invalid" }
  | { kind: "rate_limited" }
  | { kind: "error" };

const VIETQR_BUSINESS_URL = "https://api.vietqr.io/v2/business/";

export async function lookupVnTaxCode(taxCode: string, signal?: AbortSignal): Promise<VnTaxLookupResult> {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 8000);
  const onAbort = () => timeout.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await fetch(VIETQR_BUSINESS_URL + encodeURIComponent(taxCode), {
      method: "GET",
      signal: timeout.signal,
      cache: "no-store",
    });
    if (res.status === 429) return { kind: "rate_limited" };
    if (!res.ok) return { kind: "error" };
    const json = (await res.json()) as {
      code?: string;
      data?: { id?: string; name?: string; address?: string; status?: string } | null;
    };
    if (json.code === "00" && json.data?.name) {
      return {
        kind: "found",
        taxCode: json.data.id || taxCode,
        name: String(json.data.name).trim(),
        address: String(json.data.address ?? "").trim(),
        status: json.data.status ? String(json.data.status).trim() : null,
      };
    }
    if (json.code === "51") return { kind: "not_found" };
    if (json.code === "52") return { kind: "invalid" };
    return { kind: "error" };
  } catch {
    return { kind: "error" };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
