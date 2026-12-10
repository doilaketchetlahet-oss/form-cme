import { NextResponse } from "next/server";
import { authorizeEventPortalApi } from "@/lib/server/admin-api";
import { arrivalSummary, normalizeSessionConfig } from "@/lib/checkin-sessions";
import {
  attendanceQuestionPriority,
  formatAttendanceAnswer,
  type DisplayQuestion,
} from "@/lib/attendance-display";
import { isAttendeeNameQuestion, slugifyEmailField } from "@/lib/email-template";
import { normalizeSearchText } from "@/lib/hscc";
import { isValidUuid, verifyEventExists } from "@/lib/server/hscc-portal";
import {
  detectPaymentProvider,
  extractPayOSPayerDetails,
  isMissingPaymentPayerColumn,
} from "@/lib/server/payos";
import type { CheckinTheme, PaymentConfig } from "@/lib/surveys";

export const runtime = "nodejs";

const PAGE_SIZE = 500;
const MAX_SCAN_ROWS = 5000;

const SELECT_FULL = [
  "id",
  "survey_id",
  "answers",
  "submitted_at",
  "email",
  "hall",
  "checked_in",
  "checked_in_at",
  "session_checkins",
  "email_status",
  "email_sent_at",
  "payment_status",
  "payment_amount",
  "payment_order_code",
  "payment_link_id",
  "payment_checkout_url",
  "payment_reference",
  "payment_payer_name",
  "payment_payer_bank",
  "payment_payer_account",
  "payment_transaction_datetime",
  "payment_raw",
  "paid_at",
].join(", ");

const SELECT_PAYMENT_BASIC = [
  "id",
  "survey_id",
  "answers",
  "submitted_at",
  "email",
  "hall",
  "checked_in",
  "checked_in_at",
  "session_checkins",
  "email_status",
  "email_sent_at",
  "payment_status",
  "payment_amount",
  "payment_order_code",
  "payment_link_id",
  "payment_checkout_url",
  "payment_reference",
  "payment_raw",
  "paid_at",
].join(", ");

const SELECT_BASIC =
  "id, survey_id, answers, submitted_at, email, hall, checked_in, checked_in_at, session_checkins";

function cleanText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

type RawResponseRow = {
  id: string;
  survey_id: string;
  answers: Record<string, unknown> | null;
  submitted_at: string | null;
  email?: string | null;
  hall?: string | null;
  checked_in?: boolean | null;
  checked_in_at?: string | null;
  session_checkins?: Record<string, string> | null;
  email_status?: string | null;
  email_sent_at?: string | null;
  payment_status?: string | null;
  payment_amount?: number | null;
  payment_order_code?: number | null;
  payment_link_id?: string | null;
  payment_checkout_url?: string | null;
  payment_reference?: string | null;
  payment_payer_name?: string | null;
  payment_payer_bank?: string | null;
  payment_payer_account?: string | null;
  payment_transaction_datetime?: string | null;
  payment_raw?: Record<string, unknown> | null;
  paid_at?: string | null;
};

/** Neutralizes Excel/Sheets CSV formula injection (=, +, -, @, tab, CR) and quotes RFC-4180 cells. */
export function escapeSafeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function paymentStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "paid":
      return "Đã thanh toán";
    case "pending":
      return "Chờ thanh toán";
    case "cancelled":
      return "Đã hủy";
    case "expired":
      return "Hết hạn";
    case "failed":
      return "Thất bại";
    default:
      return "Miễn phí";
  }
}

function formatQuestionValueForExport(value: unknown, question: DisplayQuestion): string {
  if (question.type === "face_checkin" || question.type === "signature") {
    return value ? "Đã cung cấp" : "";
  }
  if (value === null || value === undefined || value === "") return "";
  const formatted = formatAttendanceAnswer(value, question);
  return formatted === "Chưa có thông tin" ? "" : formatted;
}

