"use client";
import { useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  X, Plus, Trash2, Star, BarChart3, AlignLeft, Hash,
  GripVertical, ChevronDown, Phone, Calendar, MapPin, ListChecks, Type, ImageIcon, Upload, Minus, Pencil, Copy, ShieldCheck, Trophy, CreditCard, Mail, ArrowRight, Landmark, Clock, Sparkles,
} from "lucide-react";
import type { Survey, SurveyFormType, SurveyQuestion, SurveyQuestionType, SurveyQuestionUpsert, CheckinTheme, ScoringConfig, PaymentConfig, PaymentMethod, TierDisplayStyle, ChoiceDisplayStyle, BankTransferInfo, DuplicateCheckConfig } from "@/lib/surveys";
import Link from "next/link";
import { ThemeImageUpload } from "./ThemeImageUpload";
import { QRCodeView } from "@/components/ui/QRCodeView";
import { SessionSettings } from "./SessionSettings";
import { validateSessionConfig } from "@/lib/checkin-sessions";
import { DEFAULT_QR_BRANDING, normalizeQrBranding } from "@/lib/qr-style";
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

interface Props {
  initial?: Survey & { questions?: SurveyQuestion[] };
  onSave: (data: { title: string; form_type: SurveyFormType; is_anonymous: boolean; thank_you_message: string; banner_url: string | null; redirect_url: string | null; redirect_delay: number; checkin_pin: string | null; checkin_theme: CheckinTheme | null; scoring_config: ScoringConfig | null; payment_config: PaymentConfig | null; vip_checkin_enabled: boolean; is_closed: boolean; close_at: string | null; questions: SurveyQuestionUpsert[] }) => void | Promise<void>;
  onCancel: () => void;
  saving?: boolean;
}

// _key: stable React key. id: real DB id (preserved on edit so responses stay linked)
type DraftQuestion = { _key: string; id?: string } & Omit<SurveyQuestion, "id" | "survey_id">;
type EditorTab = "questions" | "payment" | "email" | "checkin" | "scoring" | "appearance";
type FormTypeMeta = {
  label: string;
  shortLabel: string;
  description: string;
  tabs: EditorTab[];
  questionTypes: SurveyQuestionType[];
};

const QUESTION_TYPES: { type: SurveyQuestionType; icon: React.ReactNode; label: string; desc: string }[] = [
  // Hay dùng nhất
  { type: "text", icon: <Minus size={14} />, label: "Văn bản ngắn", desc: "1 dòng: tên, email..." },
  { type: "paragraph", icon: <AlignLeft size={14} />, label: "Đoạn văn", desc: "Nhiều dòng: góp ý..." },
  { type: "phone", icon: <Phone size={14} />, label: "Số điện thoại", desc: "10 số, validate" },
  { type: "province", icon: <MapPin size={14} />, label: "Tỉnh thành", desc: "63 tỉnh thành VN" },
  { type: "choice", icon: <BarChart3 size={14} />, label: "Lựa chọn", desc: "Chọn 1 hoặc nhiều" },
  { type: "file_upload", icon: <Upload size={14} />, label: "Tải tệp / ảnh", desc: "Chụp ảnh hoặc tải PDF giấy tờ" },
  { type: "signature", icon: <Pencil size={14} />, label: "Chữ ký", desc: "Ký tay xác nhận" },
  // eKYC
  { type: "face_checkin", icon: <ShieldCheck size={14} />, label: "Face Check-in VIP", desc: "Chụp ảnh khuôn mặt eKYC" },
  // Đánh giá
  { type: "nps", icon: <Hash size={14} />, label: "Thang điểm", desc: "0-N tuỳ chỉnh" },
  { type: "rating", icon: <Star size={14} />, label: "Đánh giá ⭐", desc: "1-5 sao" },
  { type: "date", icon: <Calendar size={14} />, label: "Ngày tháng", desc: "DD/MM/YYYY" },
  // Layout
  { type: "section", icon: <Type size={14} />, label: "Tiêu đề section", desc: "Heading chia nhóm" },
  { type: "image_banner", icon: <ImageIcon size={14} />, label: "Ảnh banner", desc: "Hình minh hoạ" },
];

const FORM_TYPE_META: Record<SurveyFormType, FormTypeMeta> = {
  registration: {
    label: "Đăng ký CME / Check-in",
    shortLabel: "Đăng ký",
    description: "Dùng cho đăng ký người tham dự, gửi email QR, check-in QR và face check-in.",
    tabs: ["questions", "payment", "email", "checkin", "appearance"],
    questionTypes: ["text", "phone", "province", "choice", "file_upload", "signature", "face_checkin", "paragraph", "date", "section", "image_banner"],
  },
  poster_scoring: {
    label: "Chấm điểm poster",
    shortLabel: "Chấm điểm",
    description: "Dùng cho giám khảo nhập điểm. Không gửi email QR và không hiện mã check-in sau khi gửi.",
    tabs: ["questions", "scoring", "appearance"],
    questionTypes: ["choice", "text", "paragraph", "nps", "rating", "section", "image_banner"],
  },
  feedback: {
    label: "Khảo sát / Feedback",
    shortLabel: "Khảo sát",
    description: "Dùng để thu phản hồi sau chương trình. Không tạo QR check-in.",
    tabs: ["questions", "appearance"],
    questionTypes: ["rating", "nps", "choice", "text", "paragraph", "date", "province", "file_upload", "signature", "section", "image_banner"],
  },
};

