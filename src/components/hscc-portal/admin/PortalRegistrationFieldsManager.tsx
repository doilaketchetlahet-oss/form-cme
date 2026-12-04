"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CreditCard,
  Edit3,
  ExternalLink,
  FileEdit,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getRegistrationForm, type RegistrationFormSave } from "@/lib/forms";
import type { HsccPortalAdminPayload } from "@/lib/hscc";
import type {
  PaymentConfig,
  Survey,
  SurveyQuestion,
  SurveyQuestionType,
  SurveyQuestionUpsert,
} from "@/lib/surveys";
import { useConfirm } from "@/lib/ui/confirm";
import { portalFetchJson } from "./portal-api";
import { useEventPortal } from "./PortalContext";

type SimpleFieldType =
  | "text"
  | "textarea"
  | "email"
  | "phone"
  | "number"
  | "date"
  | "single_choice"
  | "multiple_choice";

const SIMPLE_FIELD_OPTIONS: Array<{
  value: SimpleFieldType;
  label: string;
  hint: string;
}> = [
  { value: "text", label: "Văn bản ngắn (1 dòng)", hint: "Họ tên, đơn vị công tác, chức vụ..." },
  { value: "textarea", label: "Đoạn văn dài", hint: "Ghi chú, yêu cầu đặc biệt, câu hỏi..." },
  { value: "email", label: "Email nhận mã QR", hint: "Hệ thống tự động gửi mã QR về địa chỉ này" },
  { value: "phone", label: "Số điện thoại", hint: "Kiểm tra tự động số điện thoại VN 10 chữ số" },
  { value: "number", label: "Số (Mã / Năm sinh)", hint: "Số chứng chỉ hành nghề, năm tốt nghiệp..." },
  { value: "date", label: "Ngày tháng", hint: "Chọn ngày sinh hoặc ngày công tác" },
  { value: "single_choice", label: "Chọn một đáp án", hint: "Dùng cho Học vị, Hạng vé PayOS, Phiên tham dự..." },
  { value: "multiple_choice", label: "Chọn nhiều đáp án", hint: "Cho phép đánh dấu nhiều lựa chọn cùng lúc" },
];

const ADVANCED_TYPE_LABELS: Partial<Record<SurveyQuestionType, string>> = {
  province: "Tỉnh / Thành phố",
  file_upload: "Tải tệp / ảnh",
  signature: "Chữ ký tay",
  face_checkin: "Face Check-in VIP",
  rating: "Đánh giá sao",
  nps: "Thang điểm",
  section: "Tiêu đề phân mục",
  image_banner: "Ảnh minh họa",
};

type LocalQuestion = {
  id: string;
  position: number;
  type: SurveyQuestionType;
  text: string;
  options: string[] | null;
  required: boolean;
  allow_multiple: boolean;
  show_if: SurveyQuestion["show_if"];
  is_hall_selector?: boolean;
};

type PaymentDraft = {
  enabled: boolean;
  pricingMode: "fixed" | "by_choice";
  amount: string;
  itemName: string;
  description: string;
  expiresInMinutes: number;
  tierQuestionId: string;
  tierAmounts: Record<string, string>;
};

function generateQuestionUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function inferSimpleFieldType(q: LocalQuestion): SimpleFieldType | null {
  if (q.type === "choice") {
    return q.allow_multiple ? "multiple_choice" : "single_choice";
  }
  if (q.type === "paragraph") return "textarea";
  if (q.type === "phone") return "phone";
  if (q.type === "date") return "date";
  if (q.type === "text") {
    const lower = q.text.toLowerCase();
    if (lower.includes("email") || lower.includes("e-mail")) return "email";
    if (/(?:^|\s)(?:số lượng|năm sinh|tuổi|mã số|number)(?:\s|$)/i.test(lower)) return "number";
    return "text";
  }
  return null;
}

function describeQuestionType(q: LocalQuestion): string {
  const simple = inferSimpleFieldType(q);
  if (simple) {
    return SIMPLE_FIELD_OPTIONS.find((item) => item.value === simple)?.label ?? "Văn bản ngắn";
  }
  return ADVANCED_TYPE_LABELS[q.type] ?? q.type;
}

function mapSimpleTypeToDb(simpleType: SimpleFieldType): {
  type: SurveyQuestionType;
  allow_multiple: boolean;
} {
  switch (simpleType) {
    case "textarea":
      return { type: "paragraph", allow_multiple: false };
    case "phone":
      return { type: "phone", allow_multiple: false };
    case "date":
      return { type: "date", allow_multiple: false };
    case "single_choice":
      return { type: "choice", allow_multiple: false };
    case "multiple_choice":
      return { type: "choice", allow_multiple: true };
    case "email":
    case "number":
    case "text":
    default:
      return { type: "text", allow_multiple: false };
  }
}

