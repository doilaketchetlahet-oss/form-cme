"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Send,
  ListChecks,
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Sparkles,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  submitSurveyResponse,
  type PaymentMethod,
  type Survey,
  type SurveyQuestion,
} from "@/lib/surveys";
import {
  isVnAddressComplete,
  parseVnAddress,
  VIETNAM_PROVINCE_LIST,
} from "@/lib/provinces";
import { SearchableCombobox } from "@/components/survey/SearchableCombobox";
import { VnAddressField } from "@/components/survey/VnAddressField";
import { normalizeAnswer, normalizePhone } from "@/lib/normalize";
import {
  buildDuplicateMessage,
  normalizeDuplicateValue,
  resolveDuplicateCheckQuestionIds,
  type DuplicateFieldKind,
  type DuplicateMatchStatus,
} from "@/lib/duplicate-check";
import {
  formatBankTransferContent,
  formatEarlyBirdDeadlineDate,
  formatVnd,
  getTierPricingInfo,
  isEarlyBirdActive,
  isPastEarlyBirdDeadline,
  normalizePaymentConfig,
  resolvePaymentCharge,
  type NormalizedBankTransferInfo,
  type NormalizedPaymentConfig,
  type TierPricingInfo,
} from "@/lib/payment-pricing";
import { findAttendeeName } from "@/lib/email-template";
import {
  findTmh2027InvoiceDetailQuestions,
  isTmh2027Survey,
  lookupVnTaxCode,
  normalizeVnTaxCode,
  resolveTmh2027PaymentMethod,
  type VnTaxLookupResult,
} from "@/lib/tmh2027-invoice";
import {
  CHOICE_OTHER_SUFFIX,
  choiceOtherKey,
  getChoiceOtherOptionIndex,
  isChoiceOtherEnabled,
  isChoiceOtherKey,
  isChoiceOtherSelected,
} from "@/lib/choice-other";
import { QRCodeView } from "@/components/ui/QRCodeView";
import { BankTransferVietQRCard } from "@/components/survey/BankTransferVietQRCard";
import { VnDateField } from "@/components/survey/VnDateField";
import {
  isBirthDateQuestion,
  isDateFieldQuestion,
  isEmailFieldQuestion,
  isUppercaseTextFieldQuestion,
  normalizeUppercaseVietnamese,
  validateDateField,
  validateEmailField,
} from "@/lib/field-validation";
import { buildPublicUrl } from "@/lib/site-url";

const SurveyFileUpload = dynamic(
  () => import("@/components/survey/SurveyFileUpload").then((m) => m.SurveyFileUpload),
  { ssr: false, loading: () => <div className="h-24 rounded-xl bg-slate-100 animate-pulse" /> },
);
const SurveySignaturePad = dynamic(
  () => import("@/components/survey/SurveySignaturePad").then((m) => m.SurveySignaturePad),
  { ssr: false, loading: () => <div className="h-36 rounded-xl bg-slate-100 animate-pulse" /> },
);
const FaceCheckinQuestion = dynamic(
  () => import("@/components/survey/FaceCheckinQuestion").then((m) => m.FaceCheckinQuestion),
  { ssr: false, loading: () => <div className="h-40 rounded-xl bg-slate-100 animate-pulse" /> },
);

const CHOICE_COLORS = ["#4f46e5", "#0891b2", "#b45309", "#db2777", "#059669", "#7c3aed"];
const VN_PHONE_RE = /^0[3-9]\d{8}$/;
const STORAGE_KEY = (id: string) => `public_survey_done::${id}`;
const DRAFT_KEY = (id: string) => `public_survey_draft::${id}`;
const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const PUBLIC_SURVEY_SELECT =
  "id, prize_campaign_id, quiz_id, form_type, position, title, is_anonymous, thank_you_message, banner_url, accent_color, redirect_url, redirect_delay, checkin_theme, scoring_config, payment_config, vip_checkin_enabled, is_closed, close_at, created_at";

const PUBLIC_SURVEY_FALLBACK_SELECT =
  "id, quiz_id, position, title, is_anonymous, thank_you_message, banner_url, accent_color, redirect_url, redirect_delay, checkin_theme, vip_checkin_enabled, is_closed, close_at, created_at";

export interface PublicSurveySubmitResult {
  responseId?: string;
  duplicate?: boolean;
  paymentRequired?: boolean;
}

export interface PublicSurveyViewProps {
  surveyId: string;
  preview?: boolean;
  mode?: "standalone" | "embedded";
  initialSurvey?: Survey | null;
  initialQuestions?: SurveyQuestion[];
  eventSlug?: string | null;
  accentOverride?: string | null;
  surfaceTone?: "light" | "dark";
  hideHeader?: boolean;
  hideProgressBar?: boolean;
  prefillAnswers?: Record<string, string | number | number[]>;
  onSubmitted?: (result: PublicSurveySubmitResult) => void;
}

type SurveyAnswerValue = string | number | number[];

type DuplicateCheckFieldState =
  | { state: "idle" }
  | { state: "checking"; normalizedValue: string }
  | { state: "clear"; normalizedValue: string }
  | {
      state: "duplicate";
      normalizedValue: string;
      status: DuplicateMatchStatus;
      fieldKind: DuplicateFieldKind;
      message: string;
    };

type PendingBankTransferConfirmation = {
  amount: number;
  itemName: string;
  transferContent: string;
  bankInfo: NormalizedBankTransferInfo | null;
  isEarlyBird: boolean;
  deadlineLabel: string | null;
  afterDeadlineAmount: number | null;
  email: string | null;
};

type ActivePaymentState = {
  enabled: true;
  config: NormalizedPaymentConfig;
  paymentMethod: PaymentMethod;
  pricingMode: "fixed" | "by_choice";
  baseAmount: number;
  resolvedAmount: number | null;
  resolvedAfterDeadlineAmount: number | null;
  minAmount: number;
  maxAmount: number;
  itemName: string;
  description: string;
  expiresInMinutes: number;
  tierQuestionId: string | null;
  selectedTierInfo: TierPricingInfo | null;
  earlyBirdActive: boolean;
  pastDeadline: boolean;
  deadlineDateStr: string | null;
  deadlineLabel: string | null;
  bankInfo: NormalizedBankTransferInfo | null;
};

function hasSubmittedSurvey(surveyId: string) {
  return typeof window !== "undefined" && localStorage.getItem(STORAGE_KEY(surveyId)) !== null;
}

function isCheckinForm(survey: Survey | null) {
  return !survey?.form_type || survey.form_type === "registration";
}

function resolveActivePayment(
  survey: Survey | null,
  answers: Record<string, SurveyAnswerValue>,
  questions: SurveyQuestion[],
  nowMs: number,
): ActivePaymentState | null {
  if (!isCheckinForm(survey)) return null;
  const config = normalizePaymentConfig(survey?.payment_config);
  if (!config) return null;
  // TMH 2027 only: "Có xuất hóa đơn" switches checkout to PayOS (see lib/tmh2027-invoice).
  const paymentMethod = resolveTmh2027PaymentMethod(survey?.id, config.paymentMethod, questions, answers);

  const earlyBirdActive = isEarlyBirdActive(config, nowMs);
  const pastDeadline = isPastEarlyBirdDeadline(config, nowMs);
  const deadlineDateStr = formatEarlyBirdDeadlineDate(config.earlyBirdDeadline);
  const deadlineLabel =
    config.earlyBirdLabel || (deadlineDateStr ? `Trước ngày ${deadlineDateStr}` : null);

  if (config.pricingMode === "by_choice" && config.tierQuestionId) {
    const tierQuestion = questions.find((q) => q.id === config.tierQuestionId) ?? null;
    const tierKeys = new Set<string>([
      ...Object.keys(config.tierAmounts),
      ...Object.keys(config.tierAfterDeadlineAmounts),
    ]);
    const activeTierAmounts: number[] = [];
    for (const key of tierKeys) {
      const optIdx = Number(key);
      const optLabel =
        Number.isInteger(optIdx) && tierQuestion?.options?.[optIdx]
          ? tierQuestion.options[optIdx]
          : null;
      const info = getTierPricingInfo(config, key, nowMs, optLabel);
      if (info) activeTierAmounts.push(info.activeAmount);
    }

    const rawAns = answers[config.tierQuestionId];
    const selected = Array.isArray(rawAns) ? rawAns[0] : rawAns;
    let resolvedAmount: number | null = null;
    let resolvedAfterDeadlineAmount: number | null = null;
    let selectedTierInfo: TierPricingInfo | null = null;
    let itemName = config.itemName;

    if (selected !== undefined && selected !== null && selected !== "") {
      const key = String(selected).trim();
      const optIdx = Number(key);
      const optLabel =
        Number.isInteger(optIdx) && tierQuestion?.options?.[optIdx]
          ? tierQuestion.options[optIdx]
          : null;
      const tierInfo = getTierPricingInfo(config, key, nowMs, optLabel);
      if (tierInfo) {
        selectedTierInfo = tierInfo;
        resolvedAmount = tierInfo.activeAmount;
        resolvedAfterDeadlineAmount = tierInfo.hasEarlyBirdDiff
          ? tierInfo.afterDeadlineAmount
          : null;
        itemName = tierInfo.name;
      } else {
        const charge = resolvePaymentCharge(config, answers, nowMs);
        if (charge.ok) {
          resolvedAmount = charge.amount;
          itemName = charge.itemName;
        }
      }
    }

    const minAmount = activeTierAmounts.length > 0 ? Math.min(...activeTierAmounts) : config.amount;
    const maxAmount = activeTierAmounts.length > 0 ? Math.max(...activeTierAmounts) : config.amount;

    return {
      enabled: true,
      config,
      paymentMethod,
      pricingMode: "by_choice",
      baseAmount: config.amount,
      resolvedAmount,
      resolvedAfterDeadlineAmount,
      minAmount,
      maxAmount,
      itemName,
      description: config.description,
      expiresInMinutes: config.expiresInMinutes,
      tierQuestionId: config.tierQuestionId,
      selectedTierInfo,
      earlyBirdActive,
      pastDeadline,
      deadlineDateStr,
      deadlineLabel,
      bankInfo: config.bankInfo,
    };
  }

  const fixedCharge = resolvePaymentCharge(config, answers, nowMs);
  const activeFixedAmount = fixedCharge.ok ? fixedCharge.amount : config.amount;
  const hasFixedDiff =
    Boolean(config.earlyBirdDeadline) &&
    config.afterDeadlineAmount !== null &&
    config.afterDeadlineAmount !== config.amount;

  return {
    enabled: true,
    config,
    paymentMethod,
    pricingMode: "fixed",
    baseAmount: config.amount,
    resolvedAmount: activeFixedAmount,
    resolvedAfterDeadlineAmount: hasFixedDiff ? config.afterDeadlineAmount : null,
    minAmount: activeFixedAmount,
    maxAmount: activeFixedAmount,
    itemName: config.itemName,
    description: config.description,
    expiresInMinutes: config.expiresInMinutes,
    tierQuestionId: null,
    selectedTierInfo: null,
    earlyBirdActive,
    pastDeadline,
    deadlineDateStr,
    deadlineLabel,
    bankInfo: config.bankInfo,
  };
}

function loadInitialDraft(surveyId: string): Record<string, SurveyAnswerValue> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(DRAFT_KEY(surveyId));
    if (!raw) return {};
    const draft = JSON.parse(raw) as { ts: number; answers: Record<string, SurveyAnswerValue> };
    if (Date.now() - draft.ts < DRAFT_MAX_AGE_MS) return draft.answers;
    localStorage.removeItem(DRAFT_KEY(surveyId));
  } catch {
    /* ignore */
  }
  return {};
}

function resolvePrefillPatch(
  prefill: Record<string, string | number | number[]> | undefined,
  questions: SurveyQuestion[],
): Record<string, SurveyAnswerValue> {
  if (!prefill || questions.length === 0) return {};
  const patch: Record<string, SurveyAnswerValue> = {};
  for (const [qId, rawVal] of Object.entries(prefill)) {
    if (rawVal === undefined || rawVal === null || rawVal === "") continue;
    const question = questions.find((q) => q.id === qId);
    if (!question) {
      patch[qId] = rawVal;
      continue;
    }
    if (question.type === "choice") {
      const options = question.options ?? [];
      let resolvedIdx: number | null = null;
      if (typeof rawVal === "number" && Number.isInteger(rawVal) && rawVal >= 0 && rawVal < options.length) {
        resolvedIdx = rawVal;
      } else if (typeof rawVal === "string") {
        const trimmed = rawVal.trim();
        const lower = trimmed.toLowerCase();
        const byText = options.findIndex((opt) => opt.trim().toLowerCase() === lower);
        if (byText >= 0) {
          resolvedIdx = byText;
        } else if (/^\d+$/.test(trimmed)) {
          const parsed = Number(trimmed);
          if (parsed >= 0 && parsed < options.length) resolvedIdx = parsed;
        }
      } else if (Array.isArray(rawVal)) {
        patch[qId] = rawVal;
        continue;
      }
      if (resolvedIdx !== null) {
        patch[qId] = question.allow_multiple ? [resolvedIdx] : resolvedIdx;
      }
      continue;
    }
    patch[qId] = rawVal;
  }
  return patch;
}

