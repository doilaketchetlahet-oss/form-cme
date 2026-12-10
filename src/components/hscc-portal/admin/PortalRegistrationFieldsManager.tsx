"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Edit3,
  ExternalLink,
  FileEdit,
  Landmark,
  LayoutTemplate,
  Loader2,
  Lock,
  MapPin,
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
  BankTransferInfo,
  CheckinTheme,
  ChoiceDisplayStyle,
  DuplicateCheckConfig,
  PaymentConfig,
  PaymentMethod,
  TierDisplayStyle,
  Survey,
  SurveyQuestion,
  SurveyQuestionType,
  SurveyQuestionUpsert,
} from "@/lib/surveys";
import {
  detectDuplicateFieldKind,
  formatDuplicateFieldLabel,
  isAutoDetectedDuplicateQuestion,
  isCandidateForDuplicateCheck,
  isQuestionDuplicateChecked,
  normalizeDuplicateCheckConfig,
  toggleQuestionDuplicateCheck,
} from "@/lib/duplicate-check";
import {
  formatBankTransferContent,
  formatEarlyBirdDeadlineDate,
} from "@/lib/payment-pricing";
import { isOtherLikeOptionLabel } from "@/lib/choice-other";
import {
  VIETNAM_BANKS,
  findBankByBin,
  sanitizeVietQRPurpose,
} from "@/lib/vietqr";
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
  paymentMethod: PaymentMethod;
  pricingMode: "fixed" | "by_choice";
  tierDisplayStyle: TierDisplayStyle;
  amount: string;
  afterDeadlineAmount: string;
  itemName: string;
  description: string;
  expiresInMinutes: number;
  tierQuestionId: string;
  tierAmounts: Record<string, string>;
  tierAfterDeadlineAmounts: Record<string, string>;
  tierNames: Record<string, string>;
  tierDescriptions: Record<string, string>;
  tierBadges: Record<string, string>;
  earlyBirdDeadline: string;
  earlyBirdLabel: string;
  bankBin: string;
  bankCode: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  transferTemplate: string;
  bankNote: string;
};

function toVietnamDateTimeInput(iso: string | null | undefined): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "";
  return new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16);
}

function fromVietnamDateTimeInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T00:00:00+07:00`
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)
      ? `${trimmed}:00+07:00`
      : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)
        ? `${trimmed}+07:00`
        : trimmed;
  return Number.isFinite(Date.parse(normalized)) ? normalized : null;
}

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
  const paymentMethod: PaymentMethod =
    config?.paymentMethod === "bank_transfer"
      ? "bank_transfer"
      : config?.paymentMethod === "vnpay"
        ? "vnpay"
        : "payos";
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

  const tierAfterDeadlineAmounts: Record<string, string> = {};
  if (config?.tierAfterDeadlineAmounts && typeof config.tierAfterDeadlineAmounts === "object") {
    for (const [k, v] of Object.entries(config.tierAfterDeadlineAmounts)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) {
        tierAfterDeadlineAmounts[String(k)] = String(Math.round(n));
      }
    }
  }

  const tierNames: Record<string, string> = {};
  if (config?.tierNames && typeof config.tierNames === "object") {
    for (const [k, v] of Object.entries(config.tierNames)) {
      if (typeof v === "string") tierNames[String(k)] = v;
    }
  }

  const tierDescriptions: Record<string, string> = {};
  if (config?.tierDescriptions && typeof config.tierDescriptions === "object") {
    for (const [k, v] of Object.entries(config.tierDescriptions)) {
      if (Array.isArray(v)) {
        tierDescriptions[String(k)] = v
          .filter((item): item is string => typeof item === "string")
          .join("\n");
      }
    }
  }

  const tierBadges: Record<string, string> = {};
  if (config?.tierBadges && typeof config.tierBadges === "object") {
    for (const [k, v] of Object.entries(config.tierBadges)) {
      if (typeof v === "string") tierBadges[String(k)] = v;
    }
  }

  const bankInfo = config?.bankInfo ?? null;
  const matchedBank = bankInfo?.bankBin ? findBankByBin(bankInfo.bankBin) : null;

  return {
    enabled: Boolean(config?.enabled),
    paymentMethod,
    pricingMode,
    tierDisplayStyle: config?.tierDisplayStyle === "dropdown" ? "dropdown" : "cards",
    amount: String(Math.max(0, Math.round(Number(config?.amount ?? 500_000) || 500_000))),
    afterDeadlineAmount:
      config?.afterDeadlineAmount !== undefined && config.afterDeadlineAmount !== null
        ? String(Math.max(0, Math.round(Number(config.afterDeadlineAmount) || 0)))
        : "",
    itemName: config?.itemName?.trim() || `Vé tham dự ${eventName}`.slice(0, 80),
    description: config?.description?.trim() || `Phí đăng ký ${eventName}`.slice(0, 120),
    expiresInMinutes: Math.max(
      5,
      Math.min(7 * 24 * 60, Number(config?.expiresInMinutes ?? 60) || 60),
    ),
    tierQuestionId,
    tierAmounts,
    tierAfterDeadlineAmounts,
    tierNames,
    tierDescriptions,
    tierBadges,
    earlyBirdDeadline: toVietnamDateTimeInput(config?.earlyBirdDeadline),
    earlyBirdLabel: config?.earlyBirdLabel?.trim() ?? "",
    bankBin: bankInfo?.bankBin ?? "",
    bankCode: bankInfo?.bankCode ?? matchedBank?.code ?? "",
    bankName: bankInfo?.bankName ?? matchedBank?.shortName ?? "",
    accountName: bankInfo?.accountName ?? "",
    accountNumber: bankInfo?.accountNumber ?? "",
    transferTemplate: bankInfo?.transferTemplate ?? "",
    bankNote: bankInfo?.note ?? "",
  };
}

function formatVnd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "Miễn phí";
  return `${Math.round(amount).toLocaleString("vi-VN")}đ`;
}

export function PortalRegistrationFieldsManager() {
  const {
    eventId,
    data,
    loading: portalLoading,
    error: portalError,
    canWrite,
    canManageFormsPayos,
    refresh,
    setData,
  } = useEventPortal();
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
  const [duplicateCheck, setDuplicateCheck] = useState<DuplicateCheckConfig | null>(null);
  const [choiceDisplayStyles, setChoiceDisplayStyles] = useState<Record<string, ChoiceDisplayStyle>>({});
  const [choiceOtherEnabled, setChoiceOtherEnabled] = useState<Record<string, boolean>>({});
  const [addressFieldEnabled, setAddressFieldEnabled] = useState<Record<string, boolean>>({});
  const [payment, setPayment] = useState<PaymentDraft>({
    enabled: false,
    paymentMethod: "payos",
    pricingMode: "fixed",
    tierDisplayStyle: "cards",
    amount: "500000",
    afterDeadlineAmount: "",
    itemName: "",
    description: "",
    expiresInMinutes: 60,
    tierQuestionId: "",
    tierAmounts: {},
    tierAfterDeadlineAmounts: {},
    tierNames: {},
    tierDescriptions: {},
    tierBadges: {},
    earlyBirdDeadline: "",
    earlyBirdLabel: "",
    bankBin: "",
    bankCode: "",
    bankName: "",
    accountName: "",
    accountNumber: "",
    transferTemplate: "",
    bankNote: "",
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
      setDuplicateCheck(survey.checkin_theme?.duplicateCheck ?? null);
      const rawChoiceStyles = survey.checkin_theme?.choiceDisplayStyles;
      const hydratedStyles: Record<string, ChoiceDisplayStyle> = {};
      if (rawChoiceStyles && typeof rawChoiceStyles === "object") {
        for (const [k, v] of Object.entries(rawChoiceStyles)) {
          if (v === "dropdown") hydratedStyles[k] = "dropdown";
        }
      }
      setChoiceDisplayStyles(hydratedStyles);
      const rawChoiceOther = survey.checkin_theme?.choiceOtherEnabled;
      const hydratedOther: Record<string, boolean> = {};
      if (rawChoiceOther && typeof rawChoiceOther === "object") {
        for (const [k, v] of Object.entries(rawChoiceOther)) {
          if (v === true) hydratedOther[k] = true;
        }
      }
      setChoiceOtherEnabled(hydratedOther);
      const rawAddressFields = survey.checkin_theme?.addressFieldEnabled;
      const hydratedAddress: Record<string, boolean> = {};
      if (rawAddressFields && typeof rawAddressFields === "object") {
        for (const [k, v] of Object.entries(rawAddressFields)) {
          if (v === true) hydratedAddress[k] = true;
        }
      }
      setAddressFieldEnabled(hydratedAddress);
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

  const normalizedDupCheck = useMemo(
    () => normalizeDuplicateCheckConfig(duplicateCheck),
    [duplicateCheck],
  );

  const handlePatchDuplicateCheck = (patch: Partial<DuplicateCheckConfig>) => {
    if (!canWrite) return;
    setDuplicateCheck((prev) => ({
      ...normalizeDuplicateCheckConfig(prev),
      ...patch,
    }));
    setDirty(true);
  };

  const handleToggleQuestionDuplicate = (question: LocalQuestion) => {
    if (!canWrite || !isCandidateForDuplicateCheck(question)) return;
    setDuplicateCheck((prev) => {
      const currentlyChecked = isQuestionDuplicateChecked(
        {
          form_type: loadedSurvey?.form_type || "registration",
          checkin_theme: { duplicateCheck: prev },
        },
        question,
      );
      return toggleQuestionDuplicateCheck(prev, question, !currentlyChecked);
    });
    setDirty(true);
  };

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

  const handleToggleChoiceDropdown = (id: string) => {
    if (!canWrite) return;
    setChoiceDisplayStyles((prev) => {
      const next = { ...prev };
      if (next[id] === "dropdown") {
        delete next[id];
      } else {
        next[id] = "dropdown";
      }
      return next;
    });
    setDirty(true);
  };

  const handleToggleChoiceOther = (question: LocalQuestion) => {
    if (!canWrite || question.type !== "choice") return;
    const currentlyOn = Boolean(choiceOtherEnabled[question.id]);
    if (!currentlyOn) {
      const opts = question.options ?? [];
      if (opts.length === 0 || !isOtherLikeOptionLabel(opts[opts.length - 1])) {
        setQuestions((prev) =>
          prev.map((q) =>
            q.id === question.id ? { ...q, options: [...(q.options ?? []), "Khác"] } : q,
          ),
        );
      }
    }
    setChoiceOtherEnabled((prev) => {
      const next = { ...prev };
      if (currentlyOn) {
        delete next[question.id];
      } else {
        next[question.id] = true;
      }
      return next;
    });
    setDirty(true);
  };

  const handleToggleAddressField = (id: string) => {
    if (!canWrite) return;
    setAddressFieldEnabled((prev) => {
      const next = { ...prev };
      if (next[id]) {
        delete next[id];
      } else {
        next[id] = true;
      }
      return next;
    });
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
    displayAsDropdown: boolean;
    allowOtherInput: boolean;
    useVnAddressCombobox: boolean;
  }) => {
    const isChoiceSimple =
      draftField.simpleType === "single_choice" || draftField.simpleType === "multiple_choice";
    let finalOptions = draftField.options;
    if (isChoiceSimple && draftField.allowOtherInput) {
      const opts = finalOptions ?? [];
      if (opts.length === 0 || !isOtherLikeOptionLabel(opts[opts.length - 1])) {
        finalOptions = [...opts, "Khác"];
      }
    }
    let targetId = draftField.id;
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
              options: mapped.type === "choice" ? finalOptions : null,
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
      targetId = generateQuestionUuid();
      const created: LocalQuestion = {
        id: targetId,
        position: questions.length,
        type: mapped.type,
        text: draftField.label,
        options: mapped.type === "choice" ? finalOptions : null,
        required: draftField.required,
        allow_multiple: mapped.allow_multiple,
        show_if: null,
        is_hall_selector: false,
      };
      setQuestions((prev) => [...prev, created]);
    }
    if (targetId) {
      const finalId = targetId;
      const isSingleChoice = draftField.simpleType === "single_choice";
      setChoiceDisplayStyles((prev) => {
        const next = { ...prev };
        if (isSingleChoice && draftField.displayAsDropdown) {
          next[finalId] = "dropdown";
        } else {
          delete next[finalId];
        }
        return next;
      });
      setChoiceOtherEnabled((prev) => {
        const next = { ...prev };
        if (isChoiceSimple && draftField.allowOtherInput) {
          next[finalId] = true;
        } else {
          delete next[finalId];
        }
        return next;
      });
      setAddressFieldEnabled((prev) => {
        const next = { ...prev };
        const canBeAddress =
          draftField.simpleType === "text" || draftField.preserveAdvancedType === "province";
        if (canBeAddress && draftField.useVnAddressCombobox) {
          next[finalId] = true;
        } else {
          delete next[finalId];
        }
        return next;
      });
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

    // Build and validate PaymentConfig (PayOS or Bank Transfer VietQR + Early Bird + Tiers)
    let nextPaymentConfig: PaymentConfig | null = null;
    if (payment.enabled) {
      const isBankTransfer = payment.paymentMethod === "bank_transfer";
      const isVnpay = payment.paymentMethod === "vnpay";
      const minPositiveAmount = isBankTransfer ? 1000 : isVnpay ? 5000 : 2000;
      const methodLabel = isBankTransfer
        ? "chuyển khoản VietQR"
        : isVnpay
          ? "VNPAY-QR"
          : "PayOS";

      const cleanBin = payment.bankBin.replace(/\D/g, "").slice(0, 6);
      const cleanAccount = payment.accountNumber.replace(/\s+/g, "").slice(0, 34);
      const cleanAccountName = payment.accountName.trim().slice(0, 120);
      const cleanBankName = payment.bankName.trim().slice(0, 160);
      const cleanBankCode = payment.bankCode.trim().toUpperCase().slice(0, 16);
      const cleanTemplate = payment.transferTemplate.trim().slice(0, 140);
      const cleanBankNote = payment.bankNote.trim().slice(0, 400);

      if (isBankTransfer) {
        if (!/^\d{6}$/.test(cleanBin) || !cleanBankName) {
          toast.error("Vui lòng chọn ngân hàng thụ hưởng cho chuyển khoản VietQR.");
          return;
        }
        if (!cleanAccount) {
          toast.error("Vui lòng nhập số tài khoản ngân hàng thụ hưởng.");
          return;
        }
        if (!cleanAccountName) {
          toast.error("Vui lòng nhập tên chủ tài khoản ngân hàng thụ hưởng.");
          return;
        }
      }

      const hasDeadlineInput = payment.earlyBirdDeadline.trim().length > 0;
      const earlyBirdDeadline = fromVietnamDateTimeInput(payment.earlyBirdDeadline);
      if (hasDeadlineInput && !earlyBirdDeadline) {
        toast.error("Mốc thời gian ưu đãi Early Bird không hợp lệ.");
        return;
      }
      const earlyBirdLabel = payment.earlyBirdLabel.trim() || null;

      const bankInfo: BankTransferInfo | null =
        /^\d{6}$/.test(cleanBin) && cleanAccount && cleanAccountName && cleanBankName
          ? {
              bankBin: cleanBin,
              ...(cleanBankCode ? { bankCode: cleanBankCode } : {}),
              bankName: cleanBankName,
              accountName: cleanAccountName,
              accountNumber: cleanAccount,
              ...(cleanTemplate ? { transferTemplate: cleanTemplate } : {}),
              ...(cleanBankNote ? { note: cleanBankNote } : {}),
            }
          : null;

      const commonPayment: PaymentConfig = {
        enabled: true,
        paymentMethod: payment.paymentMethod,
        itemName: payment.itemName.trim() || `Vé tham dự ${data?.event.name || formTitle}`.slice(0, 80),
        description: payment.description.trim() || "Phí đăng ký",
        expiresInMinutes: payment.expiresInMinutes,
        earlyBirdDeadline,
        earlyBirdLabel,
        bankInfo,
      };

      if (payment.pricingMode === "by_choice") {
        const tierQ = singleChoiceQuestions.find((q) => q.id === payment.tierQuestionId);
        if (!tierQ || !tierQ.options || tierQ.options.length === 0) {
          toast.error("Hãy chọn một câu hỏi 'Chọn một đáp án' để gắn mức phí theo hạng vé.");
          return;
        }
        const tierAmounts: Record<string, number> = {};
        const tierAfterDeadlineAmounts: Record<string, number> = {};
        const tierNames: Record<string, string> = {};
        const tierDescriptions: Record<string, string[]> = {};
        const tierBadges: Record<string, string> = {};
        let hasPositive = false;

        for (let idx = 0; idx < tierQ.options.length; idx++) {
          const key = String(idx);
          const raw = payment.tierAmounts[key] ?? "0";
          const parsed = Math.round(Number(String(raw).replace(/[^\d]/g, "")) || 0);
          if (parsed > 0 && parsed < minPositiveAmount) {
            toast.error(
              `Mức phí ${methodLabel} của "${tierQ.options[idx]}" phải bằng 0đ (miễn phí) hoặc tối thiểu ${minPositiveAmount.toLocaleString("vi-VN")}đ.`,
            );
            return;
          }
          if (parsed >= minPositiveAmount) hasPositive = true;
          tierAmounts[key] = parsed;

          const rawAfter = (payment.tierAfterDeadlineAmounts[key] ?? "").trim();
          if (rawAfter !== "") {
            const parsedAfter = Math.round(Number(rawAfter.replace(/[^\d]/g, "")) || 0);
            if (parsedAfter > 0 && parsedAfter < minPositiveAmount) {
              toast.error(
                `Mức phí sau mốc của "${tierQ.options[idx]}" phải bằng 0đ hoặc tối thiểu ${minPositiveAmount.toLocaleString("vi-VN")}đ.`,
              );
              return;
            }
            if (parsedAfter >= minPositiveAmount) hasPositive = true;
            tierAfterDeadlineAmounts[key] = parsedAfter;
          }

          const customName = (payment.tierNames[key] ?? "").trim();
          tierNames[key] = (customName || tierQ.options[idx].trim()).slice(0, 100);

          const descLines = (payment.tierDescriptions[key] ?? "")
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, 12);
          if (descLines.length > 0) {
            tierDescriptions[key] = descLines;
          }

          const badge = (payment.tierBadges[key] ?? "").trim();
          if (badge) {
            tierBadges[key] = badge.slice(0, 40);
          }
        }

        if (!hasPositive) {
          toast.error(
            `Cần ít nhất một hạng vé có mức phí từ ${minPositiveAmount.toLocaleString("vi-VN")}đ trở lên khi bật thanh toán.`,
          );
          return;
        }

        const firstPositive =
          Object.values(tierAmounts).find((v) => v >= minPositiveAmount) ??
          Object.values(tierAfterDeadlineAmounts).find((v) => v >= minPositiveAmount) ??
          0;
        nextPaymentConfig = {
          ...commonPayment,
          pricingMode: "by_choice",
          tierDisplayStyle: payment.tierDisplayStyle,
          amount: firstPositive,
          afterDeadlineAmount: null,
          tierQuestionId: tierQ.id,
          tierAmounts,
          ...(Object.keys(tierAfterDeadlineAmounts).length > 0
            ? { tierAfterDeadlineAmounts }
            : {}),
          tierNames,
          ...(Object.keys(tierDescriptions).length > 0 ? { tierDescriptions } : {}),
          ...(Object.keys(tierBadges).length > 0 ? { tierBadges } : {}),
        };
      } else {
        const amount = Math.round(Number(payment.amount.replace(/[^\d]/g, "")) || 0);
        if (amount < minPositiveAmount) {
          toast.error(
            `Mức phí cố định ${methodLabel} tối thiểu là ${minPositiveAmount.toLocaleString("vi-VN")}đ.`,
          );
          return;
        }
        let afterDeadlineAmount: number | null = null;
        const rawAfterFixed = payment.afterDeadlineAmount.trim();
        if (rawAfterFixed !== "") {
          const parsedAfter = Math.round(Number(rawAfterFixed.replace(/[^\d]/g, "")) || 0);
          if (parsedAfter > 0 && parsedAfter < minPositiveAmount) {
            toast.error(
              `Phí sau mốc ưu đãi phải bằng 0đ hoặc tối thiểu ${minPositiveAmount.toLocaleString("vi-VN")}đ.`,
            );
            return;
          }
          afterDeadlineAmount = parsedAfter;
        }
        nextPaymentConfig = {
          ...commonPayment,
          pricingMode: "fixed",
          amount,
          afterDeadlineAmount,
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

    const validQuestionIds = new Set(questions.map((q) => q.id));
    const choiceIds = new Set(questions.filter((q) => q.type === "choice").map((q) => q.id));
    const addressCapableIds = new Set(
      questions.filter((q) => q.type === "text" || q.type === "province").map((q) => q.id),
    );
    const singleChoiceIds = new Set(
      questions
        .filter((q) => q.type === "choice" && !q.allow_multiple)
        .map((q) => q.id),
    );
    const cleanedChoiceStyles: Record<string, ChoiceDisplayStyle> = {};
    for (const [qId, styleVal] of Object.entries(choiceDisplayStyles)) {
      if (styleVal === "dropdown" && singleChoiceIds.has(qId)) {
        cleanedChoiceStyles[qId] = "dropdown";
      }
    }
    const cleanedChoiceOther: Record<string, boolean> = {};
    for (const [qId, enabled] of Object.entries(choiceOtherEnabled)) {
      if (enabled && choiceIds.has(qId)) {
        cleanedChoiceOther[qId] = true;
      }
    }
    const cleanedAddressFields: Record<string, boolean> = {};
    for (const [qId, enabled] of Object.entries(addressFieldEnabled)) {
      if (enabled && addressCapableIds.has(qId)) {
        cleanedAddressFields[qId] = true;
      }
    }
    const baseTheme: CheckinTheme = { ...(loadedSurvey.checkin_theme ?? {}) };
    if (Object.keys(cleanedChoiceStyles).length > 0) {
      baseTheme.choiceDisplayStyles = cleanedChoiceStyles;
    } else {
      delete baseTheme.choiceDisplayStyles;
    }
    if (Object.keys(cleanedChoiceOther).length > 0) {
      baseTheme.choiceOtherEnabled = cleanedChoiceOther;
    } else {
      delete baseTheme.choiceOtherEnabled;
    }
    if (Object.keys(cleanedAddressFields).length > 0) {
      baseTheme.addressFieldEnabled = cleanedAddressFields;
    } else {
      delete baseTheme.addressFieldEnabled;
    }
    if (duplicateCheck) {
      baseTheme.duplicateCheck = {
        enabled: duplicateCheck.enabled !== false,
        autoDetectEmailPhone: duplicateCheck.autoDetectEmailPhone !== false,
        questionIds: (duplicateCheck.questionIds ?? []).filter((id) => validQuestionIds.has(id)),
        excludedQuestionIds: (duplicateCheck.excludedQuestionIds ?? []).filter((id) =>
          validQuestionIds.has(id),
        ),
      };
    }
    const nextCheckinTheme: CheckinTheme | null =
      Object.keys(baseTheme).length > 0 ? baseTheme : null;

    const saveBody: RegistrationFormSave = {
      title: formTitle.trim(),
      form_type: loadedSurvey.form_type || "registration",
      is_anonymous: true,
      thank_you_message: loadedSurvey.thank_you_message || "Cảm ơn bạn đã đăng ký tham dự!",
      banner_url: loadedSurvey.banner_url ?? null,
      redirect_url: loadedSurvey.redirect_url ?? null,
      redirect_delay: loadedSurvey.redirect_delay ?? 5,
      checkin_pin: loadedSurvey.checkin_pin ?? null,
      checkin_theme: nextCheckinTheme,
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
      toast.success("Đã lưu cấu hình biểu mẫu & thanh toán!");
      await Promise.all([loadForm(), refresh()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lưu biểu mẫu thất bại.");
    } finally {
      setSaving(false);
    }
  };

  if (!canManageFormsPayos) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-black text-slate-950">
          Biểu mẫu & PayOS do Quản trị viên hệ thống phụ trách
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Tài khoản quản trị sự kiện hiện tạm thời chưa được bật quyền chỉnh sửa trường biểu mẫu và cấu hình thanh toán PayOS. Nếu cần thay đổi câu hỏi hoặc mức phí, vui lòng liên hệ Quản trị viên hệ thống.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Link
            href={`/admin/events/${eventId}/portal`}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
          >
            Quay lại Tổng quan sự kiện
          </Link>
          <Link
            href={`/admin/events/${eventId}/portal/design?group=register_card`}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 px-4 text-xs font-bold text-teal-900 hover:bg-teal-100"
          >
            Tuỳ chỉnh Card /dang-ky
          </Link>
        </div>
      </div>
    );
  }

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
              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-800 ring-1 ring-sky-200">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                {payment.paymentMethod === "bank_transfer"
                  ? "VietQR chuyển khoản đang bật"
                  : payment.paymentMethod === "vnpay"
                    ? "VNPAY-QR đang bật"
                    : "PayOS đang bật"}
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
            href={`/admin/events/${eventId}/portal/design?group=register_card`}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 text-xs font-bold text-teal-900 transition hover:border-teal-300 hover:bg-teal-100/80"
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            Tuỳ chỉnh Card /dang-ky
          </Link>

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

            {/* Live Duplicate Check Card */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    Kiểm tra trùng lặp khi nhập liệu
                  </p>
                  <p className="text-xs text-slate-500">
                    Cảnh báo ngay nếu Email, SĐT hoặc CCCD đã đăng ký trước đó.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={normalizedDupCheck.enabled}
                  aria-label="Bật kiểm tra trùng lặp ngay khi nhập liệu"
                  disabled={!canWrite}
                  onClick={() =>
                    handlePatchDuplicateCheck({ enabled: !normalizedDupCheck.enabled })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                    normalizedDupCheck.enabled ? "bg-emerald-600" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      normalizedDupCheck.enabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
              <label
                className={`flex items-center gap-2 text-xs font-semibold text-slate-700 ${
                  normalizedDupCheck.enabled ? "cursor-pointer" : "opacity-50"
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!canWrite || !normalizedDupCheck.enabled}
                  checked={normalizedDupCheck.autoDetectEmailPhone}
                  onChange={(e) =>
                    handlePatchDuplicateCheck({ autoDetectEmailPhone: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-emerald-600"
                />
                Tự động kiểm tra Email & Số điện thoại
              </label>
            </div>
          </div>

          {/* Right: PayOS & VietQR Payment Settings */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-950">
                  <CreditCard className="h-4 w-4 text-teal-700" />
                  Thu phí thanh toán PayOS (VietQR)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Chọn thu tự động qua <strong>PayOS</strong>, <strong>VNPAY-QR</strong> hoặc <strong>Chuyển khoản ngân hàng (VietQR)</strong> trực tiếp theo nhiều mức phí & mốc Early Bird.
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

            {payment.enabled ? (() => {
              const parsedDeadlineIso = fromVietnamDateTimeInput(payment.earlyBirdDeadline);
              const formattedDeadline = formatEarlyBirdDeadlineDate(parsedDeadlineIso);
              const hasDeadline = Boolean(parsedDeadlineIso);
              const hasCustomBin =
                Boolean(payment.bankBin) && !VIETNAM_BANKS.some((b) => b.bin === payment.bankBin);
              const transferPreview = sanitizeVietQRPurpose(
                formatBankTransferContent(
                  payment.transferTemplate || "{{name}} - Tham gia HNKH",
                  "Nguyen Van A",
                  null,
                  { tierName: "Hoi vien", phone: "0912345678" },
                ),
              );

              return (
              <div className="mt-4 space-y-3.5 border-t border-slate-200 pt-4">
                {/* Payment Method Switch: PayOS vs VNPAY-QR vs Bank Transfer VietQR */}
                <div className="grid gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => {
                      setPayment((prev) => ({ ...prev, paymentMethod: "payos" }));
                      setDirty(true);
                    }}
                    className={`rounded-lg border px-3 py-2 text-left text-xs font-bold transition disabled:opacity-60 ${
                      payment.paymentMethod === "payos"
                        ? "border-teal-600 bg-white text-teal-950 ring-2 ring-teal-600/20"
                        : "border-slate-200 bg-white/60 text-slate-600 hover:bg-white"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 text-teal-700" />
                      PayOS tự động
                    </span>
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-500">
                      Tự đối soát webhook & gửi QR ngay
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => {
                      setPayment((prev) => ({ ...prev, paymentMethod: "vnpay" }));
                      setDirty(true);
                    }}
                    className={`rounded-lg border px-3 py-2 text-left text-xs font-bold transition disabled:opacity-60 ${
                      payment.paymentMethod === "vnpay"
                        ? "border-blue-600 bg-white text-blue-950 ring-2 ring-blue-600/20"
                        : "border-slate-200 bg-white/60 text-slate-600 hover:bg-white"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 text-blue-700" />
                      VNPAY-QR
                    </span>
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-500">
                      QR Ngân hàng, ATM/Quốc tế & IPN
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => {
                      setPayment((prev) => ({ ...prev, paymentMethod: "bank_transfer" }));
                      setDirty(true);
                    }}
                    className={`rounded-lg border px-3 py-2 text-left text-xs font-bold transition disabled:opacity-60 ${
                      payment.paymentMethod === "bank_transfer"
                        ? "border-teal-600 bg-white text-teal-950 ring-2 ring-teal-600/20"
                        : "border-slate-200 bg-white/60 text-slate-600 hover:bg-white"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Landmark className="h-3.5 w-3.5 text-teal-700" />
                      Chuyển khoản ngân hàng (VietQR)
                    </span>
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-500">
                      Hiển thị VietQR chuẩn Napas247, BTC duyệt tay
                    </span>
                  </button>
                </div>

                {/* Bank Transfer Account Settings */}
                {payment.paymentMethod === "bank_transfer" ? (
                  <div className="space-y-3 rounded-lg border border-teal-200 bg-white p-3">
                    <p className="flex items-center gap-1.5 text-xs font-black text-teal-900">
                      <Landmark className="h-3.5 w-3.5 text-teal-700" />
                      Thông tin tài khoản nhận chuyển khoản (VietQR)
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label className="block sm:col-span-2">
                        <span className="mb-1 block text-xs font-bold text-slate-700">
                          Ngân hàng thụ hưởng
                        </span>
                        <select
                          disabled={!canWrite}
                          value={payment.bankBin}
                          onChange={(e) => {
                            const bin = e.target.value;
                            const matched = findBankByBin(bin);
                            setPayment((prev) => ({
                              ...prev,
                              bankBin: bin,
                              bankCode: matched?.code ?? "",
                              bankName: matched?.shortName ?? "",
                            }));
                            setDirty(true);
                          }}
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                        >
                          <option value="">— Chọn ngân hàng —</option>
                          {hasCustomBin ? (
                            <option value={payment.bankBin}>
                              {payment.bankName || payment.bankCode || "Ngân hàng"} (BIN {payment.bankBin})
                            </option>
                          ) : null}
                          {VIETNAM_BANKS.map((bank) => (
                            <option key={bank.bin} value={bank.bin}>
                              {bank.shortName} ({bank.code} · {bank.bin}) — {bank.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">
                          Số tài khoản
                        </span>
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={payment.accountNumber}
                          onChange={(e) => {
                            setPayment((prev) => ({ ...prev, accountNumber: e.target.value }));
                            setDirty(true);
                          }}
                          placeholder="VD: 129000141011"
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs font-bold text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                        />
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">
                          Tên chủ tài khoản
                        </span>
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={payment.accountName}
                          onChange={(e) => {
                            setPayment((prev) => ({ ...prev, accountName: e.target.value }));
                            setDirty(true);
                          }}
                          placeholder="VD: HOI TAI MUI HONG TP. HO CHI MINH"
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                        />
                      </label>
                    </div>

                    <div>
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-slate-700">
                          Mẫu nội dung chuyển khoản
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {["{{name}}", "{{phone}}", "{{tier}}"].map((token) => (
                            <button
                              key={token}
                              type="button"
                              disabled={!canWrite}
                              onClick={() => {
                                setPayment((prev) => {
                                  const cur = prev.transferTemplate.trim();
                                  const next = cur
                                    ? cur.includes(token)
                                      ? cur
                                      : `${cur} ${token}`
                                    : `${token} - Tham gia HNKH`;
                                  return { ...prev, transferTemplate: next };
                                });
                                setDirty(true);
                              }}
                              className="whitespace-nowrap rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                            >
                              + {token}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={payment.transferTemplate}
                        onChange={(e) => {
                          setPayment((prev) => ({ ...prev, transferTemplate: e.target.value }));
                          setDirty(true);
                        }}
                        placeholder="{{name}} - Tham gia HNKH Hoi TMH Tp.HCM 2027"
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Xem trước không dấu:{" "}
                        <span className="font-mono font-bold text-teal-800">{transferPreview}</span>
                      </p>
                    </div>

                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">
                        Ghi chú chuyển khoản (tuỳ chọn)
                      </span>
                      <textarea
                        rows={2}
                        disabled={!canWrite}
                        value={payment.bankNote}
                        onChange={(e) => {
                          setPayment((prev) => ({ ...prev, bankNote: e.target.value }));
                          setDirty(true);
                        }}
                        placeholder="VD: Công ty tài trợ gửi danh sách đại biểu về email BTC..."
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                      />
                    </label>
                  </div>
                ) : null}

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

                {/* Early Bird Deadline Cutoff */}
                <div className="space-y-2 rounded-lg border border-amber-200 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-black text-amber-900">
                      <Clock className="h-3.5 w-3.5 text-amber-600" />
                      Mốc ưu đãi Early Bird (tuỳ chọn · giờ VN GMT+7)
                    </span>
                    {payment.earlyBirdDeadline && canWrite ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPayment((prev) => ({
                            ...prev,
                            earlyBirdDeadline: "",
                            earlyBirdLabel: "",
                          }));
                          setDirty(true);
                        }}
                        className="whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100"
                      >
                        Bỏ mốc ưu đãi
                      </button>
                    ) : null}
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-bold text-slate-600">
                        Thời điểm chuyển mức phí
                      </span>
                      <input
                        type="datetime-local"
                        disabled={!canWrite}
                        value={payment.earlyBirdDeadline}
                        onChange={(e) => {
                          setPayment((prev) => ({ ...prev, earlyBirdDeadline: e.target.value }));
                          setDirty(true);
                        }}
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-bold text-slate-600">
                        Nhãn hiển thị mốc ưu đãi
                      </span>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={payment.earlyBirdLabel}
                        onChange={(e) => {
                          setPayment((prev) => ({ ...prev, earlyBirdLabel: e.target.value }));
                          setDirty(true);
                        }}
                        placeholder="VD: Trước ngày 01/02/2027"
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                      />
                    </label>
                  </div>
                  {formattedDeadline ? (
                    <p className="text-[11px] font-medium text-amber-800">
                      Giá ưu đãi áp dụng trước <strong>{formattedDeadline}</strong> (GMT+7); từ mốc này áp dụng phí sau mốc.
                    </p>
                  ) : null}
                </div>

                {payment.pricingMode === "fixed" ? (
                  <div className={`grid gap-3 ${hasDeadline ? "sm:grid-cols-2" : ""}`}>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-slate-700">
                        {hasDeadline
                          ? "Phí trước mốc ưu đãi (VNĐ)"
                          : `Số tiền thu phí (VNĐ${
                              payment.paymentMethod === "vnpay"
                                ? ", tối thiểu 5.000đ"
                                : payment.paymentMethod === "payos"
                                  ? ", tối thiểu 2.000đ"
                                  : ""
                            })`}
                      </span>
                      <input
                        type="number"
                        min={
                          payment.paymentMethod === "vnpay"
                            ? 5000
                            : payment.paymentMethod === "payos"
                              ? 2000
                              : 1000
                        }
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
                    {hasDeadline ? (
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">
                          Phí sau mốc ưu đãi (VNĐ)
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={50000}
                          disabled={!canWrite}
                          value={payment.afterDeadlineAmount}
                          onChange={(e) => {
                            setPayment((prev) => ({ ...prev, afterDeadlineAmount: e.target.value }));
                            setDirty(true);
                          }}
                          placeholder="Để trống = không đổi"
                          className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                        />
                      </label>
                    ) : null}
                  </div>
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

                        <div className="space-y-1.5">
                          <span className="block text-xs font-bold text-slate-700">
                            Kiểu hiển thị chọn gói trên form
                          </span>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {(
                              [
                                {
                                  value: "cards",
                                  title: "Thẻ chọn trực quan",
                                  desc: "Hiện tất cả gói cùng mức phí & quyền lợi",
                                },
                                {
                                  value: "dropdown",
                                  title: "Dropdown + chi tiết động",
                                  desc: "Chọn gói trong dropdown, tự hiện giá & quyền lợi bên dưới",
                                },
                              ] as const
                            ).map((opt) => {
                              const active = payment.tierDisplayStyle === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  disabled={!canWrite}
                                  onClick={() => {
                                    setPayment((prev) => ({
                                      ...prev,
                                      tierDisplayStyle: opt.value,
                                    }));
                                    setDirty(true);
                                  }}
                                  className={`rounded-lg border px-3 py-2 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
                                    active
                                      ? "border-teal-600 bg-teal-50/70 ring-1 ring-teal-200"
                                      : "border-slate-200 bg-slate-50/70 hover:border-slate-300"
                                  }`}
                                >
                                  <div className="text-xs font-bold text-slate-900">{opt.title}</div>
                                  <div className="mt-0.5 text-[11px] leading-4 text-slate-500">
                                    {opt.desc}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {selectedTierQuestion?.options ? (
                          <div className="space-y-2.5">
                            <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                              Mức phí & quyền lợi từng lựa chọn (nhập 0 nếu miễn phí)
                            </span>
                            {selectedTierQuestion.options.map((opt, idx) => {
                              const key = String(idx);
                              const rawVal = payment.tierAmounts[key] ?? "0";
                              const numVal = Number(rawVal) || 0;
                              const rawAfter = payment.tierAfterDeadlineAmounts[key] ?? "";
                              const afterNum = rawAfter.trim() !== "" ? Number(rawAfter) || 0 : null;
                              return (
                                <div
                                  key={`${selectedTierQuestion.id}-opt-${idx}`}
                                  className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50 p-3"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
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
                                              [key]: val,
                                            },
                                          }));
                                          setDirty(true);
                                        }}
                                        aria-label={`Mức phí cho ${opt}`}
                                        className="h-8 w-28 rounded-md border border-slate-200 bg-white px-2.5 text-right text-xs font-bold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                                      />
                                      <span className="w-20 text-right text-[11px] font-semibold text-teal-800 tabular-nums">
                                        {formatVnd(numVal)}
                                      </span>
                                    </div>
                                  </div>

                                  {hasDeadline ? (
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 pt-2">
                                      <span className="text-[11px] font-semibold text-amber-800">
                                        Phí sau mốc ưu đãi (trống = không đổi)
                                      </span>
                                      <div className="flex items-center gap-2">
                                        <input
                                          type="number"
                                          min={0}
                                          step={50000}
                                          disabled={!canWrite}
                                          value={rawAfter}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setPayment((prev) => ({
                                              ...prev,
                                              tierAfterDeadlineAmounts: {
                                                ...prev.tierAfterDeadlineAmounts,
                                                [key]: val,
                                              },
                                            }));
                                            setDirty(true);
                                          }}
                                          placeholder="Không đổi"
                                          aria-label={`Mức phí sau mốc cho ${opt}`}
                                          className="h-8 w-28 rounded-md border border-amber-200 bg-white px-2.5 text-right text-xs font-bold tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                                        />
                                        <span className="w-20 text-right text-[11px] font-semibold text-amber-800 tabular-nums">
                                          {afterNum !== null ? formatVnd(afterNum) : "Giữ nguyên"}
                                        </span>
                                      </div>
                                    </div>
                                  ) : null}

                                  <label className="block">
                                    <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                                      Quyền lợi gói (mỗi dòng 1 ý, tuỳ chọn)
                                    </span>
                                    <textarea
                                      rows={2}
                                      disabled={!canWrite}
                                      value={payment.tierDescriptions[key] ?? ""}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setPayment((prev) => ({
                                          ...prev,
                                          tierDescriptions: {
                                            ...prev.tierDescriptions,
                                            [key]: val,
                                          },
                                        }));
                                        setDirty(true);
                                      }}
                                      placeholder={"Tham dự toàn bộ phiên khoa học\nTài liệu & chứng nhận CME"}
                                      aria-label={`Quyền lợi cho ${opt}`}
                                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none disabled:bg-slate-100"
                                    />
                                  </label>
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
                      Tên khoản thu mặc định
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

                {payment.paymentMethod === "vnpay" ? (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/90 px-3 py-2 text-[11px] leading-5 text-blue-900">
                    <strong>VNPAY-QR:</strong> IPN URL{" "}
                    <span className="font-mono font-semibold">/api/vnpay/ipn</span> · Return URL{" "}
                    <span className="font-mono font-semibold">/payment/vnpay-return</span> · Yêu cầu biến môi trường{" "}
                    <span className="font-mono">VNPAY_TMN_CODE</span> và{" "}
                    <span className="font-mono">VNPAY_HASH_SECRET</span> trên server.
                  </div>
                ) : null}
              </div>
              );
            })() : (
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
                <th className="whitespace-nowrap px-4 py-3">Thứ tự</th>
                <th className="px-4 py-3">Nhãn hiển thị</th>
                <th className="whitespace-nowrap px-4 py-3">Loại trường</th>
                <th className="whitespace-nowrap px-4 py-3">Bắt buộc</th>
                <th className="whitespace-nowrap px-4 py-3">Check trùng</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {questions.map((question, index) => {
                const isTierDriver =
                  payment.enabled &&
                  payment.pricingMode === "by_choice" &&
                  payment.tierQuestionId === question.id;
                const canDupCheck = isCandidateForDuplicateCheck(question);
                const dupChecked = canDupCheck
                  ? isQuestionDuplicateChecked(
                      {
                        form_type: loadedSurvey.form_type || "registration",
                        checkin_theme: { duplicateCheck },
                      },
                      question,
                    )
                  : false;
                const isAutoDup =
                  canDupCheck &&
                  normalizedDupCheck.autoDetectEmailPhone &&
                  isAutoDetectedDuplicateQuestion(question);
                const dupKindLabel = canDupCheck
                  ? formatDuplicateFieldLabel(detectDuplicateFieldKind(question), question.text)
                  : "";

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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{describeQuestionType(question)}</span>
                        {question.type === "choice" && !question.allow_multiple && !isTierDriver ? (
                          <button
                            type="button"
                            disabled={!canWrite}
                            aria-pressed={choiceDisplayStyles[question.id] === "dropdown"}
                            onClick={() => handleToggleChoiceDropdown(question.id)}
                            title={
                              choiceDisplayStyles[question.id] === "dropdown"
                                ? "Đang hiển thị dạng dropdown sổ xuống — bấm để chuyển về ô chọn"
                                : "Bấm để chuyển câu hỏi này thành dropdown sổ xuống"
                            }
                            className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                              choiceDisplayStyles[question.id] === "dropdown"
                                ? "border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100"
                                : "border-slate-200 bg-slate-50 text-slate-500 hover:border-sky-300 hover:text-sky-700"
                            }`}
                          >
                            <ChevronDown className="h-3 w-3" />
                            {choiceDisplayStyles[question.id] === "dropdown" ? "Dropdown" : "Ô chọn"}
                          </button>
                        ) : null}
                        {question.type === "choice" && !isTierDriver ? (
                          <button
                            type="button"
                            disabled={!canWrite}
                            aria-pressed={Boolean(choiceOtherEnabled[question.id])}
                            onClick={() => handleToggleChoiceOther(question)}
                            title={
                              choiceOtherEnabled[question.id]
                                ? "Đang cho phép đại biểu tự nhập ở dòng cuối (Khác) — bấm để tắt"
                                : "Bấm để cho phép đại biểu tự nhập khi chọn dòng cuối (Khác)"
                            }
                            className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                              choiceOtherEnabled[question.id]
                                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                : "border-slate-200 bg-slate-50 text-slate-500 hover:border-amber-300 hover:text-amber-800"
                            }`}
                          >
                            + Khác tự nhập
                          </button>
                        ) : null}
                        {((question.type === "text" && inferSimpleFieldType(question) === "text") ||
                          question.type === "province") ? (
                          <button
                            type="button"
                            disabled={!canWrite}
                            aria-pressed={Boolean(addressFieldEnabled[question.id])}
                            onClick={() => handleToggleAddressField(question.id)}
                            title={
                              addressFieldEnabled[question.id]
                                ? "Đang bật bộ chọn Địa chỉ VN sau sáp nhập (34 Tỉnh/TP → Phường/Xã + Số nhà) — bấm để tắt"
                                : "Bấm để chuyển thành bộ chọn Địa chỉ VN sau sáp nhập (Combobox tìm không dấu)"
                            }
                            className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                              addressFieldEnabled[question.id]
                                ? "border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100"
                                : "border-slate-200 bg-slate-50 text-slate-500 hover:border-teal-300 hover:text-teal-700"
                            }`}
                          >
                            <MapPin className="h-3 w-3" />
                            {addressFieldEnabled[question.id]
                              ? "Địa chỉ 2 cấp"
                              : question.type === "province"
                                ? "Chỉ Tỉnh/TP"
                                : "Ô chữ"}
                          </button>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={question.required}
                        aria-label={`Bắt buộc nhập cho ${question.text}`}
                        disabled={!canWrite || question.type === "section" || question.type === "image_banner"}
                        onClick={() => handleToggleRequired(question.id)}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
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

                    <td className="whitespace-nowrap px-4 py-3.5">
                      {canDupCheck ? (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={dupChecked}
                          aria-label={`Check trùng cho ${question.text}`}
                          disabled={!canWrite || !normalizedDupCheck.enabled}
                          onClick={() => handleToggleQuestionDuplicate(question)}
                          title={
                            !normalizedDupCheck.enabled
                              ? "Đang tắt kiểm tra trùng lặp toàn form"
                              : dupChecked
                                ? isAutoDup
                                  ? `Đang tự động kiểm tra trùng (${dupKindLabel}) — bấm để tắt`
                                  : `Đang bật kiểm tra trùng (${dupKindLabel}) — bấm để tắt`
                                : `Bấm để bật kiểm tra trùng cho ${dupKindLabel}`
                          }
                          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                            dupChecked
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                              : "border-slate-200 bg-slate-50 text-slate-500 hover:border-teal-300 hover:text-teal-800"
                          }`}
                        >
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          Check trùng
                        </button>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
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
          initialDropdown={Boolean(
            editingQuestion && choiceDisplayStyles[editingQuestion.id] === "dropdown",
          )}
          initialAllowOther={Boolean(editingQuestion && choiceOtherEnabled[editingQuestion.id])}
          initialUseVnAddress={Boolean(editingQuestion && addressFieldEnabled[editingQuestion.id])}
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
  initialDropdown,
  initialAllowOther,
  initialUseVnAddress,
  onClose,
  onSave,
}: {
  question: LocalQuestion | null;
  initialDropdown: boolean;
  initialAllowOther: boolean;
  initialUseVnAddress: boolean;
  onClose: () => void;
  onSave: (draft: {
    id?: string;
    label: string;
    simpleType: SimpleFieldType | null;
    preserveAdvancedType?: SurveyQuestionType;
    required: boolean;
    options: string[] | null;
    displayAsDropdown: boolean;
    allowOtherInput: boolean;
    useVnAddressCombobox: boolean;
  }) => void;
}) {
  const inferred = question ? inferSimpleFieldType(question) : "text";
  const isAdvancedReadonlyType = Boolean(question && inferred === null);

  const [label, setLabel] = useState(question?.text ?? "");
  const [simpleType, setSimpleType] = useState<SimpleFieldType>(inferred ?? "text");
  const [required, setRequired] = useState(question ? question.required : true);
  const [optionsText, setOptionsText] = useState((question?.options ?? []).join("\n"));
  const [displayAsDropdown, setDisplayAsDropdown] = useState(initialDropdown);
  const [allowOtherInput, setAllowOtherInput] = useState(initialAllowOther);
  const [useVnAddressCombobox, setUseVnAddressCombobox] = useState(initialUseVnAddress);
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
      displayAsDropdown: !isAdvancedReadonlyType && simpleType === "single_choice" && displayAsDropdown,
      allowOtherInput: needsOptions && allowOtherInput,
      useVnAddressCombobox:
        ((!isAdvancedReadonlyType && simpleType === "text") ||
          (isAdvancedReadonlyType && question?.type === "province")) &&
        useVnAddressCombobox,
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
            <div className="space-y-3">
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

              {simpleType === "single_choice" ? (
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-sky-200 bg-sky-50/60 px-3.5 py-2.5">
                  <input
                    type="checkbox"
                    checked={displayAsDropdown}
                    onChange={(e) => setDisplayAsDropdown(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-sky-700"
                  />
                  <span>
                    <span className="block text-xs font-bold text-slate-900">
                      Hiển thị dạng dropdown (sổ xuống)
                    </span>
                    <span className="block text-[11px] text-slate-600">
                      Hiển thị gọn gàng dạng menu thả xuống thay vì liệt kê từng ô chọn.
                    </span>
                  </span>
                </label>
              ) : null}

              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/60 px-3.5 py-2.5">
                <input
                  type="checkbox"
                  checked={allowOtherInput}
                  onChange={(e) => setAllowOtherInput(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-amber-600"
                />
                <span>
                  <span className="block text-xs font-bold text-slate-900">
                    Cho phép tự nhập ở dòng cuối (&ldquo;Khác&rdquo;)
                  </span>
                  <span className="block text-[11px] text-slate-600">
                    Giống Google Form: khi chọn dòng cuối cùng sẽ mở ô để đại biểu tự nhập (tự thêm dòng &ldquo;Khác&rdquo; nếu chưa có).
                  </span>
                </span>
              </label>
            </div>
          ) : null}

          {(!isAdvancedReadonlyType && simpleType === "text") ||
          (isAdvancedReadonlyType && question?.type === "province") ? (
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-teal-200 bg-teal-50/60 px-3.5 py-2.5">
              <input
                type="checkbox"
                checked={useVnAddressCombobox}
                onChange={(e) => setUseVnAddressCombobox(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-teal-700"
              />
              <span>
                <span className="block text-xs font-bold text-slate-900">
                  Bộ chọn Địa chỉ VN sau sáp nhập (34 Tỉnh/TP → Phường/Xã)
                </span>
                <span className="block text-[11px] text-slate-600">
                  Combobox gõ lọc không dấu (ghim 5 TP lớn), khóa Phường/Xã khi chưa chọn Tỉnh và tự chuyển con trỏ sang ô số nhà.
                </span>
              </span>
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