export async function GET(request: Request, context: RouteContext) {
  const { id: eventId } = await context.params;
  if (!isValidUuid(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const auth = await authorizeEventPortalApi(request, eventId, "read");
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const url = new URL(request.url);
  const format = url.searchParams.get("format");
  const searchQuery = normalizeSearchText(url.searchParams.get("q") ?? "");
  const paymentFilter = url.searchParams.get("payment") ?? "all";
  const checkinFilter = url.searchParams.get("checkin") ?? "all";
  const limitParam = Math.min(200, Math.max(10, Number(url.searchParams.get("limit") ?? 100) || 100));
  const offsetParam = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);

  const surveyId = eventRow.primary_survey_id;
  if (!surveyId || !isValidUuid(surveyId)) {
    if (format === "csv") {
      return NextResponse.json(
        { ok: false, error: "Sự kiện chưa gắn form đăng ký để xuất dữ liệu." },
        { status: 400 },
      );
    }
    return NextResponse.json(
      {
        ok: true,
        surveyId: null,
        surveyTitle: null,
        paymentEnabled: false,
        questions: [],
        registrations: [],
        total: 0,
        filteredTotal: 0,
        summary: { total: 0, checkedIn: 0, paid: 0, paidWithPayerInfo: 0, pendingPayment: 0, revenue: 0 },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const [{ data: surveyRow }, { data: questionRows }] = await Promise.all([
    auth.service
      .from("surveys")
      .select("id, title, payment_config, checkin_theme, is_closed")
      .eq("id", surveyId)
      .maybeSingle(),
    auth.service
      .from("survey_questions")
      .select("id, text, type, options, required, position, is_hall_selector")
      .eq("survey_id", surveyId)
      .order("position", { ascending: true }),
  ]);

  if (!surveyRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy form đăng ký chính của sự kiện." }, { status: 404 });
  }

  const paymentConfig = (surveyRow.payment_config ?? null) as PaymentConfig | null;
  const paymentEnabled = Boolean(paymentConfig?.enabled);
  const sessionConfig = normalizeSessionConfig(
    ((surveyRow.checkin_theme ?? null) as CheckinTheme | null)?.sessionConfig,
  );
  const questions = ((questionRows ?? []) as Array<DisplayQuestion & { required?: boolean; position?: number }>)
    .filter((q) => !["section", "image_banner"].includes(q.type));

  const orderedQuestions = [...questions].sort(
    (a, b) => attendanceQuestionPriority(a) - attendanceQuestionPriority(b),
  );

  // Paginate strictly by stable ID so we never truncate at PostgREST's 1,000-row cap.
  const allRows: RawResponseRow[] = [];
  let after: string | undefined;
  let selectMode: "full" | "payment_basic" | "basic" = "full";
  while (allRows.length < MAX_SCAN_ROWS) {
    let rawData: unknown[] | null = null;
    let queryError: { code?: string; message: string } | null = null;

    const runSelect = async (cols: string) => {
      let q = auth.service
        .from("survey_responses")
        .select(cols)
        .eq("survey_id", surveyId)
        .order("id", { ascending: true })
        .limit(PAGE_SIZE);
      if (after) q = q.gt("id", after);
      return q;
    };

    if (selectMode === "full") {
      const res = await runSelect(SELECT_FULL);
      if (res.error) {
        if (isMissingPaymentPayerColumn(res.error)) {
          selectMode = "payment_basic";
          const midRes = await runSelect(SELECT_PAYMENT_BASIC);
          if (midRes.error) {
            selectMode = "basic";
            const basicRes = await runSelect(SELECT_BASIC);
            rawData = basicRes.data;
            queryError = basicRes.error;
          } else {
            rawData = midRes.data;
            queryError = midRes.error;
          }
        } else {
          selectMode = "basic";
          const basicRes = await runSelect(SELECT_BASIC);
          rawData = basicRes.data;
          queryError = basicRes.error;
        }
      } else {
        rawData = res.data;
        queryError = res.error;
      }
    } else if (selectMode === "payment_basic") {
      const res = await runSelect(SELECT_PAYMENT_BASIC);
      if (res.error) {
        selectMode = "basic";
        const basicRes = await runSelect(SELECT_BASIC);
        rawData = basicRes.data;
        queryError = basicRes.error;
      } else {
        rawData = res.data;
        queryError = res.error;
      }
    } else {
      const res = await runSelect(SELECT_BASIC);
      rawData = res.data;
      queryError = res.error;
    }

    if (queryError) {
      return NextResponse.json({ ok: false, error: queryError.message }, { status: 500 });
    }
    const batch = (rawData ?? []) as RawResponseRow[];
    if (batch.length === 0) break;
    allRows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    after = batch[batch.length - 1].id;
  }

  // Sort newest first for display/export
  allRows.sort((a, b) => Date.parse(b.submitted_at || "") - Date.parse(a.submitted_at || ""));

  let checkedInTotal = 0;
  let paidTotal = 0;
  let paidWithPayerInfoTotal = 0;
  let pendingPaymentTotal = 0;
  let revenueTotal = 0;

  const enriched = allRows.map((row) => {
    const answers = (row.answers ?? {}) as Record<string, unknown>;
    const arrival = arrivalSummary(
      {
        checked_in: Boolean(row.checked_in),
        checked_in_at: row.checked_in_at ?? null,
        session_checkins: row.session_checkins ?? null,
      },
      sessionConfig,
    );

    const rawPayer = extractPayOSPayerDetails(row.payment_raw);
    const paymentReference = cleanText(row.payment_reference) ?? rawPayer.reference;
    const paymentPayerName = cleanText(row.payment_payer_name) ?? rawPayer.payerName;
    const paymentPayerBank = cleanText(row.payment_payer_bank) ?? rawPayer.payerBank;
    const paymentPayerAccount = cleanText(row.payment_payer_account) ?? rawPayer.payerAccount;
    const paymentTransactionDateTime =
      cleanText(row.payment_transaction_datetime) ?? rawPayer.transactionDateTime;

    const paymentProvider = detectPaymentProvider(row);
    const hasCompletePayerInfo =
      paymentProvider === "vnpay"
        ? Boolean(paymentReference)
        : Boolean(paymentPayerName && paymentReference);

    if (arrival.checked_in) checkedInTotal += 1;
    if (row.payment_status === "paid") {
      paidTotal += 1;
      revenueTotal += Number(row.payment_amount) || 0;
      if (hasCompletePayerInfo) {
        paidWithPayerInfoTotal += 1;
      }
    } else if (row.payment_status === "pending") {
      pendingPaymentTotal += 1;
    }

    let displayName = "";
    let role = "";
    let hospital = "";
    let phone = "";
    const formattedAnswers: Record<string, string> = {};

    for (const q of orderedQuestions) {
      const val = formatQuestionValueForExport(answers[q.id], q);
      formattedAnswers[q.id] = val;
      if (!val) continue;
      if (!displayName && isAttendeeNameQuestion(q)) {
        displayName = val;
        continue;
      }
      const slug = slugifyEmailField(q.text);
      if (!role && /(?:hoc_vi|hoc_ham|chuc_danh|vai_tro|role|title|degree)/.test(slug)) {
        role = val;
      } else if (!hospital && /(?:don_vi|benh_vien|co_quan|hospital|organization|workplace|truong)/.test(slug)) {
        hospital = val;
      } else if (!phone && (q.type === "phone" || /(?:dien_thoai|so_dt|phone|mobile|sdt)/.test(slug))) {
        phone = val;
      }
    }

    if (!displayName) {
      displayName = row.email?.trim() || phone || `Đại biểu #${row.id.slice(0, 6)}`;
    }

    const searchHaystack = normalizeSearchText(
      [
        displayName,
        role,
        hospital,
        phone,
        row.email ?? "",
        row.payment_order_code != null ? String(row.payment_order_code) : "",
        row.payment_order_code != null ? `CME-${row.payment_order_code}` : "",
        paymentReference ?? "",
        paymentPayerName ?? "",
        paymentPayerBank ?? "",
        paymentPayerAccount ?? "",
        ...Object.values(formattedAnswers),
      ].join(" "),
    );

    return {
      id: row.id,
      displayName,
      role,
      hospital,
      phone,
      email: row.email ?? null,
      hall: row.hall ?? null,
      submittedAt: row.submitted_at ?? "",
      checkedIn: arrival.checked_in,
      checkedInAt: arrival.checked_in_at ?? null,
      paymentStatus: row.payment_status ?? "not_required",
      paymentProvider: detectPaymentProvider(row),
      paymentAmount: row.payment_amount ?? null,
      paymentOrderCode: row.payment_order_code ?? null,
      paymentReference,
      paymentPayerName,
      paymentPayerBank,
      paymentPayerAccount,
      paymentTransactionDateTime,
      paidAt: row.paid_at ?? null,
      emailStatus: row.email_status ?? null,
      emailSentAt: row.email_sent_at ?? null,
      answers: formattedAnswers,
      _search: searchHaystack,
    };
  });

  const filtered = enriched.filter((item) => {
    if (searchQuery && !item._search.includes(searchQuery)) return false;
    if (checkinFilter === "checked_in" && !item.checkedIn) return false;
    if (checkinFilter === "pending" && item.checkedIn) return false;
    if (paymentFilter === "paid" && item.paymentStatus !== "paid") return false;
    if (paymentFilter === "pending" && item.paymentStatus !== "pending") return false;
    if (paymentFilter === "free" && item.paymentStatus !== "not_required") return false;
    if (
      paymentFilter === "missing_payer_info"
      && !(
        item.paymentStatus === "paid"
        && !(item.paymentProvider === "vnpay" ? Boolean(item.paymentReference) : Boolean(item.paymentPayerName && item.paymentReference))
      )
    ) {
      return false;
    }
    return true;
  });

  if (format === "csv") {
    const headerCols = [
      "STT",
      "Mã đăng ký",
      "Họ và tên",
      "Email",
      ...orderedQuestions.map((q) => q.text),
      ...(paymentEnabled
        ? [
          "Trạng thái thanh toán",
          "Số tiền (VNĐ)",
          paymentConfig?.paymentMethod === "vnpay" ? "Mã giao dịch VNPAY" : "Mã đơn PayOS",
          "Mã tham chiếu ngân hàng (FT)",
          "Tên tài khoản chuyển",
          "Ngân hàng chuyển",
          "Số TK chuyển",
          "Thời gian GD ngân hàng",
          "Thời điểm ghi nhận",
        ]
        : []),
      "Trạng thái Check-in",
      "Thời gian đăng ký",
    ];
    const lines = [headerCols.map(escapeSafeCsvCell).join(",")];
    filtered.forEach((item, idx) => {
      const cols: unknown[] = [
        idx + 1,
        item.id,
        item.displayName,
        item.email ?? "",
        ...orderedQuestions.map((q) => item.answers[q.id] ?? ""),
        ...(paymentEnabled
          ? [
            paymentStatusLabel(item.paymentStatus),
            item.paymentAmount ?? 0,
            item.paymentOrderCode != null ? String(item.paymentOrderCode) : "",
            item.paymentReference ?? "",
            item.paymentPayerName ?? "",
            item.paymentPayerBank ?? "",
            item.paymentPayerAccount ?? "",
            item.paymentTransactionDateTime ?? "",
            item.paidAt ?? "",
          ]
          : []),
        item.checkedIn ? "Đã check-in" : "Chưa check-in",
        item.submittedAt,
      ];
      lines.push(cols.map(escapeSafeCsvCell).join(","));
    });

    const csvBody = `\uFEFF${lines.join("\r\n")}`;
    const safeSlug = (eventRow.slug || "su-kien").replace(/[^a-z0-9-]/gi, "-");
    return new NextResponse(csvBody, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="dang-ky-${safeSlug}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const paged = filtered.slice(offsetParam, offsetParam + limitParam).map((item) => {
    const { _search: _unused, ...rest } = item;
    void _unused;
    return rest;
  });

  return NextResponse.json(
    {
      ok: true,
      surveyId,
      surveyTitle: surveyRow.title || eventRow.name,
      isClosed: Boolean(surveyRow.is_closed),
      paymentEnabled,
      paymentMethod: paymentConfig?.paymentMethod ?? null,
      questions: orderedQuestions.map((q) => ({
        id: q.id,
        text: q.text,
        type: q.type,
        options: q.options,
        isHallSelector: Boolean(q.is_hall_selector),
      })),
      registrations: paged,
      total: enriched.length,
      filteredTotal: filtered.length,
      summary: {
        total: enriched.length,
        checkedIn: checkedInTotal,
        paid: paidTotal,
        paidWithPayerInfo: paidWithPayerInfoTotal,
        pendingPayment: pendingPaymentTotal,
        revenue: revenueTotal,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