export function PublicSurveyView({
  surveyId,
  preview = false,
  mode = "standalone",
  initialSurvey,
  initialQuestions,
  eventSlug,
  accentOverride,
  surfaceTone = "light",
  hideHeader = false,
  hideProgressBar = false,
  prefillAnswers,
  onSubmitted,
}: PublicSurveyViewProps) {
  const hasMatchingPreload = Boolean(initialSurvey && initialSurvey.id === surveyId);
  const embedded = mode === "embedded";
  const isDark = surfaceTone === "dark";

  const [survey, setSurvey] = useState<Survey | null>(() =>
    hasMatchingPreload ? (initialSurvey ?? null) : null,
  );
  const [questions, setQuestions] = useState<SurveyQuestion[]>(() =>
    hasMatchingPreload ? (initialQuestions ?? []) : [],
  );
  const [loading, setLoading] = useState(!hasMatchingPreload);
  const [notFound, setNotFound] = useState(false);
  const [closed, setClosed] = useState(() => {
    if (preview || !hasMatchingPreload || !initialSurvey) return false;
    return (
      !!initialSurvey.is_closed ||
      (!!initialSurvey.close_at && new Date(initialSurvey.close_at).getTime() <= Date.now())
    );
  });
  const [answers, setAnswers] = useState<Record<string, SurveyAnswerValue>>(() => {
    return hasMatchingPreload
      ? resolvePrefillPatch(prefillAnswers, initialQuestions ?? [])
      : {};
  });
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showValidation, setShowValidation] = useState(false);
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});
  const composingFieldRef = useRef<Record<string, boolean>>({});
  const [addressCompleteMap, setAddressCompleteMap] = useState<Record<string, boolean>>({});
  const [responseId, setResponseId] = useState<string | null>(null);
  const [isDuplicate, setIsDuplicate] = useState(false);
  const [duplicateKind, setDuplicateKind] = useState<"default" | "paid" | "free" | "pending">("default");
  const [duplicateDetailMessage, setDuplicateDetailMessage] = useState<string | null>(null);
  const [pendingBankTransfer, setPendingBankTransfer] =
    useState<PendingBankTransferConfirmation | null>(null);
  const [pricingNowMs] = useState<number>(() => Date.now());
  const [surveyAccent, setSurveyAccent] = useState<string>(
    () => (hasMatchingPreload && initialSurvey?.accent_color) || "#6366f1",
  );
  const formContainerRef = useRef<HTMLDivElement | null>(null);

  const scrollToQuestionCard = useCallback((qId: string) => {
    const container = formContainerRef.current;
    if (!container) return;
    const cards = container.querySelectorAll<HTMLElement>("[data-question-id]");
    for (const card of cards) {
      if (card.dataset.questionId === qId) {
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }
  }, []);

  // Real-time duplicate check state & concurrency guards
  const [dupStates, setDupStates] = useState<Record<string, DuplicateCheckFieldState>>({});
  const dupStatesRef = useRef<Record<string, DuplicateCheckFieldState>>({});
  const dupTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const dupAbortRef = useRef<Record<string, AbortController>>({});
  const dupSeqRef = useRef<Record<string, number>>({});

  const [quizLogo, setQuizLogo] = useState<string | null>(null);
  const [quizBrand, setQuizBrand] = useState<string | null>(null);

  // eKYC face data ref — stores photo URL + embedding for face_checkin questions
  const faceDataRef = useRef<{ photoUrl: string; embedding: number[]; responseId: string } | null>(null);

  const accent = accentOverride?.trim() || surveyAccent || "#6366f1";

  const cancelPendingDuplicateRequests = useCallback(() => {
    for (const timer of Object.values(dupTimersRef.current)) {
      clearTimeout(timer);
    }
    dupTimersRef.current = {};
    for (const controller of Object.values(dupAbortRef.current)) {
      controller.abort();
    }
    dupAbortRef.current = {};
    for (const key of Object.keys(dupSeqRef.current)) {
      dupSeqRef.current[key] = (dupSeqRef.current[key] ?? 0) + 1;
    }
  }, []);

  const updateDupState = useCallback((qId: string, next: DuplicateCheckFieldState) => {
    dupStatesRef.current = { ...dupStatesRef.current, [qId]: next };
    setDupStates((prev) => ({ ...prev, [qId]: next }));
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingDuplicateRequests();
    };
  }, [cancelPendingDuplicateRequests, surveyId]);

  useEffect(() => {
    let active = true;

    const finalizeSurveyState = async (loadedSurvey: Survey, loadedQuestions: SurveyQuestion[]) => {
      if (!active) return;
      setSurvey(loadedSurvey);
      setQuestions(loadedQuestions);
      setNotFound(false);
      if (loadedSurvey.accent_color) setSurveyAccent(loadedSurvey.accent_color);

      const closedNow =
        !!loadedSurvey.is_closed ||
        (!!loadedSurvey.close_at && new Date(loadedSurvey.close_at).getTime() <= Date.now());
      setClosed(!preview && closedNow);

      if (!preview && loadedSurvey.prize_campaign_id) {
        try {
          const response = await fetch(`/api/prize-draw/${loadedSurvey.prize_campaign_id}`, {
            cache: "no-store",
          });
          const data = await response.json();
          if (!active) return;
          if (!response.ok) throw new Error(data.error || "Không tải được chương trình quay quà.");
          if (data.entry) setSubmitted(true);
        } catch (e) {
          if (active) setError(e instanceof Error ? e.message : "Không tải được chương trình quay quà.");
        }
      } else if (!preview && isCheckinForm(loadedSurvey) && hasSubmittedSurvey(surveyId)) {
        setSubmitted(true);
      } else {
        setSubmitted(false);
      }

      if (!hideHeader && !embedded && loadedSurvey.quiz_id) {
        const { data: quiz } = await supabase
          .from("quizzes")
          .select("logo_url, brand_name")
          .eq("id", loadedSurvey.quiz_id)
          .maybeSingle();
        if (active && quiz) {
          setQuizLogo(quiz.logo_url);
          setQuizBrand(quiz.brand_name);
        }
      }
      if (active) setLoading(false);
    };

    const run = async () => {
      setError(null);
      setShowValidation(false);
      setResponseId(null);
      setIsDuplicate(false);
      setDuplicateKind("default");
      setDuplicateDetailMessage(null);
      setPendingBankTransfer(null);
      cancelPendingDuplicateRequests();
      dupStatesRef.current = {};
      setDupStates({});
      faceDataRef.current = null;
      setAnswers(preview ? {} : loadInitialDraft(surveyId));

      if (initialSurvey && initialSurvey.id === surveyId) {
        await finalizeSurveyState(initialSurvey, initialQuestions ?? []);
        return;
      }

      setLoading(true);
      let surveyRes = await supabase
        .from("surveys")
        .select(PUBLIC_SURVEY_SELECT)
        .eq("id", surveyId)
        .maybeSingle();
      if (surveyRes.error) {
        surveyRes = await supabase
          .from("surveys")
          .select(PUBLIC_SURVEY_FALLBACK_SELECT)
          .eq("id", surveyId)
          .maybeSingle();
      }
      const { data: qs } = await supabase
        .from("survey_questions")
        .select("id, survey_id, position, type, text, options, required, allow_multiple, show_if, is_hall_selector")
        .eq("survey_id", surveyId)
        .order("position");

      if (!active) return;
      if (!surveyRes.data) {
        setSurvey(null);
        setQuestions([]);
        setNotFound(true);
        setLoading(false);
        return;
      }
      await finalizeSurveyState(
        surveyRes.data as unknown as Survey,
        (qs ?? []) as unknown as SurveyQuestion[],
      );
    };

    void run();
    return () => {
      active = false;
    };
  }, [surveyId, preview, initialSurvey, initialQuestions, hideHeader, embedded, cancelPendingDuplicateRequests]);

  // Apply external prefill answers (e.g. clicking a Ticket tier on an Event Landing Page)
  const prefillSignature = useMemo(() => JSON.stringify(prefillAnswers ?? {}), [prefillAnswers]);
  const [appliedPrefillSig, setAppliedPrefillSig] = useState<string>(() =>
    hasMatchingPreload ? prefillSignature : "",
  );
  if (questions.length > 0 && prefillSignature !== appliedPrefillSig) {
    setAppliedPrefillSig(prefillSignature);
    const patch = resolvePrefillPatch(prefillAnswers, questions);
    if (Object.keys(patch).length > 0) {
      setAnswers((prev) => ({ ...prev, ...patch }));
    }
  }

  const duplicateCheckMap = useMemo(
    () => resolveDuplicateCheckQuestionIds(survey, questions),
    [survey, questions],
  );

  const scheduleDuplicateCheck = useCallback(
    (qId: string, rawVal: string, options?: { immediate?: boolean }) => {
      if (preview || !survey) return;
      const kind = duplicateCheckMap.get(qId);
      if (!kind) return;

      if (dupTimersRef.current[qId]) {
        clearTimeout(dupTimersRef.current[qId]);
        delete dupTimersRef.current[qId];
      }

      const norm = normalizeDuplicateValue(rawVal, kind);
      if (!norm) {
        if (dupAbortRef.current[qId]) {
          dupAbortRef.current[qId].abort();
          delete dupAbortRef.current[qId];
        }
        dupSeqRef.current[qId] = (dupSeqRef.current[qId] ?? 0) + 1;
        if (dupStatesRef.current[qId]?.state && dupStatesRef.current[qId].state !== "idle") {
          updateDupState(qId, { state: "idle" });
        }
        return;
      }

      const existing = dupStatesRef.current[qId];
      if (
        existing &&
        existing.state !== "idle" &&
        existing.normalizedValue === norm
      ) {
        return;
      }

      const executeCheck = async () => {
        if (dupAbortRef.current[qId]) {
          dupAbortRef.current[qId].abort();
        }
        const controller = new AbortController();
        dupAbortRef.current[qId] = controller;
        const seq = (dupSeqRef.current[qId] ?? 0) + 1;
        dupSeqRef.current[qId] = seq;

        updateDupState(qId, { state: "checking", normalizedValue: norm });

        try {
          const res = await fetch(`/api/public/surveys/${survey.id}/check-duplicate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ questionId: qId, value: rawVal }),
            signal: controller.signal,
          });
          if (dupSeqRef.current[qId] !== seq) return;
          if (!res.ok) {
            // Fail open silently on network/5xx errors
            updateDupState(qId, { state: "idle" });
            return;
          }
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            duplicate?: boolean;
            status?: DuplicateMatchStatus;
            fieldKind?: DuplicateFieldKind;
            message?: string;
          } | null;
          if (dupSeqRef.current[qId] !== seq) return;
          if (!data?.ok) {
            updateDupState(qId, { state: "idle" });
            return;
          }
          if (data.duplicate) {
            const status: DuplicateMatchStatus = data.status ?? "registered";
            const matchedKind: DuplicateFieldKind = data.fieldKind ?? kind;
            const qText = questions.find((item) => item.id === qId)?.text;
            updateDupState(qId, {
              state: "duplicate",
              normalizedValue: norm,
              status,
              fieldKind: matchedKind,
              message: data.message || buildDuplicateMessage(status, matchedKind, qText),
            });
          } else {
            updateDupState(qId, { state: "clear", normalizedValue: norm });
            setError(null);
          }
        } catch {
          // Aborted or network error — fail open silently
          if (dupSeqRef.current[qId] === seq) {
            updateDupState(qId, { state: "idle" });
          }
        }
      };

      if (options?.immediate) {
        void executeCheck();
      } else {
        dupTimersRef.current[qId] = setTimeout(() => {
          delete dupTimersRef.current[qId];
          void executeCheck();
        }, 500);
      }
    },
    [preview, survey, duplicateCheckMap, questions, updateDupState],
  );

  const setAnswer = (qId: string, val: string | number | number[]) => {
    setAnswers((prev) => ({ ...prev, [qId]: val }));
    setError(null);
  };

  const clearAnswer = (qId: string) => {
    setAnswers((prev) => {
      if (!(qId in prev)) return prev;
      const next = { ...prev };
      delete next[qId];
      return next;
    });
    setError(null);
  };

  // TMH 2027 only: typing a valid MST looks the company up (VietQR, from the guest's browser)
  // and fills the company name / address fields unless the guest already typed their own.
  const tmhInvoiceIds = useMemo(
    () => (isTmh2027Survey(survey?.id) ? findTmh2027InvoiceDetailQuestions(questions) : null),
    [survey?.id, questions],
  );
  const tmhTaxCodeAnswer = tmhInvoiceIds?.taxCodeId ? answers[tmhInvoiceIds.taxCodeId] : undefined;
  const tmhTaxCode = normalizeVnTaxCode(typeof tmhTaxCodeAnswer === "string" ? tmhTaxCodeAnswer : "");
  const [tmhTaxLookup, setTmhTaxLookup] = useState<
    { code: string; result: VnTaxLookupResult | { kind: "loading" } } | null
  >(null);
  const tmhTaxCacheRef = useRef<Map<string, VnTaxLookupResult>>(new Map());
  const tmhTaxAutoFillRef = useRef<{ company: string; address: string }>({ company: "", address: "" });

  useEffect(() => {
    if (!tmhInvoiceIds?.taxCodeId || !tmhTaxCode) return;
    const ids = tmhInvoiceIds;
    const code = tmhTaxCode;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        const cached = tmhTaxCacheRef.current.get(code);
        if (!cached) setTmhTaxLookup({ code, result: { kind: "loading" } });
        const result = cached ?? (await lookupVnTaxCode(code, controller.signal));
        if (controller.signal.aborted) return;
        if (result.kind !== "rate_limited" && result.kind !== "error") {
          tmhTaxCacheRef.current.set(code, result);
        }
        setTmhTaxLookup({ code, result });
        if (result.kind === "not_found" || result.kind === "invalid") {
          // The MST changed to one that does not exist: drop values we filled for the previous MST.
          const staleAuto = { ...tmhTaxAutoFillRef.current };
          if (!staleAuto.company && !staleAuto.address) return;
          tmhTaxAutoFillRef.current = { company: "", address: "" };
          setAnswers((prev) => {
            const next = { ...prev };
            const clear = (qId: string | null, previous: string) => {
              if (!qId || !previous) return;
              const current = typeof prev[qId] === "string" ? (prev[qId] as string).trim() : "";
              if (current === previous) delete next[qId];
            };
            clear(ids.companyId, staleAuto.company);
            clear(ids.addressId, staleAuto.address);
            return next;
          });
          return;
        }
        if (result.kind !== "found") return;
        const previousAuto = { ...tmhTaxAutoFillRef.current };
        tmhTaxAutoFillRef.current = { company: result.name, address: result.address };
        setAnswers((prev) => {
          const next = { ...prev };
          const fill = (qId: string | null, value: string, previous: string) => {
            if (!qId || !value) return;
            const current = typeof prev[qId] === "string" ? (prev[qId] as string).trim() : "";
            if (!current || current === previous) next[qId] = value;
          };
          fill(ids.companyId, result.name, previousAuto.company);
          fill(ids.addressId, result.address, previousAuto.address);
          return next;
        });
      })();
    }, 600);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [tmhInvoiceIds, tmhTaxCode]);

  // Restore saved localStorage draft after hydration so SSR and client initial HTML always match.
  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      const draft = loadInitialDraft(surveyId);
      if (Object.keys(draft).length === 0) return;
      setAnswers((prev) => ({ ...draft, ...prev }));
    });
    return () => {
      cancelled = true;
    };
  }, [preview, surveyId]);

  // Auto-save draft to localStorage (debounced 500ms). Cleared on submit / 7d expiry.
  useEffect(() => {
    if (preview || submitted) return;
    if (Object.keys(answers).length === 0) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY(surveyId), JSON.stringify({ ts: Date.now(), answers }));
      } catch {
        /* quota exceeded — ignore */
      }
    }, 500);
    return () => clearTimeout(t);
  }, [answers, preview, submitted, surveyId]);

  // Evaluate show_if condition — recursive: if parent is hidden, child is also hidden
  const isQuestionVisible = (q: SurveyQuestion): boolean => {
    if (!q.show_if) return true;
    const { question_id, operator, value } = q.show_if;

    const parentQ = questions.find((p) => p.id === question_id);
    if (parentQ && !isQuestionVisible(parentQ)) return false;

    const ans = answers[question_id];
    if (ans === undefined || ans === "") return false;

    if (Array.isArray(ans)) {
      const numVal = typeof value === "number" ? value : Number(value);
      const arr = ans as number[];
      switch (operator) {
        case "contains":
        case "eq":
          return arr.includes(numVal);
        case "not_contains":
        case "neq":
          return !arr.includes(numVal);
        default:
          return false;
      }
    }

    const numAns = typeof ans === "number" ? ans : Number(ans);
    const numVal = typeof value === "number" ? value : Number(value);
    const strAns = String(ans).toLowerCase();
    const strVal = String(value).toLowerCase();

    switch (operator) {
      case "eq":
        return ans == value || numAns === numVal;
      case "neq":
        return ans != value && numAns !== numVal;
      case "lt":
        return numAns < numVal;
      case "lte":
        return numAns <= numVal;
      case "gt":
        return numAns > numVal;
      case "gte":
        return numAns >= numVal;
      case "contains":
        return strAns.includes(strVal);
      case "not_contains":
        return !strAns.includes(strVal);
      default:
        return true;
    }
  };

  const getQuestionValidationError = (q: SurveyQuestion): string | null => {
    if (q.type === "section" || q.type === "image_banner") return null;
    if (!isQuestionVisible(q)) return null;

    const a = answers[q.id];
    const strVal = typeof a === "string" ? a : "";
    const isEmpty =
      a === undefined ||
      a === "" ||
      (typeof a === "string" && a.trim() === "") ||
      (Array.isArray(a) && a.length === 0);

    // Email-labeled text field: validate both requiredness AND format (even when optional & non-empty)
    if (isEmailFieldQuestion(q)) {
      return validateEmailField(strVal, q.required);
    }

    // Date field (explicit type="date" or text date-of-birth field like "NGÀY/THÁNG/NĂM SINH")
    if (
      isDateFieldQuestion(q) &&
      !survey?.checkin_theme?.addressFieldEnabled?.[q.id]
    ) {
      return validateDateField(strVal, {
        required: q.required,
        disallowFuture: isBirthDateQuestion(q),
      });
    }

    // Phone field: validate both requiredness AND VN 10-digit format (even when optional & non-empty)
    if (q.type === "phone") {
      if (isEmpty) return q.required ? "Vui lòng nhập số điện thoại" : null;
      if (!VN_PHONE_RE.test(strVal.trim())) {
        return "Vui lòng nhập số điện thoại Việt Nam hợp lệ (10 số, bắt đầu bằng 0)";
      }
      return null;
    }

    if (!q.required) return null;

    if (isEmpty) return "Vui lòng trả lời câu hỏi này";

    if (
      (q.type === "text" || q.type === "province") &&
      survey?.checkin_theme?.addressFieldEnabled?.[q.id]
    ) {
      const tracked = addressCompleteMap[q.id];
      if (tracked === false) {
        return "Vui lòng chọn đủ Tỉnh/Thành phố, Phường/Xã và nhập địa chỉ cụ thể";
      }
      if (tracked === undefined && !isVnAddressComplete(parseVnAddress(String(a ?? "")))) {
        return "Vui lòng chọn đủ Tỉnh/Thành phố, Phường/Xã và nhập địa chỉ cụ thể";
      }
    }

    if (
      q.type === "choice" &&
      isChoiceOtherEnabled(survey?.checkin_theme, q.id) &&
      isChoiceOtherSelected(a, q.options)
    ) {
      const otherVal = answers[choiceOtherKey(q.id)];
      if (typeof otherVal !== "string" || !otherVal.trim()) {
        return "Vui lòng nhập nội dung cụ thể cho mục Khác";
      }
    }

    return null;
  };

  const getInvalidQuestions = (): string[] => {
    return questions
      .filter((q) => getQuestionValidationError(q) !== null)
      .map((q) => q.id);
  };

  const isComplete = getInvalidQuestions().length === 0;
  const paymentState = useMemo(
    () => resolveActivePayment(survey, answers, questions, pricingNowMs),
    [survey, answers, questions, pricingNowMs],
  );

  const liveAttendeeName = useMemo(
    () => findAttendeeName(answers, questions),
    [answers, questions],
  );
  const livePhoneAnswer = useMemo(() => {
    const phoneQ = questions.find((q) => q.type === "phone");
    if (!phoneQ) return "";
    const raw = answers[phoneQ.id];
    return typeof raw === "string" ? raw.trim() : "";
  }, [answers, questions]);

  const liveTransferContent = useMemo(() => {
    if (!paymentState?.bankInfo) return "";
    return formatBankTransferContent(
      paymentState.bankInfo.transferTemplate,
      liveAttendeeName,
      null,
      {
        tierName: paymentState.selectedTierInfo?.name || paymentState.itemName,
        phone: livePhoneAnswer,
      },
    );
  }, [paymentState, liveAttendeeName, livePhoneAnswer]);

  const highlightServerDuplicateField = (
    fieldKind: DuplicateFieldKind | undefined,
    status: DuplicateMatchStatus | undefined,
    message: string,
  ) => {
    const targetStatus: DuplicateMatchStatus = status ?? "registered";
    let matchedQ: SurveyQuestion | undefined;
    if (fieldKind) {
      matchedQ = questions.find(
        (q) => isQuestionVisible(q) && duplicateCheckMap.get(q.id) === fieldKind,
      );
    }
    if (!matchedQ) {
      matchedQ = questions.find(
        (q) =>
          isQuestionVisible(q) &&
          duplicateCheckMap.has(q.id) &&
          typeof answers[q.id] === "string" &&
          String(answers[q.id]).trim().length > 0,
      );
    }
    if (matchedQ) {
      const kind = fieldKind ?? duplicateCheckMap.get(matchedQ.id) ?? "text";
      const norm = normalizeDuplicateValue(answers[matchedQ.id], kind) ?? String(answers[matchedQ.id] ?? "");
      updateDupState(matchedQ.id, {
        state: "duplicate",
        normalizedValue: norm,
        status: targetStatus,
        fieldKind: kind,
        message,
      });
      const targetId = matchedQ.id;
      setTimeout(() => {
        scrollToQuestionCard(targetId);
      }, 60);
    }
  };

  const persistFaceIfNeeded = async (targetSurveyId: string, targetResponseId: string) => {
    if (!faceDataRef.current) return;
    try {
      const { saveFaceRegistration } = await import("@/lib/ekyc");
      await saveFaceRegistration(supabase, {
        response_id: targetResponseId,
        survey_id: targetSurveyId,
        photo_url: faceDataRef.current.photoUrl,
        embedding: faceDataRef.current.embedding,
      });
    } catch {
      /* non-fatal */
    }
  };

  const handleSubmit = async () => {
    if (preview) {
      setShowValidation(true);
      setError("Đây là chế độ xem trước. Form sẽ không ghi dữ liệu.");
      return;
    }
    if (closed) {
      setError("Form đã đóng, không nhận thêm phản hồi.");
      return;
    }
    if (submitting) return;
    const currentInvalid = getInvalidQuestions();
    if (currentInvalid.length > 0) {
      setShowValidation(true);
      const firstId = currentInvalid[0];
      setTimeout(() => scrollToQuestionCard(firstId), 100);
      return;
    }
    if (!survey) return;

    // Block accidental double-submit when a live check confirmed an active paid/registered duplicate
    for (const q of questions) {
      if (!isQuestionVisible(q)) continue;
      const kind = duplicateCheckMap.get(q.id);
      if (!kind) continue;
      const ds = dupStatesRef.current[q.id];
      const norm = normalizeDuplicateValue(answers[q.id], kind);
      if (
        ds?.state === "duplicate" &&
        norm &&
        ds.normalizedValue === norm &&
        (ds.status === "paid" || ds.status === "registered")
      ) {
        setError(ds.message);
        const blockingId = q.id;
        setTimeout(() => {
          scrollToQuestionCard(blockingId);
        }, 50);
        return;
      }
    }

    cancelPendingDuplicateRequests();
    setSubmitting(true);
    setError(null);

    const normalized: Record<string, string | number | number[]> = {};
    for (const [qId, val] of Object.entries(answers)) {
      if (isChoiceOtherKey(qId)) {
        const baseId = qId.slice(0, -CHOICE_OTHER_SUFFIX.length);
        const baseQ = questions.find((x) => x.id === baseId);
        const trimmedOther = typeof val === "string" ? val.trim() : "";
        if (
          baseQ &&
          baseQ.type === "choice" &&
          trimmedOther &&
          isChoiceOtherEnabled(survey?.checkin_theme, baseId) &&
          isChoiceOtherSelected(answers[baseId], baseQ.options)
        ) {
          normalized[qId] = trimmedOther;
        }
        continue;
      }
      const q = questions.find((x) => x.id === qId);
      const normVal = q ? normalizeAnswer(val, q.type) : val;
      normalized[qId] =
        q && isUppercaseTextFieldQuestion(q) && typeof normVal === "string"
          ? normalizeUppercaseVietnamese(normVal)
          : normVal;
    }

    if (survey.prize_campaign_id) {
      try {
        const response = await fetch(`/api/prize-draw/${survey.prize_campaign_id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "register", answers: normalized }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Không đăng ký được lượt quay.");
        localStorage.removeItem(DRAFT_KEY(surveyId));
        setSubmitted(true);
        onSubmitted?.({ paymentRequired: false });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Mất kết nối. Vui lòng thử lại trên thiết bị này.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const allowCheckin = isCheckinForm(survey);

    let emailAnswer = "";
    let nameAnswer = findAttendeeName(normalized, questions);
    for (const [key, val] of Object.entries(normalized)) {
      if (isChoiceOtherKey(key)) continue;
      const s = String(val ?? "").trim();
      if (!emailAnswer && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) emailAnswer = s;
      else if (!nameAnswer && typeof val === "string" && val.length > 1 && val.length < 50 && !/[@\d]/.test(val)) {
        nameAnswer = val;
      }
    }

    let hallValue: string | null = null;
    const hallQ = allowCheckin ? questions.find((q) => q.is_hall_selector && q.type === "choice") : null;
    if (hallQ) {
      const ans = normalized[hallQ.id];
      const idx = Array.isArray(ans) ? ans[0] : ans;
      if (typeof idx === "number" && hallQ.options?.[idx]) {
        hallValue = hallQ.options[idx];
      }
    }

    // ─── Payment Method 1: Online Gateway Checkout (PayOS / VNPAY-QR) ─────────
    if (
      allowCheckin
      && paymentState
      && (paymentState.paymentMethod === "payos" || paymentState.paymentMethod === "vnpay")
    ) {
      const isVnpay = paymentState.paymentMethod === "vnpay";
      const endpoint = isVnpay ? "/api/vnpay/create-payment" : "/api/payos/create-payment";
      try {
        const paymentRes = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            surveyId: survey.id,
            answers: normalized,
            email: emailAnswer || null,
            name: nameAnswer || null,
            hall: hallValue,
            eventSlug: eventSlug || null,
          }),
        });
        const paymentResult = (await paymentRes.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          message?: string;
          responseId?: string;
          checkoutUrl?: string;
          alreadyPaid?: boolean;
          alreadyRegisteredFree?: boolean;
          paymentRequired?: boolean;
          duplicate?: boolean;
          status?: DuplicateMatchStatus;
          fieldKind?: DuplicateFieldKind;
        } | null;

        if (paymentRes.status === 409 || (!paymentRes.ok && paymentResult?.duplicate)) {
          const dupMsg =
            paymentResult?.error ||
            paymentResult?.message ||
            "Thông tin đăng ký đã tồn tại trước đó.";
          highlightServerDuplicateField(paymentResult?.fieldKind, paymentResult?.status, dupMsg);
          setError(dupMsg);
          setSubmitting(false);
          return;
        }

        if (!paymentRes.ok || !paymentResult?.ok) {
          setError(paymentResult?.error || "Không tạo được link thanh toán. Vui lòng thử lại.");
          setSubmitting(false);
          return;
        }

        if (paymentResult.responseId && faceDataRef.current && !paymentResult.duplicate) {
          void persistFaceIfNeeded(survey.id, paymentResult.responseId);
        }

        localStorage.removeItem(DRAFT_KEY(surveyId));

        // Duplicate already-paid / legacy-free email (responseId intentionally omitted for security) or 0 VND complimentary tier
        if (paymentResult.alreadyPaid || paymentResult.alreadyRegisteredFree || paymentResult.paymentRequired === false) {
          const isDup = Boolean(
            paymentResult.duplicate || paymentResult.alreadyPaid || paymentResult.alreadyRegisteredFree,
          );
          localStorage.setItem(STORAGE_KEY(surveyId), "1");
          setPendingBankTransfer(null);
          setDuplicateDetailMessage(paymentResult.message ?? null);
          setResponseId(paymentResult.responseId ?? null);
          setIsDuplicate(isDup);
          setDuplicateKind(
            !isDup
              ? "default"
              : paymentResult.alreadyRegisteredFree
                ? "free"
                : paymentResult.alreadyPaid
                  ? "paid"
                  : "default",
          );
          setSubmitted(true);
          setSubmitting(false);
          onSubmitted?.({
            responseId: paymentResult.responseId,
            duplicate: isDup,
            paymentRequired: false,
          });
          return;
        }

        if (paymentResult.checkoutUrl) {
          onSubmitted?.({
            responseId: paymentResult.responseId,
            duplicate: !!paymentResult.duplicate,
            paymentRequired: true,
          });
          window.location.assign(paymentResult.checkoutUrl);
          return;
        }

        setError(
          isVnpay
            ? "VNPAY chưa trả về link thanh toán. Vui lòng thử lại."
            : "PayOS chưa trả về link thanh toán. Vui lòng thử lại.",
        );
      } catch {
        setError("Mất kết nối tới cổng thanh toán. Vui lòng thử lại.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // ─── Payment Method 2: Bank Transfer VietQR OR Free Registration w/ Dup Check ─
    const isBankTransfer = Boolean(allowCheckin && paymentState && paymentState.paymentMethod === "bank_transfer");
    const shouldUseServerRegister = isBankTransfer || (allowCheckin && duplicateCheckMap.size > 0);

    if (shouldUseServerRegister) {
      let fallbackToLegacySubmit = false;
      try {
        const regRes = await fetch(`/api/public/surveys/${survey.id}/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            answers: normalized,
            email: emailAnswer || null,
            name: nameAnswer || null,
            hall: hallValue,
          }),
        });

        if (!isBankTransfer && (regRes.status === 404 || regRes.status === 503)) {
          fallbackToLegacySubmit = true;
        } else {
          const regResult = (await regRes.json().catch(() => null)) as {
            ok?: boolean;
            error?: string;
            message?: string;
            duplicate?: boolean;
            status?: DuplicateMatchStatus;
            fieldKind?: DuplicateFieldKind;
            alreadyPaid?: boolean;
            alreadyRegisteredFree?: boolean;
            responseId?: string;
            paymentMethod?: PaymentMethod | null;
            paymentRequired?: boolean;
            paymentStatus?: "not_required" | "pending";
            paymentAmount?: number | null;
            itemName?: string | null;
            transferContent?: string | null;
            bankInfo?: NormalizedBankTransferInfo | null;
            isEarlyBird?: boolean;
          } | null;

          if (regRes.status === 409 || (!regRes.ok && regResult?.duplicate)) {
            const dupMsg =
              regResult?.error ||
              regResult?.message ||
              "Thông tin đăng ký đã tồn tại trước đó.";
            highlightServerDuplicateField(regResult?.fieldKind, regResult?.status, dupMsg);
            setError(dupMsg);
            setSubmitting(false);
            return;
          }

          if (!regRes.ok || !regResult?.ok) {
            setError(regResult?.error || "Gửi đăng ký thất bại. Vui lòng thử lại.");
            setSubmitting(false);
            return;
          }

          if (regResult.duplicate) {
            localStorage.removeItem(DRAFT_KEY(surveyId));
            localStorage.setItem(STORAGE_KEY(surveyId), "1");
            setPendingBankTransfer(null);
            setResponseId(null);
            setIsDuplicate(true);
            setDuplicateKind(
              regResult.status === "paid"
                ? "paid"
                : regResult.status === "pending"
                  ? "pending"
                  : regResult.alreadyRegisteredFree || regResult.status === "registered"
                    ? "free"
                    : "default",
            );
            setDuplicateDetailMessage(regResult.message ?? null);
            setSubmitted(true);
            setSubmitting(false);
            onSubmitted?.({ duplicate: true, paymentRequired: false });
            return;
          }

          if (regResult.responseId && faceDataRef.current) {
            void persistFaceIfNeeded(survey.id, regResult.responseId);
          }

          localStorage.removeItem(DRAFT_KEY(surveyId));
          localStorage.setItem(STORAGE_KEY(surveyId), "1");

          if (regResult.paymentStatus === "pending") {
            const resolvedAmt =
              typeof regResult.paymentAmount === "number"
                ? regResult.paymentAmount
                : (paymentState?.resolvedAmount ?? 0);
            setPendingBankTransfer({
              amount: resolvedAmt,
              itemName: regResult.itemName || paymentState?.itemName || "Vé tham dự",
              transferContent: regResult.transferContent || liveTransferContent || "Dang ky tham du",
              bankInfo: regResult.bankInfo ?? paymentState?.bankInfo ?? null,
              isEarlyBird: Boolean(
                paymentState?.selectedTierInfo
                  ? paymentState.selectedTierInfo.isEarlyBirdActive
                  : regResult.isEarlyBird &&
                      paymentState?.resolvedAfterDeadlineAmount !== null &&
                      paymentState?.resolvedAfterDeadlineAmount !== resolvedAmt,
              ),
              deadlineLabel: paymentState?.deadlineLabel ?? null,
              afterDeadlineAmount: paymentState?.resolvedAfterDeadlineAmount ?? null,
              email: emailAnswer || null,
            });
            // Never expose check-in QR until payment is confirmed!
            setResponseId(null);
            setIsDuplicate(false);
            setDuplicateKind("default");
            setDuplicateDetailMessage(null);
            setSubmitted(true);
            setSubmitting(false);
            onSubmitted?.({
              responseId: regResult.responseId,
              duplicate: false,
              paymentRequired: true,
            });
            return;
          }

          // Free registration or 0 VND complimentary tier — server already sent check-in email in-process
          setPendingBankTransfer(null);
          setResponseId(regResult.responseId ?? null);
          setIsDuplicate(false);
          setDuplicateKind("default");
          setDuplicateDetailMessage(null);
          setSubmitted(true);
          setSubmitting(false);
          onSubmitted?.({
            responseId: regResult.responseId,
            duplicate: false,
            paymentRequired: false,
          });
          return;
        }
      } catch {
        if (isBankTransfer) {
          setError("Mất kết nối. Vui lòng thử lại.");
          setSubmitting(false);
          return;
        }
        fallbackToLegacySubmit = true;
      }

      if (!fallbackToLegacySubmit) {
        setSubmitting(false);
        return;
      }
    }

    const result = await submitSurveyResponse(
      survey.id,
      normalized,
      allowCheckin ? emailAnswer || null : null,
      allowCheckin ? hallValue : null,
    );
    if (result.ok) {
      if (allowCheckin) localStorage.setItem(STORAGE_KEY(surveyId), "1");
      localStorage.removeItem(DRAFT_KEY(surveyId));
      setPendingBankTransfer(null);
      setDuplicateDetailMessage(null);
      setResponseId(result.responseId ?? null);
      setIsDuplicate(!!result.duplicate);
      setDuplicateKind("default");
      setSubmitted(true);
      onSubmitted?.({
        responseId: result.responseId,
        duplicate: !!result.duplicate,
        paymentRequired: false,
      });

      if (allowCheckin && result.responseId && faceDataRef.current && !result.duplicate) {
        void persistFaceIfNeeded(survey.id, result.responseId);
      }

      // Send email only for NEW registrations; email_status is persisted strictly server-side.
      if (allowCheckin && result.responseId && emailAnswer && !result.duplicate) {
        void fetch("/api/send-checkin-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ responseId: result.responseId }),
        }).catch(() => undefined);
      }
    } else {
      setError("Gửi thất bại. Vui lòng thử lại.");
    }
    setSubmitting(false);
  };

  // Surface styling tokens (avoid globals.css !important clobbered classes in dark embedded mode)
  const cardSurfaceStyle: React.CSSProperties | undefined = isDark
    ? {
        backgroundColor: "rgba(15, 23, 42, 0.72)",
        borderColor: "rgba(148, 163, 184, 0.24)",
        color: "#f1f5f9",
      }
    : undefined;
  const inputSurfaceStyle: React.CSSProperties | undefined = isDark
    ? {
        backgroundColor: "rgba(15, 23, 42, 0.9)",
        borderColor: "rgba(148, 163, 184, 0.3)",
        color: "#f8fafc",
      }
    : undefined;

  // ─── Loading ────────────────────────────────────────────────────────────────
  if (loading) {
    if (embedded) {
      return (
        <div className="w-full space-y-4">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="rounded-2xl p-5 border animate-pulse"
              style={
                isDark
                  ? { backgroundColor: "rgba(15, 23, 42, 0.55)", borderColor: "rgba(148, 163, 184, 0.2)" }
                  : { backgroundColor: "#ffffff", borderColor: "#e2e8f0" }
              }
            >
              <div className="h-4 w-2/3 rounded mb-4" style={{ backgroundColor: isDark ? "rgba(148,163,184,0.25)" : "#e2e8f0" }} />
              <div className="h-11 rounded-xl" style={{ backgroundColor: isDark ? "rgba(148,163,184,0.16)" : "#f1f5f9" }} />
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className="min-h-dvh bg-slate-50">
        <div className="max-w-lg mx-auto px-4 py-8">
          <div className="mb-8">
            <div className="h-10 w-32 mx-auto bg-slate-200 rounded-lg animate-pulse mb-4" />
            <div className="h-7 w-3/4 bg-slate-200 rounded-lg animate-pulse mb-2" />
            <div className="h-4 w-24 bg-slate-200 rounded animate-pulse" />
          </div>
          <div className="flex flex-col gap-5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 animate-pulse">
                <div className="h-4 w-2/3 bg-slate-200 rounded mb-4" />
                <div className="h-12 bg-slate-100 rounded-xl mb-2" />
                <div className="h-12 bg-slate-100 rounded-xl" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ─── Not found ──────────────────────────────────────────────────────────────
  if (notFound) {
    return (
      <div
        className={
          embedded
            ? "rounded-2xl border p-8 text-center"
            : "min-h-dvh bg-slate-50 flex flex-col items-center justify-center px-4 text-center"
        }
        style={embedded ? cardSurfaceStyle : undefined}
      >
        <div className="text-4xl mb-3">📋</div>
        <h1 className="text-xl font-bold mb-2" style={{ color: isDark ? "#f8fafc" : "#1e293b" }}>
          Không tìm thấy khảo sát
        </h1>
        <p className="text-sm" style={{ color: isDark ? "#cbd5e1" : "#64748b" }}>
          Link không hợp lệ hoặc khảo sát đã bị xoá.
        </p>
      </div>
    );
  }

  // ─── Closed ────────────────────────────────────────────────────────────────
  if (closed) {
    return (
      <div
        className={
          embedded
            ? "rounded-2xl border p-8 text-center"
            : "min-h-dvh bg-slate-50 flex flex-col items-center justify-center px-4 text-center"
        }
        style={embedded ? cardSurfaceStyle : undefined}
      >
        <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 text-2xl mb-4">
          🔒
        </div>
        <h1 className="text-xl font-bold mb-2" style={{ color: isDark ? "#f8fafc" : "#1e293b" }}>
          Form đã đóng
        </h1>
        <p className="text-sm max-w-md mx-auto" style={{ color: isDark ? "#cbd5e1" : "#64748b" }}>
          {survey?.title ? `“${survey.title}” đã` : "Form này đã"} ngừng nhận phản hồi. Vui lòng liên hệ Ban tổ chức nếu cần hỗ trợ.
        </p>
      </div>
    );
  }

  // ─── Thank you ─────────────────────────────────────────────────────────────
  if (submitted) {
    return (
      <ThankYouScreen
        survey={survey}
        accent={accent}
        responseId={responseId}
        isDuplicate={isDuplicate}
        duplicateKind={duplicateKind}
        duplicateDetailMessage={duplicateDetailMessage}
        pendingBankTransfer={pendingBankTransfer}
        allowCheckin={isCheckinForm(survey)}
        embedded={embedded}
        isDark={isDark}
        onSubmitAnother={() => {
          setAnswers({});
          setResponseId(null);
          setIsDuplicate(false);
          setDuplicateKind("default");
          setDuplicateDetailMessage(null);
          setPendingBankTransfer(null);
          cancelPendingDuplicateRequests();
          dupStatesRef.current = {};
          setDupStates({});
          setSubmitted(false);
        }}
      />
    );
  }

  // ─── Survey form ───────────────────────────────────────────────────────────
  const invalidIds = showValidation ? new Set(getInvalidQuestions()) : new Set<string>();

  const visibleAnswerable = questions.filter(
    (q) => q.type !== "section" && q.type !== "image_banner" && isQuestionVisible(q),
  );
  const answeredCount = visibleAnswerable.filter((q) => {
    const a = answers[q.id];
    if (a === undefined || a === "") return false;
    if (Array.isArray(a) && a.length === 0) return false;
    return true;
  }).length;
  const totalAnswerable = visibleAnswerable.length;
  const progressPct = totalAnswerable > 0 ? (answeredCount / totalAnswerable) * 100 : 0;

  const submitLabel = (() => {
    if (submitting) {
      if (paymentState && paymentState.resolvedAmount !== 0) {
        return paymentState.paymentMethod === "bank_transfer"
          ? "Đang gửi đăng ký..."
          : "Đang tạo thanh toán...";
      }
      return "Đang gửi...";
    }
    if (paymentState) {
      if (paymentState.resolvedAmount === 0) return "Hoàn tất đăng ký (Miễn phí)";
      if (paymentState.paymentMethod === "bank_transfer") return "Hoàn tất đăng ký";
      return paymentState.resolvedAmount !== null && paymentState.resolvedAmount > 0
        ? `Tiếp tục thanh toán · ${formatVnd(paymentState.resolvedAmount)}`
        : "Tiếp tục thanh toán";
    }
    if (survey?.form_type === "poster_scoring") return "Gửi điểm";
    return embedded ? "Hoàn tất đăng ký" : "Gửi khảo sát";
  })();

  const renderTmhTaxLookupStatus = () => {
    if (!tmhTaxCode || !tmhTaxLookup || tmhTaxLookup.code !== tmhTaxCode) return null;
    const { result } = tmhTaxLookup;
    const base = "mt-1.5 flex items-start gap-1.5 text-xs font-medium";
    if (result.kind === "loading") {
      return (
        <p className={`${base} ${isDark ? "text-slate-300" : "text-slate-500"}`} aria-live="polite">
          <Loader2 size={13} className="mt-px shrink-0 animate-spin" />
          <span>Đang tra cứu mã số thuế...</span>
        </p>
      );
    }
    if (result.kind === "found") {
      const inactive = result.status && !/dang hoat dong|đang hoạt động/i.test(result.status);
      return (
        <p className={`${base} ${inactive ? "text-amber-600" : "text-emerald-600"}`} aria-live="polite">
          {inactive ? (
            <AlertTriangle size={13} className="mt-px shrink-0" />
          ) : (
            <CheckCircle2 size={13} className="mt-px shrink-0" />
          )}
          <span>
            {result.name}
            {inactive ? ` · Trạng thái: ${result.status}` : ""}. Đã tự điền tên và địa chỉ đơn vị bên dưới,
            Quý đại biểu vui lòng kiểm tra lại. Hóa đơn điện tử sẽ gửi về email đã đăng ký.
          </span>
        </p>
      );
    }
    const message =
      result.kind === "not_found"
        ? "Không tìm thấy mã số thuế này. Vui lòng kiểm tra lại hoặc tự nhập tên và địa chỉ đơn vị."
        : result.kind === "invalid"
          ? "Mã số thuế không hợp lệ. Vui lòng kiểm tra lại."
          : result.kind === "rate_limited"
            ? "Hệ thống tra cứu đang bận. Vui lòng tự nhập tên và địa chỉ đơn vị, hoặc thử lại sau ít phút."
            : "Chưa tra cứu được mã số thuế lúc này. Vui lòng tự nhập tên và địa chỉ đơn vị.";
    return (
      <p className={`${base} text-amber-600`} aria-live="polite">
        <AlertCircle size={13} className="mt-px shrink-0" />
        <span>{message}</span>
      </p>
    );
  };

  const renderDuplicateFeedback = (q: SurveyQuestion) => {
    if (preview || !duplicateCheckMap.has(q.id)) return null;
    const ds = dupStates[q.id];
    if (!ds || ds.state === "idle") return null;

    if (ds.state === "checking") {
      return (
        <div
          data-duplicate-feedback="checking"
          className="mt-2 flex items-center gap-1.5 text-xs font-medium"
          style={{ color: isDark ? "#94a3b8" : "#64748b" }}
        >
          <Loader2 size={13} className="shrink-0 animate-spin" />
          <span>Đang kiểm tra trùng lặp...</span>
        </div>
      );
    }

    if (ds.state === "clear") {
      return (
        <div
          data-duplicate-feedback="clear"
          className="mt-2 flex items-center gap-1.5 text-xs font-medium"
          style={{ color: isDark ? "#34d399" : "#059669" }}
        >
          <CheckCircle2 size={13} className="shrink-0" />
          <span>Hợp lệ</span>
        </div>
      );
    }

    if (ds.status === "pending") {
      const isOnlineGateway =
        paymentState?.paymentMethod === "payos" || paymentState?.paymentMethod === "vnpay";
      const canResumeOnline = isOnlineGateway && ds.fieldKind === "email";
      const gatewayName = paymentState?.paymentMethod === "vnpay" ? "VNPAY" : "PayOS";
      return (
        <div
          role="status"
          data-duplicate-feedback="pending"
          className="mt-2.5 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs leading-5"
          style={
            isDark
              ? {
                  backgroundColor: "rgba(120, 53, 15, 0.35)",
                  borderColor: "rgba(251, 191, 36, 0.45)",
                  color: "#fde68a",
                }
              : {
                  backgroundColor: "#fffbeb",
                  borderColor: "#fde68a",
                  color: "#92400e",
                }
          }
        >
          <AlertTriangle
            size={15}
            className="mt-0.5 shrink-0"
            style={{ color: isDark ? "#fbbf24" : "#d97706" }}
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-semibold">{ds.message}</p>
            <p className="opacity-90">
              {canResumeOnline
                ? `Bạn vẫn có thể bấm Tiếp tục thanh toán để mở lại link ${gatewayName} cho đăng ký trước đó.`
                : "Nếu bạn đã chuyển khoản, vui lòng chờ Ban tổ chức xác nhận thay vì tạo đăng ký mới."}
            </p>
          </div>
        </div>
      );
    }

    return (
      <div
        role="alert"
        data-duplicate-feedback={ds.status}
        className="mt-2.5 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs leading-5"
        style={
          isDark
            ? {
                backgroundColor: "rgba(127, 29, 29, 0.38)",
                borderColor: "rgba(248, 113, 113, 0.55)",
                color: "#fecaca",
              }
            : {
                backgroundColor: "#fef2f2",
                borderColor: "#fecaca",
                color: "#b91c1c",
              }
        }
      >
        <AlertCircle
          size={15}
          className="mt-0.5 shrink-0"
          style={{ color: isDark ? "#f87171" : "#dc2626" }}
        />
        <p className="min-w-0 flex-1 font-semibold">{ds.message}</p>
      </div>
    );
  };

  const formInner = (
    <>
      {/* Compact inline progress bar for embedded mode */}
      {embedded && !hideProgressBar && totalAnswerable > 0 && (
        <div className="mb-5">
          <div className="flex items-center justify-between mb-1.5 text-xs">
            <span style={{ color: isDark ? "#cbd5e1" : "#475569" }} className="font-medium">
              Tiến độ hoàn thành
            </span>
            <span className="tabular-nums" style={{ color: accent }}>
              <span className="font-bold">{answeredCount}</span>
              <span style={{ color: isDark ? "#94a3b8" : "#64748b" }}> / {totalAnswerable}</span>
            </span>
          </div>
          <div
            className="h-1.5 rounded-full overflow-hidden"
            style={{ backgroundColor: isDark ? "rgba(148, 163, 184, 0.2)" : "#e2e8f0" }}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%`, background: accent }}
            />
          </div>
        </div>
      )}

      {/* Header */}
      {!hideHeader && (
        <div className={embedded ? "mb-5" : "mb-8 animate-in fade-in slide-in-from-top-2 duration-200"}>
          {!embedded && (quizLogo || quizBrand) && (
            <div className="flex justify-center mb-4">
              {quizLogo ? (
                <img src={quizLogo} alt={quizBrand ?? ""} className="h-10 max-w-[200px] object-contain" />
              ) : (
                <span className="text-base font-semibold text-slate-600">{quizBrand}</span>
              )}
            </div>
          )}
          {survey!.banner_url && (
            <img
              src={survey!.banner_url}
              alt=""
              className="w-full rounded-2xl mb-5 object-cover border border-slate-100"
              style={{ maxHeight: 200 }}
            />
          )}
          <h2 className="text-2xl font-bold" style={{ color: isDark ? "#f8fafc" : "#1e293b" }}>
            {survey!.title}
          </h2>
          {survey!.checkin_theme?.description?.trim() && (
            <div
              className="mt-3 rounded-2xl border px-4 py-3.5 text-sm leading-6 whitespace-pre-line break-words"
              style={
                isDark
                  ? {
                      backgroundColor: "rgba(15, 23, 42, 0.68)",
                      borderColor: "rgba(148, 163, 184, 0.25)",
                      color: "#cbd5e1",
                    }
                  : {
                      backgroundColor: "#ffffff",
                      borderColor: "#e2e8f0",
                      color: "#475569",
                    }
              }
            >
              {survey!.checkin_theme.description.trim()}
            </div>
          )}
        </div>
      )}

      {/* Questions */}
      <div className="flex flex-col gap-4 sm:gap-5">
        {questions.map((q) => {
          if (!isQuestionVisible(q)) return null;

          const isInvalid = invalidIds.has(q.id);
          const dupStateForQ = dupStates[q.id];
          const isBlockingDuplicate =
            dupStateForQ?.state === "duplicate" &&
            (dupStateForQ.status === "paid" || dupStateForQ.status === "registered");
          const isEmailField = q.type === "text" && isEmailFieldQuestion(q);
          const isUppercaseField = q.type === "text" && isUppercaseTextFieldQuestion(q);
          const rawTextVal = typeof answers[q.id] === "string" ? (answers[q.id] as string) : "";
          const emailFormatError = isEmailField
            ? validateEmailField(rawTextVal, q.required)
            : null;
          const showInlineEmailError =
            isEmailField &&
            Boolean(emailFormatError) &&
            !isInvalid &&
            (touchedFields[q.id] || (rawTextVal.trim().length > 0 && /\s/.test(rawTextVal.trim())));

          if (q.type === "section") {
            const sectionBody = q.options?.[0]?.trim() || "";
            const hasMultilineBody = sectionBody.includes("\n");
            return (
              <div
                key={q.id}
                data-question-id={q.id}
                className={
                  hasMultilineBody
                    ? "rounded-2xl border p-5 shadow-sm"
                    : "pt-4 pb-1"
                }
                style={
                  hasMultilineBody
                    ? isDark
                      ? {
                          backgroundColor: "rgba(30, 41, 59, 0.72)",
                          borderColor: "rgba(148, 163, 184, 0.28)",
                        }
                      : {
                          backgroundColor: "#f8fafc",
                          borderColor: "#cbd5e1",
                        }
                    : undefined
                }
              >
                <h3
                  className="text-base sm:text-lg font-bold whitespace-pre-line break-words leading-snug"
                  style={{ color: isDark ? "#f8fafc" : "#1e293b" }}
                >
                  {q.text}
                </h3>
                {sectionBody && (
                  <p
                    className="text-sm mt-2 leading-6 whitespace-pre-line break-words"
                    style={{ color: isDark ? "#cbd5e1" : "#334155" }}
                  >
                    {sectionBody}
                  </p>
                )}
                {!hasMultilineBody && (
                  <div
                    className="mt-3 h-px"
                    style={{ backgroundColor: isDark ? "rgba(148, 163, 184, 0.25)" : "#e2e8f0" }}
                  />
                )}
              </div>
            );
          }

          if (q.type === "image_banner") {
            return (
              <div key={q.id}>
                {q.text && (
                  <img
                    src={q.text}
                    alt={q.options?.[0] ?? ""}
                    loading="lazy"
                    className="w-full rounded-2xl object-cover border border-slate-100"
                    style={{ maxHeight: 240 }}
                  />
                )}
                {q.options?.[0] && (
                  <p className="text-xs text-center mt-2" style={{ color: isDark ? "#cbd5e1" : "#475569" }}>
                    {q.options[0]}
                  </p>
                )}
              </div>
            );
          }

          return (
            <div
              key={q.id}
              data-question-id={q.id}
              className={`scroll-mt-20 rounded-2xl p-4 sm:p-5 shadow-sm border transition-colors ${
                isDark
                  ? ""
                  : isInvalid || isBlockingDuplicate
                    ? "border-red-300 bg-red-50/50"
                    : "bg-white border-slate-100"
              }`}
              style={
                isDark
                  ? {
                      ...cardSurfaceStyle,
                      ...(isInvalid || isBlockingDuplicate
                        ? { borderColor: "#f87171", backgroundColor: "rgba(127, 29, 29, 0.25)" }
                        : {}),
                    }
                  : undefined
              }
            >
              <div className="mb-4">
                <p
                  className="text-sm font-semibold leading-snug"
                  style={{ color: isDark ? "#f1f5f9" : "#1e293b" }}
                >
                  {q.text}
                  {q.required && <span className="text-red-500 ml-1">*</span>}
                </p>
              </div>

              {isInvalid && (
                <div className="flex items-center gap-1.5 mb-3 text-red-500" data-question-error={q.id}>
                  <AlertCircle size={13} className="shrink-0" />
                  <span className="text-xs font-medium">
                    {getQuestionValidationError(q) || "Vui lòng trả lời câu hỏi này"}
                  </span>
                </div>
              )}

              {/* Rating */}
              {q.type === "rating" && (
                <div className="flex items-center gap-2 justify-center">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const val = (answers[q.id] as number) ?? 0;
                    return (
                      <button
                        type="button"
                        key={star}
                        onClick={() => setAnswer(q.id, star)}
                        className="text-3xl transition-transform active:scale-90"
                        style={{ filter: star <= val ? "none" : "grayscale(1) opacity(0.3)" }}
                      >
                        ⭐
                      </button>
                    );
                  })}
                  {answers[q.id] && (
                    <span className="text-sm font-bold ml-2 text-emerald-600">{answers[q.id]}/5</span>
                  )}
                </div>
              )}

              {/* NPS */}
              {q.type === "nps" && (() => {
                const maxVal = parseInt(q.options?.[2] ?? "10", 10) || 10;
                const labelMin = q.options?.[0] || "Không khuyến nghị";
                const labelMax = q.options?.[1] || "Rất khuyến nghị";
                return (
                  <div>
                    <div
                      className="grid gap-1 sm:gap-1.5"
                      style={{ gridTemplateColumns: `repeat(${maxVal + 1}, minmax(0, 1fr))` }}
                    >
                      {Array.from({ length: maxVal + 1 }, (_, n) => n).map((n) => {
                        const val = answers[q.id] as number;
                        const isSelected = val === n;
                        const pct = maxVal > 0 ? n / maxVal : 0;
                        const color = pct <= 0.6 ? "#dc2626" : pct <= 0.8 ? "#b45309" : "#059669";
                        return (
                          <button
                            type="button"
                            key={n}
                            onClick={() => setAnswer(q.id, n)}
                            className="aspect-square min-w-0 rounded-lg text-xs sm:text-sm font-bold transition-all active:scale-90 flex items-center justify-center"
                            style={{
                              background: isSelected ? color : isDark ? "rgba(30, 41, 59, 0.9)" : "#f1f5f9",
                              color: isSelected ? "#ffffff" : isDark ? "#cbd5e1" : "#64748b",
                              border: `1px solid ${isSelected ? color : isDark ? "rgba(148,163,184,0.28)" : "#e2e8f0"}`,
                            }}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>
                    <div
                      className="flex justify-between text-[10px] mt-1.5 px-0.5"
                      style={{ color: isDark ? "#94a3b8" : "#475569" }}
                    >
                      <span>{labelMin}</span>
                      <span>{labelMax}</span>
                    </div>
                  </div>
                );
              })()}

              {/* Choice */}
              {q.type === "choice" && (() => {
                const isTierQuestion = Boolean(
                  paymentState &&
                    paymentState.pricingMode === "by_choice" &&
                    paymentState.tierQuestionId === q.id,
                );
                const optionTiers = isTierQuestion
                  ? (q.options ?? []).map((opt, oi) =>
                      getTierPricingInfo(paymentState!.config, String(oi), pricingNowMs, opt),
                    )
                  : [];
                const anyEarlyBirdDiff = optionTiers.some((t) => t?.hasEarlyBirdDiff);
                const choiceStyleFromTheme = survey?.checkin_theme?.choiceDisplayStyles?.[q.id];
                const useTierDropdown = Boolean(
                  isTierQuestion &&
                    !q.allow_multiple &&
                    (paymentState?.config.tierDisplayStyle === "dropdown" ||
                      choiceStyleFromTheme === "dropdown"),
                );
                const useChoiceDropdown = Boolean(
                  !isTierQuestion &&
                    !q.allow_multiple &&
                    choiceStyleFromTheme === "dropdown",
                );
                const rawSelected = answers[q.id];
                const singleSelected = Array.isArray(rawSelected) ? rawSelected[0] : rawSelected;
                const selectedChoiceIdx =
                  singleSelected !== undefined &&
                  singleSelected !== null &&
                  singleSelected !== "" &&
                  Number.isInteger(Number(singleSelected)) &&
                  Number(singleSelected) >= 0 &&
                  Number(singleSelected) < (q.options?.length ?? 0)
                    ? Number(singleSelected)
                    : null;
                const selectedTierIdx = selectedChoiceIdx;
                const selectedDropdownTierInfo =
                  useTierDropdown && selectedTierIdx !== null
                    ? optionTiers[selectedTierIdx] ?? null
                    : null;
                const selectedDropdownColor =
                  selectedChoiceIdx !== null
                    ? CHOICE_COLORS[selectedChoiceIdx % CHOICE_COLORS.length]
                    : accent;
                const allowOtherInput = Boolean(
                  isChoiceOtherEnabled(survey?.checkin_theme, q.id) &&
                    (q.options?.length ?? 0) > 0,
                );
                const otherOptionIdx = allowOtherInput ? getChoiceOtherOptionIndex(q.options) : -1;
                const otherSelected =
                  allowOtherInput && isChoiceOtherSelected(answers[q.id], q.options);
                const otherKey = choiceOtherKey(q.id);
                const otherText =
                  typeof answers[otherKey] === "string" ? (answers[otherKey] as string) : "";
                const otherOptionLabel =
                  otherOptionIdx >= 0 ? (q.options?.[otherOptionIdx] ?? "Khác") : "Khác";
                const isOtherMissing = Boolean(
                  showValidation && q.required && otherSelected && !otherText.trim(),
                );

                return (
                  <div className="flex flex-col gap-2.5">
                    {q.allow_multiple && (
                      <p className="text-[11px] text-cyan-600 mb-0.5 flex items-center gap-1.5 font-medium">
                        <ListChecks size={12} /> Có thể chọn nhiều đáp án
                      </p>
                    )}

                    {isTierQuestion && anyEarlyBirdDiff && paymentState?.deadlineDateStr && (
                      <div
                        className="mb-1 flex flex-wrap items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold"
                        style={
                          paymentState.earlyBirdActive
                            ? isDark
                              ? {
                                  backgroundColor: "rgba(16, 185, 129, 0.18)",
                                  borderColor: "rgba(52, 211, 153, 0.35)",
                                  color: "#6ee7b7",
                                }
                              : {
                                  backgroundColor: "#ecfdf5",
                                  borderColor: "#a7f3d0",
                                  color: "#065f46",
                                }
                            : isDark
                              ? {
                                  backgroundColor: "rgba(120, 53, 15, 0.28)",
                                  borderColor: "rgba(251, 191, 36, 0.35)",
                                  color: "#fde68a",
                                }
                              : {
                                  backgroundColor: "#fffbeb",
                                  borderColor: "#fde68a",
                                  color: "#92400e",
                                }
                        }
                      >
                        {paymentState.earlyBirdActive ? (
                          <>
                            <Sparkles size={13} className="shrink-0" />
                            <span>
                              {paymentState.deadlineLabel &&
                              /ưu đãi đăng ký sớm/i.test(paymentState.deadlineLabel)
                                ? `Đang áp dụng ${paymentState.deadlineLabel.charAt(0).toLowerCase()}${paymentState.deadlineLabel.slice(1)}`
                                : `Đang áp dụng ưu đãi đăng ký sớm${paymentState.deadlineLabel ? ` (${paymentState.deadlineLabel})` : ""}`}
                            </span>
                          </>
                        ) : (
                          <>
                            <Clock size={13} className="shrink-0" />
                            <span>
                              Áp dụng mức phí từ ngày {paymentState.deadlineDateStr}
                            </span>
                          </>
                        )}
                      </div>
                    )}

                    {useTierDropdown ? (
                      <div className="flex flex-col gap-3">
                        <select
                          aria-label={q.text}
                          data-tier-dropdown={q.id}
                          value={selectedTierIdx !== null ? String(selectedTierIdx) : ""}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            if (nextVal === "") {
                              clearAnswer(q.id);
                              if (allowOtherInput) clearAnswer(otherKey);
                            } else {
                              const nextIdx = Number(nextVal);
                              setAnswer(q.id, nextIdx);
                              if (allowOtherInput && nextIdx !== otherOptionIdx) {
                                clearAnswer(otherKey);
                              }
                            }
                          }}
                          style={{
                            ...inputSurfaceStyle,
                            colorScheme: isDark ? "dark" : "light",
                            borderColor:
                              selectedTierIdx !== null
                                ? selectedDropdownColor
                                : isDark
                                  ? "rgba(148, 163, 184, 0.35)"
                                  : "#cbd5e1",
                          }}
                          className="w-full min-h-[44px] min-w-0 cursor-pointer rounded-xl border px-3.5 py-2.5 text-base font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/20 sm:py-3 sm:text-sm"
                        >
                          <option value="">-- Chọn gói / hình thức tham dự --</option>
                          {(q.options ?? []).map((opt, oi) => {
                            const tierInfo = optionTiers[oi];
                            const priceSuffix =
                              tierInfo && Number.isFinite(tierInfo.activeAmount)
                                ? ` — ${tierInfo.activeAmount === 0 ? "Miễn phí" : formatVnd(tierInfo.activeAmount)}`
                                : "";
                            return (
                              <option key={oi} value={String(oi)}>
                                {opt}
                                {priceSuffix}
                              </option>
                            );
                          })}
                        </select>

                        {selectedTierIdx !== null && selectedDropdownTierInfo ? (
                          <motion.div
                            key={`${q.id}-tier-detail-${selectedTierIdx}`}
                            data-tier-dropdown-detail={q.id}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.18 }}
                            className="flex flex-col gap-2.5 rounded-xl border p-4"
                            style={{
                              backgroundColor: isDark
                                ? "rgba(15, 23, 42, 0.9)"
                                : `${selectedDropdownColor}0c`,
                              borderColor: `${selectedDropdownColor}66`,
                              boxShadow: `0 0 0 1px ${selectedDropdownColor}22`,
                            }}
                          >
                            <div className="flex w-full min-w-0 flex-wrap items-start justify-between gap-2.5">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className="text-sm font-bold leading-snug break-words"
                                    style={{ color: isDark ? "#f8fafc" : "#0f172a" }}
                                  >
                                    {(q.options ?? [])[selectedTierIdx] || selectedDropdownTierInfo.name}
                                  </span>
                                  {selectedDropdownTierInfo.badge && (
                                    <span
                                      className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                                      style={{
                                        backgroundColor: isDark
                                          ? "rgba(56, 189, 248, 0.2)"
                                          : `${accent}18`,
                                        color: isDark ? "#7dd3fc" : accent,
                                      }}
                                    >
                                      {selectedDropdownTierInfo.badge}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex shrink-0 flex-col items-end">
                                <span
                                  className="rounded-full px-3 py-1 text-xs font-bold tabular-nums"
                                  style={{
                                    backgroundColor:
                                      selectedDropdownTierInfo.activeAmount === 0
                                        ? isDark
                                          ? "rgba(16, 185, 129, 0.22)"
                                          : "#d1fae5"
                                        : isDark
                                          ? "rgba(56, 189, 248, 0.2)"
                                          : `${accent}1a`,
                                    color:
                                      selectedDropdownTierInfo.activeAmount === 0
                                        ? isDark
                                          ? "#6ee7b7"
                                          : "#047857"
                                        : isDark
                                          ? "#7dd3fc"
                                          : accent,
                                  }}
                                >
                                  {selectedDropdownTierInfo.activeAmount === 0
                                    ? "Miễn phí"
                                    : formatVnd(selectedDropdownTierInfo.activeAmount)}
                                </span>
                                {selectedDropdownTierInfo.hasEarlyBirdDiff &&
                                  selectedDropdownTierInfo.isEarlyBirdActive &&
                                  selectedDropdownTierInfo.afterDeadlineAmount >
                                    selectedDropdownTierInfo.activeAmount && (
                                    <span
                                      className="mt-0.5 text-[11px] font-medium line-through tabular-nums"
                                      style={{ color: isDark ? "#94a3b8" : "#64748b" }}
                                    >
                                      {formatVnd(selectedDropdownTierInfo.afterDeadlineAmount)}
                                    </span>
                                  )}
                              </div>
                            </div>

                            {selectedDropdownTierInfo.hasEarlyBirdDiff &&
                              paymentState?.deadlineDateStr && (
                                <div
                                  className="rounded-lg border px-3 py-2 text-xs font-medium leading-5 tabular-nums"
                                  style={{
                                    backgroundColor: isDark
                                      ? "rgba(30, 41, 59, 0.7)"
                                      : "rgba(255, 255, 255, 0.85)",
                                    borderColor: isDark
                                      ? "rgba(148, 163, 184, 0.22)"
                                      : "rgba(148, 163, 184, 0.3)",
                                    color: isDark ? "#cbd5e1" : "#475569",
                                  }}
                                >
                                  <span
                                    style={
                                      selectedDropdownTierInfo.isEarlyBirdActive
                                        ? { color: isDark ? "#6ee7b7" : "#047857", fontWeight: 700 }
                                        : undefined
                                    }
                                  >
                                    Trước {paymentState.deadlineDateStr}:{" "}
                                    {selectedDropdownTierInfo.earlyBirdAmount === 0
                                      ? "Miễn phí"
                                      : formatVnd(selectedDropdownTierInfo.earlyBirdAmount)}
                                  </span>
                                  <span className="mx-1.5 opacity-60">·</span>
                                  <span
                                    style={
                                      !selectedDropdownTierInfo.isEarlyBirdActive
                                        ? { color: isDark ? "#f8fafc" : "#0f172a", fontWeight: 700 }
                                        : undefined
                                    }
                                  >
                                    Sau {paymentState.deadlineDateStr}:{" "}
                                    {selectedDropdownTierInfo.afterDeadlineAmount === 0
                                      ? "Miễn phí"
                                      : formatVnd(selectedDropdownTierInfo.afterDeadlineAmount)}
                                  </span>
                                </div>
                              )}

                            {selectedDropdownTierInfo.benefits.length > 0 && (
                              <div className="space-y-1.5 pt-0.5">
                                <p
                                  className="text-[11px] font-bold uppercase tracking-wide"
                                  style={{ color: isDark ? "#94a3b8" : "#475569" }}
                                >
                                  Quyền lợi gói đã chọn
                                </p>
                                <ul className="space-y-1.5">
                                  {selectedDropdownTierInfo.benefits.map((benefit, bi) => (
                                    <li
                                      key={bi}
                                      className="flex items-start gap-2 text-xs leading-5"
                                      style={{ color: isDark ? "#e2e8f0" : "#334155" }}
                                    >
                                      <Check
                                        size={14}
                                        className="mt-0.5 shrink-0"
                                        style={{ color: isDark ? "#34d399" : "#059669" }}
                                      />
                                      <span className="min-w-0 flex-1 break-words">{benefit}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </motion.div>
                        ) : (
                          <div
                            data-tier-dropdown-empty={q.id}
                            className="rounded-xl border border-dashed px-3.5 py-2.5 text-xs leading-5"
                            style={{
                              backgroundColor: isDark
                                ? "rgba(15, 23, 42, 0.5)"
                                : "#f8fafc",
                              borderColor: isDark
                                ? "rgba(148, 163, 184, 0.3)"
                                : "#cbd5e1",
                              color: isDark ? "#94a3b8" : "#64748b",
                            }}
                          >
                            Chọn một gói ở danh sách trên để xem mức lệ phí và quyền lợi chi tiết.
                          </div>
                        )}
                      </div>
                    ) : useChoiceDropdown ? (
                      <select
                        aria-label={q.text}
                        data-choice-dropdown={q.id}
                        value={selectedChoiceIdx !== null ? String(selectedChoiceIdx) : ""}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          if (nextVal === "") {
                            clearAnswer(q.id);
                            if (allowOtherInput) clearAnswer(otherKey);
                          } else {
                            const nextIdx = Number(nextVal);
                            setAnswer(q.id, nextIdx);
                            if (allowOtherInput && nextIdx !== otherOptionIdx) {
                              clearAnswer(otherKey);
                            }
                          }
                        }}
                        style={{
                          ...inputSurfaceStyle,
                          colorScheme: isDark ? "dark" : "light",
                          borderColor:
                            selectedChoiceIdx !== null
                              ? selectedDropdownColor
                              : isDark
                                ? "rgba(148, 163, 184, 0.35)"
                                : "#cbd5e1",
                        }}
                        className="w-full min-h-[44px] min-w-0 cursor-pointer rounded-xl border bg-slate-50 px-3.5 py-2.5 text-base font-medium text-slate-800 transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/20 sm:py-3 sm:text-sm"
                      >
                        <option value="">-- Chọn một đáp án --</option>
                        {(q.options ?? []).map((opt, oi) => (
                          <option key={oi} value={String(oi)}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                    (q.options ?? []).map((opt, oi) => {
                      const val = answers[q.id];
                      const selectedArr = Array.isArray(val) ? val : val !== undefined ? [val as number] : [];
                      const isSelected = q.allow_multiple ? selectedArr.includes(oi) : val === oi;
                      const color = CHOICE_COLORS[oi % CHOICE_COLORS.length];
                      const tierInfo = isTierQuestion ? optionTiers[oi] : null;
                      const showRichTierCard = Boolean(
                        tierInfo &&
                          (tierInfo.hasEarlyBirdDiff ||
                            tierInfo.benefits.length > 0 ||
                            tierInfo.badge),
                      );

                      return (
                        <button
                          type="button"
                          key={oi}
                          onClick={() => {
                            if (q.allow_multiple) {
                              const current = Array.isArray(val) ? val : [];
                              const nextArr = current.includes(oi)
                                ? current.filter((v) => v !== oi)
                                : [...current, oi];
                              setAnswer(q.id, nextArr);
                              if (allowOtherInput && !nextArr.includes(otherOptionIdx)) {
                                clearAnswer(otherKey);
                              }
                            } else {
                              setAnswer(q.id, oi);
                              if (allowOtherInput && oi !== otherOptionIdx) {
                                clearAnswer(otherKey);
                              }
                            }
                          }}
                          className={`flex w-full min-w-0 text-left rounded-xl border transition-all active:scale-[0.99] ${
                            showRichTierCard
                              ? "flex-col gap-2 px-4 py-3.5"
                              : "items-center gap-3 px-4 py-3"
                          }`}
                          style={{
                            background: isSelected
                              ? `${color}18`
                              : isDark
                                ? "rgba(15, 23, 42, 0.85)"
                                : "#ffffff",
                            borderColor: isSelected
                              ? color
                              : isDark
                                ? "rgba(148, 163, 184, 0.28)"
                                : "#e2e8f0",
                            boxShadow: isSelected ? `0 0 0 1px ${color}40` : undefined,
                          }}
                        >
                          {showRichTierCard && tierInfo ? (
                            <>
                              <div className="flex w-full min-w-0 items-start justify-between gap-2.5">
                                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                  <div
                                    className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
                                    style={{
                                      background: isSelected ? color : `${color}22`,
                                      color: isSelected ? "#ffffff" : color,
                                    }}
                                  >
                                    {isSelected ? "✓" : String.fromCharCode(65 + oi)}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className="text-sm font-semibold leading-snug"
                                        style={{ color: isDark ? "#f8fafc" : "#0f172a" }}
                                      >
                                        {opt}
                                      </span>
                                      {tierInfo.badge && (
                                        <span
                                          className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                                          style={{
                                            backgroundColor: isDark
                                              ? "rgba(56, 189, 248, 0.2)"
                                              : `${accent}18`,
                                            color: isDark ? "#7dd3fc" : accent,
                                          }}
                                        >
                                          {tierInfo.badge}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex shrink-0 flex-col items-end">
                                  <span
                                    className="rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums"
                                    style={{
                                      backgroundColor:
                                        tierInfo.activeAmount === 0
                                          ? isDark
                                            ? "rgba(16, 185, 129, 0.22)"
                                            : "#d1fae5"
                                          : isDark
                                            ? "rgba(56, 189, 248, 0.2)"
                                            : `${accent}18`,
                                      color:
                                        tierInfo.activeAmount === 0
                                          ? isDark
                                            ? "#6ee7b7"
                                            : "#047857"
                                          : isDark
                                            ? "#7dd3fc"
                                            : accent,
                                    }}
                                  >
                                    {tierInfo.activeAmount === 0
                                      ? "Miễn phí"
                                      : formatVnd(tierInfo.activeAmount)}
                                  </span>
                                  {tierInfo.hasEarlyBirdDiff &&
                                    tierInfo.isEarlyBirdActive &&
                                    tierInfo.afterDeadlineAmount > tierInfo.activeAmount && (
                                      <span
                                        className="mt-0.5 text-[11px] font-medium line-through tabular-nums"
                                        style={{ color: isDark ? "#94a3b8" : "#64748b" }}
                                      >
                                        {formatVnd(tierInfo.afterDeadlineAmount)}
                                      </span>
                                    )}
                                </div>
                              </div>

                              {tierInfo.hasEarlyBirdDiff && paymentState?.deadlineDateStr && (
                                <div
                                  className="pl-9 text-[11px] font-medium leading-4 tabular-nums"
                                  style={{ color: isDark ? "#cbd5e1" : "#475569" }}
                                >
                                  <span
                                    style={
                                      tierInfo.isEarlyBirdActive
                                        ? { color: isDark ? "#6ee7b7" : "#047857", fontWeight: 700 }
                                        : undefined
                                    }
                                  >
                                    Trước {paymentState.deadlineDateStr}:{" "}
                                    {tierInfo.earlyBirdAmount === 0
                                      ? "Miễn phí"
                                      : formatVnd(tierInfo.earlyBirdAmount)}
                                  </span>
                                  <span className="mx-1.5 opacity-60">·</span>
                                  <span
                                    style={
                                      !tierInfo.isEarlyBirdActive
                                        ? { color: isDark ? "#f8fafc" : "#0f172a", fontWeight: 700 }
                                        : undefined
                                    }
                                  >
                                    Sau {paymentState.deadlineDateStr}:{" "}
                                    {tierInfo.afterDeadlineAmount === 0
                                      ? "Miễn phí"
                                      : formatVnd(tierInfo.afterDeadlineAmount)}
                                  </span>
                                </div>
                              )}

                              {tierInfo.benefits.length > 0 && (
                                <ul className="space-y-1 pl-9 pt-0.5">
                                  {tierInfo.benefits.map((benefit, bi) => (
                                    <li
                                      key={bi}
                                      className="flex items-start gap-1.5 text-xs leading-5"
                                      style={{ color: isDark ? "#cbd5e1" : "#475569" }}
                                    >
                                      <Check
                                        size={13}
                                        className="mt-1 shrink-0"
                                        style={{ color: isDark ? "#34d399" : "#059669" }}
                                      />
                                      <span className="min-w-0 flex-1 break-words">{benefit}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </>
                          ) : (
                            <>
                              <div
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold flex-shrink-0"
                                style={{ background: `${color}22`, color }}
                              >
                                {q.allow_multiple
                                  ? isSelected
                                    ? "✓"
                                    : String.fromCharCode(65 + oi)
                                  : String.fromCharCode(65 + oi)}
                              </div>
                              <span
                                className="text-sm flex-1"
                                style={{ color: isDark ? "#f1f5f9" : "#334155" }}
                              >
                                {opt}
                              </span>
                              {tierInfo && Number.isFinite(tierInfo.activeAmount) && (
                                <span
                                  className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums"
                                  style={{
                                    backgroundColor:
                                      tierInfo.activeAmount === 0
                                        ? "rgba(16, 185, 129, 0.14)"
                                        : `${accent}18`,
                                    color:
                                      tierInfo.activeAmount === 0 ? "#059669" : accent,
                                  }}
                                >
                                  {tierInfo.activeAmount === 0
                                    ? "Miễn phí"
                                    : formatVnd(tierInfo.activeAmount)}
                                </span>
                              )}
                            </>
                          )}
                        </button>
                      );
                    }))}

                    {otherSelected && (
                      <motion.div
                        key={`${q.id}-other-input`}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16 }}
                        className="mt-1 space-y-1.5"
                      >
                        <label className="block">
                          <span
                            className="mb-1 block text-xs font-semibold"
                            style={{ color: isDark ? "#cbd5e1" : "#475569" }}
                          >
                            Nhập nội dung khác ({otherOptionLabel})
                            {q.required && <span className="ml-1 text-red-500">*</span>}
                          </span>
                          <input
                            type="text"
                            data-choice-other-input={q.id}
                            value={otherText}
                            onChange={(e) => setAnswer(otherKey, e.target.value)}
                            placeholder="Nhập câu trả lời của bạn..."
                            maxLength={200}
                            style={
                              isOtherMissing
                                ? { ...inputSurfaceStyle, borderColor: "#ef4444" }
                                : inputSurfaceStyle
                            }
                            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-base text-slate-800 placeholder:text-slate-400 transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 sm:text-sm"
                          />
                        </label>
                        {isOtherMissing && (
                          <p className="flex items-center gap-1.5 text-xs font-medium text-red-500">
                            <AlertCircle size={12} />
                            Vui lòng ghi rõ nội dung cho mục &ldquo;{otherOptionLabel}&rdquo;
                          </p>
                        )}
                      </motion.div>
                    )}
                  </div>
                );
              })()}

              {/* Text — single line (or Vietnam 2-tier address / hybrid Vietnamese date / validated email) */}
              {q.type === "text" && (
                survey?.checkin_theme?.addressFieldEnabled?.[q.id] ? (
                  <VnAddressField
                    questionId={q.id}
                    value={(answers[q.id] as string) ?? ""}
                    required={q.required}
                    showValidation={showValidation}
                    isDark={isDark}
                    accentColor={accent}
                    inputSurfaceStyle={inputSurfaceStyle}
                    onChange={(formatted, complete) => {
                      setAnswer(q.id, formatted);
                      setAddressCompleteMap((prev) =>
                        prev[q.id] === complete ? prev : { ...prev, [q.id]: complete },
                      );
                    }}
                  />
                ) : isDateFieldQuestion(q) ? (
                  <VnDateField
                    questionId={q.id}
                    ariaLabel={q.text}
                    value={(answers[q.id] as string) ?? ""}
                    required={q.required}
                    outputFormat="vn"
                    disallowFuture={isBirthDateQuestion(q)}
                    showValidation={showValidation}
                    hideInlineError={isInvalid}
                    isDark={isDark}
                    accentColor={accent}
                    inputSurfaceStyle={inputSurfaceStyle}
                    onChange={(nextDate) => setAnswer(q.id, nextDate)}
                  />
                ) : (
                  <div>
                    <input
                      type={isEmailField ? "email" : "text"}
                      inputMode={isEmailField ? "email" : undefined}
                      autoComplete={isEmailField ? "email" : undefined}
                      autoCapitalize={isUppercaseField ? "characters" : undefined}
                      aria-invalid={showInlineEmailError || isInvalid || undefined}
                      value={rawTextVal}
                      onCompositionStart={() => {
                        if (isUppercaseField) composingFieldRef.current[q.id] = true;
                      }}
                      onCompositionEnd={(e) => {
                        if (!isUppercaseField) return;
                        composingFieldRef.current[q.id] = false;
                        const upper = normalizeUppercaseVietnamese(e.currentTarget.value);
                        setAnswer(q.id, upper);
                        if (duplicateCheckMap.has(q.id)) {
                          scheduleDuplicateCheck(q.id, upper);
                        }
                      }}
                      onChange={(e) => {
                        const rawNext = e.target.value;
                        const nativeComposing = Boolean(
                          (e.nativeEvent as InputEvent | undefined)?.isComposing,
                        );
                        const isComposingNow = Boolean(composingFieldRef.current[q.id] || nativeComposing);
                        let nextVal = rawNext;
                        if (isUppercaseField && !isComposingNow) {
                          const inputEl = e.currentTarget;
                          const selStart = inputEl.selectionStart;
                          const selEnd = inputEl.selectionEnd;
                          nextVal = normalizeUppercaseVietnamese(rawNext);
                          if (
                            nextVal !== rawNext &&
                            selStart !== null &&
                            selEnd !== null &&
                            selStart < rawNext.length
                          ) {
                            requestAnimationFrame(() => {
                              try {
                                inputEl.setSelectionRange(selStart, selEnd);
                              } catch {
                                /* ignore selection errors on unsupported inputs */
                              }
                            });
                          }
                        }
                        setAnswer(q.id, nextVal);
                        if (duplicateCheckMap.has(q.id)) {
                          scheduleDuplicateCheck(q.id, nextVal);
                        }
                      }}
                      onBlur={(e) => {
                        const rawBlurred = e.target.value;
                        const nextVal = isEmailField
                          ? rawBlurred.trim()
                          : isUppercaseField
                            ? normalizeUppercaseVietnamese(rawBlurred).trim()
                            : rawBlurred;
                        if (isEmailField) {
                          setTouchedFields((prev) => (prev[q.id] ? prev : { ...prev, [q.id]: true }));
                          if (nextVal !== rawBlurred) {
                            setAnswer(q.id, nextVal);
                          }
                        } else if (isUppercaseField) {
                          composingFieldRef.current[q.id] = false;
                          if (nextVal !== rawBlurred) {
                            setAnswer(q.id, nextVal);
                          }
                        }
                        if (duplicateCheckMap.has(q.id)) {
                          scheduleDuplicateCheck(q.id, nextVal, { immediate: true });
                        }
                      }}
                      placeholder={
                        isEmailField
                          ? "ten@gmail.com"
                          : q.id === tmhInvoiceIds?.taxCodeId
                            ? "VD: 0312345678 (tự điền tên và địa chỉ đơn vị)"
                            : "Nhập câu trả lời..."
                      }
                      style={
                        isBlockingDuplicate || showInlineEmailError || isInvalid
                          ? { ...inputSurfaceStyle, borderColor: "#ef4444" }
                          : inputSurfaceStyle
                      }
                      className={`w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 transition-all sm:px-4 sm:py-3 sm:text-sm ${
                        isUppercaseField ? "uppercase placeholder:normal-case" : ""
                      }`}
                    />
                    {showInlineEmailError && emailFormatError ? (
                      <p
                        role="alert"
                        data-email-error={q.id}
                        className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-500"
                      >
                        <AlertCircle size={13} className="shrink-0" />
                        <span>{emailFormatError}</span>
                      </p>
                    ) : null}
                    {!emailFormatError ? renderDuplicateFeedback(q) : null}
                    {q.id === tmhInvoiceIds?.taxCodeId ? renderTmhTaxLookupStatus() : null}
                  </div>
                )
              )}

              {/* Paragraph — multi line */}
              {q.type === "paragraph" && (
                <textarea
                  value={(answers[q.id] as string) ?? ""}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder="Nhập câu trả lời..."
                  rows={3}
                  style={inputSurfaceStyle}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 resize-none transition-all sm:px-4 sm:py-3 sm:text-sm"
                />
              )}

              {/* Phone */}
              {q.type === "phone" && (
                <div>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={(answers[q.id] as string) ?? ""}
                    onChange={(e) => {
                      const cleanPhone = normalizePhone(e.target.value).replace(/\D/g, "").slice(0, 10);
                      setAnswer(q.id, cleanPhone);
                      if (duplicateCheckMap.has(q.id)) {
                        scheduleDuplicateCheck(q.id, cleanPhone);
                      }
                    }}
                    onBlur={(e) => {
                      if (duplicateCheckMap.has(q.id)) {
                        const cleanPhone = normalizePhone(e.target.value).replace(/\D/g, "").slice(0, 10);
                        scheduleDuplicateCheck(q.id, cleanPhone, { immediate: true });
                      }
                    }}
                    placeholder="0912345678"
                    maxLength={13}
                    style={
                      isBlockingDuplicate
                        ? { ...inputSurfaceStyle, borderColor: "#ef4444" }
                        : inputSurfaceStyle
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 tracking-wider text-center font-mono transition-all"
                  />
                  {(() => {
                    const v = (answers[q.id] as string) ?? "";
                    if (!v) return null;
                    if (v.length < 10) return <p className="text-xs text-amber-600 mt-1.5">Cần nhập đủ 10 số</p>;
                    if (!VN_PHONE_RE.test(v)) {
                      return <p className="text-xs text-amber-600 mt-1.5">Số điện thoại không hợp lệ</p>;
                    }
                    return null;
                  })()}
                  {renderDuplicateFeedback(q)}
                </div>
              )}

              {/* Date — hybrid type dd/mm/yyyy or click calendar popover (stores ISO yyyy-mm-dd) */}
              {q.type === "date" && (
                <VnDateField
                  questionId={q.id}
                  ariaLabel={q.text}
                  value={(answers[q.id] as string) ?? ""}
                  required={q.required}
                  outputFormat="iso"
                  disallowFuture={isBirthDateQuestion(q)}
                  showValidation={showValidation}
                  hideInlineError={isInvalid}
                  isDark={isDark}
                  accentColor={accent}
                  inputSurfaceStyle={inputSurfaceStyle}
                  onChange={(nextDate) => setAnswer(q.id, nextDate)}
                />
              )}

              {/* Province (full 2-tier address combobox when addressFieldEnabled, otherwise 1-tier searchable province combobox) */}
              {q.type === "province" && (
                survey?.checkin_theme?.addressFieldEnabled?.[q.id] ? (
                  <VnAddressField
                    questionId={q.id}
                    value={(answers[q.id] as string) ?? ""}
                    required={q.required}
                    showValidation={showValidation}
                    isDark={isDark}
                    accentColor={accent}
                    inputSurfaceStyle={inputSurfaceStyle}
                    onChange={(formatted, complete) => {
                      setAnswer(q.id, formatted);
                      setAddressCompleteMap((prev) =>
                        prev[q.id] === complete ? prev : { ...prev, [q.id]: complete },
                      );
                    }}
                  />
                ) : (
                  <SearchableCombobox
                    value={(answers[q.id] as string) ?? ""}
                    options={VIETNAM_PROVINCE_LIST.map((p) => ({
                      value: p.name,
                      label: p.name,
                      hint: p.mergedFrom,
                      aliases: p.aliases,
                      group: p.pinned ? "pinned" : "regular",
                    }))}
                    onChange={(val) => setAnswer(q.id, val)}
                    placeholder="Chọn Tỉnh / Thành phố..."
                    searchPlaceholder="Gõ tên tỉnh, TP hoặc viết tắt (VD: hcm, hn, da nang)..."
                    ariaLabel={q.text}
                    isDark={isDark}
                    accentColor={accent}
                    invalid={isInvalid}
                    testId={`${q.id}-province-only`}
                  />
                )
              )}

              {/* File upload (dynamically loaded) */}
              {q.type === "file_upload" && (
                <SurveyFileUpload
                  surveyId={surveyId}
                  questionId={q.id}
                  value={(answers[q.id] as string) ?? ""}
                  onChange={(url) => setAnswer(q.id, url)}
                  accent={accent}
                />
              )}

              {/* Signature (dynamically loaded) */}
              {q.type === "signature" && (
                <SurveySignaturePad
                  surveyId={surveyId}
                  questionId={q.id}
                  value={(answers[q.id] as string) ?? ""}
                  onChange={(url) => setAnswer(q.id, url)}
                  accent={accent}
                />
              )}

              {/* Face Check-in VIP (dynamically loaded; preview blocks camera) */}
              {q.type === "face_checkin" && (
                <FaceCheckinQuestion
                  surveyId={surveyId}
                  questionId={q.id}
                  accent={accent}
                  value={(answers[q.id] as string) ?? ""}
                  onChange={(url) => setAnswer(q.id, url)}
                  faceDataRef={faceDataRef}
                  required={q.required}
                  preview={preview}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Error */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-600"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Validation summary */}
      <AnimatePresence>
        {showValidation && !isComplete && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-4 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2"
          >
            <AlertCircle size={16} className="text-amber-600 flex-shrink-0" />
            <span className="text-sm text-amber-700">
              Vui lòng trả lời các câu hỏi bắt buộc (*) trước khi gửi
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Payment summary (supports fixed, by_choice dynamic tiers, PayOS & local VietQR bank transfer) */}
      {paymentState && (
        paymentState.paymentMethod === "bank_transfer" &&
        paymentState.bankInfo &&
        paymentState.resolvedAmount !== null &&
        paymentState.resolvedAmount > 0 ? (
          <div className="mt-5">
            <BankTransferVietQRCard
              mode="in_form"
              bankInfo={paymentState.bankInfo}
              amount={paymentState.resolvedAmount}
              tierName={paymentState.itemName}
              transferContent={liveTransferContent}
              deadlineLabel={paymentState.deadlineLabel}
              isEarlyBird={
                paymentState.selectedTierInfo
                  ? paymentState.selectedTierInfo.isEarlyBirdActive
                  : Boolean(
                      paymentState.earlyBirdActive &&
                        paymentState.resolvedAfterDeadlineAmount !== null &&
                        paymentState.resolvedAfterDeadlineAmount !== paymentState.resolvedAmount,
                    )
              }
              afterDeadlineAmount={paymentState.resolvedAfterDeadlineAmount}
              surfaceTone={surfaceTone}
              accentColor={accent}
            />
          </div>
        ) : (
          <div
            className="mt-5 rounded-2xl border px-4 py-4"
            style={
              isDark
                ? {
                    backgroundColor: "rgba(8, 145, 178, 0.16)",
                    borderColor: "rgba(34, 211, 238, 0.35)",
                    color: "#e2e8f0",
                  }
                : {
                    backgroundColor: "#ecfeff",
                    borderColor: "#a5f3fc",
                    color: "#0f172a",
                  }
            }
          >
            <div className="flex items-start gap-3">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm"
                style={{
                  backgroundColor: isDark ? "rgba(15, 23, 42, 0.85)" : "#ffffff",
                  color: isDark ? "#22d3ee" : "#0e7490",
                }}
              >
                <CreditCard size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="text-sm font-bold"
                    style={{ color: isDark ? "#f8fafc" : "#0f172a" }}
                  >
                    {paymentState.itemName}
                  </div>
                  {(paymentState.selectedTierInfo
                    ? paymentState.selectedTierInfo.isEarlyBirdActive
                    : Boolean(
                        paymentState.earlyBirdActive &&
                          paymentState.resolvedAfterDeadlineAmount !== null &&
                          paymentState.resolvedAfterDeadlineAmount !== paymentState.resolvedAmount,
                      )) && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: isDark ? "rgba(16, 185, 129, 0.24)" : "#d1fae5",
                        color: isDark ? "#6ee7b7" : "#065f46",
                      }}
                    >
                      <Sparkles size={11} />
                      {paymentState.deadlineLabel || "Ưu đãi đăng ký sớm"}
                    </span>
                  )}
                </div>
                <p
                  className="mt-1 text-xs leading-5"
                  style={{ color: isDark ? "#cbd5e1" : "#475569" }}
                >
                  {paymentState.resolvedAmount === 0
                    ? "Hạng vé bạn chọn được miễn phí tham dự. Mã QR check-in sẽ được cấp ngay sau khi gửi form."
                    : paymentState.paymentMethod === "bank_transfer"
                      ? "Chọn hạng vé ở phía trên để hiển thị mã VietQR chuyển khoản ngân hàng và mức phí chính xác."
                      : paymentState.paymentMethod === "vnpay"
                        ? "Sau khi gửi form, bạn sẽ được chuyển sang cổng VNPAY-QR (QR Ngân hàng / Thẻ nội địa / Thẻ quốc tế) để thanh toán. QR check-in sẽ được cấp ngay sau khi thanh toán thành công."
                        : "Sau khi gửi form, bạn sẽ được chuyển sang PayOS để thanh toán. QR check-in sẽ được cấp ngay sau khi thanh toán thành công."}
                </p>
                <div className="mt-2 flex flex-wrap items-baseline gap-2">
                  <div
                    className="text-lg font-bold tabular-nums"
                    style={{ color: isDark ? "#22d3ee" : "#0e7490" }}
                  >
                    {paymentState.resolvedAmount === 0
                      ? "Miễn phí (0đ)"
                      : paymentState.resolvedAmount !== null
                        ? formatVnd(paymentState.resolvedAmount)
                        : paymentState.minAmount === paymentState.maxAmount
                          ? formatVnd(paymentState.minAmount)
                          : `${formatVnd(paymentState.minAmount)} – ${formatVnd(paymentState.maxAmount)}`}
                  </div>
                  {paymentState.resolvedAmount !== null &&
                    paymentState.resolvedAfterDeadlineAmount !== null &&
                    paymentState.resolvedAfterDeadlineAmount > paymentState.resolvedAmount &&
                    (paymentState.selectedTierInfo
                      ? paymentState.selectedTierInfo.isEarlyBirdActive
                      : paymentState.earlyBirdActive) && (
                      <span
                        className="text-xs font-medium line-through tabular-nums"
                        style={{ color: isDark ? "#94a3b8" : "#64748b" }}
                      >
                        {formatVnd(paymentState.resolvedAfterDeadlineAmount)}
                      </span>
                    )}
                </div>
                {paymentState.pricingMode === "by_choice" && paymentState.resolvedAmount === null && (
                  <p className="mt-1 text-[11px]" style={{ color: isDark ? "#94a3b8" : "#64748b" }}>
                    Chọn hạng vé ở câu hỏi phía trên để hiển thị mức phí chính xác.
                  </p>
                )}
              </div>
            </div>
          </div>
        )
      )}

      {/* Submit */}
      <button
        type="button"
        onClick={handleSubmit}
        disabled={submitting}
        className="mt-6 w-full py-4 rounded-2xl font-bold text-on-brand flex items-center justify-center gap-2 disabled:opacity-60 shadow-lg transition-all hover:shadow-xl active:scale-[0.98]"
        style={{
          background: `linear-gradient(135deg, ${accent}, ${accent}cc)`,
          color: "#ffffff",
        }}
      >
        {submitting ? (
          submitLabel
        ) : (
          <>
            <Send size={18} /> {submitLabel}
          </>
        )}
      </button>
    </>
  );

  if (embedded) {
    return (
      <div ref={formContainerRef} className="w-full">
        {formInner}
      </div>
    );
  }

  return (
    <div ref={formContainerRef} className="min-h-dvh bg-gradient-to-b from-slate-50 to-white">
      {!hideProgressBar && totalAnswerable > 0 && (
        <div className="sticky top-0 z-20 backdrop-blur-md bg-white/80 border-b border-slate-200/60">
          <div className="max-w-lg mx-auto px-4 py-2.5">
            <div className="flex items-center justify-between mb-1.5 text-xs">
              <span className="text-slate-600 font-medium">Tiến độ</span>
              <span className="tabular-nums" style={{ color: accent }}>
                <span className="font-bold">{answeredCount}</span>
                <span className="text-slate-600"> / {totalAnswerable}</span>
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%`, background: accent }}
              />
            </div>
          </div>
        </div>
      )}

      <div className="max-w-lg mx-auto px-4 py-8">{formInner}</div>
    </div>
  );
}

// Thank-you screen with optional auto-redirect countdown + check-in QR or pending bank transfer VietQR
function ThankYouScreen({
  survey,
  accent,
  responseId,
  isDuplicate,
  duplicateKind = "default",
  duplicateDetailMessage = null,
  pendingBankTransfer = null,
  allowCheckin,
  embedded,
  isDark,
  onSubmitAnother,
}: {
  survey: Survey | null;
  accent: string;
  responseId: string | null;
  isDuplicate?: boolean;
  duplicateKind?: "default" | "paid" | "free" | "pending";
  duplicateDetailMessage?: string | null;
  pendingBankTransfer?: PendingBankTransferConfirmation | null;
  allowCheckin: boolean;
  embedded: boolean;
  isDark: boolean;
  onSubmitAnother: () => void;
}) {
  const prizeUrl = survey?.prize_campaign_id ? `/prize-draw/${survey.prize_campaign_id}` : null;
  const duplicate = allowCheckin && isDuplicate;
  const isPendingBankTransfer = Boolean(allowCheckin && !duplicate && pendingBankTransfer);
  const redirectUrl = prizeUrl || isPendingBankTransfer ? null : survey?.redirect_url?.trim() || null;
  const initialDelay = survey?.redirect_delay ?? 5;
  const [countdown, setCountdown] = useState(initialDelay);

  const fallbackDuplicateMessage =
    duplicateKind === "free"
      ? "Email này đã có đăng ký miễn phí trước đó. Mã QR check-in đã được gửi tới email đã đăng ký — vui lòng kiểm tra hộp thư (kể cả mục Spam). Cần gửi lại hoặc hỗ trợ chuyển hạng vé, vui lòng liên hệ ban tổ chức."
      : duplicateKind === "paid"
        ? "Email này đã đăng ký và thanh toán trước đó. Mã QR check-in đã được gửi tới email đã đăng ký — vui lòng kiểm tra hộp thư (kể cả mục Spam). Cần gửi lại, vui lòng liên hệ ban tổ chức."
        : duplicateKind === "pending"
          ? "Thông tin này đã có đăng ký đang chờ thanh toán / chờ Ban tổ chức xác nhận chuyển khoản. Nếu bạn đã chuyển khoản, vui lòng chờ đối soát hoặc liên hệ Ban tổ chức."
          : "Email này đã đăng ký trước đó. Mã QR check-in đã được gửi tới email đã đăng ký — vui lòng kiểm tra hộp thư (kể cả mục Spam). Cần gửi lại, vui lòng liên hệ ban tổ chức.";
  const duplicateMessage = duplicateDetailMessage || fallbackDuplicateMessage;

  // Never render check-in QR for duplicates or pending bank transfers!
  const checkinUrl =
    allowCheckin &&
    responseId &&
    !duplicate &&
    !isPendingBankTransfer &&
    typeof window !== "undefined"
      ? buildPublicUrl(`/checkin/${responseId}`)
      : null;

  useEffect(() => {
    if (!redirectUrl) return;
    const interval = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(interval);
          window.location.href = redirectUrl;
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [redirectUrl]);

  if (isPendingBankTransfer && pendingBankTransfer) {
    return (
      <div
        data-bank-transfer-confirmed="true"
        className={
          embedded
            ? "rounded-2xl border p-5 sm:p-8 flex flex-col items-center justify-center text-center"
            : "min-h-dvh bg-slate-50 flex flex-col items-center justify-center px-4 py-10 text-center"
        }
        style={
          embedded && isDark
            ? {
                backgroundColor: "rgba(15, 23, 42, 0.78)",
                borderColor: "rgba(148, 163, 184, 0.25)",
                color: "#f8fafc",
              }
            : embedded
              ? { backgroundColor: "#ffffff", borderColor: "#e2e8f0" }
              : undefined
        }
      >
        <div
          className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl animate-in zoom-in-90 duration-200"
          style={{
            backgroundColor: isDark ? "rgba(245, 158, 11, 0.2)" : "#fef3c7",
            border: `2px solid ${isDark ? "rgba(251, 191, 36, 0.45)" : "#fcd34d"}`,
            color: isDark ? "#fbbf24" : "#b45309",
          }}
        >
          <Clock size={30} />
        </div>

        <h2
          className="text-xl sm:text-2xl font-bold mb-2 max-w-lg text-balance"
          style={{ color: isDark ? "#f8fafc" : "#0f172a" }}
        >
          Đăng ký thành công — Chờ xác nhận chuyển khoản
        </h2>
        <p
          className="text-sm mb-5 max-w-xl leading-6"
          style={{ color: isDark ? "#cbd5e1" : "#475569" }}
        >
          Thông tin đăng ký của bạn đã được ghi nhận. Vui lòng hoàn tất chuyển khoản đúng số tiền
          và nội dung bên dưới. Sau khi Ban tổ chức đối soát thành công, mã QR check-in sẽ được
          gửi tự động về email
          {pendingBankTransfer.email ? (
            <strong style={{ color: isDark ? "#f8fafc" : "#0f172a" }}>
              {" "}
              {pendingBankTransfer.email}
            </strong>
          ) : (
            " bạn đã đăng ký"
          )}
          .
        </p>

        {pendingBankTransfer.bankInfo ? (
          <div className="w-full max-w-xl text-left mb-5">
            <BankTransferVietQRCard
              mode="confirmed"
              bankInfo={pendingBankTransfer.bankInfo}
              amount={pendingBankTransfer.amount}
              tierName={pendingBankTransfer.itemName}
              transferContent={pendingBankTransfer.transferContent}
              deadlineLabel={pendingBankTransfer.deadlineLabel}
              isEarlyBird={pendingBankTransfer.isEarlyBird}
              afterDeadlineAmount={pendingBankTransfer.afterDeadlineAmount}
              surfaceTone={isDark ? "dark" : "light"}
              accentColor={accent}
            />
          </div>
        ) : (
          <div
            className="w-full max-w-md rounded-2xl border p-4 text-left text-sm mb-5 space-y-1.5"
            style={{
              backgroundColor: isDark ? "rgba(15, 23, 42, 0.72)" : "#f8fafc",
              borderColor: isDark ? "rgba(148, 163, 184, 0.25)" : "#e2e8f0",
              color: isDark ? "#f1f5f9" : "#0f172a",
            }}
          >
            <div>
              <span style={{ color: isDark ? "#94a3b8" : "#64748b" }}>Hạng vé: </span>
              <strong>{pendingBankTransfer.itemName}</strong>
            </div>
            <div>
              <span style={{ color: isDark ? "#94a3b8" : "#64748b" }}>Số tiền: </span>
              <strong className="tabular-nums">{formatVnd(pendingBankTransfer.amount)}</strong>
            </div>
            <div>
              <span style={{ color: isDark ? "#94a3b8" : "#64748b" }}>Nội dung CK: </span>
              <strong className="font-mono text-xs">{pendingBankTransfer.transferContent}</strong>
            </div>
          </div>
        )}

        <div
          className="w-full max-w-xl rounded-xl border px-4 py-3 text-xs leading-5 text-left flex items-start gap-2"
          style={
            isDark
              ? {
                  backgroundColor: "rgba(30, 41, 59, 0.8)",
                  borderColor: "rgba(148, 163, 184, 0.25)",
                  color: "#cbd5e1",
                }
              : {
                  backgroundColor: "#f8fafc",
                  borderColor: "#e2e8f0",
                  color: "#475569",
                }
          }
        >
          <CheckCircle2
            size={15}
            className="mt-0.5 shrink-0"
            style={{ color: isDark ? "#34d399" : "#059669" }}
          />
          <span>
            Mã QR check-in chỉ được kích hoạt và gửi qua email sau khi Ban tổ chức xác nhận đã
            nhận chuyển khoản. Nếu bạn đã chuyển khoản trước khi gửi biểu mẫu, vui lòng chờ đối
            soát.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        embedded
          ? "rounded-2xl border p-6 sm:p-8 flex flex-col items-center justify-center text-center"
          : "min-h-dvh bg-slate-50 flex flex-col items-center justify-center px-4 text-center"
      }
      style={
        embedded && isDark
          ? {
              backgroundColor: "rgba(15, 23, 42, 0.78)",
              borderColor: "rgba(148, 163, 184, 0.25)",
              color: "#f8fafc",
            }
          : embedded
            ? { backgroundColor: "#ffffff", borderColor: "#e2e8f0" }
            : undefined
      }
    >
      <div
        className="w-20 h-20 rounded-3xl flex items-center justify-center text-4xl mb-6 animate-in zoom-in-90 duration-200"
        style={{ background: `${accent}18`, border: `2px solid ${accent}45` }}
      >
        {duplicate && duplicateKind === "pending" ? "⏳" : "✅"}
      </div>
      <h2
        className="text-2xl font-bold mb-2"
        style={{
          color: duplicate
            ? duplicateKind === "pending"
              ? isDark
                ? "#fbbf24"
                : "#b45309"
              : "#dc2626"
            : isDark
              ? "#f8fafc"
              : "#1e293b",
        }}
      >
        {duplicate
          ? duplicateKind === "pending"
            ? "⏳ Đăng ký đang chờ xác nhận"
            : "⚠️ Bạn đã đăng ký rồi!"
          : survey?.thank_you_message || "Cảm ơn bạn đã phản hồi!"}
      </h2>
      <p
        className={`text-sm mb-6 max-w-md ${duplicate ? "font-semibold" : ""}`}
        style={{
          color: duplicate
            ? duplicateKind === "pending"
              ? isDark
                ? "#fde68a"
                : "#92400e"
              : "#ef4444"
            : isDark
              ? "#cbd5e1"
              : "#475569",
        }}
      >
        {duplicate ? duplicateMessage : "Phản hồi của bạn đã được ghi nhận."}
      </p>

      {prizeUrl && (
        <div className="mb-6 space-y-3">
          <a
            href={prizeUrl}
            className="inline-block rounded-xl px-6 py-4 font-bold shadow-lg"
            style={{ background: accent, color: "#ffffff" }}
          >
            Quay nhận quà →
          </a>
          <p className="max-w-sm text-sm" style={{ color: isDark ? "#94a3b8" : "#64748b" }}>
            Một SĐT có một lượt cho toàn chương trình. Quà được xác định khi quay, trong giới hạn tồn kho.
          </p>
        </div>
      )}

      {checkinUrl && !redirectUrl && !prizeUrl && (
        <div className="flex flex-col items-center gap-3 mb-6 animate-in fade-in slide-in-from-bottom-2 duration-200">
          <div className="checkin-qr bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
            <QRCodeView value={checkinUrl} size={160} qrStyle={survey?.checkin_theme?.qr ?? null} />
          </div>
          <div className="text-center">
            <p className="text-xs font-semibold" style={{ color: isDark ? "#f1f5f9" : "#334155" }}>
              Mã check-in của bạn
            </p>
            <p className="text-[10px] mt-0.5" style={{ color: isDark ? "#94a3b8" : "#64748b" }}>
              Xuất trình QR này cho ban tổ chức để xác nhận tham dự
            </p>
            <p className="text-[11px] font-medium mt-1.5" style={{ color: isDark ? "#34d399" : "#059669" }}>
              📧 Mã check-in đã gửi về email của bạn
            </p>
          </div>
        </div>
      )}

      {redirectUrl && (
        <div className="flex flex-col items-center gap-3">
          <div className="text-sm" style={{ color: isDark ? "#cbd5e1" : "#475569" }}>
            Bạn sẽ được chuyển hướng sau{" "}
            <span className="inline-block font-bold tabular-nums text-base mx-0.5" style={{ color: accent }}>
              {countdown}
            </span>{" "}
            giây
          </div>
          <div className="w-48 h-1 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full transition-all duration-1000 ease-linear"
              style={{ width: `${(countdown / initialDelay) * 100}%`, background: accent }}
            />
          </div>
          <a
            href={redirectUrl}
            className="text-xs underline"
            style={{ color: isDark ? "#cbd5e1" : "#475569" }}
          >
            Hoặc bấm để chuyển ngay →
          </a>
        </div>
      )}

      {!allowCheckin && !redirectUrl && !prizeUrl && (
        <button
          type="button"
          onClick={onSubmitAnother}
          className="mt-2 rounded-xl px-5 py-3 text-sm font-semibold shadow-lg"
          style={{ background: accent, color: "#ffffff" }}
        >
          Gửi lượt khác
        </button>
      )}
    </div>
  );
}
