import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  buildDuplicateMessage,
  normalizeDuplicateValue,
  resolveDuplicateCheckQuestionIds,
  type DuplicateCheckQuestionLike,
  type DuplicateCheckSurveyLike,
  type DuplicateFieldKind,
  type DuplicateMatchStatus,
} from "@/lib/duplicate-check";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAGE_SIZE = 500;
const MAX_SCAN_ROWS = 10_000;

// Bounded in-memory sliding-window rate limiter (zero external Redis dependency)
const WINDOW_MS = 60_000;
const PER_SURVEY_LIMIT = 30;
const GLOBAL_IP_LIMIT = 120;
const MAX_TRACKED_KEYS = 5_000;

const rateBuckets = new Map<string, number[]>();

export function resetDuplicateRateLimiterForTests() {
  rateBuckets.clear();
}

function pruneOldBuckets(nowMs: number) {
  const cutoff = nowMs - WINDOW_MS;
  for (const [key, timestamps] of rateBuckets.entries()) {
    const fresh = timestamps.filter((ts) => ts > cutoff);
    if (fresh.length === 0) {
      rateBuckets.delete(key);
    } else if (fresh.length !== timestamps.length) {
      rateBuckets.set(key, fresh);
    }
  }
  if (rateBuckets.size > MAX_TRACKED_KEYS) {
    const excess = rateBuckets.size - MAX_TRACKED_KEYS;
    let removed = 0;
    for (const key of rateBuckets.keys()) {
      rateBuckets.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

function consumeBucket(
  key: string,
  limit: number,
  nowMs: number,
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const cutoff = nowMs - WINDOW_MS;
  const existing = rateBuckets.get(key) ?? [];
  const fresh = existing.filter((ts) => ts > cutoff);
  if (fresh.length >= limit) {
    const oldest = fresh[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + WINDOW_MS - nowMs) / 1000));
    rateBuckets.set(key, fresh);
    return { allowed: false, retryAfterSec };
  }
  fresh.push(nowMs);
  rateBuckets.set(key, fresh);
  return { allowed: true };
}

export function checkDuplicateRateLimit(
  ip: string,
  surveyId: string,
  nowMs = Date.now(),
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  if (rateBuckets.size > Math.floor(MAX_TRACKED_KEYS * 0.8)) {
    pruneOldBuckets(nowMs);
  }
  const cleanIp = (ip || "unknown").slice(0, 96);
  const globalCheck = consumeBucket(`g:${cleanIp}`, GLOBAL_IP_LIMIT, nowMs);
  if (!globalCheck.allowed) return globalCheck;
  return consumeBucket(`s:${cleanIp}:${surveyId}`, PER_SURVEY_LIMIT, nowMs);
}

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

/**
 * Strictly requires SUPABASE_SERVICE_ROLE_KEY — never falls back to anon key.
 */
export function createStrictServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function mapPaymentStatusToDuplicateStatus(
  paymentStatus: string | null | undefined,
): DuplicateMatchStatus {
  if (paymentStatus === "paid") return "paid";
  if (
    paymentStatus === "pending"
    || paymentStatus === "cancelled"
    || paymentStatus === "expired"
    || paymentStatus === "failed"
  ) {
    return "pending";
  }
  return "registered";
}

function statusPriority(status: DuplicateMatchStatus): number {
  if (status === "paid") return 3;
  if (status === "registered") return 2;
  return 1;
}

export interface DuplicateCheckInput {
  surveyId: string;
  survey: DuplicateCheckSurveyLike;
  questions: DuplicateCheckQuestionLike[];
  /** Question values keyed by questionId. */
  valuesByQuestionId: Record<string, unknown>;
  /** Optional top-level email (checked against `survey_responses.email` when email checks are active). */
  email?: string | null;
  /** Optional kinds to skip (e.g. skip `"email"` in PayOS create-payment when same-email resume runs separately). */
  excludeKinds?: DuplicateFieldKind[];
  /** Optional single questionId restriction (for live single-field typing checks). */
  onlyQuestionId?: string;
  /** Optional responseId to ignore (never flag the same row). */
  ignoreResponseId?: string | null;
}

export interface ServerDuplicateMatch {
  duplicate: boolean;
  status?: DuplicateMatchStatus;
  fieldKind?: DuplicateFieldKind;
  questionId?: string;
  questionLabel?: string;
  message?: string;
  /** Server-internal only — NEVER serialize directly to public API clients! */
  matchedResponseId?: string;
  matchedPaymentStatus?: string | null;
}

export interface PublicDuplicateResponse {
  ok: true;
  duplicate: boolean;
  status?: DuplicateMatchStatus;
  fieldKind?: DuplicateFieldKind;
  message?: string;
}

/**
 * Strips all internal fields (matchedResponseId, matchedPaymentStatus, etc.) so
 * public endpoints never leak PII or entry credentials.
 */
export function toPublicDuplicateResponse(
  match: ServerDuplicateMatch,
): PublicDuplicateResponse {
  if (!match.duplicate || !match.status) {
    return { ok: true, duplicate: false };
  }
  return {
    ok: true,
    duplicate: true,
    status: match.status,
    fieldKind: match.fieldKind,
    message:
      match.message
      || buildDuplicateMessage(
        match.status,
        match.fieldKind ?? "text",
        match.questionLabel,
      ),
  };
}

type CandidateCheck = {
  questionId: string | null;
  questionLabel: string;
  kind: DuplicateFieldKind;
  normalized: string;
};

type RawDuplicateScanRow = {
  id: string;
  email?: string | null;
  payment_status?: string | null;
  answers?: Record<string, unknown> | null;
};

function isMissingPaymentStatusColumn(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("payment_status")
    && (
      error.code === "PGRST204"
      || error.code === "42703"
      || msg.includes("column")
      || msg.includes("schema cache")
    )
  );
}