function buildPaymentDraft(
  config: PaymentConfig | null | undefined,
  questions: LocalQuestion[],
  eventName: string,
): PaymentDraft {
  const singleChoiceQuestions = questions.filter(
    (q) => q.type === "choice" && !q.allow_multiple && (q.options?.length ?? 0) > 0,
  );
  const pricingMode = config?.pricingMode === "by_choice" ? "by_choice" : "fixed";
  const tierQuestionId =
    config?.tierQuestionId && singleChoiceQuestions.some((q) => q.id === config.tierQuestionId)
      ? config.tierQuestionId
      : singleChoiceQuestions[0]?.id ?? "";

  const tierAmounts: Record<string, string> = {};
  if (config?.tierAmounts && typeof config.tierAmounts === "object") {
    for (const [k, v] of Object.entries(config.tierAmounts)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) {
        tierAmounts[String(k)] = String(Math.round(n));
      }
    }
  }

  return {
    enabled: Boolean(config?.enabled),
    pricingMode,
    amount: String(Math.max(0, Math.round(Number(config?.amount ?? 500_000) || 500_000))),
    itemName: config?.itemName?.trim() || `Vé tham dự ${eventName}`.slice(0, 80),
    description: config?.description?.trim() || `Phí đăng ký ${eventName}`.slice(0, 120),
    expiresInMinutes: Math.max(
      5,
      Math.min(7 * 24 * 60, Number(config?.expiresInMinutes ?? 60) || 60),
    ),
    tierQuestionId,
    tierAmounts,
  };
}

function formatVnd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "Miễn phí";
  return `${Math.round(amount).toLocaleString("vi-VN")}đ`;
}

