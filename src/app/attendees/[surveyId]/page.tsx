"use client";
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { useConfirm } from "@/lib/ui/confirm";
import { Users, UserCheck, Search, QrCode, Trash2, RotateCcw, Download, Plus, Save, X, Pencil, Printer, Mail, ShieldCheck, Upload, CreditCard, BarChart3 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { SurveyResponse } from "@/lib/surveys";
import type { CheckinLog } from "@/lib/checkinLogs";
import { PinGate } from "@/components/ui/PinGate";
import Link from "next/link";
import { buildPublicUrl } from "@/lib/site-url";
import { buildQrImagePath } from "@/lib/qr-style";
import type { QRBranding } from "@/lib/surveys";
import { arrivalSummary, canAttendSession, normalizeSessionConfig, sessionLabel, type CheckinSessionConfig } from "@/lib/checkin-sessions";
import { recordGeneralCheckin, recordGeneralCheckinBulk, recordSessionCheckin } from "@/lib/session-checkin-client";
import { fetchBrandedQrPng, qrExportLabel, uniqueQrFilename } from "@/lib/qr-export";
import { assignedHallForDisplay, attendanceQuestionPriority, formatAttendanceAnswer } from "@/lib/attendance-display";
import { formatChoiceOptionsWithOther, getChoiceOtherText } from "@/lib/choice-other";
import { startAttendeeSync } from "@/lib/attendee-sync";
import { isPdfUploadUrl } from "@/lib/survey-file-upload";

// Temporary pause: restore this flag to re-enable both controls and handlers.
const ATTENDEE_DELETION_ENABLED = false;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Registrant-supplied text must never become markup in the badge print window. */
function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Spreadsheet apps execute cells starting with = + - @ as formulas. */
function csvCell(value: string) {
  const text = /^\s*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${text.replace(/"/g, '""')}"`;
}

export default function AttendeesPage({ params }: { params: Promise<{ surveyId: string }> }) {
  const [sid, setSid] = useState("");
  useEffect(() => { params.then(({ surveyId }) => setSid(surveyId)); }, [params]);
  if (!sid) return <div className="min-h-dvh bg-slate-50" />;
  return <PinGate surveyId={sid}><AttendeesInner surveyId={sid} /></PinGate>;
}

function AttendeesInner({ surveyId }: { surveyId: string }) {
  const confirm = useConfirm();
  const [surveyTitle, setSurveyTitle] = useState("");
  const [responses, setResponses] = useState<SurveyResponse[]>([]);
  const [questionLabels, setQuestionLabels] = useState<Record<string, string>>({});
  const [questionOrder, setQuestionOrder] = useState<string[]>([]);
  const [questionMeta, setQuestionMeta] = useState<Record<string, { type: string; options: string[] | null; isHall: boolean; allowMultiple: boolean }>>({});
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "name" | "checkin" | "hall">("newest");
  const [statusFilter, setStatusFilter] = useState<"all" | "checked" | "unchecked" | "email_failed" | "payment_pending">("all");
  const [fieldFilterKey, setFieldFilterKey] = useState("");
  const [fieldFilterValue, setFieldFilterValue] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAnswers, setEditAnswers] = useState<Record<string, string>>({});
  const [showAddForm, setShowAddForm] = useState(false);
  const [newAnswers, setNewAnswers] = useState<Record<string, string>>({});
  const [selectedResponse, setSelectedResponse] = useState<SurveyResponse | null>(null);
  const [selectedLogs, setSelectedLogs] = useState<CheckinLog[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [hallFilter, setHallFilter] = useState<string>("");
  const [batchFilter, setBatchFilter] = useState<string>("");
  const [savedHalls, setHalls] = useState<string[]>([]);
  const [resending, setResending] = useState(false);
  const [savedSessions, setSessions] = useState<string[]>([]);
  const [sessionConfig, setSessionConfig] = useState<CheckinSessionConfig | null>(null);
  const [sessionFilter, setSessionFilter] = useState("");
  const [participationFilter, setParticipationFilter] = useState("");
  const [showSessions, setShowSessions] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [sessionsEnabled, setSessionsEnabled] = useState(false);
  const [vipCheckinEnabled, setVipCheckinEnabled] = useState(false);
  const [qrBranding, setQrBranding] = useState<QRBranding | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(200);
  const [exportingQr, setExportingQr] = useState(false);

  const halls = useMemo(() => [...new Set([...savedHalls, ...responses.map((r) => r.hall).filter((hall): hall is string => !!hall)])], [savedHalls, responses]);
  const sessions = useMemo(() => [...new Set([...savedSessions, ...responses.flatMap((r) => Object.keys(r.session_checkins ?? {}))])], [savedSessions, responses]);

  const loadData = useCallback(async (id: string) => {
    const [{ data: survey }, { data: questions }] = await Promise.all([
      supabase.from("surveys").select("title, vip_checkin_enabled, checkin_theme").eq("id", id).single(),
      supabase.from("survey_questions").select("id, text, position, type, options, is_hall_selector, allow_multiple").eq("survey_id", id).order("position"),
    ]);
    setSurveyTitle(survey?.title ?? "Khảo sát");
    setVipCheckinEnabled(!!(survey as { vip_checkin_enabled?: boolean } | null)?.vip_checkin_enabled);
    setQrBranding(((survey as { checkin_theme?: { qr?: QRBranding } } | null)?.checkin_theme?.qr) ?? null);
    setSessionsEnabled(!!((survey as { checkin_theme?: { sessionsEnabled?: boolean } } | null)?.checkin_theme?.sessionsEnabled));
    const config = normalizeSessionConfig(survey?.checkin_theme?.sessionConfig);
    setSessionConfig(config);
    const labels: Record<string, string> = {};
    const order: string[] = [];
    const meta: Record<string, { type: string; options: string[] | null; isHall: boolean; allowMultiple: boolean }> = {};
    (questions ?? []).forEach((q: { id: string; text: string; type: string; options: string[] | null; is_hall_selector: boolean; allow_multiple: boolean }) => {
      meta[q.id] = { type: q.type, options: q.options, isHall: !!q.is_hall_selector, allowMultiple: !!q.allow_multiple };
      if (q.type !== "section" && q.type !== "image_banner") {
        labels[q.id] = q.text;
        order.push(q.id);
      }
    });
    setQuestionLabels(labels);
    setQuestionOrder(order);
    setQuestionMeta(meta);
    // Response-derived halls/session keys stay current through the live list.
    let stored: string[] = [];
    try {
      const value = JSON.parse(localStorage.getItem(`sessions-${id}`) || "[]");
      if (Array.isArray(value)) stored = value.filter((item) => typeof item === "string");
    } catch { /* An unavailable/corrupt browser cache does not affect shared configuration. */ }
    setSessions(config ? config.sessions.map((session) => session.id) : stored);
  }, []);

  useEffect(() => {
    if (!surveyId) return;
    const timer = window.setTimeout(() => { void loadData(surveyId); }, 0);
    return () => window.clearTimeout(timer);
  }, [surveyId, loadData]);

  const addSession = () => {
    const name = prompt("Tên buổi (vd: Buổi sáng, Buổi chiều):")?.trim();
    if (!name || sessions.includes(name)) return;
    const next = [...sessions, name];
    setSessions(next);
    localStorage.setItem(`sessions-${surveyId}`, JSON.stringify(next));
  };

  const removeSession = (name: string) => {
    const next = sessions.filter((s) => s !== name);
    setSessions(next);
    localStorage.setItem(`sessions-${surveyId}`, JSON.stringify(next));
  };

  useEffect(() => {
    if (!surveyId) return;
    return startAttendeeSync(supabase, surveyId, setResponses);
  }, [surveyId]);

  // Close the detail modal with Esc
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setSelectedResponse(null); setEditingId(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const displayQuestions = useMemo(() => questionOrder.map((id) => ({
    id, text: questionLabels[id] || id, type: questionMeta[id]?.type || "text",
    options: questionMeta[id]?.options ?? null, is_hall_selector: !!questionMeta[id]?.isHall,
  })).sort((a, b) => attendanceQuestionPriority(a) - attendanceQuestionPriority(b)), [questionOrder, questionLabels, questionMeta]);
  const identityQuestions = displayQuestions.filter((q) => {
    const priority = attendanceQuestionPriority(q);
    return priority >= 1 && priority <= 3;
  });
  const hasHallSelector = displayQuestions.some((q) => q.is_hall_selector);
  const findName = (response: SurveyResponse): string => qrExportLabel({
    ...response, id: response.id.slice(0, 8).toUpperCase(),
  }, displayQuestions);

  const findEmail = (r: SurveyResponse): string | undefined => {
    return r.email || (Object.values(r.answers).find((v) => typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) as string | undefined);
  };

  const patchResponse = (id: string, patch: Partial<SurveyResponse>) => {
    setResponses((prev) => prev.map((r) => r.id === id ? { ...r, ...patch } : r));
    setSelectedResponse((current) => current?.id === id ? { ...current, ...patch } : current);
  };

  const markEmailStatus = async (id: string, status: "sent" | "failed", error?: string) => {
    const now = new Date().toISOString();
    const patch = {
      email_status: status,
      email_last_attempt_at: now,
      email_sent_at: status === "sent" ? now : null,
      email_error: status === "failed" ? error ?? "Gửi email thất bại" : null,
    } satisfies Partial<SurveyResponse>;

    patchResponse(id, patch);
    await supabase.from("survey_responses").update(patch).eq("id", id);
  };

  // CRUD
  const doCheckin = async (id: string) => {
    const response = responses.find((r) => r.id === id);
    if (sessionConfig) {
      if (!sessionFilter) { toast.info("Chọn buổi cần điểm danh hoặc mở chi tiết khách để điểm danh từng buổi."); return; }
      if (response) await toggleSession(response, sessionFilter);
      return;
    }
    if (response && !isPaymentSettled(response.payment_status)) {
      toast.error("Người này chưa hoàn tất thanh toán, chưa thể check-in.");
      return;
    }
    const result = await recordGeneralCheckin(surveyId, id, "checkin", "manual", response?.hall);
    if (!result.ok) { toast.error(result.error ?? "Chưa ghi nhận được check-in."); return; }
    patchResponse(id, { checked_in: true, checked_in_at: result.checkedInAt ?? response?.checked_in_at ?? new Date().toISOString() });
    if (result.code === "already") toast.info("Khách đã check-in trước đó; giữ nguyên giờ check-in đầu tiên.");
    if (selectedResponse?.id === id) await loadCheckinLogs(id);
  };

  const undoCheckin = async (id: string) => {
    const response = responses.find((r) => r.id === id);
    if (sessionConfig) {
      if (!sessionFilter) { toast.info("Mở chi tiết khách để hủy check-in của buổi cần sửa."); return; }
      if (response) await toggleSession(response, sessionFilter);
      return;
    }
    const result = await recordGeneralCheckin(surveyId, id, "undo", "manual", response?.hall);
    if (!result.ok) { toast.error(result.error ?? "Chưa huỷ được check-in."); return; }
    patchResponse(id, { checked_in: false, checked_in_at: null });
    if (selectedResponse?.id === id) await loadCheckinLogs(id);
  };

  const deleteResponse = async (id: string) => {
    if (!ATTENDEE_DELETION_ENABLED) return;
    if (!(await confirm({ title: "Xoá người này?", destructive: true, confirmText: "Xoá" }))) return;
    await supabase.from("survey_responses").delete().eq("id", id);
    setResponses((prev) => prev.filter((r) => r.id !== id));
  };

  const startEdit = (r: SurveyResponse) => {
    setEditingId(r.id);
    const ans: Record<string, string> = {};
    questionOrder.forEach((k) => {
      const v = r.answers[k];
      // For choice (single), store the selected index as string for the <select> value
      ans[k] = Array.isArray(v) ? v.join(",") : String(v ?? "");
    });
    setEditAnswers(ans);
  };

  const saveEdit = async () => {
    if (!editingId) return;
    // Convert edited values back to proper types (choice → number index)
    const finalAnswers: Record<string, string | number | number[]> = {};
    let derivedHall: string | null | undefined = undefined;
    for (const [qId, raw] of Object.entries(editAnswers)) {
      const m = questionMeta[qId];
      if (m?.type === "choice") {
        const idx = parseInt(raw, 10);
        finalAnswers[qId] = m.allowMultiple ? raw.split(",").filter(Boolean).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < (m.options?.length ?? 0)) : isNaN(idx) ? raw : idx;
        // Re-derive hall if this is the hall-selector question
        if (m.isHall && !isNaN(idx) && m.options?.[idx] !== undefined) {
          derivedHall = m.options[idx];
        }
      } else {
        finalAnswers[qId] = raw;
      }
    }
    const original = responses.find((r) => r.id === editingId);
    const prevEmail = original ? findEmail(original) : undefined;
    const newEmail = Object.values(finalAnswers).find(
      (value): value is string => typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    );
    const emailChanged = !!newEmail && newEmail.toLowerCase() !== (prevEmail ?? "").toLowerCase();

    const patch: Record<string, unknown> = { answers: finalAnswers };
    if (derivedHall !== undefined) patch.hall = derivedHall;
    if (emailChanged && newEmail) patch.email = newEmail;

    const { error } = await supabase.from("survey_responses").update(patch).eq("id", editingId);
    if (error) {
      toast.error("Chưa lưu được thông tin. Vui lòng thử lại.");
      return;
    }
    setResponses((prev) => prev.map((r) => r.id === editingId
      ? { ...r, answers: finalAnswers, ...(derivedHall !== undefined ? { hall: derivedHall } : {}), ...(emailChanged && newEmail ? { email: newEmail } : {}) }
      : r));
    if (selectedResponse?.id === editingId) {
      setSelectedResponse({ ...selectedResponse, answers: finalAnswers, ...(derivedHall !== undefined ? { hall: derivedHall } : {}), ...(emailChanged && newEmail ? { email: newEmail } : {}) });
    }
    setEditingId(null);

    toast.success(emailChanged ? 'Đã lưu email mới, chưa gửi thư. Bấm "Gửi lại QR" khi cần.' : "Đã lưu thông tin.");
  };

  const loadCheckinLogs = async (responseId: string) => {
    const { data } = await supabase
      .from("checkin_logs")
      .select("*")
      .eq("response_id", responseId)
      .order("created_at", { ascending: false })
      .limit(8);
    setSelectedLogs((data ?? []) as CheckinLog[]);
  };

  const openDetail = async (r: SurveyResponse) => {
    setSelectedResponse(r);
    setSelectedLogs([]);
    setEditingId(null);
    await loadCheckinLogs(r.id);
  };

  const toggleSession = async (r: SurveyResponse, sessionName: string) => {
    const current = r.session_checkins ?? {};
    const isChecked = !!current[sessionName];
    const result = await recordSessionCheckin(surveyId, r.id, sessionName, isChecked ? "undo" : "checkin", "manual", hallFilter || undefined);
    if (!result.ok) { toast.error(result.error ?? "Chưa ghi nhận được check-in."); return; }
    if (selectedResponse?.id === r.id) await loadCheckinLogs(r.id);
    const apply = (response: SurveyResponse) => {
      const updated = { ...response.session_checkins };
      if (isChecked) delete updated[sessionName];
      else if (result.checkedInAt) updated[sessionName] = result.checkedInAt;
      return { ...response, session_checkins: updated };
    };
    setResponses((prev) => prev.map((x) => x.id === r.id ? apply(x) : x));
    setSelectedResponse((previous) => previous?.id === r.id ? apply(previous) : previous);
  };

  const addNew = async () => {
    const answers: SurveyResponse["answers"] = {};
    let hall: string | null = null;
    for (const [key, raw] of Object.entries(newAnswers)) {
      const meta = questionMeta[key];
      answers[key] = meta?.type === "choice"
        ? meta.allowMultiple ? raw.split(",").filter(Boolean).map(Number) : raw === "" ? "" : Number(raw)
        : raw;
      // Same columns as public registration/import: hall-checked sessions and
      // QR emails read survey_responses.hall/email, not only the answers.
      const value = answers[key];
      if (meta?.isHall && typeof value === "number" && meta.options?.[value] !== undefined) hall = meta.options[value];
    }
    const email = Object.values(answers)
      .find((value): value is string => typeof value === "string" && EMAIL_PATTERN.test(value.trim()))?.trim().toLowerCase();
    const { data, error } = await supabase.from("survey_responses").insert({
      survey_id: surveyId,
      answers,
      ...(email ? { email } : {}),
      ...(hall ? { hall } : {}),
    }).select("*").single();
    if (error || !data) {
      toast.error(error?.code === "23505" ? "Email này đã có trong danh sách đăng ký của form." : "Chưa thêm được khách. Vui lòng thử lại.");
      return;
    }
    setResponses((prev) => [data, ...prev.filter((r) => r.id !== data.id)]);
    setShowAddForm(false);
    setNewAnswers({});
  };

  const exportCSV = async (excel = false) => {
    const headers = [
      "STT",
      "Hội trường được phân",
      ...questionOrder.map((k) => questionLabels[k] || k),
      "Thanh toán",
      "Số tiền",
      "Tên tài khoản chuyển",
      "Ngân hàng chuyển",
      "Số TK chuyển",
      "Mã tham chiếu PayOS",
      "Mã đơn PayOS",
      "Thời gian giao dịch PayOS",
      "Check-in",
      "Thời gian check-in",
      ...sessions.flatMap((s) => [`Quyền tham dự: ${sessionLabel(sessionConfig, s)}`, `Check-in: ${sessionLabel(sessionConfig, s)}`]),
      "Đợt import",
      "Thời gian đăng ký",
    ];
    const rows = responses.map((r, i) => {
      const fields = questionOrder.map((k) => {
        const v = r.answers[k];
        const m = questionMeta[k];
        if (typeof v === "string" && v.startsWith("http")) return v;
        // Choice → export option label(s) instead of raw index
        if (m?.type === "choice" && m.options) {
          const idxs = Array.isArray(v) ? v : (typeof v === "number" ? [v] : []);
          return idxs.map((i) => m.options![i] ?? "").filter(Boolean).join(", ");
        }
        return v != null ? String(v) : "";
      });
      const sessionFields = sessions.flatMap((s) => {
        const at = r.session_checkins?.[s];
        return [canAttendSession(sessionConfig, s, r.answers) ? "Có" : "Không", at ? new Date(at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : ""];
      });
      const arrival = arrivalSummary(r, sessionConfig);
      return [
        String(i + 1),
        r.hall ?? "",
        ...fields,
        formatPaymentStatus(r.payment_status),
        r.payment_amount ? String(r.payment_amount) : "",
        r.payment_payer_name ?? "",
        r.payment_payer_bank ?? "",
        r.payment_payer_account ?? "",
        r.payment_reference ?? "",
        r.payment_order_code ? String(r.payment_order_code) : "",
        r.payment_transaction_datetime ?? "",
        hasArrival(r) ? "Có" : "Chưa",
        arrival.checked_in_at ? new Date(arrival.checked_in_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "",
        ...sessionFields,
        r.import_batch ?? "",
        new Date(r.submitted_at).toLocaleString("vi-VN"),
      ];
    });
    if (excel) {
      try {
        const XLSX = await import("xlsx");
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers, ...rows]), "Danh sách");
        XLSX.writeFile(workbook, `checkin-${(surveyTitle || "export").replace(/[<>:"/\\|?*]/g, "-")}.xlsx`);
      } catch { toast.error("Không xuất được Excel. Vui lòng thử lại."); }
      return;
    }
    const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
    const bom = "\uFEFF";
    const blob = new Blob([bom + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `checkin-${surveyTitle || "export"}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const hasArrival = (r: SurveyResponse) => arrivalSummary(r, sessionConfig).checked_in;
  const checkedCount = responses.filter(hasArrival).length;
  const totalCount = responses.length;
  const filterTotal = sessionFilter ? responses.filter((r) => canAttendSession(sessionConfig, sessionFilter, r.answers)).length : totalCount;
  const filterChecked = sessionFilter ? responses.filter((r) => canAttendSession(sessionConfig, sessionFilter, r.answers) && r.session_checkins?.[sessionFilter]).length : checkedCount;
  const pendingPaymentCount = responses.filter((r) => r.payment_status === "pending").length;
  const emailFailedCount = responses.filter((r) => r.email_status === "failed").length;

  // Stats: check-in by hour, by hall
  const checkinRate = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;
  const hallStats = (hasHallSelector ? halls : []).map((h) => {
    const inHall = responses.filter((r) => r.hall === h);
    const checked = inHall.filter(hasArrival).length;
    return { hall: h, total: inHall.length, checked };
  });
  // Check-in by hour
  const hourBuckets: Record<number, number> = {};
  responses.filter(hasArrival).forEach((r) => {
    const times = [r.checked_in_at, ...(sessionConfig ? Object.values(r.session_checkins ?? {}) : [])].filter((at): at is string => !!at && Number.isFinite(Date.parse(at)));
    if (!times.length) return;
    const firstArrival = Math.min(...times.map(Date.parse));
    const h = new Date(firstArrival + 7 * 3600000).getUTCHours();
    hourBuckets[h] = (hourBuckets[h] || 0) + 1;
  });
  // Build range from min to max hour
  const hourKeys = Object.keys(hourBuckets).map(Number);
  const minHour = hourKeys.length > 0 ? Math.min(...hourKeys) : 0;
  const maxHour = hourKeys.length > 0 ? Math.max(...hourKeys) : 0;
  const hourRange: number[] = [];
  for (let i = minHour; i <= maxHour; i++) hourRange.push(i);
  const maxHourCount = Math.max(1, ...Object.values(hourBuckets));

  const answerDisplay = (r: SurveyResponse, qid: string): string => {
    const value = r.answers[qid];
    const meta = questionMeta[qid];
    if (value == null || value === "") return "";
    if (meta?.type === "choice" && meta.options) {
      const rawItems = Array.isArray(value) ? value : [value];
      const indexes = rawItems.map((i) => Number(i)).filter((n) => Number.isInteger(n) && meta.options?.[n] !== undefined);
      return formatChoiceOptionsWithOther(indexes, meta.options, getChoiceOtherText(r.answers, qid));
    }
    if (Array.isArray(value)) return value.join(", ");
    return String(value);
  };

  const filterableFields = questionOrder
    .filter((k) => ["text", "paragraph", "choice", "province", "phone", "date"].includes(questionMeta[k]?.type ?? ""))
    .map((k) => ({ id: k, label: questionLabels[k] || k }));

  const fieldFilterOptions = (() => {
    if (!fieldFilterKey) return [];
    const set = new Set<string>();
    responses.forEach((r) => {
      const value = answerDisplay(r, fieldFilterKey);
      if (value) set.add(value);
    });
    return [...set].sort((a, b) => a.localeCompare(b, "vi"));
  })();

  /** Danh sách đợt import đã có (mới nhất trước) để lọc/chọn nhanh. */
  const importBatches = (() => {
    const set = new Set<string>();
    responses.forEach((r) => {
      const batch = (r.import_batch ?? "").trim();
      if (batch) set.add(batch);
    });
    return [...set].sort((a, b) => b.localeCompare(a, "vi"));
  })();

  const filtered = responses.filter((r) => {
    if (batchFilter && (r.import_batch ?? "") !== batchFilter) return false;
    if (sessionFilter && !canAttendSession(sessionConfig, sessionFilter, r.answers)) return false;
    const admitted = sessionConfig?.sessions.filter((session) => canAttendSession(sessionConfig, session.id, r.answers)) ?? [];
    if (participationFilter === "multiple" && admitted.length < 2) return false;
    if (participationFilter.startsWith("only:") && (admitted.length !== 1 || admitted[0].id !== participationFilter.slice(5))) return false;
    if (hallFilter && r.hall !== hallFilter) return false;
    if (fieldFilterKey && fieldFilterValue && !answerDisplay(r, fieldFilterKey).toLowerCase().includes(fieldFilterValue.toLowerCase())) return false;
    const isChecked = sessionFilter ? !!r.session_checkins?.[sessionFilter] : hasArrival(r);
    if (statusFilter === "checked" && !isChecked) return false;
    if (statusFilter === "unchecked" && isChecked) return false;
    if (statusFilter === "email_failed" && r.email_status !== "failed") return false;
    if (statusFilter === "payment_pending" && r.payment_status !== "pending") return false;
    if (!search) return true;
    const s = search.toLowerCase();
    const matchesAnswer = Object.values(r.answers).some((v) =>
      typeof v === "string" && v.toLowerCase().includes(s)
    );
    return matchesAnswer || r.id.includes(s);
  }).sort((a, b) => {
    if (sortBy === "oldest") {
      return new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime();
    }
    if (sortBy === "name") {
      return findName(a).localeCompare(findName(b), "vi");
    }
    if (sortBy === "checkin") {
      const aChecked = sessionFilter ? !!a.session_checkins?.[sessionFilter] : hasArrival(a);
      const bChecked = sessionFilter ? !!b.session_checkins?.[sessionFilter] : hasArrival(b);
      if (aChecked !== bChecked) return aChecked ? 1 : -1;
      return new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime();
    }
    if (sortBy === "hall") {
      return (a.hall || "").localeCompare(b.hall || "", "vi") || new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime();
    }
    return new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime();
  });

  // Bulk actions
  // Shift + click chọn nhanh cả khoảng giữa hai dòng (theo thứ tự đang hiển thị).
  const lastSelectedRef = useRef<string | null>(null);
  const toggleSelect = (id: string, shiftKey = false) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const anchor = lastSelectedRef.current;
      if (shiftKey && anchor && anchor !== id) {
        const ids = filtered.map((r) => r.id);
        const from = ids.indexOf(anchor);
        const to = ids.indexOf(id);
        if (from >= 0 && to >= 0) {
          const target = !prev.has(id);
          const start = Math.min(from, to);
          const end = Math.max(from, to);
          for (let i = start; i <= end; i += 1) {
            if (target) next.add(ids[i]);
            else next.delete(ids[i]);
          }
          return next;
        }
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      lastSelectedRef.current = id;
      return next;
    });
  };
  const selectAll = () => { setSelectedIds(new Set(filtered.map((r) => r.id))); };
  const clearSelection = () => { setSelectedIds(new Set()); lastSelectedRef.current = null; };
  const bulkCheckin = async () => {
    if (sessionConfig) {
      if (!sessionFilter) { toast.info("Chọn buổi trước khi điểm danh danh sách đã chọn."); return; }
      const updates = new Map<string, string>();
      let failed = 0;
      for (const id of selectedIds) {
        const result = await recordSessionCheckin(surveyId, id, sessionFilter, "checkin", "manual", hallFilter || undefined);
        if (result.ok && result.checkedInAt) updates.set(id, result.checkedInAt);
        else failed += 1;
      }
      setResponses((previous) => previous.map((r) => updates.has(r.id) ? { ...r, session_checkins: { ...r.session_checkins, [sessionFilter]: updates.get(r.id)! } } : r));
      setSelectedIds(new Set());
      if (failed) toast.warning(`${updates.size} khách đã ghi nhận; ${failed} khách chưa ghi nhận do quyền tham dự, giờ hoặc kết nối.`);
      else toast.success(`Đã ghi nhận ${updates.size} khách cho ${sessionLabel(sessionConfig, sessionFilter)}.`);
      return;
    }
    const ids = [...selectedIds].filter((id) => {
      const response = responses.find((r) => r.id === id);
      return !response || isPaymentSettled(response.payment_status);
    });
    if (ids.length === 0) {
      toast.warning("Các dòng đã chọn đều chưa hoàn tất thanh toán.");
      return;
    }
    const result = await recordGeneralCheckinBulk(surveyId, ids);
    const recorded = result.checkedIn;
    setResponses((prev) => prev.map((r) => recorded[r.id] ? { ...r, checked_in: true, checked_in_at: recorded[r.id] } : r));
    const count = Object.keys(recorded).length;
    if (!result.ok) {
      toast.error(`${result.error ?? "Chưa ghi nhận được check-in."} Đã ghi nhận ${count} khách trước khi lỗi.`);
      return;
    }
    setSelectedIds(new Set());
    const notes = [result.already ? `${result.already} khách đã check-in trước đó` : "", result.skipped ? `${result.skipped} khách bị bỏ qua (chưa thanh toán hoặc không tồn tại)` : ""].filter(Boolean);
    if (notes.length) toast.warning(`Đã check-in ${count} khách; ${notes.join("; ")}.`);
    else toast.success(`Đã check-in ${count} khách.`);
  };
  const bulkAssignHall = async (hallName: string) => {
    const ids = [...selectedIds];
    await Promise.all(ids.map((id) => supabase.from("survey_responses").update({ hall: hallName }).eq("id", id)));
    setResponses((prev) => prev.map((r) => ids.includes(r.id) ? { ...r, hall: hallName } : r));
    setSelectedIds(new Set());
    if (!halls.includes(hallName)) setHalls([...halls, hallName]);
  };
  const bulkDelete = async () => {
    if (!ATTENDEE_DELETION_ENABLED) return;
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    if (!(await confirm({ title: `Xoá ${ids.length} người đã chọn?`, description: "Thao tác này không thể hoàn tác.", destructive: true, confirmText: "Xoá" }))) return;

    const { error } = await supabase.from("survey_responses").delete().in("id", ids);
    if (error) {
      toast.error(`Xoá thất bại: ${error.message}`);
      return;
    }

    setResponses((prev) => prev.filter((r) => !ids.includes(r.id)));
    setSelectedIds(new Set());
    setSelectedResponse((current) => current && ids.includes(current.id) ? null : current);
  };

  /** Authorization/cooldown refusals are not delivery failures: keep the email badge unchanged. */
  const describeSendFailure = (status: number, body: { error?: string; detail?: string } | null) => ({
    markFailed: status !== 403 && status !== 429,
    text: body?.error === "expired"
      ? "Chỉ tài khoản quản trị (owner/admin) đã đăng nhập mới gửi lại được QR cho đăng ký cũ."
      : body?.error === "too_soon"
        ? "Vừa gửi cho người này, vui lòng đợi một chút rồi thử lại."
        : body?.detail || body?.error || "Gửi thất bại",
  });

  const sendCheckinFor = async (response: SurveyResponse, email: string): Promise<{ ok: boolean; error?: string }> => {
    setResending(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const res = await fetch("/api/send-checkin-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        // Recipient falls back to the stored email server-side.
        body: JSON.stringify({ responseId: response.id, to: email }),
      });
      if (res.ok) {
        await markEmailStatus(response.id, "sent");
        return { ok: true };
      }
      const failure = describeSendFailure(res.status, await res.json().catch(() => null));
      if (failure.markFailed) await markEmailStatus(response.id, "failed", failure.text);
      return { ok: false, error: failure.text };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Mất kết nối, chưa gửi được." };
    } finally {
      setResending(false);
    }
  };

  const resendEmail = async (r: SurveyResponse) => {
    const email = findEmail(r);
    if (!email) { toast.error("Không tìm thấy email của người này."); return; }
    const result = await sendCheckinFor(r, email);
    if (result.ok) toast.success(`Đã gửi lại QR đến ${email}`);
    else toast.error(`Gửi thất bại: ${result.error ?? "vui lòng thử lại."}`);
  };

  const sendBulkEmails = async (
    targets: { r: SurveyResponse; email: string }[],
    mode: "reminder" | "default",
    label: string,
  ) => {
    if (targets.length === 0) { toast.error("Không có ai để gửi."); return; }
    if (!(await confirm({ title: label, description: `${targets.length} người? (Resend free: tối đa 100 email/ngày)`, confirmText: "Gửi" }))) return;
    setResending(true);
    let sent = 0, failed = 0, lastError = "";
    try {
      // Send sequentially to respect rate limits
      for (const { r, email } of targets) {
        try {
          // Long batches outlive a 1-hour access token; getSession refreshes it.
          const { data: sessionData } = await supabase.auth.getSession();
          const token = sessionData.session?.access_token;
          const res = await fetch("/api/send-checkin-email", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              responseId: r.id,
              to: email,
              ...(mode === "reminder" ? { mode: "reminder" } : {}),
            }),
          });
          if (res.ok) {
            sent++;
            await markEmailStatus(r.id, "sent");
          } else {
            failed++;
            const failure = describeSendFailure(res.status, await res.json().catch(() => null));
            lastError = failure.text;
            if (failure.markFailed) await markEmailStatus(r.id, "failed", failure.text);
          }
        } catch (error) {
          failed++;
          await markEmailStatus(r.id, "failed", error instanceof Error ? error.message : "Gửi thất bại");
        }
        await new Promise((res) => setTimeout(res, 600)); // ~1.6/s to stay under limits
      }
    } finally {
      setResending(false);
    }
    if (failed > 0) toast.warning(`Đã gửi ${sent}. ${failed} thất bại${lastError ? ` (${lastError})` : ""}.`);
    else toast.success(`Đã gửi ${sent}.`);
  };

  const sendReminders = () => sendBulkEmails(
    responses
      .map((r) => ({ r, email: findEmail(r) }))
      .filter((t): t is { r: SurveyResponse; email: string } => !!t.email),
    "reminder",
    "Gửi email nhắc lịch đến",
  );

  const sendFailed = () => sendBulkEmails(
    responses
      .filter((r) => r.email_status === "failed")
      .map((r) => ({ r, email: findEmail(r) }))
      .filter((t): t is { r: SurveyResponse; email: string } => !!t.email),
    "default",
    "Gửi lại email lỗi cho",
  );

  const sendSelected = () => sendBulkEmails(
    responses
      .filter((r) => selectedIds.has(r.id))
      .map((r) => ({ r, email: findEmail(r) }))
      .filter((t): t is { r: SurveyResponse; email: string } => !!t.email),
    "reminder",
    "Gửi email cho người đã chọn:",
  );

  const downloadQrZip = async () => {
    const targets = selectedIds.size > 0 ? responses.filter((r) => selectedIds.has(r.id)) : filtered;
    if (targets.length === 0) { toast.error("Không có ai để xuất."); return; }
    setExportingQr(true);
    toast.info(`Đang tạo ${targets.length} mã QR…`);
    try {
      const [{ data: currentSurvey, error: brandingError }, { data: exportQuestions, error: questionError }] = await Promise.all([
        supabase.from("surveys").select("checkin_theme").eq("id", surveyId).single(),
        supabase.from("survey_questions").select("id, text, type, options").eq("survey_id", surveyId).order("position"),
      ]);
      if (brandingError || questionError || !currentSurvey || !exportQuestions) throw new Error("Không đọc được branding hoặc các trường của form. Vui lòng thử lại.");
      const branding = (currentSurvey.checkin_theme?.qr as QRBranding | undefined) ?? null;
      setQrBranding(branding);
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const used = new Set<string>();
      for (const r of targets) {
        const filename = uniqueQrFilename(qrExportLabel(r, exportQuestions), used);
        const blob = await fetchBrandedQrPng(buildPublicUrl(`/checkin/${r.id}`), 512, branding);
        zip.file(filename, blob);
      }
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement("a");
      a.href = url;
      a.download = `qr-${(surveyTitle || "export").replace(/\s+/g, "-").toLowerCase()}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Đã xuất ${targets.length} mã QR.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Xuất QR thất bại.");
    } finally {
      setExportingQr(false);
    }
  };

  const printBadge = (r: SurveyResponse) => {
    const name = findName(r);
    const checkinUrl = buildPublicUrl(`/checkin/${r.id}`);
    const qrImg = buildPublicUrl(buildQrImagePath(checkinUrl, 180, qrBranding));
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html><head><title>Badge</title>
      <style>body{font-family:sans-serif;display:flex;justify-content:center;align-items:center;min-height:100vh;margin:0}
      .badge{border:2px solid #333;border-radius:16px;padding:24px;width:300px;text-align:center}
      .name{font-size:24px;font-weight:bold;margin:12px 0 4px}
      .hall{font-size:14px;color:#666;margin-bottom:12px}
      .qr{margin:8px auto;display:block}
      @media print{body{padding:0}.badge{border:1px solid #000}}</style></head>
      <body><div class="badge">
      <div class="name">${escapeHtml(name)}</div>
      ${r.hall ? `<div class="hall">🏛 ${escapeHtml(r.hall)}</div>` : ""}
      <img class="qr" src="${escapeHtml(qrImg)}" width="180" height="180" />
      </div>
      <script>window.onload=function(){var img=document.querySelector('.qr');if(img.complete){window.print()}else{img.onload=function(){window.print()}}}<\/script>
      </body></html>`);
    w.document.close();
  };

  const printAllBadges = () => {
    const list = selectedIds.size > 0 ? filtered.filter((r) => selectedIds.has(r.id)) : filtered;
    if (list.length === 0) return;
    const w = window.open("", "_blank");
    if (!w) return;
    const cards = list.map((r) => {
      const name = findName(r);
      const checkinUrl = buildPublicUrl(`/checkin/${r.id}`);
      const qrImg = buildPublicUrl(buildQrImagePath(checkinUrl, 140, qrBranding));
      return `<div class="badge">
        <div class="name">${escapeHtml(name)}</div>
        ${r.hall ? `<div class="hall">🏛 ${escapeHtml(r.hall)}</div>` : '<div class="hall"></div>'}
        <img class="qr" src="${escapeHtml(qrImg)}" width="140" height="140" />
      </div>`;
    }).join("");
    w.document.write(`<!DOCTYPE html><html><head><title>Badges (${list.length})</title>
      <style>
        body{font-family:sans-serif;margin:0;padding:8mm;display:grid;grid-template-columns:repeat(2,1fr);gap:6mm}
        .badge{border:1px dashed #999;border-radius:12px;padding:16px;text-align:center;break-inside:avoid;page-break-inside:avoid}
        .name{font-size:18px;font-weight:bold;margin:8px 0 2px}
        .hall{font-size:12px;color:#666;margin-bottom:8px;min-height:14px}
        .qr{margin:4px auto;display:block}
        @media print{.badge{border:1px solid #ccc}}
      </style></head>
      <body>${cards}
      <script>window.onload=function(){var imgs=document.querySelectorAll('.qr');var loaded=0;var total=imgs.length;function done(){loaded++;if(loaded>=total){setTimeout(function(){window.print()},300)}}imgs.forEach(function(im){if(im.complete){done()}else{im.onload=done;im.onerror=done}})}<\/script>
      </body></html>`);
    w.document.close();
  };

  return (
    <div className="min-h-dvh bg-slate-50">
      {/* Header */}
      <div className="glass sticky top-0 z-20 border-b border-[color:var(--border)] px-4 py-4">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="mb-2 h-1.5 w-12 rounded-full" style={{ background: "linear-gradient(135deg, #0ea5e9, #06b6d4)" }} />
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Danh sách đăng ký</p>
              <h1 className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 leading-snug break-words">{surveyTitle}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm sm:pt-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-100 bg-sky-50 px-3 py-1 font-semibold text-sky-700"><Users size={14} /> {totalCount}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1 font-semibold text-emerald-700"><UserCheck size={14} /> {checkedCount}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 font-semibold text-indigo-700">{checkinRate}%</span>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button onClick={() => { setShowAddForm(true); setNewAnswers({}); }}
              className="admin-primary flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-transform hover:scale-[1.01]">
              <Plus size={14} /> Thêm
            </button>
            <Link href={`/attendees/${surveyId}/import`}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50">
              <Upload size={14} /> Import Excel / CSV
            </Link>
            <button onClick={() => void exportCSV(true)} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100"><Download size={14} /> Excel</button>
            <button onClick={() => void exportCSV()}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50">
              <Download size={14} /> CSV
            </button>
            <button onClick={printAllBadges}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50">
              <Printer size={14} /> In thẻ
            </button>
            <button onClick={sendReminders} disabled={resending}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50">
              <Mail size={14} /> {resending ? "Đang gửi..." : "Nhắc lịch"}
            </button>
            <button onClick={downloadQrZip} disabled={exportingQr}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              title="Tải QR theo branding đã lưu; tên ảnh ưu tiên họ tên, email, số điện thoại">
              <Download size={14} /> {exportingQr ? "Đang tạo QR…" : selectedIds.size > 0 ? `QR ZIP (${selectedIds.size})` : "QR ZIP"}
            </button>
            {emailFailedCount > 0 && (
              <button onClick={sendFailed} disabled={resending}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-50">
                <RotateCcw size={14} /> Gửi lại lỗi ({emailFailedCount})
              </button>
            )}
            {selectedIds.size > 0 && (
              <button onClick={sendSelected} disabled={resending}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm font-medium text-sky-700 transition-colors hover:bg-sky-100 disabled:opacity-50">
                <Mail size={14} /> Gửi cho đã chọn ({selectedIds.size})
              </button>
            )}
            {sessionConfig && !sessionFilter ? <button onClick={() => setShowSessions(true)} className="rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white">Chọn buổi check-in</button> : <Link href={`/scan/${surveyId}${sessionFilter ? `?session=${encodeURIComponent(sessionFilter)}${hallFilter ? `&hall=${encodeURIComponent(hallFilter)}` : ""}` : hallFilter ? `?hall=${encodeURIComponent(hallFilter)}` : ""}`} target="_blank"
              className="flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold text-on-brand transition-transform hover:scale-[1.01]"
              style={{ background: "linear-gradient(135deg, #6366f1, #4f46e5)" }}>
              <QrCode size={14} /> Scan
            </Link>}
            {vipCheckinEnabled && (!sessionConfig || sessionFilter) && (
              <Link href={`/face-checkin/${surveyId}${sessionFilter ? `?session=${encodeURIComponent(sessionFilter)}${hallFilter ? `&hall=${encodeURIComponent(hallFilter)}` : ""}` : hallFilter ? `?hall=${encodeURIComponent(hallFilter)}` : ""}`} target="_blank"
                className="flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold text-on-brand transition-transform hover:scale-[1.01]"
                style={{ background: "linear-gradient(135deg, #0ea5e9, #0891b2)" }}>
                <ShieldCheck size={14} /> VIP Face
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-4">
        {/* Detailed stats: by hall + by hour */}
        {(hallStats.length > 0 || hourRange.length > 0) && (
          <div className="glass relative mb-4 overflow-hidden rounded-2xl">
            <div className="absolute inset-x-0 top-0 h-1" style={{ background: "linear-gradient(90deg, #0ea5e9, #06b6d400)" }} />
            <button onClick={() => setShowStats((s) => !s)}
              className="flex w-full items-center justify-between px-4 py-3 transition-colors hover:bg-white/50">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <BarChart3 size={15} className="text-sky-500" /> Thống kê chi tiết
                <span className="text-xs font-normal text-slate-400">{checkedCount}/{totalCount} đã check-in</span>
              </span>
              <span className="text-xs text-slate-400">{showStats ? "▲" : "▼"}</span>
            </button>
            <AnimatePresence>
              {showStats && (
                <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
                  <div className="px-4 pb-4">
                    {hallStats.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-medium text-slate-600">Theo hội trường</p>
                        {hallStats.map((h) => (
                          <div key={h.hall}>
                            <div className="flex items-center justify-between text-[11px] mb-1">
                              <span className="text-slate-600 font-medium">🏛 {h.hall}</span>
                              <span className="text-slate-500">{h.checked}/{h.total}</span>
                            </div>
                            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full rounded-full" style={{ width: `${h.total > 0 ? (h.checked / h.total) * 100 : 0}%`, background: "linear-gradient(90deg, #6366f1, #8b5cf6)" }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {hourRange.length > 0 && (
                      <div className={hallStats.length > 0 ? "mt-4 border-t border-slate-100 pt-3" : ""}>
                        <p className="text-[11px] font-medium text-slate-600 mb-2">Check-in theo giờ</p>
                        <div className="flex items-end gap-1 h-16">
                          {hourRange.map((h) => {
                            const count = hourBuckets[h] || 0;
                            return (
                              <div key={h} className="flex-1 flex flex-col items-center gap-1">
                                <div className="w-full rounded-t" style={{ height: `${count > 0 ? (count / maxHourCount) * 100 : 5}%`, minHeight: "2px", background: count > 0 ? "linear-gradient(180deg, #818cf8, #6366f1)" : "#e2e8f0" }} title={`${count} người`} />
                                <span className="text-[9px] text-slate-400">{h}h</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Sessions panel */}
        {sessionsEnabled && (
        <div className="glass relative mb-4 overflow-hidden rounded-2xl">
          <div className="absolute inset-x-0 top-0 h-1" style={{ background: "linear-gradient(90deg, #6366f1, #6366f100)" }} />
          <button onClick={() => setShowSessions((s) => !s)}
            className="flex w-full items-center justify-between px-4 py-3 transition-colors hover:bg-white/50">
            <span className="text-sm font-semibold text-slate-700 flex items-center gap-2">🕐 Điểm danh nhiều buổi {sessions.length > 0 && <span className="text-xs text-slate-400">({sessions.length} buổi)</span>}</span>
            <span className="text-slate-400 text-xs">{showSessions ? "▲" : "▼"}</span>
          </button>
          <AnimatePresence>
            {showSessions && (
              <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
                <div className="px-4 pb-4 space-y-2">
                  <p className="text-xs text-slate-500">Mỗi buổi có link quét riêng, dùng cùng QR của khách. Chọn hội trường được phân ở bộ lọc để đưa vào link quét. Điểm danh từng buổi không tự xác nhận đủ điều kiện cấp CME.</p>
                  {sessionConfig && <p className="text-xs font-medium text-indigo-700">Dự {sessionConfig.sessions.length === 2 ? "cả hai buổi" : "nhiều buổi"}: {responses.filter((r) => sessionConfig.sessions.filter((session) => canAttendSession(sessionConfig, session.id, r.answers)).length >= 2).length} người · Khách dùng cùng một QR cho các buổi đã đăng ký.</p>}
                  {sessions.map((s) => {
                    const checkedInSession = responses.filter((r) => r.session_checkins?.[s]).length;
                    const eligible = responses.filter((r) => canAttendSession(sessionConfig, s, r.answers)).length;
                    const definition = sessionConfig?.sessions.find((session) => session.id === s);
                    const archived = !!sessionConfig && !definition;
                    const scanUrl = buildPublicUrl(`/scan/${surveyId}?session=${encodeURIComponent(s)}${hallFilter ? `&hall=${encodeURIComponent(hallFilter)}` : ""}`);
                    const faceUrl = buildPublicUrl(`/face-checkin/${surveyId}?session=${encodeURIComponent(s)}${hallFilter ? `&hall=${encodeURIComponent(hallFilter)}` : ""}`);
                    return (
                      <div key={s} className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-slate-800 truncate">{sessionLabel(sessionConfig, s)}{definition?.hall ? ` · ${definition.hall}` : ""}</p>
                          <p className="text-[11px] text-slate-500">{archived ? `${checkedInSession} lượt đã ghi nhận · Buổi cũ` : `${checkedInSession}/${eligible} đã điểm danh`}</p>
                          {definition && (definition.opensAt || definition.closesAt) && <p className="text-[11px] text-slate-500">{definition.opensAt ? new Date(definition.opensAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "Mở không giới hạn"} — {definition.closesAt ? new Date(definition.closesAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "Đóng không giới hạn"}</p>}
                        </div>
                        {!archived && <>
                        <button onClick={() => { navigator.clipboard.writeText(scanUrl); toast.success("Đã copy link quét buổi này!"); }}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100">Copy link</button>
                        <a href={scanUrl} target="_blank" rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-on-brand bg-indigo-600 hover:bg-indigo-500">Mở scan</a>
                        {vipCheckinEnabled && <a href={faceUrl} target="_blank" rel="noopener noreferrer" className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-indigo-700 bg-indigo-100">VIP Face</a>}
                        </>}
                        {!sessionConfig && <button onClick={() => removeSession(s)} className="px-2 py-1.5 rounded-lg text-red-600 hover:bg-red-50"><Trash2 size={12} /></button>}
                      </div>
                    );
                  })}
                  {sessionConfig ? <Link href={`/admin/forms/${surveyId}`} className="block rounded-lg bg-indigo-50 px-3 py-2 text-center text-sm font-medium text-indigo-600">Chỉnh buổi, hội trường và quyền tham dự trong form</Link> : <button onClick={addSession} className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors">
                    <Plus size={14} /> Thêm buổi
                  </button>}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        )}

        {/* Add new form */}
        <AnimatePresence>
          {showAddForm && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden mb-4">
              <div className="glass rounded-2xl border border-emerald-200 p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-slate-800">Thêm người mới</h3>
                  <button onClick={() => setShowAddForm(false)} className="text-slate-400 hover:text-slate-600"><X size={16} /></button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {questionOrder.map((k) => (
                    <div key={k}>
                      <label className="text-[11px] text-slate-500 mb-0.5 block">{questionLabels[k]}</label>
                      {questionMeta[k]?.type === "choice" ? <select multiple={questionMeta[k].allowMultiple} value={questionMeta[k].allowMultiple ? (newAnswers[k] ?? "").split(",").filter(Boolean) : newAnswers[k] ?? ""} onChange={(e) => setNewAnswers({ ...newAnswers, [k]: questionMeta[k].allowMultiple ? Array.from(e.target.selectedOptions, (option) => option.value).join(",") : e.target.value })} className="admin-field w-full rounded-lg px-3 py-2 text-sm"><option value="">— Chọn —</option>{questionMeta[k].options?.map((option, index) => <option key={index} value={index}>{option}</option>)}</select> : <input value={newAnswers[k] ?? ""} onChange={(e) => setNewAnswers({ ...newAnswers, [k]: e.target.value })} className="admin-field w-full rounded-lg px-3 py-2 text-sm focus:outline-none" />}
                    </div>
                  ))}
                </div>
                <button onClick={addNew} className="mt-3 px-4 py-2 rounded-lg bg-sky-600 text-on-brand text-sm font-medium hover:bg-sky-500 transition-colors">
                  <Plus size={14} className="inline mr-1" /> Thêm vào danh sách
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Search + filters */}
        <div className="mb-4 space-y-2">
          <div className="flex flex-col gap-2 lg:flex-row">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo tên, SĐT, email, tỉnh thành..."
                className="admin-field w-full rounded-xl py-3 pl-10 pr-4 text-sm focus:outline-none" />
            </div>
            <div className="flex gap-2">
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="admin-dark-select admin-field min-w-44 flex-1 rounded-xl px-3 py-3 text-sm focus:outline-none lg:flex-none">
                <option value="newest">Mới nhất</option>
                <option value="oldest">Cũ nhất</option>
                <option value="name">Tên A-Z</option>
                <option value="checkin">Chưa check-in trước</option>
                {hasHallSelector && <option value="hall">Theo hội trường</option>}
              </select>
              {hasHallSelector && halls.length > 0 && (
                <select value={hallFilter} onChange={(e) => setHallFilter(e.target.value)}
                  className="admin-dark-select admin-field min-w-44 flex-1 rounded-xl px-3 py-3 text-sm focus:outline-none lg:flex-none">
                  <option value="">Tất cả hội trường được phân</option>
                  {halls.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              )}
              {importBatches.length > 0 && (
                <>
                  <select value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}
                    className="admin-dark-select admin-field min-w-44 flex-1 rounded-xl px-3 py-3 text-sm focus:outline-none lg:flex-none">
                    <option value="">Tất cả đợt import</option>
                    {importBatches.map((batch) => <option key={batch} value={batch}>{batch}</option>)}
                  </select>
                  {batchFilter && (
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set(filtered.map((r) => r.id)))}
                      className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-50"
                    >
                      Chọn cả đợt ({filtered.length})
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
          {filterableFields.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                value={fieldFilterKey}
                onChange={(e) => { setFieldFilterKey(e.target.value); setFieldFilterValue(""); }}
                className="admin-dark-select admin-field min-w-44 rounded-xl px-3 py-2.5 text-sm focus:outline-none sm:max-w-xs"
              >
                <option value="">Lọc theo trường…</option>
                {filterableFields.map((field) => (
                  <option key={field.id} value={field.id}>{field.label}</option>
                ))}
              </select>
              {fieldFilterKey && (
                <div className="relative sm:max-w-xs sm:flex-1">
                  <input
                    list="field-filter-values"
                    value={fieldFilterValue}
                    onChange={(e) => setFieldFilterValue(e.target.value)}
                    placeholder="Nhập/tìm giá trị…"
                    className="admin-field w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none"
                  />
                  <datalist id="field-filter-values">
                    {fieldFilterOptions.map((value) => (
                      <option key={value} value={value} />
                    ))}
                  </datalist>
                </div>
              )}
              {fieldFilterKey && (
                <button
                  onClick={() => { setFieldFilterKey(""); setFieldFilterValue(""); }}
                  className="self-start rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-500 hover:text-slate-800 sm:self-auto"
                >
                  Xóa lọc
                </button>
              )}
            </div>
          )}
          {sessionConfig && <div className="flex flex-wrap gap-2">
            <select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className="admin-field rounded-xl px-3 py-2.5 text-sm"><option value="">Tất cả buổi tham dự</option>{sessionConfig.sessions.map((session) => <option key={session.id} value={session.id}>{session.name}</option>)}</select>
            <select value={participationFilter} onChange={(e) => setParticipationFilter(e.target.value)} className="admin-field rounded-xl px-3 py-2.5 text-sm"><option value="">Tất cả nhóm đăng ký</option>{sessionConfig.sessions.map((session) => <option key={session.id} value={`only:${session.id}`}>Chỉ {session.name}</option>)}<option value="multiple">{sessionConfig.sessions.length === 2 ? "Dự cả hai buổi" : "Dự nhiều buổi"}</option></select>
            {sessionFilter && <p className="self-center text-xs text-indigo-700">Bộ lọc đã/chưa check-in áp dụng cho {sessionLabel(sessionConfig, sessionFilter)}.</p>}
          </div>}
          <div className="flex flex-wrap gap-1.5">
            {([
              { value: "all", label: `Tất cả (${filterTotal})` },
              { value: "checked", label: `Đã check-in (${filterChecked})` },
              { value: "unchecked", label: `Chưa check-in (${filterTotal - filterChecked})` },
              { value: "payment_pending", label: `Chờ thanh toán (${pendingPaymentCount})` },
              { value: "email_failed", label: `Email lỗi (${emailFailedCount})` },
            ] as const).map((option) => (
              <button
                key={option.value}
                onClick={() => setStatusFilter(option.value)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === option.value
                    ? "border-sky-300 bg-sky-500 text-on-brand"
                    : "border-slate-200 bg-white text-slate-600 hover:border-sky-200 hover:text-sky-700"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bulk actions */}
        {selectedIds.size > 0 && (
          <div className="glass-strong mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 px-4 py-2.5">
            <span className="text-sm font-semibold text-indigo-700">{selectedIds.size} đã chọn</span>
            <button onClick={bulkCheckin} className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-on-brand hover:bg-sky-400">Check-in tất cả</button>
            {hasHallSelector && !sessionConfig && <button onClick={() => {
              const name = prompt("Tên hội trường:");
              if (name) bulkAssignHall(name);
            }} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-on-brand" style={{ background: "linear-gradient(135deg, #6366f1, #4f46e5)" }}>Gán hội trường</button>}
            <button onClick={printAllBadges} className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-on-brand hover:bg-slate-600">In thẻ đã chọn</button>
            {ATTENDEE_DELETION_ENABLED && <button onClick={bulkDelete} className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-100">Xoá đã chọn</button>}
            <button onClick={clearSelection} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">Bỏ chọn</button>
            <button onClick={selectAll} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">Chọn tất cả</button>
            <span className="hidden text-[11px] text-slate-500 sm:inline">Giữ <kbd className="rounded border border-slate-300 bg-white px-1">Shift</kbd> rồi bấm để chọn cả khoảng</span>
          </div>
        )}

        {/* List */}
        <div className="glass-strong divide-y divide-[color:var(--border)] overflow-hidden rounded-2xl">
          {filtered.slice(0, visibleLimit).map((r) => {
            const rowChecked = sessionFilter ? !!r.session_checkins?.[sessionFilter] : hasArrival(r);
            const name = findName(r);
            const hall = assignedHallForDisplay(displayQuestions, r);
            const identityDetails = identityQuestions.flatMap((q) => {
              const raw = r.answers[q.id];
              if (raw == null || raw === "" || (typeof raw === "string" && !raw.trim()) || (Array.isArray(raw) && !raw.length)) return [];
              const value = formatAttendanceAnswer(raw, q);
              return value ? [{ id: q.id, label: q.text, value }] : [];
            });
            const time = new Date(r.submitted_at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
            const rowTone = selectedIds.has(r.id)
              ? "bg-sky-50/80 hover:bg-sky-50"
              : "bg-transparent hover:bg-sky-50/50";

            return (
              <div key={r.id} className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors ${rowTone}`}>
                <input type="checkbox" checked={selectedIds.has(r.id)}
                  onClick={(event) => { event.stopPropagation(); toggleSelect(r.id, event.shiftKey); }}
                  onChange={() => { /* chọn xử lý ở onClick để đọc được shiftKey */ }}
                  aria-label="Chọn người này"
                  className="h-4 w-4 flex-shrink-0 cursor-pointer rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
                <div className="flex-1 min-w-0 flex items-center gap-3" onClick={() => { void openDetail(r); }}>
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${rowChecked ? "bg-emerald-100" : "bg-slate-100"}`}>
                    {rowChecked ? <UserCheck size={16} className="text-emerald-600" /> : <Users size={16} className="text-slate-400" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate" title={name}>{name}{hall && <span className="text-xs text-indigo-500 ml-2">🏛 {hall}</span>}</p>
                    {identityDetails.length > 0 && <dl className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-600">
                      {identityDetails.map((detail) => <div key={detail.id}>
                        <dt className="sr-only">{detail.label}</dt><dd>{detail.value}</dd>
                      </div>)}
                    </dl>}
                    <p className="text-xs text-slate-500">
                      {time}
                      {r.checked_in_at && <span className="text-emerald-600 ml-2">✓ {new Date(r.checked_in_at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</span>}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <PaymentStatusBadge response={r} compact />
                      <EmailStatusBadge response={r} compact />
                      {sessionConfig?.sessions.map((session) => canAttendSession(sessionConfig, session.id, r.answers) && <span key={session.id} className={`rounded-full px-2 py-0.5 text-[10px] ${r.session_checkins?.[session.id] ? "bg-emerald-100 text-emerald-700" : "bg-indigo-50 text-indigo-700"}`}>{session.name}{r.session_checkins?.[session.id] ? " ✓" : " · đã đăng ký"}</span>)}
                    </div>
                  </div>
                </div>
                {(!sessionConfig || sessionFilter) && (!rowChecked ? (
                  <button
                    onClick={(e) => { e.stopPropagation(); doCheckin(r.id); }}
                    disabled={!isPaymentSettled(r.payment_status)}
                    className="rounded-lg bg-sky-500 px-2.5 py-1.5 text-xs font-semibold text-on-brand hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    Check-in
                  </button>
                ) : (
                  <span className="text-emerald-600 text-xs font-semibold">✓</span>
                ))}
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <Users size={34} className="text-slate-300" />
              <p className="text-sm text-slate-500">Không có kết quả phù hợp</p>
            </div>
          )}
          {filtered.length > visibleLimit && (
            <div className="flex justify-center py-3">
              <button
                onClick={() => setVisibleLimit((limit) => limit + 200)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Hiển thị thêm (còn {(filtered.length - visibleLimit).toLocaleString("vi-VN")})
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Detail/Edit Modal */}
      <AnimatePresence>
        {selectedResponse && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
            onClick={() => { setSelectedResponse(null); setEditingId(null); }}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="glass-strong rounded-2xl p-5 w-full max-w-lg shadow-2xl max-h-[85vh] overflow-y-auto"
              role="dialog" aria-modal="true" aria-label="Chi tiết người tham dự"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Status badges */}
              <div className="mb-3 flex flex-wrap gap-1.5">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${hasArrival(selectedResponse) ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                  {hasArrival(selectedResponse) ? <><UserCheck size={12} /> Đã đến</> : <><Users size={12} /> Chưa check-in</>}
                </span>
                <PaymentStatusBadge response={selectedResponse} />
                <EmailStatusBadge response={selectedResponse} />
              </div>

              {/* Name */}
              <h2 className="text-xl font-bold text-slate-800 mb-4">
                {findName(selectedResponse)}
              </h2>

              {/* Fields */}
              <div className="space-y-3 mb-5">
                {displayQuestions.map(({ id: k }) => {
                  const meta = questionMeta[k];
                  const isChoice = meta?.type === "choice" && meta.options;
                  return (
                    <div key={k}>
                      <label className="text-xs text-slate-500 mb-1 block">
                        {questionLabels[k]}{meta?.isHall && <span className="text-indigo-500 ml-1">🏛</span>}
                      </label>
                      {editingId === selectedResponse.id ? (
                        isChoice ? (
                          <select
                            multiple={meta?.allowMultiple}
                            value={meta?.allowMultiple ? (editAnswers[k] ?? "").split(",").filter(Boolean) : editAnswers[k] ?? ""}
                            onChange={(e) => setEditAnswers({ ...editAnswers, [k]: meta?.allowMultiple ? Array.from(e.target.selectedOptions, (option) => option.value).join(",") : e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:border-indigo-400"
                          >
                            <option value="">— Chọn —</option>
                            {meta!.options!.map((opt, oi) => (
                              <option key={oi} value={oi}>{opt}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            value={editAnswers[k] ?? ""}
                            onChange={(e) => setEditAnswers({ ...editAnswers, [k]: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-indigo-400"
                          />
                        )
                      ) : (
                        <p className="text-sm text-slate-800 font-medium">
                          {(() => {
                            const v = selectedResponse.answers[k];
                            if (typeof v === "string" && /^https?:\/\//i.test(v)) {
                              return (
                                <a href={v} target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline">
                                  {isPdfUploadUrl(v) ? "Xem file PDF" : "Xem file"}
                                </a>
                              );
                            }
                            // Choice → show option label instead of raw index
                            if (isChoice) {
                              if (v == null || v === "" || (Array.isArray(v) && !v.length)) return <span className="text-slate-400 italic">—</span>;
                              return formatAttendanceAnswer(v, meta);
                            }
                            return v != null && v !== "" ? String(v) : <span className="text-slate-400 italic">—</span>;
                          })()}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Timestamps */}
              <div className="text-xs text-slate-500 space-y-0.5 mb-4 border-t border-slate-100 pt-3">
                <p>Đăng ký: {new Date(selectedResponse.submitted_at).toLocaleString("vi-VN")}</p>
                {selectedResponse.paid_at && <p>Thanh toán: {new Date(selectedResponse.paid_at).toLocaleString("vi-VN")}</p>}
                {selectedResponse.checked_in_at && <p>Check-in: {new Date(selectedResponse.checked_in_at).toLocaleString("vi-VN")}</p>}
              </div>

              {selectedResponse.payment_status && selectedResponse.payment_status !== "not_required" && (
                <div className="mb-4 rounded-xl border border-cyan-100 bg-cyan-50/70 p-3">
                  <p className="mb-2 text-xs font-semibold text-cyan-800">Đối chiếu thanh toán</p>
                  <div className="space-y-1 text-xs text-slate-700">
                    <p><span className="text-slate-500">Tên đăng ký:</span> {findName(selectedResponse)}</p>
                    <p><span className="text-slate-500">Tên tài khoản chuyển:</span> {selectedResponse.payment_payer_name || "Chưa có từ PayOS"}</p>
                    <p><span className="text-slate-500">Ngân hàng:</span> {selectedResponse.payment_payer_bank || "—"}</p>
                    <p><span className="text-slate-500">Số TK chuyển:</span> {selectedResponse.payment_payer_account || "—"}</p>
                    <p><span className="text-slate-500">Mã tham chiếu:</span> {selectedResponse.payment_reference || "—"}</p>
                    <p><span className="text-slate-500">Mã đơn PayOS:</span> {selectedResponse.payment_order_code || "—"}</p>
                    <p><span className="text-slate-500">Thời gian giao dịch:</span> {selectedResponse.payment_transaction_datetime || "—"}</p>
                  </div>
                </div>
              )}

              {selectedLogs.length > 0 && (
                <div className="mb-4 border-t border-slate-100 pt-3">
                  <p className="text-xs font-medium text-slate-600 mb-2">Lịch sử check-in</p>
                  <div className="space-y-1.5">
                    {selectedLogs.map((log) => (
                      <div key={log.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 text-xs">
                        <span className="font-medium text-slate-700">{formatLogLabel({ ...log, session_name: log.session_name ? sessionLabel(sessionConfig, log.session_name) : null })}</span>
                        <span className="text-slate-400">{new Date(log.created_at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Session check-ins */}
              {sessionsEnabled && sessions.length > 0 && (
                <div className="mb-4 border-t border-slate-100 pt-3">
                  <p className="text-xs font-medium text-slate-600 mb-2">Điểm danh theo buổi (bấm để đổi)</p>
                  <div className="space-y-1.5">
                    {sessions.map((s) => {
                      const at = selectedResponse.session_checkins?.[s];
                        const eligible = canAttendSession(sessionConfig, s, selectedResponse.answers);
                      return (
                        <button key={s} onClick={() => toggleSession(selectedResponse, s)} disabled={!eligible && !at}
                          className="w-full flex items-center justify-between text-xs px-2.5 py-2 rounded-lg hover:bg-slate-50 transition-colors">
                          <span className="text-slate-600">{sessionLabel(sessionConfig, s)}</span>
                          {at ? (
                            <span className="text-emerald-600 font-medium">✓ {new Date(at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</span>
                          ) : (
                            <span className="text-slate-400">{eligible ? "Chưa · bấm để điểm danh" : "Không đăng ký buổi này"}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap gap-2">
                {editingId === selectedResponse.id ? (
                  <>
                    <button onClick={saveEdit} className="flex items-center gap-1 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-on-brand hover:bg-sky-400">
                      <Save size={14} /> Lưu
                    </button>
                    <button onClick={() => setEditingId(null)} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">Huỷ</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => startEdit(selectedResponse)} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                      <Pencil size={14} /> Sửa
                    </button>
                    <button onClick={() => printBadge(selectedResponse)} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                      <Printer size={14} /> In QR
                    </button>
                    <button onClick={() => resendEmail(selectedResponse)} disabled={resending}
                      className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                      <Mail size={14} /> {resending ? "Đang gửi..." : "Gửi lại QR"}
                    </button>
                    {!sessionConfig && (!selectedResponse.checked_in ? (
                      <button onClick={() => { doCheckin(selectedResponse.id); setSelectedResponse({ ...selectedResponse, checked_in: true, checked_in_at: new Date().toISOString() }); }}
                        className="flex items-center gap-1 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-on-brand hover:bg-sky-400">
                        <UserCheck size={14} /> Check-in
                      </button>
                    ) : (
                      <button onClick={() => { undoCheckin(selectedResponse.id); setSelectedResponse({ ...selectedResponse, checked_in: false, checked_in_at: null }); }}
                        className="flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-100">
                        <RotateCcw size={14} /> Huỷ check-in
                      </button>
                    ))}
                    {ATTENDEE_DELETION_ENABLED && <button onClick={() => { deleteResponse(selectedResponse.id); setSelectedResponse(null); }}
                      className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100">
                      <Trash2 size={14} /> Xoá
                    </button>}
                  </>
                )}

                {/* Hall assignment */}
                {hasHallSelector && editingId !== selectedResponse.id && (
                  <div className="mt-1 flex w-full items-center gap-2 border-t border-slate-100 pt-3">
                    <span className="text-xs text-slate-500">Hội trường:</span>
                    <input
                      value={selectedResponse.hall ?? ""}
                      onChange={(e) => setSelectedResponse({ ...selectedResponse, hall: e.target.value })}
                      onBlur={async () => {
                        await supabase.from("survey_responses").update({ hall: selectedResponse.hall || null }).eq("id", selectedResponse.id);
                        setResponses((prev) => prev.map((r) => r.id === selectedResponse.id ? { ...r, hall: selectedResponse.hall } : r));
                        const h = selectedResponse.hall;
                        if (h && !halls.includes(h)) setHalls([...halls, h]);
                      }}
                      placeholder="Nhập tên..."
                      className="admin-field flex-1 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function isPaymentSettled(status: SurveyResponse["payment_status"]) {
  return !status || status === "not_required" || status === "paid";
}

function formatPaymentStatus(status: SurveyResponse["payment_status"]) {
  if (!status || status === "not_required") return "Không yêu cầu";
  if (status === "paid") return "Đã thanh toán";
  if (status === "pending") return "Chờ thanh toán";
  if (status === "cancelled") return "Đã huỷ";
  if (status === "expired") return "Hết hạn";
  return "Lỗi thanh toán";
}

function PaymentStatusBadge({ response, compact = false }: { response: SurveyResponse; compact?: boolean }) {
  const status = response.payment_status;
  if (!status || status === "not_required") return null;

  const className = compact ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs font-medium";
  const amount = response.payment_amount
    ? new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(response.payment_amount)
    : "";

  if (status === "paid") {
    return (
      <span className={`inline-flex items-center gap-1 rounded-full bg-cyan-50 text-cyan-700 ${className}`} title={amount ? `${amount} VND` : undefined}>
        <CreditCard size={compact ? 10 : 12} /> Đã thanh toán
      </span>
    );
  }

  if (status === "pending") {
    return (
      <span className={`inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-700 ${className}`} title={amount ? `${amount} VND` : undefined}>
        <CreditCard size={compact ? 10 : 12} /> Chờ thanh toán
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-red-50 text-red-700 ${className}`} title={response.payment_error ?? undefined}>
      <CreditCard size={compact ? 10 : 12} /> {formatPaymentStatus(status)}
    </span>
  );
}

function EmailStatusBadge({ response, compact = false }: { response: SurveyResponse; compact?: boolean }) {
  const hasEmail = !!(response.email || Object.values(response.answers).find((v) => typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)));
  if (!hasEmail) {
    return (
      <span className={`inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-500 ${compact ? "mt-1 px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs font-medium"}`}>
        <Mail size={compact ? 10 : 12} /> Không có email
      </span>
    );
  }

  const status = response.email_status;
  if (status === "sent") {
    if (response.email_bounced_at || response.email_last_event === "bounced") {
      return (
        <span className={`inline-flex items-center gap-1 rounded-full bg-red-50 text-red-700 ${compact ? "mt-1 px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs font-medium"}`}>
          <Mail size={compact ? 10 : 12} /> Không tới
        </span>
      );
    }
    if (response.email_opened_at || response.email_last_event === "opened") {
      return (
        <span className={`inline-flex items-center gap-1 rounded-full bg-teal-50 text-teal-700 ${compact ? "mt-1 px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs font-medium"}`}>
          <Mail size={compact ? 10 : 12} /> Đã mở
        </span>
      );
    }
    if (response.email_delivered_at || response.email_last_event === "delivered") {
      return (
        <span className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 ${compact ? "mt-1 px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs font-medium"}`}>
          <Mail size={compact ? 10 : 12} /> Đã nhận
        </span>
      );
    }
    return (
      <span className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 ${compact ? "mt-1 px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs font-medium"}`}>
        <Mail size={compact ? 10 : 12} /> Đã gửi QR
      </span>
    );
  }

  if (status === "failed") {
    return (
      <span className={`inline-flex items-center gap-1 rounded-full bg-red-50 text-red-700 ${compact ? "mt-1 px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs font-medium"}`} title={response.email_error ?? undefined}>
        <Mail size={compact ? 10 : 12} /> Lỗi gửi QR
      </span>
    );
  }

  if (status === "pending") {
    return (
      <span className={`inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-700 ${compact ? "mt-1 px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs font-medium"}`}>
        <Mail size={compact ? 10 : 12} /> Đang chờ gửi
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-500 ${compact ? "mt-1 px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs font-medium"}`}>
      <Mail size={compact ? 10 : 12} /> Chưa gửi QR
    </span>
  );
}

function formatLogLabel(log: CheckinLog) {
  const actionLabel: Record<CheckinLog["action"], string> = {
    checkin: "Check-in",
    undo_checkin: "Huỷ check-in",
    session_checkin: "Điểm danh buổi",
    session_uncheckin: "Huỷ điểm danh buổi",
  };
  const methodLabel: Record<CheckinLog["method"], string> = {
    qr: "QR",
    face: "Face",
    manual: "Thủ công",
    bulk: "Hàng loạt",
  };

  const extra = log.session_name || log.hall;
  return `${actionLabel[log.action]} · ${methodLabel[log.method]}${extra ? ` · ${extra}` : ""}`;
}


