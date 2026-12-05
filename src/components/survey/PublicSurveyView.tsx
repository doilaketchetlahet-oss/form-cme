"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, ListChecks, AlertCircle, CreditCard } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { submitSurveyResponse, type PaymentConfig, type Survey, type SurveyQuestion } from "@/lib/surveys";
import { VIETNAM_PROVINCES as PROVINCES } from "@/lib/provinces";
import { normalizeAnswer, normalizePhone } from "@/lib/normalize";
import { QRCodeView } from "@/components/ui/QRCodeView";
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

type ActivePaymentState = {
  enabled: true;
  pricingMode: "fixed" | "by_choice";
  baseAmount: number;
  resolvedAmount: number | null;
  minAmount: number;
  maxAmount: number;
  itemName: string;
  description: string;
  expiresInMinutes: number;
  tierQuestionId: string | null;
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
): ActivePaymentState | null {
  const config = survey?.payment_config as PaymentConfig | null | undefined;
  if (!isCheckinForm(survey) || !config?.enabled) return null;

  const rawBase = Number(config.amount ?? 0);
  const baseAmount = Number.isFinite(rawBase) && rawBase > 0 ? Math.round(rawBase) : 0;
  const tierQuestionId =
    typeof config.tierQuestionId === "string" && config.tierQuestionId.trim()
      ? config.tierQuestionId.trim()
      : null;

  const tierAmounts: Record<string, number> = {};
  if (config.tierAmounts && typeof config.tierAmounts === "object") {
    for (const [key, raw] of Object.entries(config.tierAmounts)) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0) tierAmounts[String(key)] = Math.round(n);
    }
  }
  const tierNames: Record<string, string> = {};
  if (config.tierNames && typeof config.tierNames === "object") {
    for (const [key, raw] of Object.entries(config.tierNames)) {
      if (typeof raw === "string" && raw.trim()) tierNames[String(key)] = raw.trim();
    }
  }

  const tierValues = Object.values(tierAmounts);
  const hasTiers = config.pricingMode === "by_choice" && !!tierQuestionId && tierValues.length > 0;
  if (!hasTiers && baseAmount <= 0) return null;

  const defaultItemName = config.itemName?.trim() || "Vé tham dự";
  const description = config.description?.trim() || "Phí đăng ký";
  const expiresInMinutes = Math.max(
    5,
    Math.min(7 * 24 * 60, Number(config.expiresInMinutes ?? 60) || 60),
  );

  if (hasTiers && tierQuestionId) {
    const rawAns = answers[tierQuestionId];
    const selected = Array.isArray(rawAns) ? rawAns[0] : rawAns;
    let resolvedAmount: number | null = null;
    let itemName = defaultItemName;

    if (selected !== undefined && selected !== null && selected !== "") {
      const key = String(selected).trim();
      if (Object.prototype.hasOwnProperty.call(tierAmounts, key)) {
        resolvedAmount = Math.max(0, tierAmounts[key]);
        const tierQuestion = questions.find((q) => q.id === tierQuestionId);
        const optIdx = Number(key);
        const optionLabel =
          Number.isInteger(optIdx) && tierQuestion?.options?.[optIdx]
            ? tierQuestion.options[optIdx]
            : null;
        itemName = tierNames[key] || optionLabel || defaultItemName;
      } else if (baseAmount > 0) {
        resolvedAmount = baseAmount;
      }
    }

    return {
      enabled: true,
      pricingMode: "by_choice",
      baseAmount,
      resolvedAmount,
      minAmount: Math.min(...tierValues),
      maxAmount: Math.max(...tierValues),
      itemName,
      description,
      expiresInMinutes,
      tierQuestionId,
    };
  }

  return {
    enabled: true,
    pricingMode: "fixed",
    baseAmount,
    resolvedAmount: baseAmount,
    minAmount: baseAmount,
    maxAmount: baseAmount,
    itemName: defaultItemName,
    description,
    expiresInMinutes,
    tierQuestionId: null,
  };
}