export function PortalRegistrationFieldsManager() {
  const { eventId, data, loading: portalLoading, error: portalError, canWrite, refresh, setData } =
    useEventPortal();
  const confirm = useConfirm();

  const surveyId = data?.event.primary_survey_id ?? null;

  const [loadedSurvey, setLoadedSurvey] = useState<(Survey & { questions: SurveyQuestion[] }) | null>(
    null,
  );
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [formTitle, setFormTitle] = useState("");
  const [isClosed, setIsClosed] = useState(false);
  const [questions, setQuestions] = useState<LocalQuestion[]>([]);
  const [payment, setPayment] = useState<PaymentDraft>({
    enabled: false,
    pricingMode: "fixed",
    amount: "500000",
    itemName: "",
    description: "",
    expiresInMinutes: 60,
    tierQuestionId: "",
    tierAmounts: {},
  });

  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Field create/edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<LocalQuestion | null>(null);

  // Quick-create form state (when unlinked)
  const [creatingForm, setCreatingForm] = useState(false);
  const [quickPayEnabled, setQuickPayEnabled] = useState(true);
  const [quickPayAmount, setQuickPayAmount] = useState("500000");
  const [quickIncludeTiers, setQuickIncludeTiers] = useState(false);
  const [linkingSurveyId, setLinkingSurveyId] = useState("");
  const [linkingBusy, setLinkingBusy] = useState(false);

  const hydrateFromSurvey = useCallback(
    (survey: Survey & { questions: SurveyQuestion[] }) => {
      const normalizedQs: LocalQuestion[] = [...survey.questions]
        .sort((a, b) => a.position - b.position)
        .map((q, idx) => ({
          id: q.id,
          position: idx,
          type: q.type,
          text: q.text,
          options: q.options ? [...q.options] : null,
          required: Boolean(q.required),
          allow_multiple: Boolean(q.allow_multiple),
          show_if: q.show_if ?? null,
          is_hall_selector: Boolean(q.is_hall_selector),
        }));
      setLoadedSurvey(survey);
      setFormTitle(survey.title || "");
      setIsClosed(Boolean(survey.is_closed));
      setQuestions(normalizedQs);
      setPayment(
        buildPaymentDraft(
          survey.payment_config,
          normalizedQs,
          data?.event.name || survey.title || "Hội nghị",
        ),
      );
      setDirty(false);
    },
    [data?.event.name],
  );

  const loadForm = useCallback(async () => {
    if (!surveyId) {
      setLoadedSurvey(null);
      setFormLoading(false);
      setFormError(null);
      return;
    }
    setFormLoading(true);
    setFormError(null);
    try {
      const form = await getRegistrationForm(surveyId);
      if (!form) {
        setLoadedSurvey(null);
        setFormError("Không tìm thấy biểu mẫu đăng ký đã liên kết với sự kiện.");
      } else {
        hydrateFromSurvey(form);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không tải được biểu mẫu đăng ký.");
    } finally {
      setFormLoading(false);
    }
  }, [surveyId, hydrateFromSurvey]);

  useEffect(() => {
    const run = async () => {
      await loadForm();
    };
    void run();
  }, [loadForm]);

  const singleChoiceQuestions = useMemo(
    () =>
      questions.filter(
        (q) => q.type === "choice" && !q.allow_multiple && (q.options?.length ?? 0) > 0,
      ),
    [questions],
  );

  const selectedTierQuestion = useMemo(
    () => singleChoiceQuestions.find((q) => q.id === payment.tierQuestionId) ?? null,
    [singleChoiceQuestions, payment.tierQuestionId],
  );

  const handleQuickCreateForm = async () => {
    if (!canWrite || creatingForm) return;
    const parsedAmount = Math.round(Number(quickPayAmount.replace(/[^\d]/g, "")));
    if (quickPayEnabled && (!Number.isFinite(parsedAmount) || parsedAmount < 2000)) {
      toast.error("Mức phí PayOS tối thiểu là 2.000đ.");
      return;
    }
    setCreatingForm(true);
    try {
      await portalFetchJson<{ ok: true; surveyId: string }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/create-form`,
        {
          method: "POST",
          body: JSON.stringify({
            enablePayment: quickPayEnabled,
            paymentAmount: quickPayEnabled ? parsedAmount : undefined,
            includeTicketTierQuestion: quickPayEnabled && quickIncludeTiers,
          }),
        },
      );
      toast.success("Đã tạo Form Đăng ký + PayOS và liên kết với sự kiện!");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể tạo form đăng ký.");
    } finally {
      setCreatingForm(false);
    }
  };

  const handleLinkExistingSurvey = async () => {
    if (!canWrite || !linkingSurveyId || linkingBusy) return;
    setLinkingBusy(true);
    try {
      const updated = await portalFetchJson<HsccPortalAdminPayload>(
        `/api/admin/events/${encodeURIComponent(eventId)}/portal`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action: "update_meta",
            primary_survey_id: linkingSurveyId,
          }),
        },
      );
      setData(updated);
      setLinkingSurveyId("");
      toast.success("Đã liên kết biểu mẫu đăng ký cho sự kiện.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể liên kết biểu mẫu.");
    } finally {
      setLinkingBusy(false);
    }
  };

  const handleAddTicketTierQuestion = () => {
    if (!canWrite) return;
    const newId = generateQuestionUuid();
    const defaultOptions = [
      "Đại biểu tham dự hội nghị",
      "Đại biểu Hội nghị + Tiệc Gala",
      "Hội viên / Sinh viên Y khoa",
    ];
    const newQuestion: LocalQuestion = {
      id: newId,
      position: questions.length,
      type: "choice",
      text: "Hạng vé tham dự",
      options: defaultOptions,
      required: true,
      allow_multiple: false,
      show_if: null,
      is_hall_selector: false,
    };
    setQuestions((prev) => [...prev, newQuestion]);
    setPayment((prev) => ({
      ...prev,
      enabled: true,
      pricingMode: "by_choice",
      tierQuestionId: newId,
      tierAmounts: {
        "0": "500000",
        "1": "1200000",
        "2": "300000",
      },
    }));
    setDirty(true);
    toast.success('Đã thêm câu hỏi "Hạng vé tham dự" và gắn bảng giá PayOS.');
  };

  const handleMoveQuestion = (index: number, delta: -1 | 1) => {
    if (!canWrite) return;
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.map((item, idx) => ({ ...item, position: idx }));
    });
    setDirty(true);
  };

  const handleToggleRequired = (id: string) => {
    if (!canWrite) return;
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, required: !q.required } : q)),
    );
    setDirty(true);
  };

  const handleDeleteQuestion = async (question: LocalQuestion) => {
    if (!canWrite) return;
    if (questions.length <= 1) {
      toast.error("Biểu mẫu cần có ít nhất một trường thông tin.");
      return;
    }
    const ok = await confirm({
      title: `Xóa trường "${question.text}"?`,
      description:
        "Trường này sẽ bị gỡ khỏi biểu mẫu khi bạn bấm Lưu thay đổi. Dữ liệu đã đăng ký trước đó vẫn được giữ nguyên trong bản ghi.",
      confirmText: "Xóa trường",
      cancelText: "Giữ lại",
      destructive: true,
    });
    if (!ok) return;

    setQuestions((prev) =>
      prev
        .filter((item) => item.id !== question.id)
        .map((item, idx) => ({ ...item, position: idx })),
    );
    if (payment.tierQuestionId === question.id) {
      const remainingChoice = singleChoiceQuestions.find((q) => q.id !== question.id);
      setPayment((prev) => ({
        ...prev,
        tierQuestionId: remainingChoice?.id ?? "",
      }));
    }
    setDirty(true);
  };

  const handleSaveFieldFromModal = (draftField: {
    id?: string;
    label: string;
    simpleType: SimpleFieldType | null;
    preserveAdvancedType?: SurveyQuestionType;
    required: boolean;
    options: string[] | null;
  }) => {
    if (draftField.id) {
      setQuestions((prev) =>
        prev.map((q) => {
          if (q.id !== draftField.id) return q;
          if (draftField.simpleType) {
            const mapped = mapSimpleTypeToDb(draftField.simpleType);
            return {
              ...q,
              text: draftField.label,
              type: mapped.type,
              allow_multiple: mapped.allow_multiple,
              options: mapped.type === "choice" ? draftField.options : null,
              required: draftField.required,
            };
          }
          return {
            ...q,
            text: draftField.label,
            required: draftField.required,
          };
        }),
      );
    } else {
      const mapped = mapSimpleTypeToDb(draftField.simpleType ?? "text");
      const created: LocalQuestion = {
        id: generateQuestionUuid(),
        position: questions.length,
        type: mapped.type,
        text: draftField.label,
        options: mapped.type === "choice" ? draftField.options : null,
        required: draftField.required,
        allow_multiple: mapped.allow_multiple,
        show_if: null,
        is_hall_selector: false,
      };
      setQuestions((prev) => [...prev, created]);
    }
    setDirty(true);
    setModalOpen(false);
    setEditingQuestion(null);
  };

  const handleSaveAll = async () => {
    if (!canWrite || !surveyId || !loadedSurvey || saving) return;

    if (!formTitle.trim()) {
      toast.error("Vui lòng nhập tiêu đề biểu mẫu.");
      return;
    }
    if (questions.length === 0) {
      toast.error("Biểu mẫu cần có ít nhất một trường thông tin.");
      return;
    }

    // Build and validate PayOS PaymentConfig
    let nextPaymentConfig: PaymentConfig | null = null;
    if (payment.enabled) {
      if (payment.pricingMode === "by_choice") {
        const tierQ = singleChoiceQuestions.find((q) => q.id === payment.tierQuestionId);
        if (!tierQ || !tierQ.options || tierQ.options.length === 0) {
          toast.error("Hãy chọn một câu hỏi 'Chọn một đáp án' để gắn mức phí theo hạng vé.");
          return;
        }
        const tierAmounts: Record<string, number> = {};
        const tierNames: Record<string, string> = {};
        let hasPositive = false;

        for (let idx = 0; idx < tierQ.options.length; idx++) {
          const raw = payment.tierAmounts[String(idx)] ?? "0";
          const parsed = Math.round(Number(String(raw).replace(/[^\d]/g, "")) || 0);
          if (parsed > 0 && parsed < 2000) {
            toast.error(`Mức phí của lựa chọn "${tierQ.options[idx]}" phải bằng 0đ (miễn phí) hoặc tối thiểu 2.000đ.`);
            return;
          }
          if (parsed >= 2000) hasPositive = true;
          tierAmounts[String(idx)] = parsed;
          tierNames[String(idx)] = tierQ.options[idx].trim().slice(0, 80);
        }

        if (!hasPositive) {
          toast.error("Cần ít nhất một hạng vé có mức phí từ 2.000đ trở lên khi bật PayOS.");
          return;
        }

        const firstPositive = Object.values(tierAmounts).find((v) => v >= 2000) ?? 0;
        nextPaymentConfig = {
          enabled: true,
          pricingMode: "by_choice",
          amount: firstPositive,
          itemName: payment.itemName.trim() || `Vé tham dự ${data?.event.name || formTitle}`.slice(0, 80),
          description: payment.description.trim() || "Phí đăng ký",
          expiresInMinutes: payment.expiresInMinutes,
          tierQuestionId: tierQ.id,
          tierAmounts,
          tierNames,
        };
      } else {
        const amount = Math.round(Number(payment.amount.replace(/[^\d]/g, "")) || 0);
        if (amount < 2000) {
          toast.error("Mức phí cố định PayOS tối thiểu là 2.000đ.");
          return;
        }
        nextPaymentConfig = {
          enabled: true,
          pricingMode: "fixed",
          amount,
          itemName: payment.itemName.trim() || `Vé tham dự ${data?.event.name || formTitle}`.slice(0, 80),
          description: payment.description.trim() || "Phí đăng ký",
          expiresInMinutes: payment.expiresInMinutes,
        };
      }
    }

    const questionPayload: SurveyQuestionUpsert[] = questions.map((q, idx) => ({
      id: q.id,
      position: idx,
      type: q.type,
      text: q.text.trim(),
      options: q.options,
      required: q.required,
      allow_multiple: q.allow_multiple,
      show_if: q.show_if ?? null,
      is_hall_selector: q.is_hall_selector ?? false,
    }));

    const saveBody: RegistrationFormSave = {
      title: formTitle.trim(),
      form_type: loadedSurvey.form_type || "registration",
      is_anonymous: true,
      thank_you_message: loadedSurvey.thank_you_message || "Cảm ơn bạn đã đăng ký tham dự!",
      banner_url: loadedSurvey.banner_url ?? null,
      redirect_url: loadedSurvey.redirect_url ?? null,
      redirect_delay: loadedSurvey.redirect_delay ?? 5,
      checkin_pin: loadedSurvey.checkin_pin ?? null,
      checkin_theme: loadedSurvey.checkin_theme ?? null,
      scoring_config: loadedSurvey.scoring_config ?? null,
      payment_config: nextPaymentConfig,
      vip_checkin_enabled: Boolean(loadedSurvey.vip_checkin_enabled),
      is_closed: isClosed,
      close_at: loadedSurvey.close_at ?? null,
      questions: questionPayload,
    };

    setSaving(true);
    try {
      await portalFetchJson<{ ok: true }>(
        `/api/admin/forms/${encodeURIComponent(surveyId)}/save`,
        {
          method: "POST",
          body: JSON.stringify(saveBody),
        },
      );
      toast.success("Đã lưu cấu hình biểu mẫu & thanh toán PayOS!");
      await Promise.all([loadForm(), refresh()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lưu biểu mẫu thất bại.");
    } finally {
      setSaving(false);
    }
  };

  if (portalLoading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (portalError || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        <p className="font-bold">{portalError || "Không tải được dữ liệu sự kiện."}</p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="mt-3 inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Thử lại
        </button>
      </div>
    );
  }

  // Unlinked state: crisp 1-click Form + PayOS creation CTA
  if (!surveyId) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <CreditCard className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-950">
                Chưa có Biểu mẫu Đăng ký cho sự kiện này
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Khởi tạo ngay form đăng ký chuẩn hội nghị y khoa (Họ tên, Học vị, Đơn vị, SĐT, Email) tích hợp sẵn thanh toán chuyển khoản tự động <strong>PayOS (VietQR)</strong> và cấp mã <strong>QR check-in</strong>.
              </p>
            </div>
          </div>

          {!canWrite ? (
            <div className="mt-5 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-600">
              <Lock className="h-4 w-4 shrink-0" />
              Bạn đang ở chế độ chỉ xem nên không thể tạo hoặc liên kết biểu mẫu.
            </div>
          ) : (
            <div className="mt-6 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4">
                <p className="flex items-center gap-1.5 text-sm font-black text-teal-950">
                  <Sparkles className="h-4 w-4 text-teal-700" />
                  Tạo mới trong 1 bấm
                </p>

                <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={quickPayEnabled}
                    onChange={(e) => setQuickPayEnabled(e.target.checked)}
                    className="h-4 w-4 rounded accent-teal-700"
                  />
                  Bật thu phí thanh toán PayOS (VietQR tự động)
                </label>

                {quickPayEnabled ? (
                  <div className="mt-3 space-y-2.5 pl-6">
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">
                        Mức phí mặc định (VNĐ)
                      </span>
                      <input
                        type="number"
                        min={2000}
                        step={50000}
                        value={quickPayAmount}
                        onChange={(e) => setQuickPayAmount(e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={quickIncludeTiers}
                        onChange={(e) => setQuickIncludeTiers(e.target.checked)}
                        className="h-4 w-4 rounded accent-teal-700"
                      />
                      Thêm sẵn câu hỏi chọn nhiều hạng vé theo mức phí
                    </label>
                  </div>
                ) : null}

                <button
                  type="button"
                  disabled={creatingForm}
                  onClick={() => void handleQuickCreateForm()}
                  className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-black text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {creatingForm ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  Tạo Form Đăng ký + PayOS cho sự kiện
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-sm font-black text-slate-900">Hoặc chọn form đã có sẵn</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Liên kết một biểu mẫu đăng ký có sẵn trong hệ thống I-solution Manager.
                </p>
                <select
                  value={linkingSurveyId}
                  onChange={(e) => setLinkingSurveyId(e.target.value)}
                  className="mt-3 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                >
                  <option value="">— Chọn biểu mẫu có sẵn —</option>
                  {data.surveys.map((survey) => (
                    <option key={survey.id} value={survey.id}>
                      {survey.title}
                      {survey.paymentEnabled
                        ? ` · PayOS ${formatVnd(survey.paymentAmount ?? 0)}`
                        : " · Miễn phí"}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!linkingSurveyId || linkingBusy}
                  onClick={() => void handleLinkExistingSurvey()}
                  className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-extrabold text-slate-800 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {linkingBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Liên kết biểu mẫu này
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (formLoading && !loadedSurvey) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (formError || !loadedSurvey) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        <p className="font-bold">{formError || "Không tải được biểu mẫu đăng ký."}</p>
        <button
          type="button"
          onClick={() => void loadForm()}
          className="mt-3 inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Tải lại biểu mẫu
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Action Strip */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-black text-slate-950">{formTitle || loadedSurvey.title}</h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                isClosed
                  ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                  : "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
              }`}
            >
              {isClosed ? "Đang tạm đóng đăng ký" : "Đang mở nhận đăng ký"}
            </span>
            {payment.enabled ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-800 ring-1 ring-sky-200">
                <ShieldCheck className="h-3.5 w-3.5" />
                PayOS đang bật
              </span>
            ) : null}
            {dirty ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                Có thay đổi chưa lưu
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Chỉnh sửa nhanh trường đăng ký và mức phí PayOS cho trang sự kiện. Cần chia phiên CME, phân hội trường, Face VIP hoặc logic hiển thị theo điều kiện? Dùng Trình tạo Form nâng cao.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            href={`/admin/forms/${surveyId}`}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
          >
            <FileEdit className="h-3.5 w-3.5" />
            Trình tạo Form nâng cao
            <ExternalLink className="h-3 w-3" />
          </Link>

          {canWrite ? (
            <>
              {dirty ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => hydrateFromSurvey(loadedSurvey)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Hủy sửa
                </button>
              ) : null}
              <button
                type="button"
                disabled={saving || !dirty}
                onClick={() => void handleSaveAll()}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-700 px-4 text-xs font-black text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Lưu biểu mẫu & PayOS
              </button>
            </>
          ) : (
            <span className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-slate-100 px-3 text-xs font-bold text-slate-600">
              <Lock className="h-3.5 w-3.5" />
              Chỉ xem
            </span>
          )}
        </div>
      </div>

      {/* Top PayOS & Registration Status Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.35fr]">
          {/* Left: Form Title + Open/Close Status */}
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-black uppercase tracking-wide text-slate-900">
                Trạng thái mở đăng ký
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Đóng tạm thời khi đủ số lượng đại biểu hoặc hết hạn đăng ký trực tuyến.
              </p>
            </div>

            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-700">Tiêu đề biểu mẫu</span>
              <input
                type="text"
                disabled={!canWrite}
                value={formTitle}
                onChange={(e) => {
                  setFormTitle(e.target.value);
                  setDirty(true);
                }}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:bg-slate-50"
              />
            </label>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {isClosed ? "Form đang ĐÓNG" : "Form đang MỞ"}
                </p>
                <p className="text-xs text-slate-500">
                  {isClosed
                    ? "Khách truy cập sẽ thấy thông báo đã đóng đăng ký."
                    : "Khách có thể điền form đăng ký và nhận mã QR."}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!isClosed}
                aria-label="Mở hoặc đóng biểu mẫu đăng ký"
                disabled={!canWrite}
                onClick={() => {
                  setIsClosed((prev) => !prev);
                  setDirty(true);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                  !isClosed ? "bg-emerald-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    !isClosed ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Right: PayOS Payment Settings */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-950">
                  <CreditCard className="h-4 w-4 text-teal-700" />
                  Thu phí thanh toán PayOS (VietQR)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tự động tạo mã VietQR sau khi khách đăng ký, đối soát chuyển khoản và gửi email QR check-in ngay khi thanh toán thành công.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={payment.enabled}
                aria-label="Bật thanh toán PayOS"
                disabled={!canWrite}
                onClick={() => {
                  setPayment((prev) => ({ ...prev, enabled: !prev.enabled }));
                  setDirty(true);
                }}
                className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                  payment.enabled ? "bg-teal-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    payment.enabled ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            {payment.enabled ? (
              <div className="mt-4 space-y-3.5 border-t border-slate-200 pt-4">
                {/* Pricing mode switch */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => {
                      setPayment((prev) => ({ ...prev, pricingMode: "fixed" }));
                      setDirty(true);
                    }}
                    className={`rounded-lg border px-3 py-2 text-left text-xs font-bold transition disabled:opacity-60 ${
                      payment.pricingMode === "fixed"
                        ? "border-teal-600 bg-white text-teal-950 ring-2 ring-teal-600/20"
                        : "border-slate-200 bg-white/60 text-slate-600 hover:bg-white"
                    }`}
                  >
                    1 mức phí cố định
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-500">
                      Áp dụng chung cho mọi đại biểu
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => {
                      setPayment((prev) => ({
                        ...prev,
                        pricingMode: "by_choice",
                        tierQuestionId: prev.tierQuestionId || singleChoiceQuestions[0]?.id || "",
                      }));
                      setDirty(true);
                    }}
                    className={`rounded-lg border px-3 py-2 text-left text-xs font-bold transition disabled:opacity-60 ${
                      payment.pricingMode === "by_choice"
                        ? "border-teal-600 bg-white text-teal-950 ring-2 ring-teal-600/20"
                        : "border-slate-200 bg-white/60 text-slate-600 hover:bg-white"
                    }`}
                  >
                    Nhiều mức phí theo hạng vé
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-500">
                      Mỗi lựa chọn một mức phí riêng
                    </span>
                  </button>
                </div>

                {payment.pricingMode === "fixed" ? (
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-700">
                      Số tiền thu phí (VNĐ, tối thiểu 2.000đ)
                    </span>
                    <input
                      type="number"
                      min={2000}
                      step={50000}
                      disabled={!canWrite}
                      value={payment.amount}
                      onChange={(e) => {
                        setPayment((prev) => ({ ...prev, amount: e.target.value }));
                        setDirty(true);
                      }}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                    />
                  </label>
                ) : (
                  <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
                    {singleChoiceQuestions.length === 0 ? (
                      <div className="space-y-2 text-xs text-slate-600">
                        <p className="flex items-start gap-1.5 font-semibold text-amber-800">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                          Form chưa có câu hỏi dạng &ldquo;Chọn một đáp án&rdquo; để gán mức phí theo hạng vé.
                        </p>
                        {canWrite ? (
                          <button
                            type="button"
                            onClick={handleAddTicketTierQuestion}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Thêm câu hỏi Hạng vé tham dự
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <>
                        <label className="block">
                          <span className="mb-1 block text-xs font-bold text-slate-700">
                            Câu hỏi chọn hạng vé / nhóm phí
                          </span>
                          <select
                            disabled={!canWrite}
                            value={payment.tierQuestionId}
                            onChange={(e) => {
                              setPayment((prev) => ({
                                ...prev,
                                tierQuestionId: e.target.value,
                              }));
                              setDirty(true);
                            }}
                            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                          >
                            {singleChoiceQuestions.map((q) => (
                              <option key={q.id} value={q.id}>
                                {q.text} ({q.options?.length ?? 0} lựa chọn)
                              </option>
                            ))}
                          </select>
                        </label>

                        {selectedTierQuestion?.options ? (
                          <div className="space-y-2">
                            <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                              Mức phí từng lựa chọn (nhập 0 nếu miễn phí)
                            </span>
                            {selectedTierQuestion.options.map((opt, idx) => {
                              const rawVal = payment.tierAmounts[String(idx)] ?? "0";
                              const numVal = Number(rawVal) || 0;
                              return (
                                <div
                                  key={`${selectedTierQuestion.id}-opt-${idx}`}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                                >
                                  <span className="min-w-0 flex-1 text-xs font-bold text-slate-800">
                                    {opt}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="number"
                                      min={0}
                                      step={50000}
                                      disabled={!canWrite}
                                      value={rawVal}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setPayment((prev) => ({
                                          ...prev,
                                          tierAmounts: {
                                            ...prev.tierAmounts,
                                            [String(idx)]: val,
                                          },
                                        }));
                                        setDirty(true);
                                      }}
                                      aria-label={`Mức phí cho ${opt}`}
                                      className="h-8 w-32 rounded-md border border-slate-200 bg-white px-2.5 text-right text-xs font-bold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                                    />
                                    <span className="w-20 text-right text-[11px] font-semibold text-teal-800 tabular-nums">
                                      {formatVnd(numVal)}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                )}

                {/* Transfer description prefix & Item name */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-700">
                      Nội dung chuyển khoản (Tiền tố)
                    </span>
                    <input
                      type="text"
                      disabled={!canWrite}
                      value={payment.description}
                      onChange={(e) => {
                        setPayment((prev) => ({ ...prev, description: e.target.value }));
                        setDirty(true);
                      }}
                      placeholder="VD: PHI HOI NGHI 2026"
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-700">
                      Tên khoản thu trên đơn PayOS
                    </span>
                    <input
                      type="text"
                      disabled={!canWrite}
                      value={payment.itemName}
                      onChange={(e) => {
                        setPayment((prev) => ({ ...prev, itemName: e.target.value }));
                        setDirty(true);
                      }}
                      placeholder="VD: Phí tham dự Hội nghị"
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs font-medium text-slate-500">
                Đang ở chế độ <strong>Miễn phí</strong> — khách đăng ký xong sẽ nhận ngay mã QR check-in mà không qua bước thanh toán.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Simple Fields List (HSCC AdminFieldManager Style) */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-black text-slate-950">Các trường trong Biểu mẫu Đăng ký</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tổng {questions.length} trường · Bấm lên/xuống để đổi thứ tự hoặc thêm trường mới cho khách điền.
            </p>
          </div>
          {canWrite ? (
            <button
              type="button"
              onClick={() => {
                setEditingQuestion(null);
                setModalOpen(true);
              }}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-black text-white transition hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Thêm trường
            </button>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Thứ tự</th>
                <th className="px-4 py-3">Nhãn hiển thị</th>
                <th className="px-4 py-3">Loại trường</th>
                <th className="px-4 py-3">Bắt buộc</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {questions.map((question, index) => {
                const isTierDriver =
                  payment.enabled &&
                  payment.pricingMode === "by_choice" &&
                  payment.tierQuestionId === question.id;

                return (
                  <tr key={question.id} className="bg-white hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1">
                        <span className="mr-1 w-5 text-xs font-bold tabular-nums text-slate-400">
                          {index + 1}
                        </span>
                        <button
                          type="button"
                          aria-label={`Di chuyển ${question.text} lên`}
                          disabled={!canWrite || index === 0}
                          onClick={() => handleMoveQuestion(index, -1)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Di chuyển ${question.text} xuống`}
                          disabled={!canWrite || index === questions.length - 1}
                          onClick={() => handleMoveQuestion(index, 1)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-950">{question.text}</span>
                        {isTierDriver ? (
                          <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-extrabold text-teal-800 ring-1 ring-teal-200">
                            Định giá PayOS
                          </span>
                        ) : null}
                        {question.is_hall_selector ? (
                          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-extrabold text-sky-800 ring-1 ring-sky-200">
                            Chọn Hội trường
                          </span>
                        ) : null}
                      </div>
                      {question.type === "choice" && question.options && question.options.length > 0 ? (
                        <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                          Lựa chọn: {question.options.join(" · ")}
                        </p>
                      ) : null}
                    </td>

                    <td className="px-4 py-3.5 text-xs font-semibold text-slate-700">
                      {describeQuestionType(question)}
                    </td>

                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={question.required}
                        aria-label={`Bắt buộc nhập cho ${question.text}`}
                        disabled={!canWrite || question.type === "section" || question.type === "image_banner"}
                        onClick={() => handleToggleRequired(question.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          question.required
                            ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100"
                        }`}
                      >
                        {question.required ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : null}
                        {question.required ? "Bắt buộc" : "Tùy chọn"}
                      </button>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={!canWrite}
                          aria-label={`Sửa ${question.text}`}
                          onClick={() => {
                            setEditingQuestion(question);
                            setModalOpen(true);
                          }}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite || questions.length <= 1}
                          aria-label={`Xóa ${question.text}`}
                          onClick={() => void handleDeleteQuestion(question)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {questions.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">
            Chưa có trường nào trong biểu mẫu.
          </p>
        ) : null}
      </section>

      {/* Add / Edit Field Modal */}
      {modalOpen ? (
        <SimpleFieldModal
          question={editingQuestion}
          onClose={() => {
            setModalOpen(false);
            setEditingQuestion(null);
          }}
          onSave={handleSaveFieldFromModal}
        />
      ) : null}
    </div>
  );
}

function SimpleFieldModal({
  question,
  onClose,
  onSave,
}: {
  question: LocalQuestion | null;
  onClose: () => void;
  onSave: (draft: {
    id?: string;
    label: string;
    simpleType: SimpleFieldType | null;
    preserveAdvancedType?: SurveyQuestionType;
    required: boolean;
    options: string[] | null;
  }) => void;
}) {
  const inferred = question ? inferSimpleFieldType(question) : "text";
  const isAdvancedReadonlyType = Boolean(question && inferred === null);

  const [label, setLabel] = useState(question?.text ?? "");
  const [simpleType, setSimpleType] = useState<SimpleFieldType>(inferred ?? "text");
  const [required, setRequired] = useState(question ? question.required : true);
  const [optionsText, setOptionsText] = useState((question?.options ?? []).join("\n"));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const needsOptions =
    !isAdvancedReadonlyType && (simpleType === "single_choice" || simpleType === "multiple_choice");

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setErrorMsg("Vui lòng nhập nhãn hiển thị cho trường này.");
      return;
    }

    let parsedOptions: string[] | null = null;
    if (needsOptions) {
      parsedOptions = optionsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      if (parsedOptions.length === 0) {
        setErrorMsg("Cần nhập ít nhất một lựa chọn (mỗi dòng một lựa chọn).");
        return;
      }
    }

    onSave({
      id: question?.id,
      label: trimmedLabel,
      simpleType: isAdvancedReadonlyType ? null : simpleType,
      preserveAdvancedType: isAdvancedReadonlyType ? question?.type : undefined,
      required,
      options: parsedOptions,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 px-4 py-6"
      role="presentation"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="portal-field-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h3 id="portal-field-modal-title" className="text-lg font-black text-slate-950">
              {question ? "Chỉnh sửa trường biểu mẫu" : "Thêm trường mới"}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Nhớ bấm &ldquo;Lưu biểu mẫu & PayOS&rdquo; sau khi hoàn tất chỉnh sửa.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-slate-800">Nhãn câu hỏi</span>
            <input
              type="text"
              autoFocus
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="VD: Đơn vị công tác / Bệnh viện"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </label>

          {isAdvancedReadonlyType && question ? (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
              Loại trường nâng cao: <strong>{ADVANCED_TYPE_LABELS[question.type] ?? question.type}</strong>. Để thay đổi cấu hình chuyên sâu của trường này, hãy mở <strong>Trình tạo Form nâng cao</strong>.
            </div>
          ) : (
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-800">Loại trường</span>
              <select
                value={simpleType}
                onChange={(e) => {
                  const next = e.target.value as SimpleFieldType;
                  setSimpleType(next);
                  if (!question && !label.trim() && next === "email") {
                    setLabel("Email");
                  } else if (!question && !label.trim() && next === "phone") {
                    setLabel("Số điện thoại");
                  }
                }}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              >
                {SIMPLE_FIELD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-[11px] text-slate-500">
                {SIMPLE_FIELD_OPTIONS.find((item) => item.value === simpleType)?.hint}
              </span>
            </label>
          )}

          {needsOptions ? (
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-800">
                Danh sách lựa chọn (mỗi dòng 1 lựa chọn)
              </span>
              <textarea
                rows={5}
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                placeholder={"Bác sĩ\nĐiều dưỡng\nDược sĩ\nKhác"}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-6 text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </label>
          ) : null}

          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={required}
              onChange={(e) => setRequired(e.target.checked)}
              className="h-4 w-4 rounded accent-teal-700"
            />
            <span className="text-xs font-bold text-slate-900">Bắt buộc đại biểu phải nhập</span>
          </label>

          {errorMsg ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
            >
              {errorMsg}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-5 text-xs font-black text-white hover:bg-slate-800"
            >
              {question ? "Cập nhật trường" : "Thêm vào biểu mẫu"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
