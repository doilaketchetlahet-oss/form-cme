import type { SurveyAnalytics, SurveyQuestion, SurveyResponse } from "./surveys";
import { arrivalSummary, canAttendSession, normalizeSessionConfig } from "./checkin-sessions";

export type ReportFilters = { search: string; checkin: "all" | "checked" | "pending"; hall: string };
export type ReportExportScope = "checked" | "filtered";
export type ReportCell = string | number;
export type ReportExportTable = { headers: string[]; rows: ReportCell[][]; kinds: ("text" | "number" | "status" | "date")[] };

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();
}

function reportQuestions(analytics: SurveyAnalytics) {
  return [...analytics.questions].filter((question) => !["section", "image_banner"].includes(question.type)).sort((a, b) => a.position - b.position);
}

export function reportAnswer(
  value: unknown,
  question: Pick<SurveyQuestion, "type" | "options"> & { id?: string },
  answers?: Record<string, unknown> | null,
): ReportCell {
  if (value == null || value === "") return "";
  if (["signature", "face_checkin"].includes(question.type)) return "Đã cung cấp";
  if (question.type === "choice") {
    const values = Array.isArray(value) ? value : [value];
    if (!values.length) return "";
    const indexes = values.map((item) => typeof item === "number" ? item : /^\d+$/.test(String(item)) ? Number(item) : NaN);
    if (indexes.some((index) => !Number.isInteger(index) || question.options?.[index] === undefined)) return "Lựa chọn không hợp lệ";
    const rawOther = question.id && answers ? answers[`${question.id}__other`] : "";
    const otherText = typeof rawOther === "string" ? rawOther.trim() : "";
    const lastIdx = question.options!.length - 1;
    return indexes
      .map((index) => {
        const label = question.options![index];
        return otherText && index === lastIdx ? `${label}: ${otherText}` : label;
      })
      .join(", ");
  }
  if (question.type === "date" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  if (["rating", "nps"].includes(question.type) && Number.isFinite(Number(value))) return Number(value);
  if (Array.isArray(value)) return value.map((item) => typeof item === "object" ? JSON.stringify(item) : String(item)).join(", ");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export function reportDate(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return "";
  return new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
}

export function filterReportResponses(analytics: SurveyAnalytics, filters: ReportFilters, scope: ReportExportScope = "filtered") {
  const config = normalizeSessionConfig(analytics.survey.checkin_theme?.sessionConfig);
  const questions = reportQuestions(analytics);
  const hasHall = questions.some((question) => question.is_hall_selector);
  const needle = normalizeSearch(filters.search);
  return analytics.responses.map((response) => ({ ...response, ...arrivalSummary(response, config) })).filter((response) => {
    if ((filters.checkin === "checked" || scope === "checked") && !response.checked_in) return false;
    if (filters.checkin === "pending" && response.checked_in) return false;
    if (hasHall && filters.hall && response.hall !== filters.hall) return false;
    if (!needle) return true;
    return normalizeSearch([response.id, response.email ?? "", hasHall ? response.hall ?? "" : "",
      ...questions.map((question) => reportAnswer(response.answers[question.id], question, response.answers))].join(" ")).includes(needle);
  });
}

function cleanExportText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function extractRawPayerFallback(raw: unknown): {
  reference: string;
  payerName: string;
  payerBank: string;
  payerAccount: string;
  transactionDateTime: string;
} {
  const empty = { reference: "", payerName: "", payerBank: "", payerAccount: "", transactionDateTime: "" };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return empty;
  const obj = raw as Record<string, unknown>;
  const pickFromTxArray = (arr: unknown): Record<string, unknown> | null => {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const valid = arr.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item));
    if (valid.length === 0) return null;
    for (let i = valid.length - 1; i >= 0; i--) {
      const tx = valid[i];
      if (
        cleanExportText(tx.reference)
        || cleanExportText(tx.counterAccountName)
        || cleanExportText(tx.counterAccountNumber)
        || cleanExportText(tx.counterAccountBankName)
        || cleanExportText(tx.counterAccountBankId)
      ) {
        return tx;
      }
    }
    return valid[valid.length - 1];
  };
  const dataObj = obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)
    ? (obj.data as Record<string, unknown>)
    : null;
  if (
    String(obj.provider ?? "").toLowerCase() === "vnpay"
    || (obj.ipn && typeof obj.ipn === "object")
    || (obj.querydr && typeof obj.querydr === "object")
    || cleanExportText(obj.vnp_TransactionNo)
    || cleanExportText(obj.vnp_BankCode)
  ) {
    const vnpSrc =
      (obj.ipn && typeof obj.ipn === "object" && !Array.isArray(obj.ipn) ? (obj.ipn as Record<string, unknown>) : null)
      ?? (obj.querydr && typeof obj.querydr === "object" && !Array.isArray(obj.querydr) ? (obj.querydr as Record<string, unknown>) : null)
      ?? obj;
    const rawTxNo = cleanExportText(vnpSrc.vnp_TransactionNo);
    const bankCode = cleanExportText(vnpSrc.vnp_BankCode);
    const cardType = cleanExportText(vnpSrc.vnp_CardType);
    const rawPayDate = cleanExportText(vnpSrc.vnp_PayDate);
    const formattedPayDate = /^\d{14}$/.test(rawPayDate)
      ? `${rawPayDate.slice(0, 4)}-${rawPayDate.slice(4, 6)}-${rawPayDate.slice(6, 8)} ${rawPayDate.slice(8, 10)}:${rawPayDate.slice(10, 12)}:${rawPayDate.slice(12, 14)}`
      : rawPayDate;
    return {
      reference: rawTxNo && rawTxNo !== "0" ? rawTxNo : "",
      payerName: "",
      payerBank: bankCode && cardType && bankCode !== cardType ? `${bankCode} (${cardType})` : (bankCode || cardType),
      payerAccount: cleanExportText(vnpSrc.vnp_BankTranNo),
      transactionDateTime: formattedPayDate,
    };
  }
  const src =
    pickFromTxArray(obj.transactions)
    ?? (dataObj ? pickFromTxArray(dataObj.transactions) ?? dataObj : null)
    ?? obj;
  return {
    reference: cleanExportText(src.reference),
    payerName: cleanExportText(src.counterAccountName),
    payerBank: cleanExportText(src.counterAccountBankName) || cleanExportText(src.counterAccountBankId),
    payerAccount: cleanExportText(src.counterAccountNumber),
    transactionDateTime: cleanExportText(src.transactionDateTime),
  };
}