const newKey = () => `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

function toLocalDateTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Generate a client-side UUID for new questions so they can be referenced by
// `show_if` conditions immediately, even before save. The same UUID is sent to
// DB on insert (Postgres accepts our UUID for the `id` column).
const newId = (): string => {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
};

function normalizeFormType(value: unknown): SurveyFormType {
  return value === "poster_scoring" || value === "feedback" ? value : "registration";
}

function inferFormType(initial?: Survey & { questions?: SurveyQuestion[] }): SurveyFormType {
  const stored = normalizeFormType((initial as { form_type?: unknown } | undefined)?.form_type);
  if (stored !== "registration") return stored;
  return initial?.scoring_config?.enabled ? "poster_scoring" : "registration";
}

function isCheckinForm(formType: SurveyFormType) {
  return formType === "registration";
}

function isScoringForm(formType: SurveyFormType) {
  return formType === "poster_scoring";
}

const DEFAULT_QUESTIONS: DraftQuestion[] = [
  { _key: newKey(), id: newId(), position: 0, type: "rating", text: "Bạn đánh giá buổi học/sự kiện hôm nay như thế nào?", options: null, required: true, allow_multiple: false, show_if: null },
  { _key: newKey(), id: newId(), position: 1, type: "text", text: "Bạn có góp ý gì không?", options: null, required: false, allow_multiple: false, show_if: null },
];

function normalizeScoringConfig(config?: ScoringConfig | null): ScoringConfig {
  return {
    enabled: !!config?.enabled,
    judgeQuestionId: config?.judgeQuestionId ?? null,
    posterQuestionId: config?.posterQuestionId ?? null,
    criteria: Array.isArray(config?.criteria)
      ? config.criteria
          .filter((criterion) => !!criterion.questionId)
          .map((criterion) => ({
            questionId: criterion.questionId,
            label: criterion.label?.trim() || undefined,
            weight: Number.isFinite(Number(criterion.weight)) ? Math.max(0, Number(criterion.weight)) : 1,
          }))
      : [],
    duplicateMode: config?.duplicateMode === "all" ? "all" : "latest",
  };
}

function cleanScoringConfig(config: ScoringConfig, questions: DraftQuestion[]): ScoringConfig | null {
  const questionIds = new Set(questions.map((question) => question.id).filter(Boolean) as string[]);
  const scoreQuestions = new Set(
    questions
      .filter((question) => question.id && (question.type === "rating" || question.type === "nps"))
      .map((question) => question.id as string),
  );

  const criteria = (config.criteria ?? [])
    .filter((criterion) => criterion.questionId && scoreQuestions.has(criterion.questionId))
    .map((criterion) => {
      const question = questions.find((item) => item.id === criterion.questionId);
      return {
        questionId: criterion.questionId,
        label: criterion.label?.trim() || question?.text || undefined,
        weight: Number.isFinite(Number(criterion.weight)) ? Math.max(0, Number(criterion.weight)) : 1,
      };
    });

  const cleaned: ScoringConfig = {
    enabled: !!config.enabled,
    judgeQuestionId: config.judgeQuestionId && questionIds.has(config.judgeQuestionId) ? config.judgeQuestionId : null,
    posterQuestionId: config.posterQuestionId && questionIds.has(config.posterQuestionId) ? config.posterQuestionId : null,
    criteria,
    duplicateMode: config.duplicateMode === "all" ? "all" : "latest",
  };

  const hasConfig = cleaned.enabled || !!cleaned.judgeQuestionId || !!cleaned.posterQuestionId || criteria.length > 0;
  return hasConfig ? cleaned : null;
}

interface PaymentDraftState {
  enabled: boolean;
  paymentMethod: PaymentMethod;
  pricingMode: "fixed" | "by_choice";
  tierDisplayStyle: TierDisplayStyle;
  amount: string;
  afterDeadlineAmount: string;
  itemName: string;
  description: string;
  expiresInMinutes: string;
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
}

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

function formatVndCompact(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "Miễn phí";
  return `${Math.round(amount).toLocaleString("vi-VN")}đ`;
}

function initPaymentDraft(
  initialPayment: PaymentConfig | null | undefined,
  questions: DraftQuestion[],
): PaymentDraftState {
  const singleChoiceQuestions = questions.filter(
    (q) => q.id && q.type === "choice" && !q.allow_multiple && (q.options?.length ?? 0) > 0,
  );
  const tierAmounts: Record<string, string> = {};
  if (initialPayment?.tierAmounts && typeof initialPayment.tierAmounts === "object") {
    for (const [k, v] of Object.entries(initialPayment.tierAmounts)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) tierAmounts[String(k)] = String(Math.round(n));
    }
  }
  const tierAfterDeadlineAmounts: Record<string, string> = {};
  if (initialPayment?.tierAfterDeadlineAmounts && typeof initialPayment.tierAfterDeadlineAmounts === "object") {
    for (const [k, v] of Object.entries(initialPayment.tierAfterDeadlineAmounts)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) tierAfterDeadlineAmounts[String(k)] = String(Math.round(n));
    }
  }
  const tierNames: Record<string, string> = {};
  if (initialPayment?.tierNames && typeof initialPayment.tierNames === "object") {
    for (const [k, v] of Object.entries(initialPayment.tierNames)) {
      if (typeof v === "string") tierNames[String(k)] = v;
    }
  }
  const tierDescriptions: Record<string, string> = {};
  if (initialPayment?.tierDescriptions && typeof initialPayment.tierDescriptions === "object") {
    for (const [k, v] of Object.entries(initialPayment.tierDescriptions)) {
      if (Array.isArray(v)) {
        tierDescriptions[String(k)] = v.filter((item): item is string => typeof item === "string").join("\n");
      }
    }
  }
  const tierBadges: Record<string, string> = {};
  if (initialPayment?.tierBadges && typeof initialPayment.tierBadges === "object") {
    for (const [k, v] of Object.entries(initialPayment.tierBadges)) {
      if (typeof v === "string") tierBadges[String(k)] = v;
    }
  }

  const savedTierQId =
    typeof initialPayment?.tierQuestionId === "string" && initialPayment.tierQuestionId.trim()
      ? initialPayment.tierQuestionId.trim()
      : "";
  const resolvedTierQId =
    savedTierQId && singleChoiceQuestions.some((q) => q.id === savedTierQId)
      ? savedTierQId
      : singleChoiceQuestions[0]?.id ?? "";

  const bankInfo = initialPayment?.bankInfo ?? null;
  const matchedBank = bankInfo?.bankBin ? findBankByBin(bankInfo.bankBin) : null;

  return {
    enabled: !!initialPayment?.enabled,
    paymentMethod:
      initialPayment?.paymentMethod === "bank_transfer"
        ? "bank_transfer"
        : initialPayment?.paymentMethod === "vnpay"
          ? "vnpay"
          : "payos",
    pricingMode: initialPayment?.pricingMode === "by_choice" ? "by_choice" : "fixed",
    tierDisplayStyle: initialPayment?.tierDisplayStyle === "dropdown" ? "dropdown" : "cards",
    amount:
      initialPayment?.amount !== undefined && initialPayment.amount !== null && Number(initialPayment.amount) > 0
        ? String(Math.round(Number(initialPayment.amount)))
        : "",
    afterDeadlineAmount:
      initialPayment?.afterDeadlineAmount !== undefined && initialPayment.afterDeadlineAmount !== null
        ? String(Math.round(Number(initialPayment.afterDeadlineAmount)))
        : "",
    itemName: initialPayment?.itemName ?? "Vé tham dự",
    description: initialPayment?.description ?? "Phí đăng ký",
    expiresInMinutes: initialPayment?.expiresInMinutes ? String(initialPayment.expiresInMinutes) : "60",
    tierQuestionId: resolvedTierQId,
    tierAmounts,
    tierAfterDeadlineAmounts,
    tierNames,
    tierDescriptions,
    tierBadges,
    earlyBirdDeadline: toVietnamDateTimeInput(initialPayment?.earlyBirdDeadline),
    earlyBirdLabel: initialPayment?.earlyBirdLabel ?? "",
    bankBin: bankInfo?.bankBin ?? "",
    bankCode: bankInfo?.bankCode ?? matchedBank?.code ?? "",
    bankName: bankInfo?.bankName ?? matchedBank?.shortName ?? "",
    accountName: bankInfo?.accountName ?? "",
    accountNumber: bankInfo?.accountNumber ?? "",
    transferTemplate: bankInfo?.transferTemplate ?? "",
    bankNote: bankInfo?.note ?? "",
  };
}

function validatePaymentDraft(draft: PaymentDraftState, questions: DraftQuestion[]): string | null {
  if (!draft.enabled) return null;

  if (draft.paymentMethod === "bank_transfer") {
    const cleanBin = draft.bankBin.replace(/\D/g, "");
    if (!/^\d{6}$/.test(cleanBin) || !draft.bankName.trim()) {
      return "Chọn ngân hàng thụ hưởng cho chuyển khoản VietQR.";
    }
    if (!draft.accountNumber.replace(/\s+/g, "")) {
      return "Nhập số tài khoản ngân hàng thụ hưởng.";
    }
    if (!draft.accountName.trim()) {
      return "Nhập tên chủ tài khoản ngân hàng thụ hưởng.";
    }
  }

  const hasDeadlineText = draft.earlyBirdDeadline.trim().length > 0;
  if (hasDeadlineText && !fromVietnamDateTimeInput(draft.earlyBirdDeadline)) {
    return "Mốc thời gian ưu đãi Early Bird không hợp lệ.";
  }

  if (draft.pricingMode === "by_choice") {
    const tierQ = questions.find(
      (q) => q.id && q.id === draft.tierQuestionId && q.type === "choice" && !q.allow_multiple && (q.options?.length ?? 0) > 0,
    );
    if (!tierQ || !tierQ.options || tierQ.options.length === 0) {
      return "Chọn một câu hỏi lựa chọn đơn để cấu hình nhiều mốc phí (hoặc tạo mẫu 3 mức phí).";
    }
    let hasPositive = false;
    for (let idx = 0; idx < tierQ.options.length; idx++) {
      const key = String(idx);
      const rawBase = (draft.tierAmounts[key] ?? "").trim();
      const baseVal = rawBase === "" ? 0 : Math.round(Number(rawBase));
      if (!Number.isFinite(baseVal) || baseVal < 0) {
        return `Mức phí của lựa chọn "${tierQ.options[idx] || `#${idx + 1}`}" không hợp lệ.`;
      }
      if (draft.paymentMethod === "payos" && baseVal > 0 && baseVal < 2000) {
        return `Mức phí PayOS của "${tierQ.options[idx] || `#${idx + 1}`}" phải bằng 0đ (miễn phí) hoặc tối thiểu 2.000đ.`;
      }
      if (draft.paymentMethod === "vnpay" && baseVal > 0 && baseVal < 5000) {
        return `Mức phí VNPAY-QR của "${tierQ.options[idx] || `#${idx + 1}`}" phải bằng 0đ (miễn phí) hoặc tối thiểu 5.000đ.`;
      }
      if (baseVal > 0) hasPositive = true;

      const rawAfter = (draft.tierAfterDeadlineAmounts[key] ?? "").trim();
      if (hasDeadlineText && rawAfter !== "") {
        const afterVal = Math.round(Number(rawAfter));
        if (!Number.isFinite(afterVal) || afterVal < 0) {
          return `Mức phí sau mốc của "${tierQ.options[idx] || `#${idx + 1}`}" không hợp lệ.`;
        }
        if (draft.paymentMethod === "payos" && afterVal > 0 && afterVal < 2000) {
          return `Mức phí sau mốc PayOS của "${tierQ.options[idx] || `#${idx + 1}`}" phải bằng 0đ hoặc tối thiểu 2.000đ.`;
        }
        if (draft.paymentMethod === "vnpay" && afterVal > 0 && afterVal < 5000) {
          return `Mức phí sau mốc VNPAY-QR của "${tierQ.options[idx] || `#${idx + 1}`}" phải bằng 0đ hoặc tối thiểu 5.000đ.`;
        }
        if (afterVal > 0) hasPositive = true;
      }
    }
    if (!hasPositive) {
      return "Cần ít nhất một lựa chọn có mức phí lớn hơn 0đ khi bật thanh toán.";
    }
    return null;
  }

  const amount = Math.round(Number(draft.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    return "Nhập phí đăng ký hợp lệ trước khi bật thanh toán.";
  }
  if (draft.paymentMethod === "payos" && amount < 2000) {
    return "Phí đăng ký PayOS tối thiểu là 2.000đ.";
  }
  if (draft.paymentMethod === "vnpay" && amount < 5000) {
    return "Phí đăng ký VNPAY-QR tối thiểu là 5.000đ.";
  }
  const rawAfterFixed = draft.afterDeadlineAmount.trim();
  if (hasDeadlineText && rawAfterFixed !== "") {
    const afterFixed = Math.round(Number(rawAfterFixed));
    if (!Number.isFinite(afterFixed) || afterFixed < 0) {
      return "Phí sau mốc ưu đãi không hợp lệ.";
    }
    if (draft.paymentMethod === "payos" && afterFixed > 0 && afterFixed < 2000) {
      return "Phí sau mốc ưu đãi PayOS phải bằng 0đ hoặc tối thiểu 2.000đ.";
    }
    if (draft.paymentMethod === "vnpay" && afterFixed > 0 && afterFixed < 5000) {
      return "Phí sau mốc ưu đãi VNPAY-QR phải bằng 0đ hoặc tối thiểu 5.000đ.";
    }
  }
  return null;
}

function buildPaymentConfigFromDraft(
  draft: PaymentDraftState,
  questions: DraftQuestion[],
): PaymentConfig | null {
  if (!draft.enabled) return null;

  const earlyBirdDeadline = fromVietnamDateTimeInput(draft.earlyBirdDeadline);
  const earlyBirdLabel = draft.earlyBirdLabel.trim() || null;

  const cleanBin = draft.bankBin.replace(/\D/g, "").slice(0, 6);
  const cleanAccount = draft.accountNumber.replace(/\s+/g, "").slice(0, 34);
  const cleanAccountName = draft.accountName.trim().slice(0, 120);
  const cleanBankName = draft.bankName.trim().slice(0, 160);
  const cleanBankCode = draft.bankCode.trim().toUpperCase().slice(0, 16);
  const cleanTemplate = draft.transferTemplate.trim().slice(0, 140);
  const cleanNote = draft.bankNote.trim().slice(0, 400);

  const bankInfo: BankTransferInfo | null =
    /^\d{6}$/.test(cleanBin) && cleanAccount && cleanAccountName && cleanBankName
      ? {
          bankBin: cleanBin,
          ...(cleanBankCode ? { bankCode: cleanBankCode } : {}),
          bankName: cleanBankName,
          accountName: cleanAccountName,
          accountNumber: cleanAccount,
          ...(cleanTemplate ? { transferTemplate: cleanTemplate } : {}),
          ...(cleanNote ? { note: cleanNote } : {}),
        }
      : null;

  const common: PaymentConfig = {
    enabled: true,
    paymentMethod: draft.paymentMethod,
    itemName: draft.itemName.trim() || "Vé tham dự",
    description: draft.description.trim() || "Phí đăng ký",
    expiresInMinutes: Math.max(5, Math.min(7 * 24 * 60, Number(draft.expiresInMinutes) || 60)),
    earlyBirdDeadline,
    earlyBirdLabel,
    ...(bankInfo ? { bankInfo } : { bankInfo: null }),
  };

  if (draft.pricingMode === "by_choice") {
    const tierQ = questions.find(
      (q) => q.id && q.id === draft.tierQuestionId && q.type === "choice" && !q.allow_multiple && (q.options?.length ?? 0) > 0,
    );
    if (tierQ && tierQ.id && tierQ.options && tierQ.options.length > 0) {
      const tierAmounts: Record<string, number> = {};
      const tierAfterDeadlineAmounts: Record<string, number> = {};
      const tierNames: Record<string, string> = {};
      const tierDescriptions: Record<string, string[]> = {};
      const tierBadges: Record<string, string> = {};

      for (let idx = 0; idx < tierQ.options.length; idx++) {
        const key = String(idx);
        const rawBase = (draft.tierAmounts[key] ?? "").trim();
        const baseVal = Math.max(0, Math.round(Number(rawBase) || 0));
        tierAmounts[key] = baseVal;

        const rawAfter = (draft.tierAfterDeadlineAmounts[key] ?? "").trim();
        if (rawAfter !== "") {
          const afterVal = Math.round(Number(rawAfter));
          if (Number.isFinite(afterVal) && afterVal >= 0) {
            tierAfterDeadlineAmounts[key] = afterVal;
          }
        }

        const customName = (draft.tierNames[key] ?? "").trim();
        const fallbackLabel = (tierQ.options[idx] ?? "").trim();
        if (customName || fallbackLabel) {
          tierNames[key] = (customName || fallbackLabel).slice(0, 100);
        }

        const rawDesc = draft.tierDescriptions[key] ?? "";
        const lines = rawDesc
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 12);
        if (lines.length > 0) {
          tierDescriptions[key] = lines;
        }

        const badge = (draft.tierBadges[key] ?? "").trim();
        if (badge) {
          tierBadges[key] = badge.slice(0, 40);
        }
      }

      const firstPositive =
        Object.values(tierAmounts).find((v) => v > 0) ??
        Object.values(tierAfterDeadlineAmounts).find((v) => v > 0) ??
        Math.max(0, Math.round(Number(draft.amount) || 0));

      return {
        ...common,
        pricingMode: "by_choice",
        tierDisplayStyle: draft.tierDisplayStyle,
        amount: firstPositive,
        afterDeadlineAmount: null,
        tierQuestionId: tierQ.id,
        tierAmounts,
        ...(Object.keys(tierAfterDeadlineAmounts).length > 0
          ? { tierAfterDeadlineAmounts }
          : {}),
        ...(Object.keys(tierNames).length > 0 ? { tierNames } : {}),
        ...(Object.keys(tierDescriptions).length > 0 ? { tierDescriptions } : {}),
        ...(Object.keys(tierBadges).length > 0 ? { tierBadges } : {}),
      };
    }
  }

  const amount = Math.round(Number(draft.amount ?? 0));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const rawAfterFixed = draft.afterDeadlineAmount.trim();
  const parsedAfterFixed = rawAfterFixed !== "" ? Math.round(Number(rawAfterFixed)) : NaN;
  const afterDeadlineAmount =
    Number.isFinite(parsedAfterFixed) && parsedAfterFixed >= 0
      ? parsedAfterFixed
      : null;

  return {
    ...common,
    pricingMode: "fixed",
    amount,
    afterDeadlineAmount,
  };
}

export function SurveyEditor({ initial, onSave, onCancel, saving = false }: Props) {
  const [activeTab, setActiveTab] = useState<EditorTab>("questions");
  const [formType, setFormType] = useState<SurveyFormType>(() => inferFormType(initial));
  const [title, setTitle] = useState(initial?.title ?? "Khảo sát sau sự kiện");
  const [isAnonymous, setIsAnonymous] = useState(true); // always anonymous for public surveys
  const [thankYou, setThankYou] = useState(initial?.thank_you_message ?? "Cảm ơn bạn đã phản hồi!");
  const [bannerUrl, setBannerUrl] = useState(initial?.banner_url ?? "");
  const [redirectUrl, setRedirectUrl] = useState(initial?.redirect_url ?? "");
  const [redirectDelay, setRedirectDelay] = useState(initial?.redirect_delay ?? 5);
  const emailSubject = initial?.email_subject ?? "";
  const emailBody = initial?.email_body ?? "";
  const [checkinPin, setCheckinPin] = useState((initial as { checkin_pin?: string } | undefined)?.checkin_pin ?? "");
  const [isClosed, setIsClosed] = useState<boolean>(!!(initial as { is_closed?: boolean } | undefined)?.is_closed);
  const initialCloseAt = (initial as { close_at?: string | null } | undefined)?.close_at ?? null;
  const [closeAt, setCloseAt] = useState<string>(initialCloseAt ? toLocalDateTime(initialCloseAt) : "");
  const [theme, setTheme] = useState<CheckinTheme>((initial as { checkin_theme?: CheckinTheme } | undefined)?.checkin_theme ?? {});
  const patchTheme = (p: Partial<CheckinTheme>) => setTheme((t) => ({ ...t, ...p }));
  const patchQr = (p: NonNullable<CheckinTheme["qr"]>) => setTheme((t) => ({ ...t, qr: { ...(t.qr ?? {}), ...p } }));
  const qrBranding = normalizeQrBranding(theme.qr);
  const [questions, setQuestions] = useState<DraftQuestion[]>(() =>
    initial?.questions
      ? initial.questions.map((q) => ({
          _key: newKey(),
          id: q.id,
          position: q.position,
          type: q.type,
          text: q.text,
          options: q.options,
          required: q.required,
          allow_multiple: q.allow_multiple ?? false,
          show_if: q.show_if ?? null,
          is_hall_selector: q.is_hall_selector ?? false,
        }))
      : DEFAULT_QUESTIONS
  );
  const initialPayment = (initial as { payment_config?: PaymentConfig | null } | undefined)?.payment_config ?? null;
  const [paymentDraft, setPaymentDraft] = useState<PaymentDraftState>(() =>
    initPaymentDraft(initialPayment, questions),
  );
  const patchPayment = (patch: Partial<PaymentDraftState>) =>
    setPaymentDraft((prev) => ({ ...prev, ...patch }));
  const [scoring, setScoring] = useState<ScoringConfig>(
    normalizeScoringConfig((initial as { scoring_config?: ScoringConfig | null } | undefined)?.scoring_config),
  );
  const [expandedKey, setExpandedKey] = useState<string | null>(questions[0]?._key ?? null);
  const questionToFocusRef = useRef<string | null>(null);
  const cmeQuestion = questions.find((q) => q.type === "choice" && !q.is_hall_selector && q.id !== theme.sessionConfig?.questionId && /\bcme\b/i.test(q.text));
  const singleChoiceQuestions = useMemo(
    () => questions.filter((q) => q.id && q.type === "choice" && !q.allow_multiple && (q.options?.length ?? 0) > 0),
    [questions],
  );
  const selectedTierQuestion = useMemo(
    () => singleChoiceQuestions.find((q) => q.id === paymentDraft.tierQuestionId) ?? null,
    [singleChoiceQuestions, paymentDraft.tierQuestionId],
  );
  const normalizedDupCheck = useMemo(
    () => normalizeDuplicateCheckConfig(theme.duplicateCheck),
    [theme.duplicateCheck],
  );
  const candidateDupQuestions = useMemo(
    () => questions.filter((q) => Boolean(q.id) && isCandidateForDuplicateCheck(q)),
    [questions],
  );
  const patchDuplicateCheck = (patch: Partial<DuplicateCheckConfig>) => {
    setTheme((prev) => {
      const current = normalizeDuplicateCheckConfig(prev.duplicateCheck);
      return {
        ...prev,
        duplicateCheck: {
          ...current,
          ...patch,
        },
      };
    });
  };
  const handleToggleQuestionDuplicate = (q: DraftQuestion) => {
    if (!q.id || !isCandidateForDuplicateCheck(q)) return;
    setTheme((prev) => {
      const currentlyChecked = isQuestionDuplicateChecked(
        { form_type: formType, checkin_theme: prev },
        { id: q.id!, type: q.type, text: q.text },
      );
      return {
        ...prev,
        duplicateCheck: toggleQuestionDuplicateCheck(
          prev.duplicateCheck,
          { id: q.id!, type: q.type, text: q.text },
          !currentlyChecked,
        ),
      };
    });
  };
  const formMeta = FORM_TYPE_META[formType];
  const tabs = formMeta.tabs;
  const visibleActiveTab = tabs.includes(activeTab) ? activeTab : tabs[0];
  const availableQuestionTypes = useMemo(
    () => QUESTION_TYPES.filter((item) => formMeta.questionTypes.includes(item.type)),
    [formMeta.questionTypes],
  );
  const isCheckinEnabled = isCheckinForm(formType);
  const isScoringEnabled = isScoringForm(formType);

  const DEFAULT_TEXT: Record<string, string> = {
    text: "Họ và tên",
    paragraph: "Ý kiến / góp ý của bạn",
    phone: "Số điện thoại",
    province: "Tỉnh thành",
    choice: "Câu hỏi lựa chọn",
    file_upload: "Tải ảnh hoặc file PDF giấy tờ",
    signature: "Chữ ký xác nhận",
    face_checkin: "Xác thực khuôn mặt VIP",
    nps: "Mức độ hài lòng",
    rating: "Đánh giá",
    date: "Ngày tháng năm sinh",
    section: "Tiêu đề",
  };

  const addQuestion = (type: SurveyQuestionType) => {
    if (!formMeta.questionTypes.includes(type)) return;
    const _key = newKey();
    const newQ: DraftQuestion = {
      _key,
      id: newId(),
      position: questions.length,
      type,
      text: DEFAULT_TEXT[type] ?? "",
      options: type === "choice" ? ["", ""] : null,
      required: false,
      allow_multiple: false,
      show_if: null,
      is_hall_selector: false,
    };
    setQuestions([...questions, newQ]);
    setExpandedKey(_key);
  };

  const duplicateQuestion = (key: string) => {
    const idx = questions.findIndex((q) => q._key === key);
    if (idx === -1) return;
    const src = questions[idx];
    const _key = newKey();
    const copy: DraftQuestion = {
      ...src,
      _key,
      id: newId(), // new id so it's treated as a new question
      options: src.options ? [...src.options] : null,
      show_if: src.show_if ? { ...src.show_if } : null,
    };
    const next = [...questions];
    next.splice(idx + 1, 0, copy);
    setQuestions(next);
    setExpandedKey(_key);
  };

  const updateQuestion = (key: string, patch: Partial<DraftQuestion>) => {
    setQuestions((prev) => prev.map((q) => (q._key === key ? { ...q, ...patch } : q)));
  };

  const removeQuestion = (key: string) => {
    setQuestions((prev) => prev.filter((q) => q._key !== key));
    if (expandedKey === key) setExpandedKey(null);
  };

  const openCmeQuestion = () => {
    const question: DraftQuestion = cmeQuestion ?? {
      _key: newKey(), id: newId(), position: questions.length, type: "choice",
      text: "Đăng ký cấp CME", options: ["Có", "Không"], required: false,
      allow_multiple: false, show_if: null, is_hall_selector: false,
    };
    if (!cmeQuestion) setQuestions((previous) => [...previous, question]);
    questionToFocusRef.current = question._key;
    setExpandedKey(question._key);
    setActiveTab("questions");
  };

  const createConferenceGala = () => {
    const id = newId();
    const question: DraftQuestion = {
      _key: newKey(), id, position: questions.length, type: "choice",
      text: "Bạn tham dự chương trình nào?", options: ["Chỉ hội thảo", "Chỉ Gala dinner", "Cả hội thảo và Gala dinner"],
      required: true, allow_multiple: false, show_if: null, is_hall_selector: false,
    };
    setQuestions((previous) => [...previous, question]);
    patchTheme({ sessionsEnabled: true, sessionConfig: {
      questionId: id,
      sessions: [
        { id: newId(), name: "Hội thảo", hall: "", checkHall: questions.some((q) => q.is_hall_selector), opensAt: null, closesAt: null, optionIndexes: [0, 2] },
        { id: newId(), name: "Gala dinner", hall: "", opensAt: null, closesAt: null, optionIndexes: [1, 2] },
      ],
    } });
  };

  const createThreeTierPricingQuestion = () => {
    const id = newId();
    const _key = newKey();
    const defaultOptions = [
      "Hội viên",
      "Đại biểu ngoài Hội",
      "Bác sĩ nội trú / Học viên / Điều dưỡng",
    ];
    const question: DraftQuestion = {
      _key,
      id,
      position: questions.length,
      type: "choice",
      text: "Đối tượng / Gói tham dự",
      options: defaultOptions,
      required: true,
      allow_multiple: false,
      show_if: null,
      is_hall_selector: false,
    };
    setQuestions((previous) => [...previous, question]);
    setPaymentDraft((prev) => ({
      ...prev,
      enabled: true,
      pricingMode: "by_choice",
      tierQuestionId: id,
      tierAmounts: { "0": "1200000", "1": "1500000", "2": "500000" },
      tierAfterDeadlineAmounts: { "0": "1500000", "1": "1800000" },
      tierNames: {
        "0": "Hội viên",
        "1": "Đại biểu ngoài Hội",
        "2": "Bác sĩ nội trú / Học viên",
      },
      tierDescriptions: {
        "0": "Tham dự toàn bộ phiên khoa học\nTài liệu hội nghị & cấp chứng nhận CME",
        "1": "Tham dự toàn bộ phiên khoa học\nTài liệu hội nghị & cấp chứng nhận CME",
        "2": "Áp dụng cho BS nội trú, học viên sau ĐH, điều dưỡng (cần thẻ học viên)",
      },
    }));
  };

  const emptyQuestionNumbers = questions
    .map((q, index) => ({ q, index }))
    .filter(({ q }) => q.type !== "image_banner" && q.type !== "face_checkin" && q.text.trim().length === 0)
    .map(({ index }) => index + 1);

  const paymentValidationError = isCheckinEnabled ? validatePaymentDraft(paymentDraft, questions) : null;

  const validationMessage =
    title.trim().length === 0
      ? "Nhập tiêu đề form trước khi lưu."
      : paymentValidationError
        ? paymentValidationError
      : questions.length === 0
        ? "Cần ít nhất một câu hỏi."
        : emptyQuestionNumbers.length > 0
          ? `Câu ${emptyQuestionNumbers.join(", ")} đang trống.`
          : isCheckinEnabled ? validateSessionConfig(theme.sessionConfig, questions) : null;

  const isValid = !validationMessage;

  const handleSave = () => {
    if (!isValid || saving) return;
    const final: SurveyQuestionUpsert[] = questions.map((q, i) => ({
      ...(q.id ? { id: q.id } : {}),
      position: i,
      type: q.type,
      text: q.text,
      options: q.options,
      required: q.required,
      allow_multiple: q.allow_multiple,
      show_if: q.show_if ?? null,
      is_hall_selector: isCheckinEnabled ? q.is_hall_selector ?? false : false,
    }));
    const validQuestionIds = new Set(questions.map((q) => q.id).filter(Boolean) as string[]);
    const choiceIds = new Set(
      questions
        .filter((q) => q.id && q.type === "choice")
        .map((q) => q.id as string),
    );
    const singleChoiceIds = new Set(
      questions
        .filter((q) => q.id && q.type === "choice" && !q.allow_multiple)
        .map((q) => q.id as string),
    );
    const cleanedChoiceStyles: Record<string, ChoiceDisplayStyle> = {};
    for (const [qId, styleVal] of Object.entries(theme.choiceDisplayStyles ?? {})) {
      if (styleVal === "dropdown" && singleChoiceIds.has(qId)) {
        cleanedChoiceStyles[qId] = "dropdown";
      }
    }
    const addressCapableIds = new Set(
      questions
        .filter((q) => q.id && (q.type === "text" || q.type === "province"))
        .map((q) => q.id as string),
    );
    const cleanedChoiceOther: Record<string, boolean> = {};
    for (const [qId, enabled] of Object.entries(theme.choiceOtherEnabled ?? {})) {
      if (enabled && choiceIds.has(qId)) {
        cleanedChoiceOther[qId] = true;
      }
    }
    const cleanedAddressFields: Record<string, boolean> = {};
    for (const [qId, enabled] of Object.entries(theme.addressFieldEnabled ?? {})) {
      if (enabled && addressCapableIds.has(qId)) {
        cleanedAddressFields[qId] = true;
      }
    }
    const hasChoiceStyles = Object.keys(cleanedChoiceStyles).length > 0;
    const hasChoiceOther = Object.keys(cleanedChoiceOther).length > 0;
    const hasAddressFields = Object.keys(cleanedAddressFields).length > 0;
    const {
      choiceDisplayStyles: _ignoredChoiceStyles,
      choiceOtherEnabled: _ignoredChoiceOther,
      addressFieldEnabled: _ignoredAddressFields,
      ...themeWithoutChoiceMeta
    } = theme;
    void _ignoredChoiceStyles;
    void _ignoredChoiceOther;
    void _ignoredAddressFields;
    const cleanedTheme: CheckinTheme = {
      ...themeWithoutChoiceMeta,
      ...(hasChoiceStyles ? { choiceDisplayStyles: cleanedChoiceStyles } : {}),
      ...(hasChoiceOther ? { choiceOtherEnabled: cleanedChoiceOther } : {}),
      ...(hasAddressFields ? { addressFieldEnabled: cleanedAddressFields } : {}),
      ...(theme.duplicateCheck
        ? {
            duplicateCheck: {
              enabled: theme.duplicateCheck.enabled !== false,
              autoDetectEmailPhone: theme.duplicateCheck.autoDetectEmailPhone !== false,
              questionIds: (theme.duplicateCheck.questionIds ?? []).filter((id) => validQuestionIds.has(id)),
              excludedQuestionIds: (theme.duplicateCheck.excludedQuestionIds ?? []).filter((id) => validQuestionIds.has(id)),
            },
          }
        : {}),
    };
    const nextCheckinTheme = isCheckinEnabled
      ? Object.values(cleanedTheme).some((v) => v !== undefined && v !== null && v !== "")
        ? cleanedTheme
        : null
      : hasChoiceStyles || hasChoiceOther || hasAddressFields
        ? {
            ...(hasChoiceStyles ? { choiceDisplayStyles: cleanedChoiceStyles } : {}),
            ...(hasChoiceOther ? { choiceOtherEnabled: cleanedChoiceOther } : {}),
            ...(hasAddressFields ? { addressFieldEnabled: cleanedAddressFields } : {}),
          }
        : null;
    onSave({
      title: title.trim(),
      form_type: formType,
      is_anonymous: true,
      thank_you_message: thankYou.trim() || "Cảm ơn bạn đã phản hồi!",
      banner_url: bannerUrl.trim() || null,
      redirect_url: isCheckinEnabled ? redirectUrl.trim() || null : null,
      redirect_delay: Math.max(1, Math.min(30, redirectDelay)),
      checkin_pin: isCheckinEnabled ? checkinPin.trim() || null : null,
      checkin_theme: nextCheckinTheme,
      scoring_config: isScoringEnabled ? cleanScoringConfig(scoring, questions) : null,
      payment_config: isCheckinEnabled ? buildPaymentConfigFromDraft(paymentDraft, questions) : null,
      vip_checkin_enabled: isCheckinEnabled && questions.some((q) => q.type === "face_checkin"),
      is_closed: isClosed,
      close_at: closeAt ? new Date(closeAt).toISOString() : null,
      questions: final,
    });
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = questions.findIndex((q) => q._key === active.id);
    const newIndex = questions.findIndex((q) => q._key === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = [...questions];
    const [moved] = next.splice(oldIndex, 1);
    next.splice(newIndex, 0, moved);
    setQuestions(next);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-strong min-w-0 max-w-full rounded-2xl p-4 sm:p-6"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <h3 className="text-lg font-semibold text-white flex items-center gap-2">
          <span className="text-xl">📋</span>
          {initial ? "Sửa khảo sát" : "Khảo sát mới"}
        </h3>
        <button onClick={onCancel} className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/5 transition-colors">
          <X size={16} />
        </button>
      </div>

      <div className="mb-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
        <label className="min-w-0">
          <span className="mb-2 block text-xs uppercase tracking-widest text-slate-500">Tiêu đề form</span>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Nhập tiêu đề form..."
            className="admin-field w-full min-w-0 rounded-xl px-4 py-3 admin-placeholder focus:outline-none transition-colors"
          />
        </label>
        <label className="min-w-0">
          <span className="mb-2 block text-xs uppercase tracking-widest text-slate-500">Loại form</span>
          <select
            value={formType}
            onChange={(event) => setFormType(event.target.value as SurveyFormType)}
            className="admin-field admin-dark-select w-full min-w-0 max-w-full rounded-xl px-4 py-3 text-sm font-semibold focus:outline-none"
            style={{ colorScheme: "light" }}
          >
            {Object.entries(FORM_TYPE_META).map(([value, meta]) => (
              <option key={value} value={value}>{meta.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="mb-4 rounded-xl border border-sky-100 bg-sky-50 px-4 py-3">
        <div className="text-sm font-semibold text-white">{formMeta.shortLabel}</div>
        <p className="mt-1 text-xs leading-5 text-slate-500">{formMeta.description}</p>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-sky-100 bg-white p-1 sm:grid-cols-4">
        {tabs.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
              visibleActiveTab === tab
                ? "bg-sky-500 text-on-brand"
                : "text-slate-600 hover:bg-sky-50 hover:text-slate-900"
            }`}
          >
            {tab === "questions" ? `Câu hỏi (${questions.length})` : getTabLabel(tab)}
          </button>
        ))}
      </div>

      {/* Optional settings — collapsible */}
      {visibleActiveTab === "email" && isCheckinEnabled && (
      <div className="mb-5 flex flex-col gap-1.5">
        <CollapsibleSetting label="Ảnh banner" hint={bannerUrl ? "Đã đặt" : ""} icon="🖼️">
          <input
            value={bannerUrl}
            onChange={(e) => setBannerUrl(e.target.value)}
            placeholder="Dán URL ảnh banner..."
            className="admin-field w-full rounded-xl px-4 py-3 text-sm admin-placeholder focus:outline-none transition-colors"
          />
          {bannerUrl && (
            <img src={bannerUrl} alt="Preview" loading="lazy" className="mt-2 rounded-xl max-h-32 w-full object-cover border border-white/10" />
          )}
          <p className="text-[10px] admin-subtle mt-1">Khuyến nghị: 1200×400px (tỷ lệ 3:1). JPG, PNG, WebP.</p>
        </CollapsibleSetting>

        <CollapsibleSetting label="Lời cảm ơn sau khi gửi" hint={thankYou !== "Cảm ơn bạn đã phản hồi!" ? "Tuỳ chỉnh" : ""} icon="💬">
          <input
            value={thankYou}
            onChange={(e) => setThankYou(e.target.value)}
            placeholder="Cảm ơn bạn đã phản hồi!"
            className="admin-field w-full rounded-xl px-4 py-3 text-sm admin-placeholder focus:outline-none transition-colors"
          />
        </CollapsibleSetting>

        <CollapsibleSetting label="Chuyển hướng sau khi gửi" hint={redirectUrl ? `→ ${redirectDelay}s` : ""} icon="🔗">
          <div className="flex gap-2">
            <input
              value={redirectUrl}
              onChange={(e) => setRedirectUrl(e.target.value)}
              placeholder="https://example.com/cam-on"
              className="admin-field flex-1 rounded-xl px-4 py-3 text-sm admin-placeholder focus:outline-none transition-colors"
            />
            <input
              type="number"
              min={1}
              max={30}
              value={redirectDelay}
              onChange={(e) => setRedirectDelay(parseInt(e.target.value, 10) || 5)}
              disabled={!redirectUrl.trim()}
              className="admin-field w-20 rounded-xl px-3 py-3 text-sm focus:outline-none transition-colors disabled:opacity-40 text-center"
              title="Số giây đếm ngược"
            />
          </div>
          <p className="text-[10px] admin-subtle mt-1">Số giây đếm ngược trước khi tự chuyển trang (1-30s). Để trống URL = không chuyển.</p>
        </CollapsibleSetting>

        {initial?.id && (
          <Link
            href={`/admin/forms/${initial.id}/email`}
            className="flex items-center gap-3 rounded-2xl border border-sky-100 bg-white p-4 hover:border-sky-300"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Mail size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-800">Soạn thư mời</div>
              <p className="mt-0.5 text-xs text-slate-500">
                {emailSubject || emailBody ? "Đã có mẫu thư. Mở trang riêng để chỉnh khối, ảnh, QR và preview." : "Mở trang riêng để soạn tiêu đề, ảnh, QR và nội dung gửi attendee."}
              </p>
            </div>
            <ArrowRight size={16} className="text-slate-400" />
          </Link>
        )}

      </div>
      )}

      {visibleActiveTab === "payment" && isCheckinEnabled && (() => {
        const parsedDeadlineIso = fromVietnamDateTimeInput(paymentDraft.earlyBirdDeadline);
        const formattedDeadline = formatEarlyBirdDeadlineDate(parsedDeadlineIso);
        const hasDeadline = Boolean(parsedDeadlineIso);
        const transferPreview = sanitizeVietQRPurpose(
          formatBankTransferContent(
            paymentDraft.transferTemplate || "{{name}} - Tham gia HNKH Hoi TMH Tp.HCM 2027",
            "Nguyen Van A",
            null,
            { tierName: "Hoi vien", phone: "0912345678" },
          ),
        );
        const hasCustomBin =
          Boolean(paymentDraft.bankBin) &&
          !VIETNAM_BANKS.some((b) => b.bin === paymentDraft.bankBin);

        return (
          <div className="mb-5 min-w-0 max-w-full rounded-2xl border border-sky-100 bg-sky-50 p-3 sm:p-4 space-y-4">
            {/* Master toggle */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-white text-sky-700">
                  <CreditCard size={18} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white">Thu phí & Thanh toán đăng ký</div>
                  <p className="mt-1 max-w-xl text-xs leading-5 text-slate-500">
                    Hỗ trợ cổng <strong>PayOS tự động</strong>, <strong>VNPAY-QR</strong> hoặc <strong>Chuyển khoản ngân hàng (VietQR)</strong> với bảng giá nhiều mức phí & mốc ưu đãi Early Bird.
                  </p>
                </div>
              </div>
              <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={paymentDraft.enabled}
                  onChange={(event) => patchPayment({ enabled: event.target.checked })}
                  className="accent-sky-600"
                />
                Bật thanh toán
              </label>
            </div>

            <div className={`min-w-0 space-y-4 ${paymentDraft.enabled ? "" : "pointer-events-none opacity-45"}`}>
              {/* 1. Payment Method Switch */}
              <div className="min-w-0">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Phương thức thu phí
                </span>
                <div className="grid min-w-0 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    disabled={!paymentDraft.enabled}
                    onClick={() => patchPayment({ paymentMethod: "payos" })}
                    className={`min-w-0 rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                      paymentDraft.paymentMethod === "payos"
                        ? "border-sky-500 bg-white ring-2 ring-sky-500/20"
                        : "border-sky-100 bg-white/70 hover:bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <CreditCard size={14} className="shrink-0 text-sky-600" />
                        PayOS tự động
                      </span>
                      {paymentDraft.paymentMethod === "payos" && (
                        <span className="whitespace-nowrap rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-on-brand">
                          Đang chọn
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-4 text-slate-500">
                      Tạo link & QR PayOS, webhook đối soát tự động và gửi ngay mã QR check-in.
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={!paymentDraft.enabled}
                    onClick={() => patchPayment({ paymentMethod: "vnpay" })}
                    className={`min-w-0 rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                      paymentDraft.paymentMethod === "vnpay"
                        ? "border-blue-600 bg-white ring-2 ring-blue-600/20"
                        : "border-sky-100 bg-white/70 hover:bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <CreditCard size={14} className="shrink-0 text-blue-600" />
                        VNPAY-QR
                      </span>
                      {paymentDraft.paymentMethod === "vnpay" && (
                        <span className="whitespace-nowrap rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-on-brand">
                          Đang chọn
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-4 text-slate-500">
                      Cổng VNPAY-QR (QR Ngân hàng, thẻ nội địa ATM, quốc tế), đối soát IPN tự động.
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={!paymentDraft.enabled}
                    onClick={() => patchPayment({ paymentMethod: "bank_transfer" })}
                    className={`min-w-0 rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                      paymentDraft.paymentMethod === "bank_transfer"
                        ? "border-teal-600 bg-white ring-2 ring-teal-600/20"
                        : "border-sky-100 bg-white/70 hover:bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <Landmark size={14} className="shrink-0 text-teal-600" />
                        Chuyển khoản ngân hàng (VietQR)
                      </span>
                      {paymentDraft.paymentMethod === "bank_transfer" && (
                        <span className="whitespace-nowrap rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-semibold text-on-brand">
                          Đang chọn
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-4 text-slate-500">
                      Hiển thị mã VietQR chuẩn Napas247 trực tiếp trên form; BTC xác nhận thủ công.
                    </p>
                  </button>
                </div>
              </div>

              {/* 2. Bank Transfer VietQR Settings */}
              {paymentDraft.paymentMethod === "bank_transfer" && (
                <div className="min-w-0 space-y-3 rounded-xl border border-teal-200 bg-white p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-teal-800">
                    <Landmark size={14} className="shrink-0" />
                    Tài khoản nhận chuyển khoản (VietQR Napas247)
                  </div>

                  <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    <label className="min-w-0 sm:col-span-2">
                      <span className="mb-1 block text-xs font-medium text-slate-700">
                        Ngân hàng thụ hưởng
                      </span>
                      <select
                        disabled={!paymentDraft.enabled}
                        value={paymentDraft.bankBin}
                        onChange={(event) => {
                          const bin = event.target.value;
                          const bank = findBankByBin(bin);
                          patchPayment({
                            bankBin: bin,
                            bankCode: bank?.code ?? "",
                            bankName: bank?.shortName ?? "",
                          });
                        }}
                        className="admin-field admin-dark-select w-full min-w-0 max-w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none"
                        style={{ colorScheme: "light" }}
                      >
                        <option value="">— Chọn ngân hàng —</option>
                        {hasCustomBin && (
                          <option value={paymentDraft.bankBin}>
                            {paymentDraft.bankName || paymentDraft.bankCode || "Ngân hàng"} (BIN {paymentDraft.bankBin})
                          </option>
                        )}
                        {VIETNAM_BANKS.map((bank) => (
                          <option key={bank.bin} value={bank.bin}>
                            {bank.shortName} ({bank.code} · {bank.bin}) — {bank.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="min-w-0">
                      <span className="mb-1 block text-xs font-medium text-slate-700">
                        Số tài khoản
                      </span>
                      <input
                        value={paymentDraft.accountNumber}
                        onChange={(event) => patchPayment({ accountNumber: event.target.value })}
                        disabled={!paymentDraft.enabled}
                        placeholder="VD: 129000141011"
                        className="admin-field w-full min-w-0 rounded-xl px-3 py-2.5 font-mono text-sm admin-placeholder focus:outline-none"
                      />
                    </label>

                    <label className="min-w-0">
                      <span className="mb-1 block text-xs font-medium text-slate-700">
                        Tên chủ tài khoản
                      </span>
                      <input
                        value={paymentDraft.accountName}
                        onChange={(event) => patchPayment({ accountName: event.target.value })}
                        disabled={!paymentDraft.enabled}
                        placeholder="VD: HOI TAI MUI HONG TP. HO CHI MINH"
                        className="admin-field w-full min-w-0 rounded-xl px-3 py-2.5 text-sm admin-placeholder focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700">
                        Mẫu nội dung chuyển khoản
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {[
                          { token: "{{name}}", label: "+ {{name}}" },
                          { token: "{{phone}}", label: "+ {{phone}}" },
                          { token: "{{tier}}", label: "+ {{tier}}" },
                        ].map((chip) => (
                          <button
                            key={chip.token}
                            type="button"
                            disabled={!paymentDraft.enabled}
                            onClick={() => {
                              const current = paymentDraft.transferTemplate.trim();
                              const next = current
                                ? current.includes(chip.token)
                                  ? current
                                  : `${current} ${chip.token}`
                                : `${chip.token} - Tham gia HNKH`;
                              patchPayment({ transferTemplate: next });
                            }}
                            className="whitespace-nowrap rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-teal-800 hover:bg-teal-100"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      value={paymentDraft.transferTemplate}
                      onChange={(event) => patchPayment({ transferTemplate: event.target.value })}
                      disabled={!paymentDraft.enabled}
                      placeholder="{{name}} - Tham gia HNKH Hoi TMH Tp.HCM 2027"
                      className="admin-field w-full min-w-0 rounded-xl px-3 py-2.5 text-sm admin-placeholder focus:outline-none"
                    />
                    <p className="mt-1 break-words text-[11px] text-slate-500">
                      Xem trước trên app ngân hàng (không dấu):{" "}
                      <span className="break-words font-mono font-semibold text-teal-800">{transferPreview}</span>
                    </p>
                  </div>

                  <label className="block min-w-0">
                    <span className="mb-1 block text-xs font-medium text-slate-700">
                      Ghi chú chuyển khoản (tuỳ chọn)
                    </span>
                    <textarea
                      rows={2}
                      value={paymentDraft.bankNote}
                      onChange={(event) => patchPayment({ bankNote: event.target.value })}
                      disabled={!paymentDraft.enabled}
                      placeholder="VD: Công ty tài trợ vui lòng gửi danh sách đại biểu & ủy nhiệm chi về email btc@..."
                      className="admin-field w-full min-w-0 rounded-xl px-3 py-2 text-xs admin-placeholder focus:outline-none"
                    />
                  </label>
                </div>
              )}

              {/* 3. Pricing Mode Switch */}
              <div className="min-w-0">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Chế độ mức phí
                </span>
                <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={!paymentDraft.enabled}
                    onClick={() => patchPayment({ pricingMode: "fixed" })}
                    className={`min-w-0 rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                      paymentDraft.pricingMode === "fixed"
                        ? "border-sky-500 bg-white ring-2 ring-sky-500/20"
                        : "border-sky-100 bg-white/70 hover:bg-white"
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900">Một mức phí cố định</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Áp dụng chung cho tất cả đại biểu đăng ký
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={!paymentDraft.enabled}
                    onClick={() =>
                      patchPayment({
                        pricingMode: "by_choice",
                        tierQuestionId: paymentDraft.tierQuestionId || singleChoiceQuestions[0]?.id || "",
                      })
                    }
                    className={`min-w-0 rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                      paymentDraft.pricingMode === "by_choice"
                        ? "border-sky-500 bg-white ring-2 ring-sky-500/20"
                        : "border-sky-100 bg-white/70 hover:bg-white"
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900">Nhiều mốc phí theo lựa chọn</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Mỗi đối tượng / gói vé một mức phí & quyền lợi riêng
                    </div>
                  </button>
                </div>
              </div>

              {/* 4. Early Bird Deadline Section */}
              <div className="min-w-0 space-y-2.5 rounded-xl border border-amber-200 bg-white p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                    <Clock size={14} className="shrink-0" />
                    Mốc ưu đãi đăng ký sớm (Early Bird — tuỳ chọn)
                  </div>
                  {paymentDraft.earlyBirdDeadline && (
                    <button
                      type="button"
                      disabled={!paymentDraft.enabled}
                      onClick={() => patchPayment({ earlyBirdDeadline: "", earlyBirdLabel: "" })}
                      className="whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Bỏ mốc ưu đãi
                    </button>
                  )}
                </div>
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <label className="min-w-0">
                    <span className="mb-1 block text-xs font-medium text-slate-700">
                      Thời điểm tăng giá (giờ VN GMT+7)
                    </span>
                    <input
                      type="datetime-local"
                      disabled={!paymentDraft.enabled}
                      value={paymentDraft.earlyBirdDeadline}
                      onChange={(event) => patchPayment({ earlyBirdDeadline: event.target.value })}
                      className="admin-field w-full min-w-0 max-w-full rounded-xl px-3 py-2 text-xs focus:outline-none"
                    />
                  </label>
                  <label className="min-w-0">
                    <span className="mb-1 block text-xs font-medium text-slate-700">
                      Nhãn hiển thị mốc ưu đãi (tuỳ chọn)
                    </span>
                    <input
                      value={paymentDraft.earlyBirdLabel}
                      onChange={(event) => patchPayment({ earlyBirdLabel: event.target.value })}
                      disabled={!paymentDraft.enabled}
                      placeholder="VD: Đăng ký sớm trước 01/02/2027"
                      className="admin-field w-full min-w-0 rounded-xl px-3 py-2 text-xs admin-placeholder focus:outline-none"
                    />
                  </label>
                </div>
                {formattedDeadline && (
                  <p className="text-[11px] text-amber-700">
                    Mức phí ưu đãi áp dụng trước ngày <strong>{formattedDeadline}</strong> (GMT+7). Từ mốc này trở đi hệ thống tự động tính theo mức phí sau mốc.
                  </p>
                )}
              </div>

              {/* 5. Fixed vs By-Choice Pricing Details */}
              {paymentDraft.pricingMode === "fixed" ? (
                <div className={`grid min-w-0 gap-3 ${hasDeadline ? "sm:grid-cols-2" : ""}`}>
                  <label className="min-w-0">
                    <span className="mb-1.5 block text-xs font-medium text-slate-700">
                      {hasDeadline ? "Phí trước mốc ưu đãi (VND)" : "Phí đăng ký (VND)"}
                    </span>
                    <input
                      type="number"
                      min={
                        paymentDraft.paymentMethod === "vnpay"
                          ? 5000
                          : paymentDraft.paymentMethod === "payos"
                            ? 2000
                            : 1000
                      }
                      step={50000}
                      value={paymentDraft.amount}
                      onChange={(event) => patchPayment({ amount: event.target.value })}
                      disabled={!paymentDraft.enabled}
                      placeholder="500000"
                      className="admin-field w-full min-w-0 rounded-xl px-4 py-2.5 text-sm font-semibold admin-placeholder focus:outline-none disabled:cursor-not-allowed"
                    />
                  </label>
                  {hasDeadline && (
                    <label className="min-w-0">
                      <span className="mb-1.5 block text-xs font-medium text-slate-700">
                        Phí sau mốc ưu đãi (VND)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={50000}
                        value={paymentDraft.afterDeadlineAmount}
                        onChange={(event) => patchPayment({ afterDeadlineAmount: event.target.value })}
                        disabled={!paymentDraft.enabled}
                        placeholder="Để trống = giữ nguyên"
                        className="admin-field w-full min-w-0 rounded-xl px-4 py-2.5 text-sm font-semibold admin-placeholder focus:outline-none disabled:cursor-not-allowed"
                      />
                    </label>
                  )}
                </div>
              ) : (
                <div className="min-w-0 space-y-3 rounded-xl border border-sky-200 bg-white p-3.5">
                  <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
                    <label className="min-w-0 flex-1">
                      <span className="mb-1 block text-xs font-semibold text-slate-700">
                        Câu hỏi chọn gói phí / đối tượng
                      </span>
                      <select
                        disabled={!paymentDraft.enabled || singleChoiceQuestions.length === 0}
                        value={paymentDraft.tierQuestionId}
                        onChange={(event) => patchPayment({ tierQuestionId: event.target.value })}
                        className="admin-field admin-dark-select w-full min-w-0 max-w-full rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none"
                        style={{ colorScheme: "light" }}
                      >
                        {singleChoiceQuestions.length === 0 ? (
                          <option value="">Chưa có câu hỏi chọn 1 đáp án</option>
                        ) : (
                          singleChoiceQuestions.map((q) => (
                            <option key={q.id} value={q.id}>
                              {q.text} ({q.options?.length ?? 0} lựa chọn)
                            </option>
                          ))
                        )}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={!paymentDraft.enabled}
                      onClick={createThreeTierPricingQuestion}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-on-brand transition-colors hover:bg-sky-700 disabled:opacity-50"
                    >
                      <Sparkles size={13} />
                      Tạo câu hỏi 3 mức phí
                    </button>
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <span className="block text-xs font-semibold text-slate-700">
                      Kiểu hiển thị chọn gói trên form
                    </span>
                    <div className="grid min-w-0 gap-2 sm:grid-cols-2">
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
                            desc: "Chọn gói trong danh sách thả xuống, tự hiện giá & quyền lợi bên dưới",
                          },
                        ] as const
                      ).map((opt) => {
                        const active = paymentDraft.tierDisplayStyle === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={!paymentDraft.enabled}
                            onClick={() => patchPayment({ tierDisplayStyle: opt.value })}
                            className={`min-w-0 rounded-xl border px-3 py-2 text-left transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                              active
                                ? "border-sky-500 bg-sky-50/80 ring-1 ring-sky-200"
                                : "border-slate-200 bg-slate-50/70 hover:border-slate-300"
                            }`}
                          >
                            <div className="text-xs font-semibold text-slate-900">{opt.title}</div>
                            <div className="mt-0.5 text-[11px] leading-4 text-slate-500">{opt.desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {selectedTierQuestion?.options && selectedTierQuestion.options.length > 0 ? (
                    <div className="min-w-0 space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Cấu hình mức phí & quyền lợi theo từng lựa chọn (nhập 0 nếu miễn phí)
                      </div>
                      {selectedTierQuestion.options.map((opt, idx) => {
                        const key = String(idx);
                        const baseRaw = paymentDraft.tierAmounts[key] ?? "";
                        const afterRaw = paymentDraft.tierAfterDeadlineAmounts[key] ?? "";
                        const baseNum = Number(baseRaw) || 0;
                        const afterNum = afterRaw.trim() !== "" ? Number(afterRaw) || 0 : null;
                        return (
                          <div
                            key={`${selectedTierQuestion.id}-tier-${idx}`}
                            className="min-w-0 space-y-2.5 rounded-xl border border-sky-100 bg-sky-50/50 p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="min-w-0 break-words text-xs font-semibold text-slate-900">
                                {String.fromCharCode(65 + idx)}. {opt || `Lựa chọn ${idx + 1}`}
                              </span>
                              <span className="whitespace-nowrap rounded-full border border-sky-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-sky-800">
                                {formatVndCompact(baseNum)}
                                {hasDeadline && afterNum !== null && afterNum !== baseNum
                                  ? ` → ${formatVndCompact(afterNum)}`
                                  : ""}
                              </span>
                            </div>

                            <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                              <label className="min-w-0">
                                <span className="mb-1 block text-[11px] font-medium text-slate-600">
                                  {hasDeadline ? "Phí trước mốc (VND)" : "Mức phí cơ bản (VND)"}
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  step={50000}
                                  disabled={!paymentDraft.enabled}
                                  value={baseRaw}
                                  onChange={(event) =>
                                    patchPayment({
                                      tierAmounts: {
                                        ...paymentDraft.tierAmounts,
                                        [key]: event.target.value,
                                      },
                                    })
                                  }
                                  placeholder="0"
                                  aria-label={`Mức phí cơ bản cho ${opt || `lựa chọn ${idx + 1}`}`}
                                  className="admin-field w-full min-w-0 rounded-lg px-2.5 py-2 text-xs font-semibold tabular-nums focus:outline-none"
                                />
                              </label>

                              {hasDeadline ? (
                                <label className="min-w-0">
                                  <span className="mb-1 block text-[11px] font-medium text-slate-600">
                                    Phí sau mốc (để trống = không đổi)
                                  </span>
                                  <input
                                    type="number"
                                    min={0}
                                    step={50000}
                                    disabled={!paymentDraft.enabled}
                                    value={afterRaw}
                                    onChange={(event) =>
                                      patchPayment({
                                        tierAfterDeadlineAmounts: {
                                          ...paymentDraft.tierAfterDeadlineAmounts,
                                          [key]: event.target.value,
                                        },
                                      })
                                    }
                                    placeholder="Giữ nguyên mức cơ bản"
                                    aria-label={`Mức phí sau mốc cho ${opt || `lựa chọn ${idx + 1}`}`}
                                    className="admin-field w-full min-w-0 rounded-lg px-2.5 py-2 text-xs font-semibold tabular-nums focus:outline-none"
                                  />
                                </label>
                              ) : (
                                <label className="min-w-0">
                                  <span className="mb-1 block text-[11px] font-medium text-slate-600">
                                    Nhãn gói hiển thị
                                  </span>
                                  <input
                                    disabled={!paymentDraft.enabled}
                                    value={paymentDraft.tierNames[key] ?? ""}
                                    onChange={(event) =>
                                      patchPayment({
                                        tierNames: {
                                          ...paymentDraft.tierNames,
                                          [key]: event.target.value,
                                        },
                                      })
                                    }
                                    placeholder={opt || `Gói ${idx + 1}`}
                                    className="admin-field w-full min-w-0 rounded-lg px-2.5 py-2 text-xs admin-placeholder focus:outline-none"
                                  />
                                </label>
                              )}
                            </div>

                            <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                              {hasDeadline && (
                                <label className="min-w-0">
                                  <span className="mb-1 block text-[11px] font-medium text-slate-600">
                                    Nhãn gói hiển thị
                                  </span>
                                  <input
                                    disabled={!paymentDraft.enabled}
                                    value={paymentDraft.tierNames[key] ?? ""}
                                    onChange={(event) =>
                                      patchPayment({
                                        tierNames: {
                                          ...paymentDraft.tierNames,
                                          [key]: event.target.value,
                                        },
                                      })
                                    }
                                    placeholder={opt || `Gói ${idx + 1}`}
                                    className="admin-field w-full min-w-0 rounded-lg px-2.5 py-2 text-xs admin-placeholder focus:outline-none"
                                  />
                                </label>
                              )}
                              <label className={`min-w-0 ${hasDeadline ? "" : "sm:col-span-2"}`}>
                                <span className="mb-1 block text-[11px] font-medium text-slate-600">
                                  Nhãn nổi bật / Badge (tuỳ chọn)
                                </span>
                                <input
                                  disabled={!paymentDraft.enabled}
                                  value={paymentDraft.tierBadges[key] ?? ""}
                                  onChange={(event) =>
                                    patchPayment({
                                      tierBadges: {
                                        ...paymentDraft.tierBadges,
                                        [key]: event.target.value,
                                      },
                                    })
                                  }
                                  placeholder="VD: Phổ biến / Ưu đãi hội viên"
                                  className="admin-field w-full min-w-0 rounded-lg px-2.5 py-2 text-xs admin-placeholder focus:outline-none"
                                />
                              </label>
                            </div>

                            <label className="block min-w-0">
                              <span className="mb-1 block text-[11px] font-medium text-slate-600">
                                Quyền lợi gói (mỗi dòng 1 ý, tuỳ chọn)
                              </span>
                              <textarea
                                rows={2}
                                disabled={!paymentDraft.enabled}
                                value={paymentDraft.tierDescriptions[key] ?? ""}
                                onChange={(event) =>
                                  patchPayment({
                                    tierDescriptions: {
                                      ...paymentDraft.tierDescriptions,
                                      [key]: event.target.value,
                                    },
                                  })
                                }
                                placeholder={"Tham dự tất cả phiên báo cáo\nCấp chứng nhận CME"}
                                className="admin-field w-full min-w-0 rounded-lg px-2.5 py-1.5 text-xs admin-placeholder focus:outline-none"
                              />
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-amber-700">
                      Chưa có câu hỏi chọn 1 đáp án. Bấm <strong>Tạo câu hỏi 3 mức phí</strong> hoặc thêm câu hỏi Lựa chọn (chọn 1) ở tab Câu hỏi.
                    </p>
                  )}
                </div>
              )}

              {/* 6. Common Payment Metadata */}
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <label className="min-w-0">
                  <span className="mb-1.5 block text-xs font-medium text-slate-700">Tên vé / gói mặc định</span>
                  <input
                    value={paymentDraft.itemName}
                    onChange={(event) => patchPayment({ itemName: event.target.value })}
                    disabled={!paymentDraft.enabled}
                    placeholder="Vé tham dự HUNA 2026"
                    className="admin-field w-full min-w-0 rounded-xl px-4 py-2.5 text-sm admin-placeholder focus:outline-none disabled:cursor-not-allowed"
                  />
                </label>
                <label className="min-w-0">
                  <span className="mb-1.5 block text-xs font-medium text-slate-700">Mô tả / tiền tố thanh toán</span>
                  <input
                    value={paymentDraft.description}
                    onChange={(event) => patchPayment({ description: event.target.value })}
                    disabled={!paymentDraft.enabled}
                    placeholder="Phí đăng ký hội thảo"
                    className="admin-field w-full min-w-0 rounded-xl px-4 py-2.5 text-sm admin-placeholder focus:outline-none disabled:cursor-not-allowed"
                  />
                </label>
              </div>

              {paymentDraft.paymentMethod === "payos" ? (
                <>
                  <label className="block sm:max-w-[220px]">
                    <span className="mb-1.5 block text-xs font-medium text-slate-700">Hết hạn đơn PayOS sau (phút)</span>
                    <input
                      type="number"
                      min={5}
                      max={10080}
                      value={paymentDraft.expiresInMinutes}
                      onChange={(event) => patchPayment({ expiresInMinutes: event.target.value })}
                      disabled={!paymentDraft.enabled}
                      className="admin-field w-full rounded-xl px-4 py-2.5 text-sm admin-placeholder focus:outline-none disabled:cursor-not-allowed"
                    />
                  </label>
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-800">
                    Webhook PayOS cần trỏ về <span className="font-mono font-semibold">/api/payos/webhook</span>. Nếu chưa chạy file SQL payment hoặc chưa thêm biến môi trường PayOS trên Vercel, form sẽ báo lỗi khi tạo link thanh toán.
                  </div>
                </>
              ) : paymentDraft.paymentMethod === "vnpay" ? (
                <>
                  <label className="block sm:max-w-[220px]">
                    <span className="mb-1.5 block text-xs font-medium text-slate-700">Hết hạn đơn VNPAY sau (phút)</span>
                    <input
                      type="number"
                      min={5}
                      max={1440}
                      value={paymentDraft.expiresInMinutes}
                      onChange={(event) => patchPayment({ expiresInMinutes: event.target.value })}
                      disabled={!paymentDraft.enabled}
                      className="admin-field w-full rounded-xl px-4 py-2.5 text-sm admin-placeholder focus:outline-none disabled:cursor-not-allowed"
                    />
                  </label>
                  <div className="space-y-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs leading-5 text-blue-900">
                    <div>
                      <strong>IPN URL (VNPAY / SIT):</strong>{" "}
                      <span className="font-mono font-semibold">/api/vnpay/ipn</span> ·{" "}
                      <strong>Return URL:</strong>{" "}
                      <span className="font-mono font-semibold">/payment/vnpay-return</span>
                    </div>
                    <div>
                      Biến môi trường server: <span className="font-mono">VNPAY_TMN_CODE</span>,{" "}
                      <span className="font-mono">VNPAY_HASH_SECRET</span>,{" "}
                      <span className="font-mono">VNPAY_PAYMENT_URL</span>,{" "}
                      <span className="font-mono">VNPAY_API_URL</span>. Thẻ test Sandbox NCB:{" "}
                      <span className="font-mono font-semibold">9704198526191432198</span> ·{" "}
                      <span className="font-mono">NGUYEN VAN A</span> · <span className="font-mono">07/15</span> · OTP{" "}
                      <span className="font-mono font-semibold">123456</span>.
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs leading-5 text-teal-800">
                  Mã VietQR sẽ hiển thị trực tiếp ngay khi đại biểu chọn gói và trên màn hình xác nhận. Sau khi kiểm tra sao kê ngân hàng, Ban tổ chức bấm <strong>Xác nhận CK</strong> trong danh sách đăng ký để tự động cấp và gửi email mã QR check-in.
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {visibleActiveTab === "checkin" && isCheckinEnabled && (
      <div className="mb-5 flex flex-col gap-1.5">
        <CollapsibleSetting label="Mã PIN bảo vệ check-in" hint={checkinPin ? "🔒" : ""} icon="🔒">
          <input
            value={checkinPin}
            onChange={(e) => setCheckinPin(e.target.value.replace(/\s/g, ""))}
            placeholder="Để trống = không khoá. VD: 1234"
            className="admin-field w-full rounded-xl px-4 py-3 text-sm admin-placeholder focus:outline-none transition-colors"
          />
          <p className="text-[10px] admin-subtle mt-1">Yêu cầu nhập PIN khi mở trang Danh sách (/attendees) và Quét (/scan). Chia PIN cho nhân viên canh quầy.</p>
        </CollapsibleSetting>
        <div className="rounded-xl border border-white/8 bg-white/[0.02] px-3 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <ShieldCheck size={14} className="text-emerald-600" />
            Kiểm tra trùng lặp theo thời gian thực
          </div>
          <label className="mt-2.5 flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={normalizedDupCheck.enabled}
              onChange={(e) => patchDuplicateCheck({ enabled: e.target.checked })}
              className="mt-0.5 h-4 w-4 accent-emerald-600"
            />
            <span>
              <span className="block text-xs font-medium text-slate-800">
                Kiểm tra trùng lặp ngay khi đại biểu nhập liệu
              </span>
              <span className="mt-0.5 block text-[11px] leading-5 text-slate-500">
                Cảnh báo ngay trên form nếu Email, SĐT hoặc số giấy tờ đã đăng ký trước đó (bảo mật, không lộ dữ liệu người khác).
              </span>
            </span>
          </label>
          <label className={`mt-2.5 flex items-start gap-2.5 pl-6 ${normalizedDupCheck.enabled ? "cursor-pointer" : "opacity-50"}`}>
            <input
              type="checkbox"
              disabled={!normalizedDupCheck.enabled}
              checked={normalizedDupCheck.autoDetectEmailPhone}
              onChange={(e) => patchDuplicateCheck({ autoDetectEmailPhone: e.target.checked })}
              className="mt-0.5 h-4 w-4 accent-emerald-600"
            />
            <span>
              <span className="block text-xs font-medium text-slate-700">
                Tự động kiểm tra Email & SĐT
              </span>
              <span className="mt-0.5 block text-[11px] text-slate-500">
                Tự động áp dụng cho câu hỏi loại Số điện thoại và câu hỏi có chữ Email (có thể tắt/bật riêng từng trường bên dưới hoặc trong tab Câu hỏi).
              </span>
            </span>
          </label>
          {candidateDupQuestions.length > 0 && (
            <div className={`mt-3 border-t border-sky-100 pt-2.5 ${normalizedDupCheck.enabled ? "" : "opacity-50"}`}>
              <span className="mb-1.5 block text-[11px] font-medium text-slate-600">
                Bật/tắt nhanh từng trường ({candidateDupQuestions.filter((q) => isQuestionDuplicateChecked({ form_type: formType, checkin_theme: theme }, { id: q.id!, type: q.type, text: q.text })).length}/{candidateDupQuestions.length} đang bật):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {candidateDupQuestions.map((q) => {
                  const checked = isQuestionDuplicateChecked(
                    { form_type: formType, checkin_theme: theme },
                    { id: q.id!, type: q.type, text: q.text },
                  );
                  return (
                    <button
                      key={`dup-chip-${q._key}`}
                      type="button"
                      disabled={!normalizedDupCheck.enabled}
                      aria-pressed={checked}
                      onClick={() => handleToggleQuestionDuplicate(q)}
                      className={`inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:cursor-not-allowed ${
                        checked
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:border-sky-300 hover:text-sky-800"
                      }`}
                    >
                      <ShieldCheck size={11} className="shrink-0" />
                      <span className="truncate">{q.text.trim() || getQuestionTypeName(q.type)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div className="rounded-xl border border-white/8 bg-white/[0.02] px-3 py-3">
          <div className="text-xs font-medium text-slate-300">Face check-in VIP</div>
          <p className="mt-1 text-[11px] leading-5 text-slate-500">
            Bật bằng cách thêm câu hỏi loại “Face Check-in VIP” trong tab Câu hỏi. Khi form có câu hỏi này, dashboard sẽ hiện nút VIP Face.
          </p>
        </div>
        <div className="rounded-xl border border-white/8 bg-white/[0.02] px-3 py-3">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={!!theme.sessionsEnabled}
              onChange={(e) => patchTheme({ sessionsEnabled: e.target.checked })}
              className="mt-0.5 h-4 w-4 accent-sky-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-300">Điểm danh theo buổi</span>
              <span className="mt-1 block text-[11px] leading-5 text-slate-500">
                Bật để hiện mục “Điểm danh nhiều buổi” ở trang Danh sách. Mỗi buổi có link quét riêng (dùng cho CME cấp giờ).
              </span>
            </span>
          </label>
          {theme.sessionsEnabled && <SessionSettings value={theme.sessionConfig} questions={questions} onChange={(sessionConfig) => patchTheme({ sessionConfig })} onPreset={createConferenceGala} />}
          <div className="mt-3 space-y-2">
            <button type="button" onClick={openCmeQuestion}
              className="inline-flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800 transition-colors hover:border-sky-400 hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600">
              {cmeQuestion ? <Pencil size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
              {cmeQuestion ? "Mở câu hỏi đăng ký CME" : "Thêm câu hỏi đăng ký cấp CME"}
            </button>
            <p className="text-xs text-slate-700">{cmeQuestion ? "Đã có câu hỏi CME trong form. Bấm để mở và chỉnh sửa trong tab Câu hỏi." : "Thêm câu hỏi Có/Không và mở ngay trong tab Câu hỏi. Nhấn Lưu thay đổi sau khi chỉnh sửa."}</p>
            <p className="text-[11px] text-slate-500">CME là thông tin đăng ký riêng, có thể import và xuất cùng danh sách. Không tự xác nhận đủ điều kiện cấp CME từ một lần quét.</p>
          </div>
        </div>
      </div>
      )}

      {visibleActiveTab === "scoring" && isScoringEnabled && (
        <ScoringSettings
          scoring={scoring}
          questions={questions}
          onChange={setScoring}
        />
      )}

      {visibleActiveTab === "appearance" && (
      <div className="mb-5 flex flex-col gap-1.5">
        <CollapsibleSetting label="Đóng form / hẹn giờ tắt" hint={isClosed ? "Đang đóng" : closeAt ? "Đã hẹn" : ""} icon="🛑">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={isClosed} onChange={(e) => setIsClosed(e.target.checked)} className="h-4 w-4 accent-sky-500" />
            Đóng form — không nhận phản hồi nữa
          </label>
          <div className="mt-3">
            <span className="mb-1.5 block text-xs font-medium text-slate-500">Tự đóng lúc (tuỳ chọn)</span>
            <input
              type="datetime-local"
              value={closeAt}
              onChange={(e) => setCloseAt(e.target.value)}
              className="admin-field w-full rounded-xl px-4 py-3 text-sm focus:outline-none"
            />
          </div>
          <p className="mt-2 text-[10px] admin-subtle">Bật “Đóng form” để tạm dừng nhận đăng ký ngay. Hẹn giờ sẽ tự đóng khi tới thời điểm.</p>
        </CollapsibleSetting>
        {!isCheckinEnabled && (
          <CollapsibleSetting label="Trang form public" hint={bannerUrl || thankYou ? "Tuỳ chỉnh" : ""} icon="🖼️">
            <input
              value={bannerUrl}
              onChange={(e) => setBannerUrl(e.target.value)}
              placeholder="Dán URL ảnh banner..."
              className="admin-field mb-2 w-full rounded-xl px-4 py-3 text-sm admin-placeholder focus:outline-none transition-colors"
            />
            <input
              value={thankYou}
              onChange={(e) => setThankYou(e.target.value)}
              placeholder="Lời cảm ơn sau khi gửi"
              className="admin-field w-full rounded-xl px-4 py-3 text-sm admin-placeholder focus:outline-none transition-colors"
            />
            <p className="mt-2 text-[10px] leading-5 admin-subtle">Form chấm điểm/feedback không tạo QR check-in, không gửi email check-in.</p>
          </CollapsibleSetting>
        )}

        {isCheckinEnabled && (
        <>
        <CollapsibleSetting label="Giao diện màn hình Check-in" hint={theme.backgroundImage ? "✓" : ""} icon="🎨">
          <p className="text-[10px] text-slate-500 mb-3">Tuỳ biến màn quét QR (/scan) theo branding sự kiện. Upload ảnh nền + logo, nhập thông tin hội nghị.</p>

          {/* Background */}
          <div className="mb-3">
            <ThemeImageUpload label="Ảnh nền (khuyến nghị 1920×1080)" value={theme.backgroundImage}
              onChange={(url) => patchTheme({ backgroundImage: url })} maxWidth={1920} aspect="wide" />
          </div>

          {/* Logos */}
          <div className="flex gap-4 mb-3">
            <ThemeImageUpload label="Logo trái" value={theme.leftLogo} onChange={(url) => patchTheme({ leftLogo: url })} maxWidth={600} aspect="square" />
            <ThemeImageUpload label="Logo phải" value={theme.rightLogo} onChange={(url) => patchTheme({ rightLogo: url })} maxWidth={600} aspect="square" />
          </div>

          {/* Text fields */}
          <div className="space-y-2">
            <input value={theme.conferenceName ?? ""} onChange={(e) => patchTheme({ conferenceName: e.target.value })}
              placeholder="Tên hội nghị (để trống = dùng tên khảo sát)"
className="admin-field w-full rounded-xl px-4 py-2.5 text-sm admin-placeholder focus:outline-none" />
            <div className="flex gap-2">
              <input value={theme.date ?? ""} onChange={(e) => patchTheme({ date: e.target.value })}
                placeholder="Ngày tổ chức" className="admin-field flex-1 rounded-xl px-4 py-2.5 text-sm admin-placeholder focus:outline-none" />
              <input value={theme.venue ?? ""} onChange={(e) => patchTheme({ venue: e.target.value })}
                placeholder="Địa điểm" className="admin-field flex-1 rounded-xl px-4 py-2.5 text-sm admin-placeholder focus:outline-none" />
            </div>
            <input value={theme.organizer ?? ""} onChange={(e) => patchTheme({ organizer: e.target.value })}
              placeholder="Đơn vị tổ chức" className="admin-field w-full rounded-xl px-4 py-2.5 text-sm admin-placeholder focus:outline-none" />
            <div className="flex items-center gap-3">
              <label className="text-[11px] text-slate-400 flex items-center gap-2">
                Màu nhấn
                <input type="color" value={theme.accentColor ?? "#6366f1"} onChange={(e) => patchTheme({ accentColor: e.target.value })}
                  className="w-8 h-8 rounded border border-white/10 bg-transparent cursor-pointer" />
              </label>
              <label className="text-[11px] text-slate-400 flex items-center gap-2 flex-1">
                Độ tối nền: {theme.overlayOpacity ?? 40}%
                <input type="range" min={0} max={80} value={theme.overlayOpacity ?? 40}
                  onChange={(e) => patchTheme({ overlayOpacity: parseInt(e.target.value, 10) })}
                  className="flex-1 accent-emerald-500" />
              </label>
            </div>
          </div>

          {/* Live preview */}
          <div className="mt-3">
            <p className="text-[10px] text-slate-500 mb-1">Xem trước</p>
            <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-white/10 bg-slate-900">
              {theme.backgroundImage
                ? <img src={theme.backgroundImage} alt="" className="absolute inset-0 w-full h-full object-cover" style={{ filter: "blur(2px)" }} />
                : <div className="absolute inset-0" style={{ background: "linear-gradient(135deg,#0369a1,#0ea5e9)" }} />}
              <div className="absolute inset-0" style={{ background: `rgba(7,18,45,${(theme.overlayOpacity ?? 40) / 100})` }} />
              <div className="absolute inset-0 flex flex-col">
                <div className="flex items-center justify-between px-3 py-2">
                  <div className="h-6 w-10 flex items-center">{theme.leftLogo && <img src={theme.leftLogo} className="max-h-6 max-w-full object-contain" alt="" />}</div>
                  <span className="text-on-brand text-[11px] font-bold truncate px-1">{theme.conferenceName || ""}</span>
                  <div className="h-6 w-10 flex items-center justify-end">{theme.rightLogo && <img src={theme.rightLogo} className="max-h-6 max-w-full object-contain" alt="" />}</div>
                </div>
                <div className="flex-1 flex items-center justify-center">
                  <div className="rounded-lg px-4 py-3 text-center" style={{ background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.25)" }}>
                    <span className="text-on-brand text-[10px]">Khung quét QR</span>
                  </div>
                </div>
                {(theme.date || theme.venue || theme.organizer) && (
                  <div className="flex items-center justify-center gap-3 px-3 py-1.5 text-white/80 text-[9px]">
                    {theme.date && <span>📅 {theme.date}</span>}
                    {theme.venue && <span>📍 {theme.venue}</span>}
                    {theme.organizer && <span>🏢 {theme.organizer}</span>}
                  </div>
                )}
              </div>
            </div>
          </div>
        </CollapsibleSetting>

        <CollapsibleSetting label="Branding mã QR" hint={theme.qr ? "✓" : ""} icon="▦">
          <p className="text-[10px] text-slate-500 mb-3">
            Tuỳ chỉnh màu, logo và độ bo của QR trong email, trang check-in và badge. QR luôn dùng mức sửa lỗi H để giữ khả năng quét.
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_190px] gap-4">
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <label className="text-[11px] text-slate-400">
                  Màu chính
                  <input type="color" value={qrBranding.darkColor} onChange={(e) => patchQr({ darkColor: e.target.value })}
                    className="mt-1 w-full h-10 rounded border border-white/10 bg-transparent cursor-pointer" />
                </label>
                <label className="text-[11px] text-slate-400">
                  Màu nhấn
                  <input type="color" value={qrBranding.accentColor} onChange={(e) => patchQr({ accentColor: e.target.value })}
                    className="mt-1 w-full h-10 rounded border border-white/10 bg-transparent cursor-pointer" />
                </label>
                <label className="text-[11px] text-slate-400">
                  Nền QR
                  <input type="color" value={qrBranding.lightColor} onChange={(e) => patchQr({ lightColor: e.target.value })}
                    className="mt-1 w-full h-10 rounded border border-white/10 bg-transparent cursor-pointer" />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-[11px] text-slate-400">
                  Độ bo ô QR: {qrBranding.moduleRadius}%
                  <input type="range" min={0} max={50} value={qrBranding.moduleRadius}
                    onChange={(e) => patchQr({ moduleRadius: parseInt(e.target.value, 10) })}
                    className="mt-2 w-full accent-cyan-500" />
                </label>
                <label className="text-[11px] text-slate-400">
                  Kích thước logo: {qrBranding.logoSize}%
                  <input type="range" min={12} max={28} value={qrBranding.logoSize}
                    onChange={(e) => patchQr({ logoSize: parseInt(e.target.value, 10) })}
                    className="mt-2 w-full accent-cyan-500" />
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={qrBranding.logoEnabled} onChange={(e) => patchQr({ logoEnabled: e.target.checked })}
                  className="accent-cyan-500" />
                Hiển thị logo ở giữa QR
              </label>

              <ThemeImageUpload
                label="Logo giữa QR"
                value={theme.qr?.logoUrl ?? null}
                onChange={(url) => patchQr({ logoUrl: url })}
                maxWidth={600}
                aspect="square"
              />

              <button type="button" onClick={() => patchTheme({ qr: { ...DEFAULT_QR_BRANDING } })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600">
                Khôi phục QR trắng đen
              </button>
              <p className="text-[11px] text-slate-600">Mặc định: mã đen, nền trắng, ô vuông và không có logo. Nhấn Lưu thay đổi để áp dụng cho form.</p>
            </div>

            <div className="rounded-2xl border border-sky-100 bg-white p-3 flex flex-col items-center justify-center">
              <QRCodeView value="https://dangky.hoithaotructuyen.net/checkin/demo" size={150} qrStyle={theme.qr ?? null} />
              <p className="mt-2 text-[10px] text-slate-500 text-center">Preview QR</p>
            </div>
          </div>
        </CollapsibleSetting>
        </>
        )}
      </div>
      )}

      {/* Questions */}
      {visibleActiveTab === "questions" && (
      <div className="mb-4">
        <label className="text-xs text-slate-500 uppercase tracking-widest mb-2 block">
          Câu hỏi ({questions.length})
        </label>

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        >
          <SortableContext items={questions.map((q) => q._key)} strategy={verticalListSortingStrategy}>
            <div className="flex flex-col gap-2">
              {questions.map((q) => (
                <DraftItem
                  key={q._key}
                  elementRef={(element) => {
                    if (element && questionToFocusRef.current === q._key) {
                      questionToFocusRef.current = null;
                      element.scrollIntoView({ block: "center", behavior: "smooth" });
                      element.querySelector<HTMLTextAreaElement>("textarea")?.focus({ preventScroll: true });
                    }
                  }}
                  question={q}
                  allQuestions={questions}
                  expanded={expandedKey === q._key}
                  onToggleExpand={() => setExpandedKey(expandedKey === q._key ? null : q._key)}
                  onUpdate={(patch) => updateQuestion(q._key, patch)}
                  onRemove={() => removeQuestion(q._key)}
                  onDuplicate={() => duplicateQuestion(q._key)}
                  availableQuestionTypes={availableQuestionTypes}
                  allowHallSelector={isCheckinEnabled}
                  showDuplicateCheck={isCheckinEnabled && Boolean(q.id) && isCandidateForDuplicateCheck(q)}
                  duplicateCheckMasterEnabled={normalizedDupCheck.enabled}
                  duplicateCheckActive={
                    isCheckinEnabled && Boolean(q.id)
                      ? isQuestionDuplicateChecked(
                          { form_type: formType, checkin_theme: theme },
                          { id: q.id!, type: q.type, text: q.text },
                        )
                      : false
                  }
                  duplicateCheckAuto={
                    normalizedDupCheck.autoDetectEmailPhone &&
                    isAutoDetectedDuplicateQuestion({ type: q.type, text: q.text })
                  }
                  onToggleDuplicateCheck={() => handleToggleQuestionDuplicate(q)}
                  isChoiceDropdown={Boolean(
                    q.id &&
                      q.type === "choice" &&
                      !q.allow_multiple &&
                      theme.choiceDisplayStyles?.[q.id] === "dropdown",
                  )}
                  onToggleChoiceDropdown={() => {
                    if (!q.id || q.type !== "choice" || q.allow_multiple) return;
                    const qId = q.id;
                    setTheme((prev) => {
                      const nextMap: Record<string, ChoiceDisplayStyle> = {
                        ...(prev.choiceDisplayStyles ?? {}),
                      };
                      if (nextMap[qId] === "dropdown") {
                        delete nextMap[qId];
                      } else {
                        nextMap[qId] = "dropdown";
                      }
                      return {
                        ...prev,
                        choiceDisplayStyles: Object.keys(nextMap).length > 0 ? nextMap : undefined,
                      };
                    });
                  }}
                  isChoiceOtherEnabled={Boolean(
                    q.id && q.type === "choice" && theme.choiceOtherEnabled?.[q.id],
                  )}
                  onToggleChoiceOther={() => {
                    if (!q.id || q.type !== "choice") return;
                    const qId = q.id;
                    const currentlyOn = Boolean(theme.choiceOtherEnabled?.[qId]);
                    if (!currentlyOn) {
                      const opts = q.options ?? [];
                      const lastOpt = opts[opts.length - 1];
                      if (opts.length === 0 || !isOtherLikeOptionLabel(lastOpt)) {
                        updateQuestion(q._key, { options: [...opts, "Khác"] });
                      }
                    }
                    setTheme((prev) => {
                      const nextMap: Record<string, boolean> = {
                        ...(prev.choiceOtherEnabled ?? {}),
                      };
                      if (currentlyOn) {
                        delete nextMap[qId];
                      } else {
                        nextMap[qId] = true;
                      }
                      return {
                        ...prev,
                        choiceOtherEnabled: Object.keys(nextMap).length > 0 ? nextMap : undefined,
                      };
                    });
                  }}
                  isAddressFieldEnabled={Boolean(
                    q.id &&
                      (q.type === "text" || q.type === "province") &&
                      theme.addressFieldEnabled?.[q.id],
                  )}
                  onToggleAddressField={() => {
                    if (!q.id || (q.type !== "text" && q.type !== "province")) return;
                    const qId = q.id;
                    setTheme((prev) => {
                      const nextMap: Record<string, boolean> = {
                        ...(prev.addressFieldEnabled ?? {}),
                      };
                      if (nextMap[qId]) {
                        delete nextMap[qId];
                      } else {
                        nextMap[qId] = true;
                      }
                      return {
                        ...prev,
                        addressFieldEnabled: Object.keys(nextMap).length > 0 ? nextMap : undefined,
                      };
                    });
                  }}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>

        {/* Add question buttons */}
        <div className="grid grid-cols-2 gap-1.5 mt-3">
          {availableQuestionTypes.map((t) => (
            <button
              key={t.type}
              onClick={() => addQuestion(t.type)}
              className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-sky-200 bg-white hover:border-sky-400 hover:bg-sky-50 text-slate-600 hover:text-sky-700 text-xs transition-all"
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>
      )}

      {/* Actions */}
      {validationMessage && (
        <div className="mb-3 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          {validationMessage}
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} disabled={saving} className="flex-1 py-3 rounded-xl font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors disabled:cursor-not-allowed disabled:opacity-50">
          Huỷ
        </button>
        <motion.button
          type="button"
          onClick={handleSave}
          disabled={!isValid || saving}
          title={saving ? "Đang lưu form..." : validationMessage ?? undefined}
          whileTap={{ scale: 0.98 }}
          className="admin-primary flex-1 py-3 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-70"
        >
          {saving ? "Đang lưu..." : initial ? "Lưu thay đổi" : "Tạo khảo sát"}
        </motion.button>
      </div>
    </motion.div>
  );
}

function ScoringSettings({
  scoring,
  questions,
  onChange,
}: {
  scoring: ScoringConfig;
  questions: DraftQuestion[];
  onChange: (next: ScoringConfig) => void;
}) {
  const answerableQuestions = questions.filter((question) => question.id && question.type !== "section" && question.type !== "image_banner" && question.type !== "face_checkin");
  const scoreQuestions = questions.filter((question) => question.id && (question.type === "rating" || question.type === "nps"));
  const criteria = scoring.criteria ?? [];
  const selectedCriterionIds = new Set(criteria.map((criterion) => criterion.questionId));

  const patchScoring = (patch: Partial<ScoringConfig>) => onChange({ ...scoring, ...patch });

  const setCriterionEnabled = (question: DraftQuestion, enabled: boolean) => {
    if (!question.id) return;
    if (enabled) {
      const exists = criteria.some((criterion) => criterion.questionId === question.id);
      if (!exists) {
        patchScoring({
          criteria: [
            ...criteria,
            { questionId: question.id, label: question.text, weight: 1 },
          ],
        });
      }
      return;
    }
    patchScoring({ criteria: criteria.filter((criterion) => criterion.questionId !== question.id) });
  };

  const updateCriterion = (questionId: string, patch: Partial<NonNullable<ScoringConfig["criteria"]>[number]>) => {
    patchScoring({
      criteria: criteria.map((criterion) => criterion.questionId === questionId ? { ...criterion, ...patch } : criterion),
    });
  };

  const autoConfigure = () => {
    const judge = answerableQuestions.find((question) => hasAny(question.text, ["giam khao", "giám khảo", "judge", "ban giam khao"]))
      ?? answerableQuestions.find((question) => question.type === "choice")
      ?? answerableQuestions[0];
    const poster = answerableQuestions.find((question) => hasAny(question.text, ["poster", "bao cao", "báo cáo", "ma poster", "mã poster", "de tai", "đề tài"]))
      ?? answerableQuestions.find((question) => question.id !== judge?.id && question.type === "choice")
      ?? answerableQuestions.find((question) => question.id !== judge?.id);

    onChange({
      enabled: true,
      judgeQuestionId: judge?.id ?? null,
      posterQuestionId: poster?.id ?? null,
      duplicateMode: "latest",
      criteria: scoreQuestions.map((question) => ({
        questionId: question.id!,
        label: question.text,
        weight: 1,
      })),
    });
  };

  const missing = [
    !scoring.judgeQuestionId ? "Chưa chọn câu Giám khảo" : "",
    !scoring.posterQuestionId ? "Chưa chọn câu Poster" : "",
    criteria.length === 0 ? "Chưa chọn tiêu chí điểm" : "",
  ].filter(Boolean);

  return (
    <div className="mb-5 space-y-3">
      <div className="rounded-xl border border-white/8 bg-white/[0.02] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Trophy size={16} className="text-amber-300" />
              Bảng điểm poster
            </div>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Dùng dữ liệu submit của form để tính điểm trung bình theo poster, từng tiêu chí và từng giám khảo.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-300">
            <input
              type="checkbox"
              checked={!!scoring.enabled}
              onChange={(event) => patchScoring({ enabled: event.target.checked })}
              className="accent-amber-400"
            />
            Bật scoring
          </label>
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <label className="text-[11px] text-slate-400">
            Câu chọn giám khảo
            <select
              value={scoring.judgeQuestionId ?? ""}
              onChange={(event) => patchScoring({ judgeQuestionId: event.target.value || null })}
              className="admin-field admin-dark-select mt-1 w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none"
              style={{ colorScheme: "light" }}
            >
              <option value="">Chọn câu hỏi...</option>
              {answerableQuestions.map((question, index) => (
                <option key={question.id} value={question.id}>
                  Câu {index + 1}: {question.text || getQuestionTypeName(question.type)}
                </option>
              ))}
            </select>
          </label>

          <label className="text-[11px] text-slate-400">
            Câu chọn poster
            <select
              value={scoring.posterQuestionId ?? ""}
              onChange={(event) => patchScoring({ posterQuestionId: event.target.value || null })}
              className="admin-field admin-dark-select mt-1 w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none"
              style={{ colorScheme: "light" }}
            >
              <option value="">Chọn câu hỏi...</option>
              {answerableQuestions.map((question, index) => (
                <option key={question.id} value={question.id}>
                  Câu {index + 1}: {question.text || getQuestionTypeName(question.type)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_170px]">
          <label className="text-[11px] text-slate-400">
            Khi cùng một giám khảo chấm cùng một poster nhiều lần
            <select
              value={scoring.duplicateMode ?? "latest"}
              onChange={(event) => patchScoring({ duplicateMode: event.target.value as "latest" | "all" })}
              className="admin-field admin-dark-select mt-1 w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none"
              style={{ colorScheme: "light" }}
            >
              <option value="latest">Lấy lần mới nhất</option>
              <option value="all">Tính tất cả lượt chấm</option>
            </select>
          </label>

          <button
            type="button"
            onClick={autoConfigure}
            className="self-end rounded-xl border border-amber-400/20 bg-amber-400/10 px-4 py-2.5 text-sm font-semibold text-amber-100 transition-colors hover:bg-amber-400/15"
          >
            Tự gợi ý
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-white/8 bg-white/[0.02] p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-white">Tiêu chí tính điểm</div>
            <p className="mt-1 text-xs text-slate-500">Chọn các câu loại Đánh giá hoặc Thang điểm để đưa vào tổng điểm trung bình.</p>
          </div>
          <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs text-sky-700">
            {criteria.length}/{scoreQuestions.length}
          </span>
        </div>

        {scoreQuestions.length === 0 ? (
          <div className="rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-3 text-xs leading-5 text-amber-100">
            Chưa có câu điểm nào. Hãy thêm câu loại “Đánh giá” hoặc “Thang điểm” trong tab Câu hỏi.
          </div>
        ) : (
          <div className="space-y-2">
            {scoreQuestions.map((question, index) => {
              const checked = !!question.id && selectedCriterionIds.has(question.id);
              const criterion = criteria.find((item) => item.questionId === question.id);
              return (
                <div
                  key={question.id}
                  className="rounded-xl border border-white/8 bg-white/[0.025] px-3 py-3"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => setCriterionEnabled(question, event.target.checked)}
                      className="mt-1 accent-amber-400"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-white">Câu {index + 1}: {question.text}</div>
                      <div className="mt-1 text-xs text-slate-500">{getQuestionTypeName(question.type)} · thang tối đa {getScoreMax(question)}</div>
                    </div>
                  </div>

                  {checked && question.id && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_110px]">
                      <input
                        value={criterion?.label ?? question.text}
                        onChange={(event) => updateCriterion(question.id!, { label: event.target.value })}
                        placeholder="Tên hiển thị trên bảng điểm"
                        className="admin-field rounded-lg px-3 py-2 text-xs admin-placeholder focus:outline-none"
                      />
                      <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-400">
                        Trọng số
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          value={criterion?.weight ?? 1}
                          onChange={(event) => updateCriterion(question.id!, { weight: Math.max(0, Number(event.target.value) || 0) })}
                          className="w-full bg-transparent text-right text-white focus:outline-none"
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {missing.length > 0 && scoring.enabled && (
          <div className="mt-3 rounded-xl border border-red-400/20 bg-red-400/10 px-3 py-3 text-xs leading-5 text-red-100">
            {missing.join(" · ")}
          </div>
        )}
      </div>
    </div>
  );
}

function normalizeText(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function hasAny(value: string, needles: string[]) {
  const text = normalizeText(value);
  return needles.some((needle) => text.includes(normalizeText(needle)));
}

function getTabLabel(tab: EditorTab) {
  if (tab === "payment") return "Thanh toán";
  if (tab === "email") return "Sau khi gửi";
  if (tab === "checkin") return "Check-in";
  if (tab === "scoring") return "Chấm điểm";
  if (tab === "appearance") return "Giao diện";
  return "Câu hỏi";
}

function getQuestionTypeName(type: SurveyQuestionType) {
  if (type === "choice") return "Lựa chọn";
  if (type === "rating") return "Đánh giá";
  if (type === "nps") return "Thang điểm";
  if (type === "text") return "Văn bản ngắn";
  if (type === "paragraph") return "Đoạn văn";
  if (type === "phone") return "Số điện thoại";
  if (type === "province") return "Tỉnh thành";
  if (type === "date") return "Ngày";
  if (type === "file_upload") return "Tệp tải lên";
  if (type === "signature") return "Chữ ký";
  return "Câu hỏi";
}

function getScoreMax(question: DraftQuestion) {
  if (question.type === "rating") return 5;
  if (question.type === "nps") return Number.parseInt(question.options?.[2] ?? "10", 10) || 10;
  return 0;
}

// ─── Sortable item with drag controls ─────────────────────────────────────────

function DraftItem({
  question: q,
  allQuestions,
  expanded,
  onToggleExpand,
  onUpdate,
  onRemove,
  onDuplicate,
  availableQuestionTypes,
  allowHallSelector,
  showDuplicateCheck,
  duplicateCheckMasterEnabled,
  duplicateCheckActive,
  duplicateCheckAuto,
  onToggleDuplicateCheck,
  isChoiceDropdown,
  onToggleChoiceDropdown,
  isChoiceOtherEnabled,
  onToggleChoiceOther,
  isAddressFieldEnabled,
  onToggleAddressField,
  elementRef,
}: {
  question: DraftQuestion;
  allQuestions: DraftQuestion[];
  expanded: boolean;
  onToggleExpand: () => void;
  onUpdate: (patch: Partial<DraftQuestion>) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  availableQuestionTypes: typeof QUESTION_TYPES;
  allowHallSelector: boolean;
  showDuplicateCheck: boolean;
  duplicateCheckMasterEnabled: boolean;
  duplicateCheckActive: boolean;
  duplicateCheckAuto: boolean;
  onToggleDuplicateCheck: () => void;
  isChoiceDropdown: boolean;
  onToggleChoiceDropdown: () => void;
  isChoiceOtherEnabled: boolean;
  onToggleChoiceOther: () => void;
  isAddressFieldEnabled: boolean;
  onToggleAddressField: () => void;
  elementRef: (element: HTMLDivElement | null) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: q._key });
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 30 : undefined };
  const duplicateFieldKind = showDuplicateCheck ? detectDuplicateFieldKind({ type: q.type, text: q.text }) : null;

  return (
    <div
      // Keep sortable nodes directly inside the list: restrictToParentElement
      // must measure the whole list, not a wrapper the size of one question.
      ref={(element) => { setNodeRef(element); elementRef(element); }}
      style={style}
      className={`relative rounded-xl border bg-white overflow-hidden ${isDragging ? "border-sky-300 shadow-lg" : "border-sky-100"}`}
    >
      {/* Header */}
      <div
        className="flex items-center gap-2 px-2 py-2.5 cursor-pointer hover:bg-white/[0.03] transition-colors"
        onClick={onToggleExpand}
      >
        {/* Drag handle */}
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          className="w-9 h-9 sm:w-7 sm:h-7 -ml-0.5 rounded-md flex items-center justify-center admin-subtle hover:text-slate-300 hover:bg-white/5 transition-colors cursor-grab active:cursor-grabbing touch-none flex-shrink-0"
          title="Kéo để sắp xếp"
        >
          <GripVertical size={14} />
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <select
              value={q.type}
              onChange={(e) => {
                const newType = e.target.value as SurveyQuestionType;
                if (!availableQuestionTypes.some((item) => item.type === newType)) return;
                onUpdate({
                  type: newType,
                  options: newType === "choice" ? (q.options ?? ["", ""]) : null,
                  allow_multiple: newType === "choice" ? q.allow_multiple : false,
                  is_hall_selector: newType === "choice" && allowHallSelector ? q.is_hall_selector : false,
                });
              }}
              onClick={(e) => e.stopPropagation()}
              className="admin-dark-select min-w-0 max-w-full text-[11px] sm:text-[10px] px-2 py-1 sm:px-1.5 sm:py-0.5 rounded font-semibold uppercase tracking-wider bg-sky-100 text-sky-700 border-none focus:outline-none cursor-pointer appearance-none"
              style={{ colorScheme: "light" }}
            >
              {availableQuestionTypes.map((t) => (
                <option key={t.type} value={t.type}>{t.label}</option>
              ))}
            </select>
            {q.type === "choice" && q.allow_multiple && (
              <span className="text-[10px] text-cyan-400 flex items-center gap-0.5">
                <ListChecks size={10} /> Nhiều
              </span>
            )}
            {q.type === "choice" && !q.allow_multiple && (
              <button
                type="button"
                aria-pressed={isChoiceDropdown}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleChoiceDropdown();
                }}
                title={
                  isChoiceDropdown
                    ? "Đang hiển thị dạng sổ xuống (Dropdown) — bấm để đổi sang danh sách ô chọn"
                    : "Bấm để chuyển sang hiển thị dạng sổ xuống (Dropdown)"
                }
                className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                  isChoiceDropdown
                    ? "border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100"
                    : "border-slate-200 bg-slate-50 text-slate-500 hover:border-sky-300 hover:text-sky-700"
                }`}
              >
                <ChevronDown size={10} />
                {isChoiceDropdown ? "Dropdown" : "Ô chọn"}
              </button>
            )}
            {q.type === "choice" && isChoiceOtherEnabled && (
              <span className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                <Pencil size={9} />
                Khác: tự nhập
              </span>
            )}
            {(q.type === "text" || q.type === "province") && (
              <button
                type="button"
                aria-pressed={isAddressFieldEnabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleAddressField();
                }}
                title={
                  isAddressFieldEnabled
                    ? "Đang bật bộ chọn Địa chỉ VN sau sáp nhập (34 Tỉnh/TP → Phường/Xã + Số nhà) — bấm để tắt"
                    : "Bấm để bật bộ chọn Địa chỉ VN sau sáp nhập (Tỉnh/TP → Phường/Xã + Số nhà)"
                }
                className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                  isAddressFieldEnabled
                    ? "border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100"
                    : "border-slate-200 bg-slate-50 text-slate-500 hover:border-teal-300 hover:text-teal-700"
                }`}
              >
                <MapPin size={10} />
                {isAddressFieldEnabled ? "Địa chỉ 2 cấp" : q.type === "province" ? "Chỉ Tỉnh/TP" : "Ô chữ"}
              </button>
            )}
            {q.required && <span className="text-[10px] text-red-400">*</span>}
            {showDuplicateCheck && (
              <button
                type="button"
                disabled={!duplicateCheckMasterEnabled}
                aria-pressed={duplicateCheckActive}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleDuplicateCheck();
                }}
                title={
                  !duplicateCheckMasterEnabled
                    ? "Đang tắt kiểm tra trùng lặp toàn form (bật lại ở tab Check-in)"
                    : duplicateCheckActive
                      ? duplicateCheckAuto
                        ? "Đang tự động kiểm tra trùng lặp khi đại biểu nhập (bấm để tắt)"
                        : "Đang bật kiểm tra trùng lặp khi đại biểu nhập (bấm để tắt)"
                      : "Bấm để bật kiểm tra trùng lặp ngay khi đại biểu nhập trường này"
                }
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  duplicateCheckActive
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "border-slate-200 bg-slate-50 text-slate-500 hover:border-sky-300 hover:text-sky-700"
                }`}
              >
                <ShieldCheck size={10} />
                Check trùng
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400 truncate mt-0.5">
            {q.text || <span className="italic admin-subtle">Chưa có nội dung</span>}
          </p>
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={(e) => { e.stopPropagation(); onDuplicate(); }}
            className="w-9 h-9 sm:w-7 sm:h-7 rounded-md flex items-center justify-center admin-subtle hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
            title="Nhân bản câu hỏi"
          >
            <Copy size={13} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onRemove(); }}
            className="w-9 h-9 sm:w-7 sm:h-7 rounded-md flex items-center justify-center admin-subtle hover:text-red-400 hover:bg-red-500/10 transition-colors"
            title="Xoá câu hỏi"
          >
            <Trash2 size={13} />
          </button>
          <motion.div animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.2 }}>
            <ChevronDown size={14} className="text-slate-500" />
          </motion.div>
        </div>
      </div>

      {/* Edit body */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-white/5 px-3 py-3"
          >
            <div className="flex flex-col gap-2">
              {/* Section: title only */}
              {q.type === "section" && (
                <>
                  <input
                    value={q.text}
                    onChange={(e) => onUpdate({ text: e.target.value })}
                    placeholder="Tiêu đề section..."
                    className="admin-field w-full rounded-lg px-3 py-2 text-sm admin-placeholder focus:outline-none"
                  />
                  <input
                    value={q.options?.[0] ?? ""}
                    onChange={(e) => onUpdate({ options: [e.target.value] })}
                    placeholder="Mô tả phụ (tuỳ chọn)..."
                    className="admin-field w-full rounded-lg px-3 py-2 text-xs admin-placeholder focus:outline-none"
                  />
                </>
              )}

              {/* Image banner: URL input */}
              {q.type === "image_banner" && (
                <>
                  <input
                    value={q.text}
                    onChange={(e) => onUpdate({ text: e.target.value })}
                    placeholder="Dán URL ảnh (1200×400px khuyến nghị)..."
                    className="admin-field w-full rounded-lg px-3 py-2 text-sm admin-placeholder focus:outline-none"
                  />
                  {q.text && (
                    <img src={q.text} alt="Preview" loading="lazy" className="rounded-lg max-h-28 w-full object-cover border border-white/10" />
                  )}
                  <input
                    value={q.options?.[0] ?? ""}
                    onChange={(e) => onUpdate({ options: [e.target.value] })}
                    placeholder="Caption (tuỳ chọn)..."
                    className="admin-field w-full rounded-lg px-3 py-2 text-xs admin-placeholder focus:outline-none"
                  />
                </>
              )}

              {/* Normal question types */}
              {q.type !== "section" && q.type !== "image_banner" && (
                <>
                  <textarea
                    value={q.text}
                    onChange={(e) => onUpdate({ text: e.target.value })}
                    placeholder="Nội dung câu hỏi..."
                    rows={2}
                    className="admin-field w-full rounded-lg px-3 py-2 text-sm admin-placeholder focus:outline-none resize-none"
                  />

                  {/* Vietnam post-merger 2-tier address combobox toggle (for text & province fields) */}
                  {(q.type === "text" || q.type === "province") && (
                    <div
                      onClick={onToggleAddressField}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-all"
                      style={{
                        background: isAddressFieldEnabled ? "rgba(20,184,166,0.08)" : "rgba(255,255,255,0.02)",
                        border: `1px solid ${isAddressFieldEnabled ? "rgba(20,184,166,0.35)" : "rgba(255,255,255,0.06)"}`,
                      }}
                    >
                      <MapPin size={14} className={isAddressFieldEnabled ? "text-teal-500" : "text-slate-500"} />
                      <div className="flex-1">
                        <div className="text-xs font-medium text-white">
                          Bộ chọn Địa chỉ VN sau sáp nhập (34 Tỉnh/TP → Phường/Xã)
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Combobox gõ lọc không dấu (ghim 5 TP lớn), chọn Tỉnh/TP → Phường/Xã → tự focus ô số nhà
                        </div>
                      </div>
                      <div
                        className="relative w-9 h-5 rounded-full transition-colors flex-shrink-0"
                        style={{ background: isAddressFieldEnabled ? "#14b8a6" : "rgba(255,255,255,0.1)" }}
                      >
                        <motion.div
                          animate={{ x: isAddressFieldEnabled ? 18 : 2 }}
                          transition={{ type: "spring", stiffness: 500, damping: 30 }}
                          className="absolute top-0.5 w-4 h-4 rounded-full bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {/* NPS config: labels + max value */}
                  {q.type === "nps" && (
                    <div className="flex flex-col gap-1.5 p-2 rounded-lg bg-white/[0.02] border border-white/5">
                      <div className="flex gap-2">
                        <input
                          value={q.options?.[0] ?? ""}
                          onChange={(e) => {
                            const opts = [...(q.options ?? ["", "", "10"])];
                            opts[0] = e.target.value;
                            onUpdate({ options: opts });
                          }}
                          placeholder="Label 0 (VD: Rất không hài lòng)"
                          className="admin-field flex-1 rounded-lg px-2 py-1.5 text-xs admin-placeholder focus:outline-none"
                        />
                        <input
                          value={q.options?.[1] ?? ""}
                          onChange={(e) => {
                            const opts = [...(q.options ?? ["", "", "10"])];
                            opts[1] = e.target.value;
                            onUpdate({ options: opts });
                          }}
                          placeholder="Label max (VD: Rất hài lòng)"
                          className="admin-field flex-1 rounded-lg px-2 py-1.5 text-xs admin-placeholder focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-500">Giá trị tối đa:</span>
                        <select
                          value={q.options?.[2] ?? "10"}
                          onChange={(e) => {
                            const opts = [...(q.options ?? ["", "", "10"])];
                            opts[2] = e.target.value;
                            onUpdate({ options: opts });
                          }}
                          className="admin-field admin-dark-select rounded-lg px-2 py-1 text-xs focus:outline-none"
                          style={{ colorScheme: "light" }}
                        >
                          {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                            <option key={n} value={String(n)}>{n}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

              {/* Choice options + multi toggle */}
              {q.type === "choice" && (
                <>
                  <div className="flex flex-col gap-1.5">
                    {(q.options ?? []).map((opt, oi) => (
                      <div key={oi} className="flex items-center gap-2">
                        <span className="text-xs text-slate-500 w-4">{String.fromCharCode(65 + oi)}</span>
                        <input
                          value={opt}
                          onChange={(e) => {
                            const next = [...(q.options ?? [])];
                            next[oi] = e.target.value;
                            onUpdate({ options: next });
                          }}
                          placeholder={`Lựa chọn ${String.fromCharCode(65 + oi)}...`}
                          className="admin-field flex-1 rounded-lg px-2 py-1.5 text-xs admin-placeholder focus:outline-none"
                        />
                        {(q.options?.length ?? 0) > 2 && (
                          <button
                            onClick={() => onUpdate({ options: q.options?.filter((_, idx) => idx !== oi) })}
                            className="admin-subtle hover:text-red-400 transition-colors"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                    {(q.options?.length ?? 0) < 10 && (
                      <button
                        onClick={() => onUpdate({ options: [...(q.options ?? []), ""] })}
                        className="text-xs text-slate-500 hover:text-emerald-400 flex items-center gap-1 transition-colors"
                      >
                        <Plus size={12} /> Thêm lựa chọn
                      </button>
                    )}
                  </div>

                  {/* Multi toggle */}
                  <div
                    onClick={() => onUpdate({ allow_multiple: !q.allow_multiple })}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-all"
                    style={{
                      background: q.allow_multiple ? "rgba(34,211,238,0.08)" : "rgba(255,255,255,0.02)",
                      border: `1px solid ${q.allow_multiple ? "rgba(34,211,238,0.3)" : "rgba(255,255,255,0.06)"}`,
                    }}
                  >
                    <ListChecks size={14} className={q.allow_multiple ? "text-cyan-400" : "text-slate-500"} />
                    <div className="flex-1">
                      <div className="text-xs font-medium text-white">Cho phép chọn nhiều đáp án</div>
                      <div className="text-[10px] text-slate-500">Người chơi có thể tick nhiều ô</div>
                    </div>
                    <div className="relative w-9 h-5 rounded-full transition-colors flex-shrink-0"
                      style={{ background: q.allow_multiple ? "#22d3ee" : "rgba(255,255,255,0.1)" }}>
                      <motion.div
                        animate={{ x: q.allow_multiple ? 18 : 2 }}
                        transition={{ type: "spring", stiffness: 500, damping: 30 }}
                        className="absolute top-0.5 w-4 h-4 rounded-full bg-white"
                      />
                    </div>
                  </div>

                  {/* Dropdown display style toggle (single choice only) */}
                  {!q.allow_multiple && (
                    <div
                      onClick={onToggleChoiceDropdown}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-all mt-2"
                      style={{
                        background: isChoiceDropdown ? "rgba(14,165,233,0.08)" : "rgba(255,255,255,0.02)",
                        border: `1px solid ${isChoiceDropdown ? "rgba(14,165,233,0.35)" : "rgba(255,255,255,0.06)"}`,
                      }}
                    >
                      <ChevronDown size={14} className={isChoiceDropdown ? "text-sky-500" : "text-slate-500"} />
                      <div className="flex-1">
                        <div className="text-xs font-medium text-white">Hiển thị dạng sổ xuống (Dropdown)</div>
                        <div className="text-[10px] text-slate-500">
                          Gọn gàng dạng danh sách thả xuống thay vì hiện từng ô chọn
                        </div>
                      </div>
                      <div
                        className="relative w-9 h-5 rounded-full transition-colors flex-shrink-0"
                        style={{ background: isChoiceDropdown ? "#0ea5e9" : "rgba(255,255,255,0.1)" }}
                      >
                        <motion.div
                          animate={{ x: isChoiceDropdown ? 18 : 2 }}
                          transition={{ type: "spring", stiffness: 500, damping: 30 }}
                          className="absolute top-0.5 w-4 h-4 rounded-full bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {/* Inline custom "Other" text input toggle */}
                  <div
                    onClick={onToggleChoiceOther}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-all mt-2"
                    style={{
                      background: isChoiceOtherEnabled ? "rgba(245,158,11,0.08)" : "rgba(255,255,255,0.02)",
                      border: `1px solid ${isChoiceOtherEnabled ? "rgba(245,158,11,0.35)" : "rgba(255,255,255,0.06)"}`,
                    }}
                  >
                    <Pencil size={14} className={isChoiceOtherEnabled ? "text-amber-500" : "text-slate-500"} />
                    <div className="flex-1">
                      <div className="text-xs font-medium text-white">
                        Cho phép tự nhập ở dòng cuối (&ldquo;{q.options?.[Math.max(0, (q.options?.length ?? 1) - 1)] || "Khác"}&rdquo;)
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Giống Google Form: chọn mục cuối sẽ hiện ô để người dùng tự nhập nội dung
                      </div>
                    </div>
                    <div
                      className="relative w-9 h-5 rounded-full transition-colors flex-shrink-0"
                      style={{ background: isChoiceOtherEnabled ? "#f59e0b" : "rgba(255,255,255,0.1)" }}
                    >
                      <motion.div
                        animate={{ x: isChoiceOtherEnabled ? 18 : 2 }}
                        transition={{ type: "spring", stiffness: 500, damping: 30 }}
                        className="absolute top-0.5 w-4 h-4 rounded-full bg-white"
                      />
                    </div>
                  </div>

                  {/* Hall selector toggle */}
                  {allowHallSelector && (
                    <div
                      onClick={() => {
                        const turningOn = !q.is_hall_selector;
                        onUpdate({ is_hall_selector: turningOn, ...(turningOn ? { required: true } : {}) } as Partial<DraftQuestion>);
                      }}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-all mt-2"
                      style={{
                        background: q.is_hall_selector ? "rgba(99,102,241,0.08)" : "rgba(255,255,255,0.02)",
                        border: `1px solid ${q.is_hall_selector ? "rgba(99,102,241,0.3)" : "rgba(255,255,255,0.06)"}`,
                      }}
                    >
                      <MapPin size={14} className={q.is_hall_selector ? "text-indigo-400" : "text-slate-500"} />
                      <div className="flex-1">
                        <div className="text-xs font-medium text-white">Dùng để phân hội trường</div>
                        <div className="text-[10px] text-slate-500">Đáp án người chọn = hội trường của họ (cho check-in)</div>
                      </div>
                      <div className="relative w-9 h-5 rounded-full transition-colors flex-shrink-0"
                        style={{ background: q.is_hall_selector ? "#6366f1" : "rgba(255,255,255,0.1)" }}>
                        <motion.div
                          animate={{ x: q.is_hall_selector ? 18 : 2 }}
                          transition={{ type: "spring", stiffness: 500, damping: 30 }}
                          className="absolute top-0.5 w-4 h-4 rounded-full bg-white"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

                </>
              )}

              {q.type !== "section" && q.type !== "image_banner" && (
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={q.required}
                      onChange={(e) => onUpdate({ required: e.target.checked })}
                      className="rounded"
                    />
                    Bắt buộc trả lời
                  </label>
                  {showDuplicateCheck && (
                    <label
                      className={`flex items-center gap-1.5 text-xs ${
                        duplicateCheckMasterEnabled ? "cursor-pointer text-slate-600" : "opacity-50 text-slate-400"
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={!duplicateCheckMasterEnabled}
                        checked={duplicateCheckActive}
                        onChange={onToggleDuplicateCheck}
                        className="rounded accent-emerald-600"
                      />
                      <span>
                        Check trùng khi nhập
                        {duplicateFieldKind ? (
                          <span className="ml-1 text-[10px] text-slate-400">
                            ({formatDuplicateFieldLabel(duplicateFieldKind, q.text)})
                          </span>
                        ) : null}
                      </span>
                    </label>
                  )}
                </div>
              )}

              {/* Conditional logic */}
              {(() => {
                const prevAnswerable = allQuestions.filter(
                  (p) => p._key !== q._key && allQuestions.indexOf(p) < allQuestions.indexOf(q)
                    && p.type !== "section" && p.type !== "image_banner"
                );
                if (prevAnswerable.length === 0) return null;
                const hasCondition = !!q.show_if;

                // Find the source question to determine what value selector to render
                const sourceQ = q.show_if
                  ? prevAnswerable.find((p) => p.id === q.show_if!.question_id)
                  : null;

                // Choose operators based on source type
                const sourceType = sourceQ?.type;
                const isNumeric = sourceType === "rating" || sourceType === "nps";
                const isChoice = sourceType === "choice";
                const isText = sourceType === "text" || sourceType === "paragraph" || sourceType === "phone" || sourceType === "province" || sourceType === "date";

                return (
                  <div className="mt-1 p-2 rounded-lg border border-white/5 bg-white/[0.02]">
                    <label className="flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer mb-1.5">
                      <input
                        type="checkbox"
                        checked={hasCondition}
                        onChange={(e) => {
                          if (e.target.checked) {
                            // Prefer nearest preceding choice/rating/nps (good branch source); else nearest answerable
                            const branchable = [...prevAnswerable].reverse().find(
                              (p) => p.type === "choice" || p.type === "rating" || p.type === "nps"
                            );
                            const src = branchable ?? prevAnswerable[prevAnswerable.length - 1];
                            const defaultOp = (src.type === "rating" || src.type === "nps") ? "gte" : "eq";
                            const defaultVal = src.type === "choice" ? 0 : (src.type === "rating" || src.type === "nps") ? 0 : "";
                            onUpdate({ show_if: { question_id: src.id!, operator: defaultOp, value: defaultVal } });
                          } else {
                            onUpdate({ show_if: null });
                          }
                        }}
                        className="rounded"
                      />
                      Chỉ hiện khi...
                    </label>
                    {hasCondition && q.show_if && (
                      <div className="flex flex-wrap gap-1.5 items-center">
                        <select
                          value={q.show_if.question_id}
                          onChange={(e) => {
                            const newSrc = prevAnswerable.find((p) => p.id === e.target.value);
                            const newOp = (newSrc?.type === "rating" || newSrc?.type === "nps") ? "gte" : "eq";
                            const newVal = newSrc?.type === "choice" ? 0 : (newSrc?.type === "rating" || newSrc?.type === "nps") ? 0 : "";
                            onUpdate({ show_if: { question_id: e.target.value, operator: newOp, value: newVal } });
                          }}
                          className="admin-field admin-dark-select rounded-lg px-2 py-1 text-[11px] focus:outline-none"
                          style={{ colorScheme: "light", maxWidth: 140 }}
                        >
                          {prevAnswerable.map((p) => (
                            <option key={p._key} value={p.id}>
                              Câu {allQuestions.indexOf(p) + 1}: {p.text.slice(0, 20) || `(${p.type})`}
                            </option>
                          ))}
                        </select>
                        <select
                          value={q.show_if.operator}
                          onChange={(e) => onUpdate({ show_if: { ...q.show_if!, operator: e.target.value as "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "contains" | "not_contains" } })}
                          className="admin-field admin-dark-select rounded-lg px-2 py-1 text-[11px] focus:outline-none"
                          style={{ colorScheme: "light" }}
                        >
                          <option value="eq">= bằng</option>
                          <option value="neq">≠ khác</option>
                          {isNumeric && (
                            <>
                              <option value="gte">≥ từ</option>
                              <option value="lte">≤ đến</option>
                              <option value="gt">&gt; lớn hơn</option>
                              <option value="lt">&lt; nhỏ hơn</option>
                            </>
                          )}
                          {isChoice && sourceQ?.allow_multiple && (
                            <>
                              <option value="contains">chứa</option>
                              <option value="not_contains">không chứa</option>
                            </>
                          )}
                          {isText && (
                            <>
                              <option value="contains">chứa từ</option>
                              <option value="not_contains">không chứa từ</option>
                            </>
                          )}
                        </select>

                        {/* Value selector — context-aware */}
                        {isChoice && sourceQ?.options ? (
                          <select
                            value={String(q.show_if.value)}
                            onChange={(e) => onUpdate({ show_if: { ...q.show_if!, value: parseInt(e.target.value, 10) } })}
                            className="admin-field admin-dark-select rounded-lg px-2 py-1 text-[11px] focus:outline-none"
                            style={{ colorScheme: "light", maxWidth: 140 }}
                          >
                            {sourceQ.options.map((opt, oi) => (
                              <option key={oi} value={oi}>{String.fromCharCode(65 + oi)}: {opt.slice(0, 20) || `(option ${oi + 1})`}</option>
                            ))}
                          </select>
                        ) : isNumeric ? (
                          <input
                            type="number"
                            min={sourceType === "rating" ? 1 : 0}
                            max={sourceType === "rating" ? 5 : parseInt(sourceQ?.options?.[2] ?? "10", 10)}
                            value={Number(q.show_if.value) || 0}
                            onChange={(e) => onUpdate({ show_if: { ...q.show_if!, value: parseInt(e.target.value, 10) || 0 } })}
                            className="admin-field w-16 rounded-lg px-2 py-1 text-[11px] focus:outline-none"
                          />
                        ) : (
                          <input
                            value={String(q.show_if.value)}
                            onChange={(e) => onUpdate({ show_if: { ...q.show_if!, value: e.target.value } })}
                            placeholder="Giá trị"
                            className="admin-field flex-1 min-w-[80px] rounded-lg px-2 py-1 text-[11px] admin-placeholder focus:outline-none"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


// Collapsible setting block — click header to toggle. Auto-opens if a hint is set.
function CollapsibleSetting({
  label, hint, icon, children,
}: {
  label: string;
  hint?: string;
  icon?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-sky-100 bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-white/[0.03] transition-colors text-left"
      >
        {icon && <span className="text-base flex-shrink-0">{icon}</span>}
        <span className="text-xs font-medium text-slate-300 flex-1">{label}</span>
        {hint && (
          <span className="text-[10px] text-emerald-400 font-medium">{hint}</span>
        )}
        <motion.div animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown size={14} className="text-slate-500" />
        </motion.div>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="px-3 pb-3 pt-1 border-t border-white/5">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