/**
 * Authoritative server-side duplicate matcher using `service_role`.
 * - Fast indexed path for `survey_responses.email`
 * - Stable-ID paginated normalized scan (`500/page`, max `10,000` rows) for phone,
 *   CCCD/CMND, custom fields, and emails stored only inside `answers`.
 */
export async function findDuplicateRegistration(
  supabase: SupabaseClient,
  input: DuplicateCheckInput,
): Promise<ServerDuplicateMatch> {
  const activeFieldMap = resolveDuplicateCheckQuestionIds(input.survey, input.questions);
  if (activeFieldMap.size === 0) {
    return { duplicate: false };
  }

  const excludedKinds = new Set<DuplicateFieldKind>(input.excludeKinds ?? []);
  const questionById = new Map(input.questions.map((q) => [q.id, q]));

  const checks: CandidateCheck[] = [];
  const seenEmailValues = new Set<string>();

  for (const [qId, kind] of activeFieldMap.entries()) {
    if (input.onlyQuestionId && qId !== input.onlyQuestionId) continue;
    if (excludedKinds.has(kind)) continue;
    const rawVal = input.valuesByQuestionId[qId];
    const normalized = normalizeDuplicateValue(rawVal, kind);
    if (!normalized) continue;
    const q = questionById.get(qId);
    checks.push({
      questionId: qId,
      questionLabel: q?.text ?? "",
      kind,
      normalized,
    });
    if (kind === "email") seenEmailValues.add(normalized);
  }

  // Also check explicit top-level email when email checking is active and not restricted to another field
  if (
    !input.onlyQuestionId
    && !excludedKinds.has("email")
    && input.email
  ) {
    const normTopEmail = normalizeDuplicateValue(input.email, "email");
    if (normTopEmail && !seenEmailValues.has(normTopEmail)) {
      checks.push({
        questionId: null,
        questionLabel: "Email",
        kind: "email",
        normalized: normTopEmail,
      });
      seenEmailValues.add(normTopEmail);
    }
  }

  if (checks.length === 0) {
    return { duplicate: false };
  }

  let bestMatch: ServerDuplicateMatch | null = null;
  const consider = (
    rowId: string,
    paymentStatus: string | null | undefined,
    check: CandidateCheck,
  ) => {
    if (input.ignoreResponseId && rowId === input.ignoreResponseId) return;
    const mapped = mapPaymentStatusToDuplicateStatus(paymentStatus);
    if (
      !bestMatch
      || !bestMatch.status
      || statusPriority(mapped) > statusPriority(bestMatch.status)
    ) {
      bestMatch = {
        duplicate: true,
        status: mapped,
        fieldKind: check.kind,
        questionId: check.questionId ?? undefined,
        questionLabel: check.questionLabel,
        message: buildDuplicateMessage(mapped, check.kind, check.questionLabel),
        matchedResponseId: rowId,
        matchedPaymentStatus: paymentStatus ?? null,
      };
    }
  };

  // 1. Fast indexed path for email checks against `survey_responses.email`
  const emailChecks = checks.filter((c) => c.kind === "email");
  for (const emailCheck of emailChecks) {
    let emailRows: Array<{ id: string; payment_status?: string | null }> | null = null;
    const res = await supabase
      .from("survey_responses")
      .select("id, payment_status")
      .eq("survey_id", input.surveyId)
      .ilike("email", emailCheck.normalized)
      .order("submitted_at", { ascending: true })
      .limit(5);

    if (res.error && isMissingPaymentStatusColumn(res.error)) {
      const fallback = await supabase
        .from("survey_responses")
        .select("id")
        .eq("survey_id", input.surveyId)
        .ilike("email", emailCheck.normalized)
        .order("submitted_at", { ascending: true })
        .limit(5);
      if (!fallback.error && Array.isArray(fallback.data)) {
        emailRows = fallback.data.map((r) => ({ id: String(r.id), payment_status: null }));
      }
    } else if (!res.error && Array.isArray(res.data)) {
      emailRows = res.data as Array<{ id: string; payment_status?: string | null }>;
    }

    if (emailRows) {
      for (const row of emailRows) {
        consider(row.id, row.payment_status, emailCheck);
      }
      // Confirmed paid/registered email match can short-circuit immediately
      if (bestMatch && (bestMatch as ServerDuplicateMatch).status !== "pending") {
        return bestMatch;
      }
    }
  }

  // 2. Paginated normalized scan for phone, CCCD/ID, custom text, and answers-only emails
  let after: string | undefined;
  let scanned = 0;
  let selectCols = "id, email, payment_status, answers";

  while (scanned < MAX_SCAN_ROWS) {
    let query = supabase
      .from("survey_responses")
      .select(selectCols)
      .eq("survey_id", input.surveyId)
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    if (after) query = query.gt("id", after);

    let res = await query;
    if (res.error && selectCols.includes("payment_status") && isMissingPaymentStatusColumn(res.error)) {
      selectCols = "id, email, answers";
      let fallbackQuery = supabase
        .from("survey_responses")
        .select(selectCols)
        .eq("survey_id", input.surveyId)
        .order("id", { ascending: true })
        .limit(PAGE_SIZE);
      if (after) fallbackQuery = fallbackQuery.gt("id", after);
      res = await fallbackQuery;
    }

    if (res.error) break;
    const batch = (res.data ?? []) as unknown as RawDuplicateScanRow[];
    if (batch.length === 0) break;

    for (const row of batch) {
      if (input.ignoreResponseId && row.id === input.ignoreResponseId) continue;
      const answers =
        row.answers && typeof row.answers === "object" && !Array.isArray(row.answers)
          ? row.answers
          : {};

      for (const check of checks) {
        let matched = false;
        if (check.questionId && Object.prototype.hasOwnProperty.call(answers, check.questionId)) {
          const existingNorm = normalizeDuplicateValue(answers[check.questionId], check.kind);
          if (existingNorm === check.normalized) {
            matched = true;
          }
        }
        if (!matched && check.kind === "email" && row.email) {
          const existingEmail = normalizeDuplicateValue(row.email, "email");
          if (existingEmail === check.normalized) {
            matched = true;
          }
        }
        if (matched) {
          consider(row.id, row.payment_status, check);
          if (bestMatch && (bestMatch as ServerDuplicateMatch).status !== "pending") {
            return bestMatch;
          }
        }
      }
    }

    scanned += batch.length;
    if (batch.length < PAGE_SIZE) break;
    after = batch[batch.length - 1].id;
  }

  return bestMatch ?? { duplicate: false };
}