function formatVnd(amount: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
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
    const base = preview ? {} : loadInitialDraft(surveyId);
    const patch = hasMatchingPreload
      ? resolvePrefillPatch(prefillAnswers, initialQuestions ?? [])
      : {};
    return { ...base, ...patch };
  });
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showValidation, setShowValidation] = useState(false);
  const [responseId, setResponseId] = useState<string | null>(null);
  const [isDuplicate, setIsDuplicate] = useState(false);
  const [duplicateKind, setDuplicateKind] = useState<"default" | "paid" | "free">("default");
  const [surveyAccent, setSurveyAccent] = useState<string>(
    () => (hasMatchingPreload && initialSurvey?.accent_color) || "#6366f1",
  );
  const firstInvalidRef = useRef<HTMLDivElement | null>(null);

  const [quizLogo, setQuizLogo] = useState<string | null>(null);
  const [quizBrand, setQuizBrand] = useState<string | null>(null);

  // eKYC face data ref — stores photo URL + embedding for face_checkin questions
  const faceDataRef = useRef<{ photoUrl: string; embedding: number[]; responseId: string } | null>(null);

  const accent = accentOverride?.trim() || surveyAccent || "#6366f1";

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
  }, [surveyId, preview, initialSurvey, initialQuestions, hideHeader, embedded]);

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

  const setAnswer = (qId: string, val: string | number | number[]) => {
    setAnswers((prev) => ({ ...prev, [qId]: val }));
  };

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

  const getInvalidQuestions = (): string[] => {
    return questions
      .filter((q) => q.required && q.type !== "section" && q.type !== "image_banner")
      .filter((q) => isQuestionVisible(q))
      .filter((q) => {
        const a = answers[q.id];
        if (a === undefined || a === "") return true;
        if (Array.isArray(a) && a.length === 0) return true;
        if (q.type === "phone" && typeof a === "string" && !VN_PHONE_RE.test(a)) return true;
        return false;
      })
      .map((q) => q.id);
  };

  const isComplete = getInvalidQuestions().length === 0;
  const paymentState = useMemo(
    () => resolveActivePayment(survey, answers, questions),
    [survey, answers, questions],
  );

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
    if (!isComplete) {
      setShowValidation(true);
      setTimeout(() => firstInvalidRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 100);
      return;
    }
    if (!survey) return;
    setSubmitting(true);
    setError(null);

    const normalized: Record<string, string | number | number[]> = {};
    for (const [qId, val] of Object.entries(answers)) {
      const q = questions.find((x) => x.id === qId);
      normalized[qId] = q ? normalizeAnswer(val, q.type) : val;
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
    let nameAnswer = "";
    for (const val of Object.values(normalized)) {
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

    if (allowCheckin && paymentState) {
      const paymentRes = await fetch("/api/payos/create-payment", {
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
        responseId?: string;
        checkoutUrl?: string;
        alreadyPaid?: boolean;
        alreadyRegisteredFree?: boolean;
        paymentRequired?: boolean;
        duplicate?: boolean;
      } | null;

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

      setError("PayOS chưa trả về link thanh toán. Vui lòng thử lại.");
      setSubmitting(false);
      return;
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
        allowCheckin={isCheckinForm(survey)}
        embedded={embedded}
        isDark={isDark}
        onSubmitAnother={() => {
          setAnswers({});
          setResponseId(null);
          setIsDuplicate(false);
          setDuplicateKind("default");
          setSubmitted(false);
        }}
      />
    );
  }

  // ─── Survey form ───────────────────────────────────────────────────────────
  const invalidIds = showValidation ? new Set(getInvalidQuestions()) : new Set<string>();
  let firstInvalidAssigned = false;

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
      if (paymentState && paymentState.resolvedAmount !== 0) return "Đang tạo thanh toán...";
      return "Đang gửi...";
    }
    if (paymentState) {
      if (paymentState.resolvedAmount === 0) return "Hoàn tất đăng ký (Miễn phí)";
      return "Tiếp tục thanh toán";
    }
    if (survey?.form_type === "poster_scoring") return "Gửi điểm";
    return embedded ? "Hoàn tất đăng ký" : "Gửi khảo sát";
  })();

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
        </div>
      )}

      {/* Questions */}
      <div className="flex flex-col gap-4 sm:gap-5">
        {questions.map((q) => {
          if (!isQuestionVisible(q)) return null;

          const isInvalid = invalidIds.has(q.id);
          const refProp =
            isInvalid && !firstInvalidAssigned
              ? (() => {
                  firstInvalidAssigned = true;
                  return firstInvalidRef;
                })()
              : undefined;

          if (q.type === "section") {
            return (
              <div key={q.id} className="pt-4 pb-1">
                <h3 className="text-lg font-bold" style={{ color: isDark ? "#f8fafc" : "#1e293b" }}>
                  {q.text}
                </h3>
                {q.options?.[0] && (
                  <p className="text-sm mt-1" style={{ color: isDark ? "#cbd5e1" : "#475569" }}>
                    {q.options[0]}
                  </p>
                )}
                <div
                  className="mt-3 h-px"
                  style={{ backgroundColor: isDark ? "rgba(148, 163, 184, 0.25)" : "#e2e8f0" }}
                />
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
              ref={refProp}
              className={`rounded-2xl p-5 shadow-sm border transition-colors ${
                isDark
                  ? ""
                  : isInvalid
                    ? "border-red-300 bg-red-50/50"
                    : "bg-white border-slate-100"
              }`}
              style={
                isDark
                  ? {
                      ...cardSurfaceStyle,
                      ...(isInvalid ? { borderColor: "#f87171", backgroundColor: "rgba(127, 29, 29, 0.25)" } : {}),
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
                <div className="flex items-center gap-1.5 mb-3 text-red-500">
                  <AlertCircle size={13} />
                  <span className="text-xs font-medium">Vui lòng trả lời câu hỏi này</span>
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
              {q.type === "choice" && (
                <div className="flex flex-col gap-2">
                  {q.allow_multiple && (
                    <p className="text-[11px] text-cyan-600 mb-1 flex items-center gap-1.5 font-medium">
                      <ListChecks size={12} /> Có thể chọn nhiều đáp án
                    </p>
                  )}
                  {(q.options ?? []).map((opt, oi) => {
                    const val = answers[q.id];
                    const selectedArr = Array.isArray(val) ? val : val !== undefined ? [val as number] : [];
                    const isSelected = q.allow_multiple ? selectedArr.includes(oi) : val === oi;
                    const color = CHOICE_COLORS[oi % CHOICE_COLORS.length];
                    const tierPrice =
                      paymentState?.pricingMode === "by_choice" &&
                      paymentState.tierQuestionId === q.id &&
                      survey?.payment_config?.tierAmounts &&
                      Object.prototype.hasOwnProperty.call(survey.payment_config.tierAmounts, String(oi))
                        ? Number(survey.payment_config.tierAmounts[String(oi)])
                        : null;

                    return (
                      <button
                        type="button"
                        key={oi}
                        onClick={() => {
                          if (q.allow_multiple) {
                            const current = Array.isArray(val) ? val : [];
                            setAnswer(
                              q.id,
                              current.includes(oi) ? current.filter((v) => v !== oi) : [...current, oi],
                            );
                          } else {
                            setAnswer(q.id, oi);
                          }
                        }}
                        className="flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all active:scale-[0.98]"
                        style={{
                          background: isSelected
                            ? `${color}1a`
                            : isDark
                              ? "rgba(15, 23, 42, 0.85)"
                              : "#ffffff",
                          borderColor: isSelected
                            ? color
                            : isDark
                              ? "rgba(148, 163, 184, 0.28)"
                              : "#e2e8f0",
                        }}
                      >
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
                        {tierPrice !== null && Number.isFinite(tierPrice) && (
                          <span
                            className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums"
                            style={{
                              backgroundColor: tierPrice === 0 ? "rgba(16, 185, 129, 0.14)" : `${accent}18`,
                              color: tierPrice === 0 ? "#059669" : accent,
                            }}
                          >
                            {tierPrice === 0 ? "Miễn phí" : formatVnd(tierPrice)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Text — single line */}
              {q.type === "text" && (
                <input
                  type="text"
                  value={(answers[q.id] as string) ?? ""}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder="Nhập câu trả lời..."
                  style={inputSurfaceStyle}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 transition-all"
                />
              )}

              {/* Paragraph — multi line */}
              {q.type === "paragraph" && (
                <textarea
                  value={(answers[q.id] as string) ?? ""}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder="Nhập câu trả lời..."
                  rows={3}
                  style={inputSurfaceStyle}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 resize-none transition-all"
                />
              )}

              {/* Phone */}
              {q.type === "phone" && (
                <div>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={(answers[q.id] as string) ?? ""}
                    onChange={(e) =>
                      setAnswer(q.id, normalizePhone(e.target.value).replace(/\D/g, "").slice(0, 10))
                    }
                    placeholder="0912345678"
                    maxLength={13}
                    style={inputSurfaceStyle}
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
                </div>
              )}

              {/* Date */}
              {q.type === "date" && (
                <input
                  type="date"
                  value={(answers[q.id] as string) ?? ""}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  style={inputSurfaceStyle}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-800 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 transition-all"
                />
              )}

              {/* Province */}
              {q.type === "province" && (
                <select
                  value={(answers[q.id] as string) ?? ""}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  style={inputSurfaceStyle}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-800 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 appearance-none transition-all"
                >
                  <option value="">Chọn tỉnh thành...</option>
                  {PROVINCES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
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

      {/* Payment summary (supports fixed & by_choice dynamic tiers) */}
      {paymentState && (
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
              <div
                className="text-sm font-bold"
                style={{ color: isDark ? "#f8fafc" : "#0f172a" }}
              >
                {paymentState.itemName}
              </div>
              <p
                className="mt-1 text-xs leading-5"
                style={{ color: isDark ? "#cbd5e1" : "#475569" }}
              >
                {paymentState.resolvedAmount === 0
                  ? "Hạng vé bạn chọn được miễn phí tham dự. Mã QR check-in sẽ được cấp ngay sau khi gửi form."
                  : "Sau khi gửi form, bạn sẽ được chuyển sang PayOS để thanh toán. QR check-in sẽ được cấp ngay sau khi thanh toán thành công."}
              </p>
              <div
                className="mt-2 text-lg font-bold tabular-nums"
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
              {paymentState.pricingMode === "by_choice" && paymentState.resolvedAmount === null && (
                <p className="mt-1 text-[11px]" style={{ color: isDark ? "#94a3b8" : "#64748b" }}>
                  Chọn hạng vé ở câu hỏi phía trên để hiển thị mức phí chính xác.
                </p>
              )}
            </div>
          </div>
        </div>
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
    return <div className="w-full">{formInner}</div>;
  }

  return (
    <div className="min-h-dvh bg-gradient-to-b from-slate-50 to-white">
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

// Thank-you screen with optional auto-redirect countdown + check-in QR
function ThankYouScreen({
  survey,
  accent,
  responseId,
  isDuplicate,
  duplicateKind = "default",
  allowCheckin,
  embedded,
  isDark,
  onSubmitAnother,
}: {
  survey: Survey | null;
  accent: string;
  responseId: string | null;
  isDuplicate?: boolean;
  duplicateKind?: "default" | "paid" | "free";
  allowCheckin: boolean;
  embedded: boolean;
  isDark: boolean;
  onSubmitAnother: () => void;
}) {
  const prizeUrl = survey?.prize_campaign_id ? `/prize-draw/${survey.prize_campaign_id}` : null;
  const redirectUrl = prizeUrl ? null : survey?.redirect_url?.trim() || null;
  const initialDelay = survey?.redirect_delay ?? 5;
  const [countdown, setCountdown] = useState(initialDelay);

  const duplicate = allowCheckin && isDuplicate;
  const duplicateMessage =
    duplicateKind === "free"
      ? "Email này đã có đăng ký miễn phí trước đó. Mã QR check-in đã được gửi tới email đã đăng ký — vui lòng kiểm tra hộp thư (kể cả mục Spam). Cần gửi lại hoặc hỗ trợ chuyển hạng vé, vui lòng liên hệ ban tổ chức."
      : duplicateKind === "paid"
        ? "Email này đã đăng ký và thanh toán trước đó. Mã QR check-in đã được gửi tới email đã đăng ký — vui lòng kiểm tra hộp thư (kể cả mục Spam). Cần gửi lại, vui lòng liên hệ ban tổ chức."
        : "Email này đã đăng ký trước đó. Mã QR check-in đã được gửi tới email đã đăng ký — vui lòng kiểm tra hộp thư (kể cả mục Spam). Cần gửi lại, vui lòng liên hệ ban tổ chức.";
  const checkinUrl =
    allowCheckin && responseId && !duplicate && typeof window !== "undefined"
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
        ✅
      </div>
      <h2
        className="text-2xl font-bold mb-2"
        style={{ color: duplicate ? "#dc2626" : isDark ? "#f8fafc" : "#1e293b" }}
      >
        {duplicate ? "⚠️ Bạn đã đăng ký rồi!" : survey?.thank_you_message || "Cảm ơn bạn đã phản hồi!"}
      </h2>
      <p
        className={`text-sm mb-6 max-w-md ${duplicate ? "font-semibold" : ""}`}
        style={{ color: duplicate ? "#ef4444" : isDark ? "#cbd5e1" : "#475569" }}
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