export function buildReportExport(analytics: SurveyAnalytics, responses: SurveyResponse[]): ReportExportTable {
  const questions = reportQuestions(analytics);
  const config = normalizeSessionConfig(analytics.survey.checkin_theme?.sessionConfig);
  const columns: { label: string; kind: ReportExportTable["kinds"][number]; value: (response: SurveyResponse, index: number) => ReportCell }[] = [
    { label: "STT", kind: "number", value: (_, index) => index + 1 },
    ...questions.map((question) => ({ label: question.text, kind: ["rating", "nps"].includes(question.type) ? "number" as const : "text" as const,
      value: (response: SurveyResponse) => question.is_hall_selector && response.hall ? response.hall : reportAnswer(response.answers[question.id], question, response.answers) })),
    { label: "Thời gian đăng ký", kind: "date", value: (response) => reportDate(response.submitted_at) },
    { label: "Check-in", kind: "status", value: (response) => arrivalSummary(response, config).checked_in ? "Đã check-in" : "Chưa check-in" },
    { label: "Thời gian check-in", kind: "date", value: (response) => reportDate(arrivalSummary(response, config).checked_in_at) },
  ];
  for (const session of config?.sessions ?? []) {
    columns.push(
      { label: `Quyền tham dự: ${session.name}`, kind: "status", value: (response) => canAttendSession(config, session.id, response.answers) ? "Có" : "Không" },
      { label: `Check-in: ${session.name}`, kind: "status", value: (response) => response.session_checkins?.[session.id] ? "Đã check-in" : "Chưa check-in" },
      { label: `Thời gian check-in: ${session.name}`, kind: "date", value: (response) => reportDate(response.session_checkins?.[session.id]) },
    );
  }
  if (analytics.survey.payment_config?.enabled === true) {
    const labels: Record<string, string> = { paid: "Đã thanh toán", pending: "Chờ thanh toán", cancelled: "Đã huỷ", expired: "Hết hạn", failed: "Lỗi thanh toán", not_required: "Không yêu cầu" };
    const payerById = new Map<string, ReturnType<typeof extractRawPayerFallback>>();
    const rawPayerOf = (response: SurveyResponse) => {
      let cached = payerById.get(response.id);
      if (!cached) {
        cached = extractRawPayerFallback(response.payment_raw);
        payerById.set(response.id, cached);
      }
      return cached;
    };
    const orderCodeColumnLabel =
      analytics.survey.payment_config?.paymentMethod === "vnpay"
        ? "Mã giao dịch VNPAY"
        : "Mã đơn PayOS";
    columns.push(
      { label: "Thanh toán", kind: "status", value: (response) => labels[response.payment_status ?? "not_required"] ?? "" },
      { label: "Số tiền", kind: "number", value: (response) => response.payment_amount ?? "" },
      { label: orderCodeColumnLabel, kind: "text", value: (response) => response.payment_order_code != null ? String(response.payment_order_code) : "" },
      { label: "Mã tham chiếu ngân hàng", kind: "text", value: (response) => cleanExportText(response.payment_reference) || rawPayerOf(response).reference },
      { label: "Tên tài khoản chuyển", kind: "text", value: (response) => cleanExportText(response.payment_payer_name) || rawPayerOf(response).payerName },
      { label: "Ngân hàng", kind: "text", value: (response) => cleanExportText(response.payment_payer_bank) || rawPayerOf(response).payerBank },
      { label: "Số TK chuyển", kind: "text", value: (response) => cleanExportText(response.payment_payer_account) || rawPayerOf(response).payerAccount },
      { label: "Thời gian GD ngân hàng", kind: "date", value: (response) => cleanExportText(response.payment_transaction_datetime) || rawPayerOf(response).transactionDateTime },
      { label: "Thời gian thanh toán", kind: "date", value: (response) => reportDate(response.paid_at) },
    );
  }
  // Preserve repeated question labels as separate, uniquely named Excel columns.
  const used = new Set<string>();
  const headers = columns.map(({ label }) => {
    const base = label.trim() || "Trường dữ liệu";
    let unique = base, suffix = 2;
    while (used.has(unique.toLocaleLowerCase("vi"))) unique = `${base} (${suffix++})`;
    used.add(unique.toLocaleLowerCase("vi"));
    return unique;
  });
  return { headers, kinds: columns.map((column) => column.kind), rows: responses.map((response, index) => columns.map((column) => column.value(response, index))) };
}

export function buildReportCSV(table: ReportExportTable) {
  const escape = (value: ReportCell) => {
    let text = String(value);
    if (typeof value === "string" && /^\s*[=+@-]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return "\uFEFF" + [table.headers, ...table.rows].map((row) => row.map(escape).join(",")).join("\r\n");
}
