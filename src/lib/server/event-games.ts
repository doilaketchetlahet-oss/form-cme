/**
 * Server-only helpers for the Event Mini-game Hub API.
 *
 * - Strict service-role Supabase client (never falls back to the anon key).
 * - Per-campaign player session (HttpOnly cookie `eg_session_<campaignId>` or
 *   `X-Event-Game-Token` header). Token = `<playerId>.<HMAC>`; its SHA-256 is
 *   stored in `event_game_players.session_token_hash`.
 * - Server referee for quiz / memory quiz attempts (anti-F5, authoritative clock).
 * - Station/campaign validation, public sanitizers, paged loaders, leaderboard.
 */
import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { broadcastEventGames } from "@/lib/event-games/broadcast";
import { normalizeEventGamesOrigin } from "@/lib/event-games/urls";
import {
  compareLeaderboardEntries,
  computeQuestionPoints,
  isValidEmployeeCode,
  normalizeCampaignCode,
  normalizeEmployeeCode,
  normalizeStationSlug,
  sanitizeStationForPublic,
} from "@/lib/event-games/scoring";
import {
  DEFAULT_CAMPAIGN_SETTINGS,
  DEFAULT_CAMPAIGN_THEME,
  DEFAULT_MEMORY_IMAGE_URL,
  THEME_PRESETS,
  buildYepTetPresetStations,
  type AttemptAnswerRecord,
  type AttemptStatus,
  type CampaignSettings,
  type CampaignStatus,
  type CampaignTheme,
  type EnvelopeRewardResult,
  type EventGameAttempt,
  type EventGameCampaign,
  type EventGamePlayer,
  type EventGameStation,
  type GameType,
  type IdentityMode,
  type LeaderboardEntry,
  type LeaderboardStationScore,
  type LuckyEnvelopeConfig,
  type LuckyReward,
  type MemoryQuizConfig,
  type QuizConfig,
  type QuizQuestion,
  type ReconcileStatus,
  type SafeEventGameStation,
  type ScoringMode,
  type StationConfig,
  type StationStatus,
  type ThemePresetId,
} from "@/lib/event-games/types";

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

export const PAGE_SIZE = 500;
/** Network grace after a question's time limit before the answer counts as timed out. */
export const ANSWER_GRACE_MS = 1500;
/** Clock-skew tolerance for `advance_to_quiz` before `observe_ends_at`. */
export const OBSERVE_SKEW_MS = 1500;
/** Next question's clock starts this long after an answer so the client's ~850ms reveal never eats it. */
export const REVEAL_DELAY_MS = 900;
export const SESSION_HEADER = "x-event-game-token";
export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 60;
export const CAMPAIGN_CODE_RE = /^[A-Z0-9-]{3,24}$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CAMPAIGN_STATUSES: readonly CampaignStatus[] = ["draft", "open", "paused", "closed"];
export const STATION_STATUSES: readonly StationStatus[] = ["open", "paused", "closed"];
export const IDENTITY_MODES: readonly IdentityMode[] = ["whitelist", "open", "hybrid"];
export const RECONCILE_STATUSES: readonly ReconcileStatus[] = ["pending", "matched", "unmatched", "verified"];
export const GAME_TYPES: readonly GameType[] = ["quiz", "lucky_envelope", "memory_quiz"];

const NO_STORE = { "Cache-Control": "private, no-store" };

/* -------------------------------------------------------------------------- */
/* Row types (DB columns not exposed in public TS interfaces)                  */
/* -------------------------------------------------------------------------- */

export type EventGamePlayerRow = EventGamePlayer & { session_token_hash?: string | null };
export type EventGameAttemptRow = EventGameAttempt;
type DbError = { message?: string; code?: string; details?: string | null; hint?: string | null } | null;

/* -------------------------------------------------------------------------- */
/* Public response shapes                                                      */
/* -------------------------------------------------------------------------- */

export type PublicCampaign = Pick<
  EventGameCampaign,
  | "id"
  | "code"
  | "title"
  | "subtitle"
  | "description"
  | "status"
  | "identity_mode"
  | "identity_label"
  | "identity_placeholder"
  | "require_full_name"
  | "require_department"
  | "theme"
  | "settings"
>;

export type PublicPlayer = Pick<
  EventGamePlayer,
  | "id"
  | "campaign_id"
  | "employee_code"
  | "full_name"
  | "department"
  | "reconcile_status"
  | "roster_imported"
  | "base_points"
  | "multiplier"
  | "total_score"
  | "total_elapsed_ms"
  | "games_completed"
  | "last_active_at"
>;

/**
 * Public station: `correctIndex` stripped AND question bodies removed (players must
 * never preview quiz/memory questions before playing). Use `question_count` for UI,
 * and render the active question from `attempt.currentQuestion`.
 */
export type PublicStation = SafeEventGameStation & { question_count: number };

/** Compact per-station result for hub cards / admin roster. */
export interface AttemptSummary {
  attemptId: string;
  stationId: string;
  status: AttemptStatus;
  currentIndex: number;
  correctCount: number;
  totalQuestions: number;
  rawPoints: number;
  multiplierValue: number | null;
  rewardResult: EnvelopeRewardResult | null;
  elapsedMs: number;
  startedAt: string;
  completedAt: string | null;
}

/** Question as shown to the player (options in display order, no correctIndex). */
export interface PublicQuestion {
  index: number;
  id: string;
  text: string;
  options: string[];
  imageUrl: string | null;
  timeLimitSec: number;
}

/** Revealed answer review (only for completed attempts). Indices are in original option order. */
export interface AnswerReview {
  questionIndex: number;
  questionId: string;
  text: string;
  options: string[];
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  timedOut: boolean;
  points: number;
  elapsedMs: number;
  explanation: string | null;
}

export type AttemptPhase = "not_started" | AttemptStatus;

/** Authoritative live state of the player's attempt at one station. */
export interface AttemptState {
  attemptId: string | null;
  stationId: string;
  gameType: GameType;
  status: AttemptPhase;
  serverNow: string;
  currentIndex: number;
  totalQuestions: number;
  correctCount: number;
  rawPoints: number;
  multiplierValue: number | null;
  rewardResult: EnvelopeRewardResult | null;
  elapsedMs: number;
  startedAt: string | null;
  completedAt: string | null;
  /** memory_quiz observation phase */
  observeStartedAt: string | null;
  observeEndsAt: string | null;
  observeRemainingMs: number;
  /** active question clock (in_progress) */
  questionStartedAt: string | null;
  questionDeadline: string | null;
  questionRemainingMs: number;
  timeLimitMs: number;
  currentQuestion: PublicQuestion | null;
  /** Only present when status === "completed" (quiz / memory_quiz). */
  review: AnswerReview[] | null;
}

export interface StationLeaderboardEntry {
  rank: number;
  playerId: string;
  employeeCode: string;
  fullName: string;
  department: string;
  status: AttemptStatus;
  rawPoints: number;
  multiplierValue: number | null;
  rewardLabel: string | null;
  correctCount: number;
  totalQuestions: number;
  elapsedMs: number;
  completedAt: string | null;
}

/* -------------------------------------------------------------------------- */
/* Responses & errors                                                          */
/* -------------------------------------------------------------------------- */

export function jsonOk<T extends Record<string, unknown>>(body: T, status = 200): NextResponse {
  return NextResponse.json({ ok: true, ...body }, { status, headers: NO_STORE });
}

export function jsonError(
  message: string,
  status = 400,
  extra: Record<string, unknown> = {},
): NextResponse {
  return NextResponse.json({ ok: false, error: message, message, ...extra }, { status, headers: NO_STORE });
}

const SETUP_CODES = new Set(["42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205"]);

const RPC_MESSAGES: Record<string, { message: string; status: number }> = {
  NO_REWARD_AVAILABLE: { message: "Lì xì đã được phát hết. Cảm ơn bạn đã tham gia!", status: 409 },
  SOLD_OUT: { message: "Lì xì đã được phát hết. Cảm ơn bạn đã tham gia!", status: 409 },
  NOT_FOUND: { message: "Không tìm thấy game hoặc người chơi.", status: 404 },
  STATION_NOT_FOUND: { message: "Không tìm thấy game.", status: 404 },
  PLAYER_NOT_FOUND: { message: "Không tìm thấy người chơi.", status: 404 },
  NOT_LUCKY_ENVELOPE: { message: "Game này không phải Săn Lì Xì.", status: 400 },
  WRONG_GAME_TYPE: { message: "Game này không phải Săn Lì Xì.", status: 400 },
  INVALID_STATION_TYPE: { message: "Game này không phải Săn Lì Xì.", status: 400 },
  STATION_CLOSED: { message: "Game đang tạm dừng hoặc đã đóng.", status: 409 },
  NOT_ACTIVE: { message: "Game đang tạm dừng hoặc đã đóng.", status: 409 },
  CAMPAIGN_MISMATCH: { message: "Người chơi không thuộc chương trình này.", status: 403 },
};

/** Maps DB / RPC errors to a clean JSON response; never leaks raw service-role messages. */
export function dbErrorResponse(error: DbError, fallback = "Không thực hiện được thao tác. Vui lòng thử lại."): NextResponse {
  const code = error?.code ?? "";
  const message = error?.message ?? "";
  if (SETUP_CODES.has(code)) {
    return jsonError(
      "Cần chạy scripts/setup-event-games.cjs (hoặc supabase/event-games.sql) để cài công cụ Mini-game sự kiện.",
      503,
      { code: "SETUP_REQUIRED" },
    );
  }
  const rpcKey = Object.keys(RPC_MESSAGES).find((key) => message.includes(key));
  if (rpcKey) {
    const mapped = RPC_MESSAGES[rpcKey];
    return jsonError(mapped.message, mapped.status, { code: rpcKey });
  }
  if (code === "23505") return jsonError("Dữ liệu bị trùng (mã đã tồn tại).", 409, { code: "DUPLICATE" });
  if (code === "23503") return jsonError("Dữ liệu liên quan không còn tồn tại.", 409, { code: "FOREIGN_KEY" });
  if (code === "23514" || code === "22P02" || code === "22023") {
    return jsonError("Dữ liệu không hợp lệ.", 400, { code: "INVALID_DATA" });
  }
  console.error("[event-games] database error:", code, message, error?.details ?? "");
  return jsonError(fallback, 500, { code: "SERVER_ERROR" });
}

/* -------------------------------------------------------------------------- */
/* Supabase service client                                                     */
/* -------------------------------------------------------------------------- */

/** Strict service-role client for public routes. Returns null when not configured. */
export function createEventGamesService(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function serviceUnavailable(): NextResponse {
  return jsonError("Thiếu cấu hình Supabase server (SUPABASE_SERVICE_ROLE_KEY).", 503, { code: "UNAVAILABLE" });
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const body = (await request.json().catch(() => null)) as unknown;
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

/* -------------------------------------------------------------------------- */
/* Paging                                                                      */
/* -------------------------------------------------------------------------- */

type PageResult = PromiseLike<{ data: unknown[] | null; error: DbError }>;

/** Reads every row in PAGE_SIZE chunks (never hits PostgREST's 1,000-row cap). */
export async function fetchAllPages<T>(
  build: (from: number, to: number) => PageResult,
): Promise<{ rows: T[]; error: DbError }> {
  const rows: T[] = [];
  for (let from = 0; from < 1_000_000; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1);
    if (error) return { rows, error };
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return { rows, error: null };
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/* -------------------------------------------------------------------------- */
/* Loaders                                                                     */
/* -------------------------------------------------------------------------- */

export function normalizeCodeParam(raw: string): string | null {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  const code = normalizeCampaignCode(decoded);
  return CAMPAIGN_CODE_RE.test(code) ? code : null;
}

export async function findCampaignByCode(
  service: SupabaseClient,
  rawCode: string,
): Promise<{ campaign: EventGameCampaign | null; error: DbError }> {
  const code = normalizeCodeParam(rawCode);
  if (!code) return { campaign: null, error: null };
  const { data, error } = await service.from("event_game_campaigns").select("*").eq("code", code).maybeSingle();
  return { campaign: (data as EventGameCampaign | null) ?? null, error };
}

export async function findCampaignById(
  service: SupabaseClient,
  id: string,
): Promise<{ campaign: EventGameCampaign | null; error: DbError }> {
  if (!UUID_RE.test(id)) return { campaign: null, error: null };
  const { data, error } = await service.from("event_game_campaigns").select("*").eq("id", id).maybeSingle();
  return { campaign: (data as EventGameCampaign | null) ?? null, error };
}

export async function loadStations(
  service: SupabaseClient,
  campaignId: string,
): Promise<{ stations: EventGameStation[]; error: DbError }> {
  const { data, error } = await service
    .from("event_game_stations")
    .select("*")
    .eq("campaign_id", campaignId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  return { stations: ((data ?? []) as EventGameStation[]).map(normalizeStationRow), error };
}

export async function loadAllPlayers(
  service: SupabaseClient,
  campaignId: string,
): Promise<{ rows: EventGamePlayerRow[]; error: DbError }> {
  return fetchAllPages<EventGamePlayerRow>((from, to) =>
    service
      .from("event_game_players")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("id", { ascending: true })
      .range(from, to),
  );
}

export async function loadAllAttempts(
  service: SupabaseClient,
  campaignId: string,
  stationId?: string,
): Promise<{ rows: EventGameAttemptRow[]; error: DbError }> {
  return fetchAllPages<EventGameAttemptRow>((from, to) => {
    let query = service.from("event_game_attempts").select("*").eq("campaign_id", campaignId);
    if (stationId) query = query.eq("station_id", stationId);
    return query.order("id", { ascending: true }).range(from, to);
  });
}

export async function loadAttempt(
  service: SupabaseClient,
  stationId: string,
  playerId: string,
): Promise<{ attempt: EventGameAttemptRow | null; error: DbError }> {
  const { data, error } = await service
    .from("event_game_attempts")
    .select("*")
    .eq("station_id", stationId)
    .eq("player_id", playerId)
    .maybeSingle();
  return { attempt: (data as EventGameAttemptRow | null) ?? null, error };
}

export async function loadPlayerAttempts(
  service: SupabaseClient,
  playerId: string,
): Promise<{ rows: EventGameAttemptRow[]; error: DbError }> {
  const { data, error } = await service.from("event_game_attempts").select("*").eq("player_id", playerId);
  return { rows: (data ?? []) as EventGameAttemptRow[], error };
}

/** Coerces JSONB station config defensively so old/partial rows never crash the referee. */
function normalizeStationRow(row: EventGameStation): EventGameStation {
  const config = (row.config ?? {}) as unknown as Record<string, unknown>;
  if (row.game_type === "lucky_envelope") {
    return { ...row, config: { ...(config as unknown as LuckyEnvelopeConfig), rewards: Array.isArray(config.rewards) ? (config.rewards as LuckyReward[]) : [] } };
  }
  const questions = Array.isArray(config.questions) ? (config.questions as QuizQuestion[]) : [];
  if (row.game_type === "memory_quiz") {
    return { ...row, config: { ...(config as unknown as MemoryQuizConfig), questions } };
  }
  return { ...row, config: { ...(config as unknown as QuizConfig), questions } } as EventGameStation;
}

/* -------------------------------------------------------------------------- */
/* Public sanitizers                                                           */
/* -------------------------------------------------------------------------- */

export function toPublicCampaign(c: EventGameCampaign): PublicCampaign {
  return {
    id: c.id,
    code: c.code,
    title: c.title,
    subtitle: c.subtitle,
    description: c.description,
    status: c.status,
    identity_mode: c.identity_mode,
    identity_label: c.identity_label,
    identity_placeholder: c.identity_placeholder,
    require_full_name: c.require_full_name,
    require_department: c.require_department,
    theme: { ...DEFAULT_CAMPAIGN_THEME, ...(c.theme ?? {}) },
    settings: { ...DEFAULT_CAMPAIGN_SETTINGS, ...(c.settings ?? {}) },
  };
}

export function toPublicPlayer(p: EventGamePlayerRow): PublicPlayer {
  return {
    id: p.id,
    campaign_id: p.campaign_id,
    employee_code: p.employee_code,
    full_name: p.full_name,
    department: p.department,
    reconcile_status: p.reconcile_status,
    roster_imported: p.roster_imported,
    base_points: Number(p.base_points ?? 0),
    multiplier: Number(p.multiplier ?? 1),
    total_score: Number(p.total_score ?? 0),
    total_elapsed_ms: Number(p.total_elapsed_ms ?? 0),
    games_completed: Number(p.games_completed ?? 0),
    last_active_at: p.last_active_at,
  };
}

function questionsOf(station: EventGameStation): QuizQuestion[] {
  if (station.game_type === "lucky_envelope") return [];
  return station.config.questions ?? [];
}

export function toPublicStation(station: EventGameStation): PublicStation {
  const safe = sanitizeStationForPublic(station);
  const questionCount = questionsOf(station).length;
  if (safe.game_type === "lucky_envelope") {
    return {
      ...safe,
      // Weights/stock are internal draw odds; players only see labels.
      config: {
        ...safe.config,
        rewards: safe.config.rewards.map((r) => ({ ...r, weight: 0, maxStock: null })),
      },
      question_count: 0,
    };
  }
  if (safe.game_type === "quiz") {
    return { ...safe, config: { ...safe.config, questions: [] }, question_count: questionCount };
  }
  return { ...safe, config: { ...safe.config, questions: [] }, question_count: questionCount };
}

/**
 * Station for the play screen: `config.questions` holds ONLY the questions already
 * reached by this player's attempt (answered + current), in display order, without
 * `correctIndex`. So `station.config.questions[attempt.current_index]` is the active
 * question, and nothing can be previewed before it is shown.
 */
export function toPublicStationForAttempt(
  station: EventGameStation,
  attempt: EventGameAttemptRow | null,
): PublicStation {
  const publicStation = toPublicStation(station);
  const cfg = quizConfigOf(station);
  if (!cfg || !attempt || attempt.status === "observing" || publicStation.game_type === "lucky_envelope") {
    return publicStation;
  }
  const order = questionOrder(attempt.id, cfg);
  const reached = attempt.status === "completed" ? order.length : Math.min(order.length, Number(attempt.current_index ?? 0) + 1);
  const questions = order.slice(0, reached).map((originalIndex) => {
    const q = cfg.questions[originalIndex];
    const opts = optionOrder(attempt.id, cfg, q);
    return {
      id: q.id,
      text: q.text,
      options: opts.map((i) => q.options[i]),
      imageUrl: q.imageUrl ?? null,
      explanation: attempt.status === "completed" ? (q.explanation ?? null) : null,
      timeLimitSec: Math.round(questionTimeLimitMs(cfg, q) / 1000),
    };
  });
  return { ...publicStation, config: { ...publicStation.config, questions } } as PublicStation;
}

/**
 * Player-facing attempt row (snake_case like EventGameAttempt). Answers only cover
 * questions already answered; their indices are remapped to display order.
 */
export function toPublicAttempt(station: EventGameStation | undefined, a: EventGameAttemptRow): EventGameAttempt {
  const cfg = station ? quizConfigOf(station) : null;
  const byId = cfg ? new Map(cfg.questions.map((q) => [q.id, q])) : null;
  const answers = (a.answers ?? []).map((ans) => {
    const q = byId?.get(ans.questionId);
    if (!cfg || !q) return { ...ans };
    const opts = optionOrder(a.id, cfg, q);
    return {
      ...ans,
      selectedIndex: ans.selectedIndex === null ? null : opts.indexOf(ans.selectedIndex),
      correctIndex: opts.indexOf(ans.correctIndex),
    };
  });
  return {
    id: a.id,
    campaign_id: a.campaign_id,
    station_id: a.station_id,
    player_id: a.player_id,
    status: a.status,
    current_index: Number(a.current_index ?? 0),
    question_started_at: a.question_started_at,
    observe_started_at: a.observe_started_at,
    observe_ends_at: a.observe_ends_at,
    answers,
    correct_count: Number(a.correct_count ?? 0),
    total_questions: Number(a.total_questions ?? 0),
    raw_points: Number(a.raw_points ?? 0),
    multiplier_value: a.multiplier_value === null || a.multiplier_value === undefined ? null : Number(a.multiplier_value),
    reward_result: a.reward_result ?? null,
    total_elapsed_ms: Number(a.total_elapsed_ms ?? 0),
    started_at: a.started_at,
    completed_at: a.completed_at,
    created_at: a.created_at,
    updated_at: a.updated_at,
  };
}

/** Admin player row: never expose the session hash. */
export function toAdminPlayer(p: EventGamePlayerRow): EventGamePlayer {
  const { session_token_hash: _hash, ...rest } = p;
  void _hash;
  return rest;
}

export function toAttemptSummary(a: EventGameAttemptRow): AttemptSummary {
  return {
    attemptId: a.id,
    stationId: a.station_id,
    status: a.status,
    currentIndex: Number(a.current_index ?? 0),
    correctCount: Number(a.correct_count ?? 0),
    totalQuestions: Number(a.total_questions ?? 0),
    rawPoints: Number(a.raw_points ?? 0),
    multiplierValue: a.multiplier_value === null || a.multiplier_value === undefined ? null : Number(a.multiplier_value),
    rewardResult: a.reward_result ?? null,
    elapsedMs: Number(a.total_elapsed_ms ?? 0),
    startedAt: a.started_at,
    completedAt: a.completed_at,
  };
}

/* -------------------------------------------------------------------------- */
/* Player session                                                              */
/* -------------------------------------------------------------------------- */

export function sessionCookieName(campaignId: string): string {
  return `eg_session_${campaignId.replace(/[^a-zA-Z0-9]/g, "")}`;
}

function sessionSecret(): string | null {
  return process.env.EVENT_GAMES_SESSION_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
}

function sessionSignature(secret: string, campaignId: string, playerId: string): string {
  return createHmac("sha256", secret).update(`eg-session:v1:${campaignId}:${playerId}`).digest("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Deterministic per-player token so several browsers (Zalo in-app, Safari, Chrome)
 * of the same employee stay logged in simultaneously.
 */
export function issueSessionToken(campaignId: string, playerId: string): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  return `${playerId}.${sessionSignature(secret, campaignId, playerId)}`;
}

function verifyTokenSignature(token: string, campaignId: string): string | null {
  const secret = sessionSecret();
  if (!secret || token.length > 200) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const playerId = token.slice(0, dot);
  if (!UUID_RE.test(playerId)) return null;
  const expected = Buffer.from(sessionSignature(secret, campaignId, playerId));
  const actual = Buffer.from(token.slice(dot + 1));
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return playerId;
}

function candidateTokens(request: NextRequest, campaignId: string): string[] {
  const out: string[] = [];
  const header = request.headers.get(SESSION_HEADER)?.trim();
  if (header) out.push(header);
  const cookie = request.cookies.get(sessionCookieName(campaignId))?.value?.trim();
  if (cookie && cookie !== header) out.push(cookie);
  return out;
}

/** Resolves the logged-in player for this campaign from header or cookie. */
export async function loadSessionPlayer(
  service: SupabaseClient,
  request: NextRequest,
  campaign: EventGameCampaign,
): Promise<{ player: EventGamePlayerRow | null; token: string | null; error: DbError }> {
  for (const token of candidateTokens(request, campaign.id)) {
    const playerId = verifyTokenSignature(token, campaign.id);
    if (!playerId) continue;
    const { data, error } = await service
      .from("event_game_players")
      .select("*")
      .eq("id", playerId)
      .eq("campaign_id", campaign.id)
      .maybeSingle();
    if (error) return { player: null, token: null, error };
    const player = data as EventGamePlayerRow | null;
    if (!player) continue;
    if (player.session_token_hash && player.session_token_hash !== hashSessionToken(token)) continue;
    return { player, token, error: null };
  }
  return { player: null, token: null, error: null };
}

function isSecureRequest(request: NextRequest): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwarded === "https") return true;
  if (forwarded === "http") return false;
  return request.nextUrl.protocol === "https:";
}

export function setSessionCookie(response: NextResponse, request: NextRequest, campaignId: string, token: string) {
  response.cookies.set(sessionCookieName(campaignId), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(request),
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  });
}

export function clearSessionCookie(response: NextResponse, request: NextRequest, campaignId: string) {
  const name = sessionCookieName(campaignId);
  const secure = isSecureRequest(request);
  response.cookies.set(name, "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
  // Also expire legacy /api/event-games scoped cookies from earlier sessions.
  const secureAttr = secure ? "; Secure" : "";
  response.headers.append(
    "Set-Cookie",
    `${name}=; Path=/api/event-games; Max-Age=0; HttpOnly; SameSite=Lax${secureAttr}`,
  );
}

/* -------------------------------------------------------------------------- */
/* Play gating                                                                 */
/* -------------------------------------------------------------------------- */

export type PlayGate = { ok: true } | { ok: false; message: string; code: string; status: number };

/**
 * `start` / `draw_envelope` need campaign + station `open` and inside the time window.
 * `finish` (answer / advance an already-started attempt) is also allowed while paused,
 * so a pause never strands players mid-question; `closed` blocks everything.
 */
export function checkPlayable(
  campaign: EventGameCampaign,
  station: EventGameStation,
  mode: "start" | "finish",
  now = Date.now(),
): PlayGate {
  const campaignOk = campaign.status === "open" || (mode === "finish" && campaign.status === "paused");
  if (!campaignOk) {
    const message =
      campaign.status === "draft"
        ? "Chương trình chưa mở. Vui lòng chờ Ban tổ chức thông báo."
        : campaign.status === "paused"
          ? "Chương trình đang tạm dừng. Vui lòng chờ trong giây lát."
          : "Chương trình đã kết thúc. Cảm ơn bạn đã tham gia!";
    return { ok: false, message, code: `CAMPAIGN_${campaign.status.toUpperCase()}`, status: 409 };
  }
  const stationOk = station.status === "open" || (mode === "finish" && station.status === "paused");
  if (!stationOk) {
    return {
      ok: false,
      message: station.status === "paused" ? "Game đang tạm dừng. Vui lòng chờ Ban tổ chức mở lại." : "Game đã đóng.",
      code: `STATION_${station.status.toUpperCase()}`,
      status: 409,
    };
  }
  if (mode === "start") {
    if (station.opens_at && now < Date.parse(station.opens_at)) {
      return { ok: false, message: "Game chưa đến giờ mở.", code: "STATION_NOT_YET_OPEN", status: 409 };
    }
    if (station.closes_at && now >= Date.parse(station.closes_at)) {
      return { ok: false, message: "Game đã hết giờ tham gia.", code: "STATION_WINDOW_CLOSED", status: 409 };
    }
  }
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Deterministic shuffling (per attempt)                                       */
/* -------------------------------------------------------------------------- */

function seededOrder(n: number, seed: string): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  let state = createHash("sha256").update(seed).digest().readUInt32LE(0) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = n - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

type QuizLikeConfig = QuizConfig | MemoryQuizConfig;

function quizConfigOf(station: EventGameStation): QuizLikeConfig | null {
  if (station.game_type === "quiz" || station.game_type === "memory_quiz") return station.config;
  return null;
}

function questionOrder(attemptId: string, cfg: QuizLikeConfig): number[] {
  const n = cfg.questions.length;
  const shuffle = "shuffleQuestions" in cfg && cfg.shuffleQuestions === true;
  return shuffle ? seededOrder(n, `${attemptId}:questions`) : Array.from({ length: n }, (_, i) => i);
}

function optionOrder(attemptId: string, cfg: QuizLikeConfig, q: QuizQuestion): number[] {
  const n = q.options.length;
  const shuffle = "shuffleOptions" in cfg && cfg.shuffleOptions === true;
  return shuffle ? seededOrder(n, `${attemptId}:${q.id}:options`) : Array.from({ length: n }, (_, i) => i);
}

function questionTimeLimitMs(cfg: QuizLikeConfig, q: QuizQuestion): number {
  const sec = typeof q.timeLimitSec === "number" && q.timeLimitSec >= 3 ? q.timeLimitSec : cfg.timePerQuestionSec;
  return Math.max(3, Number(sec) || 10) * 1000;
}

function questionAt(attemptId: string, cfg: QuizLikeConfig, index: number): QuizQuestion | null {
  const order = questionOrder(attemptId, cfg);
  const original = order[index];
  return original === undefined ? null : (cfg.questions[original] ?? null);
}

/* -------------------------------------------------------------------------- */
/* Attempt state                                                               */
/* -------------------------------------------------------------------------- */

export function buildAttemptState(
  station: EventGameStation,
  attempt: EventGameAttemptRow | null,
  now = Date.now(),
): AttemptState {
  const cfg = quizConfigOf(station);
  const base: AttemptState = {
    attemptId: attempt?.id ?? null,
    stationId: station.id,
    gameType: station.game_type,
    status: attempt?.status ?? "not_started",
    serverNow: new Date(now).toISOString(),
    currentIndex: Number(attempt?.current_index ?? 0),
    totalQuestions: cfg ? cfg.questions.length : 0,
    correctCount: Number(attempt?.correct_count ?? 0),
    rawPoints: Number(attempt?.raw_points ?? 0),
    multiplierValue:
      attempt?.multiplier_value === null || attempt?.multiplier_value === undefined ? null : Number(attempt.multiplier_value),
    rewardResult: attempt?.reward_result ?? null,
    elapsedMs: Number(attempt?.total_elapsed_ms ?? 0),
    startedAt: attempt?.started_at ?? null,
    completedAt: attempt?.completed_at ?? null,
    observeStartedAt: attempt?.observe_started_at ?? null,
    observeEndsAt: attempt?.observe_ends_at ?? null,
    observeRemainingMs: 0,
    questionStartedAt: attempt?.question_started_at ?? null,
    questionDeadline: null,
    questionRemainingMs: 0,
    timeLimitMs: 0,
    currentQuestion: null,
    review: null,
  };
  if (!attempt || !cfg) return base;
  if (attempt.status === "completed" && attempt.total_questions) base.totalQuestions = Number(attempt.total_questions);

  if (attempt.status === "observing" && attempt.observe_ends_at) {
    base.observeRemainingMs = Math.max(0, Date.parse(attempt.observe_ends_at) - now);
    return base;
  }

  if (attempt.status === "in_progress") {
    const q = questionAt(attempt.id, cfg, base.currentIndex);
    if (q) {
      const limit = questionTimeLimitMs(cfg, q);
      const startedAt = attempt.question_started_at ? Date.parse(attempt.question_started_at) : now;
      const order = optionOrder(attempt.id, cfg, q);
      base.timeLimitMs = limit;
      base.questionDeadline = new Date(startedAt + limit).toISOString();
      base.questionRemainingMs = Math.min(limit, Math.max(0, startedAt + limit - now));
      base.currentQuestion = {
        index: base.currentIndex,
        id: q.id,
        text: q.text,
        options: order.map((i) => q.options[i]),
        imageUrl: q.imageUrl ?? null,
        timeLimitSec: Math.round(limit / 1000),
      };
    }
    return base;
  }

  if (attempt.status === "completed") {
    const byId = new Map(cfg.questions.map((q) => [q.id, q]));
    base.review = (attempt.answers ?? []).map((a) => {
      const q = byId.get(a.questionId);
      return {
        questionIndex: a.questionIndex,
        questionId: a.questionId,
        text: q?.text ?? "",
        options: q ? [...q.options] : [],
        selectedIndex: a.selectedIndex,
        correctIndex: a.correctIndex,
        isCorrect: a.isCorrect,
        timedOut: a.timedOut === true,
        points: a.points,
        elapsedMs: a.elapsedMs,
        explanation: q?.explanation ?? null,
      };
    });
  }
  return base;
}

/* -------------------------------------------------------------------------- */
/* Referee actions                                                             */
/* -------------------------------------------------------------------------- */

export type RefereeFailure = { ok: false; message: string; code: string; status: number; attempt?: EventGameAttemptRow | null };
export type RefereeSuccess<T> = { ok: true } & T;

async function recomputePlayer(
  service: SupabaseClient,
  playerId: string,
): Promise<{ player: EventGamePlayerRow | null; error: DbError }> {
  const { data, error } = await service.rpc("event_games_recompute_player_score", { p_player_id: playerId });
  if (error) return { player: null, error };
  const row = (Array.isArray(data) ? data[0] : data) as EventGamePlayerRow | null;
  if (row && row.id) return { player: row, error: null };
  const reread = await service.from("event_game_players").select("*").eq("id", playerId).maybeSingle();
  return { player: (reread.data as EventGamePlayerRow | null) ?? null, error: reread.error };
}

export { recomputePlayer as recomputePlayerScore };

/** Creates or resumes an attempt for quiz / memory_quiz. Reload never resets the clock. */
export async function startQuizAttempt(
  service: SupabaseClient,
  campaign: EventGameCampaign,
  station: EventGameStation,
  player: EventGamePlayerRow,
): Promise<RefereeSuccess<{ attempt: EventGameAttemptRow; resumed: boolean }> | RefereeFailure | { ok: false; dbError: DbError }> {
  const cfg = quizConfigOf(station);
  if (!cfg) return { ok: false, message: "Game này không có câu hỏi.", code: "WRONG_GAME_TYPE", status: 400 };

  const existing = await loadAttempt(service, station.id, player.id);
  if (existing.error) return { ok: false, dbError: existing.error };
  let attempt = existing.attempt;

  if (!attempt) {
    const gate = checkPlayable(campaign, station, "start");
    if (!gate.ok) return gate;
    if (cfg.questions.length === 0) {
      return { ok: false, message: "Game chưa có câu hỏi. Vui lòng liên hệ Ban tổ chức.", code: "NO_QUESTIONS", status: 409 };
    }
    const nowIso = new Date().toISOString();
    const isMemory = station.game_type === "memory_quiz";
    const observeSec = isMemory ? Math.max(5, Number((cfg as MemoryQuizConfig).observeDurationSec) || 60) : 0;
    const insert = {
      campaign_id: campaign.id,
      station_id: station.id,
      player_id: player.id,
      status: isMemory ? "observing" : "in_progress",
      current_index: 0,
      question_started_at: isMemory ? null : nowIso,
      observe_started_at: isMemory ? nowIso : null,
      observe_ends_at: isMemory ? new Date(Date.now() + observeSec * 1000).toISOString() : null,
      answers: [],
      correct_count: 0,
      total_questions: cfg.questions.length,
      raw_points: 0,
      total_elapsed_ms: 0,
      started_at: nowIso,
    };
    const { data, error } = await service.from("event_game_attempts").insert(insert).select("*").single();
    if (error) {
      if (error.code !== "23505") return { ok: false, dbError: error };
      // Concurrent double-start: the other request won; resume its attempt.
      const again = await loadAttempt(service, station.id, player.id);
      if (again.error || !again.attempt) return { ok: false, dbError: again.error ?? error };
      attempt = again.attempt;
    } else {
      await service.from("event_game_players").update({ last_active_at: nowIso }).eq("id", player.id);
      return { ok: true, attempt: data as EventGameAttemptRow, resumed: false };
    }
  }

  if (attempt.status === "observing" && attempt.observe_ends_at && Date.now() >= Date.parse(attempt.observe_ends_at)) {
    const moved = await transitionToQuiz(service, attempt);
    if ("dbError" in moved) return { ok: false, dbError: moved.dbError };
    attempt = moved.attempt;
  }
  return { ok: true, attempt, resumed: true };
}

async function transitionToQuiz(
  service: SupabaseClient,
  attempt: EventGameAttemptRow,
): Promise<{ attempt: EventGameAttemptRow } | { dbError: DbError }> {
  const nowIso = new Date().toISOString();
  const { data, error } = await service
    .from("event_game_attempts")
    .update({ status: "in_progress", current_index: 0, question_started_at: nowIso, updated_at: nowIso })
    .eq("id", attempt.id)
    .eq("status", "observing")
    .select("*")
    .maybeSingle();
  if (error) return { dbError: error };
  if (data) return { attempt: data as EventGameAttemptRow };
  const reread = await service.from("event_game_attempts").select("*").eq("id", attempt.id).maybeSingle();
  if (reread.error || !reread.data) return { dbError: reread.error ?? { message: "attempt vanished" } };
  return { attempt: reread.data as EventGameAttemptRow };
}

/** memory_quiz: observing → in_progress once the server deadline (minus skew) has passed. Idempotent. */
export async function advanceToQuiz(
  service: SupabaseClient,
  campaign: EventGameCampaign,
  station: EventGameStation,
  player: EventGamePlayerRow,
): Promise<RefereeSuccess<{ attempt: EventGameAttemptRow }> | RefereeFailure | { ok: false; dbError: DbError }> {
  if (station.game_type !== "memory_quiz") {
    return { ok: false, message: "Chỉ game Thử Tài Ghi Nhớ có giai đoạn quan sát.", code: "WRONG_GAME_TYPE", status: 400 };
  }
  const { attempt, error } = await loadAttempt(service, station.id, player.id);
  if (error) return { ok: false, dbError: error };
  if (!attempt) return { ok: false, message: "Bạn chưa bắt đầu quan sát tranh.", code: "NOT_STARTED", status: 409 };
  if (attempt.status !== "observing") return { ok: true, attempt };
  const gate = checkPlayable(campaign, station, "finish");
  if (!gate.ok) return { ...gate, attempt };
  const endsAt = attempt.observe_ends_at ? Date.parse(attempt.observe_ends_at) : 0;
  if (Date.now() < endsAt - OBSERVE_SKEW_MS) {
    return { ok: false, message: "Chưa hết thời gian quan sát.", code: "OBSERVE_NOT_FINISHED", status: 409, attempt };
  }
  const moved = await transitionToQuiz(service, attempt);
  if ("dbError" in moved) return { ok: false, dbError: moved.dbError };
  return { ok: true, attempt: moved.attempt };
}

export interface AnswerResult {
  correct: boolean;
  /** Correct option index in the DISPLAYED order of the question just answered. */
  correctIndex: number;
  /** Player's selected index in displayed order (null = timeout / no answer). */
  selectedIndex: number | null;
  points: number;
  elapsedMs: number;
  timedOut: boolean;
  questionIndex: number;
  explanation: string | null;
}

/** Server-refereed answer: authoritative clock, strict index, optimistic lock on current_index. */
export async function answerQuestion(
  service: SupabaseClient,
  campaign: EventGameCampaign,
  station: EventGameStation,
  player: EventGamePlayerRow,
  questionIndex: number,
  selectedIndex: number | null,
): Promise<
  | RefereeSuccess<{ attempt: EventGameAttemptRow; answerResult: AnswerResult; completed: boolean }>
  | RefereeFailure
  | { ok: false; dbError: DbError }
> {
  const cfg = quizConfigOf(station);
  if (!cfg) return { ok: false, message: "Game này không có câu hỏi.", code: "WRONG_GAME_TYPE", status: 400 };
  const loaded = await loadAttempt(service, station.id, player.id);
  if (loaded.error) return { ok: false, dbError: loaded.error };
  let attempt = loaded.attempt;
  if (!attempt) return { ok: false, message: "Bạn chưa bắt đầu game này.", code: "NOT_STARTED", status: 409 };

  if (attempt.status === "observing") {
    const endsAt = attempt.observe_ends_at ? Date.parse(attempt.observe_ends_at) : 0;
    if (Date.now() < endsAt - OBSERVE_SKEW_MS) {
      return { ok: false, message: "Đang trong thời gian quan sát tranh.", code: "OBSERVING", status: 409, attempt };
    }
    const moved = await transitionToQuiz(service, attempt);
    if ("dbError" in moved) return { ok: false, dbError: moved.dbError };
    attempt = moved.attempt;
    // The question clock just started; the client must render question 0 first.
    return { ok: false, message: "Đã chuyển sang phần câu hỏi.", code: "STALE_QUESTION", status: 409, attempt };
  }
  if (attempt.status === "completed") {
    return { ok: false, message: "Bạn đã hoàn thành game này.", code: "ALREADY_COMPLETED", status: 409, attempt };
  }

  const gate = checkPlayable(campaign, station, "finish");
  if (!gate.ok) return { ...gate, attempt };

  const currentIndex = Number(attempt.current_index ?? 0);
  if (!Number.isInteger(questionIndex) || questionIndex !== currentIndex) {
    return { ok: false, message: "Câu hỏi này đã được trả lời hoặc không hợp lệ.", code: "STALE_QUESTION", status: 409, attempt };
  }

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const q = questionAt(attempt.id, cfg, currentIndex);
  const total = cfg.questions.length;

  if (!q) {
    // Config shrank mid-attempt: close the attempt gracefully.
    const { data, error } = await service
      .from("event_game_attempts")
      .update({ status: "completed", completed_at: nowIso, total_questions: (attempt.answers ?? []).length, updated_at: nowIso })
      .eq("id", attempt.id)
      .eq("current_index", currentIndex)
      .eq("status", "in_progress")
      .select("*")
      .maybeSingle();
    if (error) return { ok: false, dbError: error };
    return { ok: false, message: "Game đã kết thúc.", code: "ALREADY_COMPLETED", status: 409, attempt: (data as EventGameAttemptRow | null) ?? attempt };
  }

  const order = optionOrder(attempt.id, cfg, q);
  if (selectedIndex !== null && (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= order.length)) {
    return { ok: false, message: "Lựa chọn không hợp lệ.", code: "INVALID_OPTION", status: 400, attempt };
  }

  const limit = questionTimeLimitMs(cfg, q);
  const startedAt = attempt.question_started_at ? Date.parse(attempt.question_started_at) : now;
  const elapsedRaw = Math.max(0, now - startedAt);
  const timedOut = selectedIndex === null || elapsedRaw > limit + ANSWER_GRACE_MS;
  const elapsedMs = Math.min(elapsedRaw, limit);
  const originalSelected = selectedIndex === null ? null : order[selectedIndex];
  const isCorrect = !timedOut && originalSelected === q.correctIndex;
  const scoringMode: ScoringMode = cfg.scoringMode === "speed" ? "speed" : "fixed";
  const points = computeQuestionPoints({
    scoringMode,
    isCorrect,
    pointsPerCorrect: Number(cfg.pointsPerCorrect) || 0,
    speedBonusMax: Number(cfg.speedBonusMax) || 0,
    timeLimitMs: limit,
    elapsedMs,
  });
  const record: AttemptAnswerRecord = {
    questionIndex: currentIndex,
    questionId: q.id,
    selectedIndex: originalSelected,
    correctIndex: q.correctIndex,
    isCorrect,
    timedOut,
    elapsedMs: timedOut ? limit : elapsedMs,
    points,
    answeredAt: nowIso,
  };
  const answers = [...(attempt.answers ?? []), record];
  const nextIndex = currentIndex + 1;
  const completed = nextIndex >= total;
  const patch: Record<string, unknown> = {
    answers,
    current_index: nextIndex,
    correct_count: answers.filter((a) => a.isCorrect).length,
    raw_points: answers.reduce((sum, a) => sum + (Number(a.points) || 0), 0),
    total_elapsed_ms: answers.reduce((sum, a) => sum + (Number(a.elapsedMs) || 0), 0),
    total_questions: total,
    question_started_at: completed ? attempt.question_started_at : new Date(now + REVEAL_DELAY_MS).toISOString(),
    status: completed ? "completed" : "in_progress",
    completed_at: completed ? nowIso : null,
    updated_at: nowIso,
  };
  const { data, error } = await service
    .from("event_game_attempts")
    .update(patch)
    .eq("id", attempt.id)
    .eq("current_index", currentIndex)
    .eq("status", "in_progress")
    .select("*")
    .maybeSingle();
  if (error) return { ok: false, dbError: error };
  if (!data) {
    const reread = await loadAttempt(service, station.id, player.id);
    return {
      ok: false,
      message: "Câu hỏi này đã được trả lời.",
      code: "STALE_QUESTION",
      status: 409,
      attempt: reread.attempt ?? attempt,
    };
  }
  const displayedCorrect = order.indexOf(q.correctIndex);
  return {
    ok: true,
    attempt: data as EventGameAttemptRow,
    completed,
    answerResult: {
      correct: isCorrect,
      correctIndex: displayedCorrect,
      selectedIndex,
      points,
      elapsedMs: record.elapsedMs,
      timedOut,
      questionIndex: currentIndex,
      explanation: q.explanation ?? null,
    },
  };
}

/** Recomputes the player's score after an answer; broadcasts when the attempt completes. */
export async function afterScoreChange(
  service: SupabaseClient,
  campaign: EventGameCampaign,
  station: EventGameStation,
  playerId: string,
  opts: { broadcast: boolean; deltaPoints?: number; reward?: EnvelopeRewardResult | null },
): Promise<{ player: EventGamePlayerRow | null; error: DbError }> {
  const result = await recomputePlayer(service, playerId);
  if (opts.broadcast) {
    const updatedAt = new Date().toISOString();
    const jobs: Promise<boolean>[] = [
      broadcastEventGames(campaign.code, { type: "leaderboard_updated", updatedAt, stationSlug: station.slug, playerId }),
    ];
    if (result.player) {
      jobs.push(
        broadcastEventGames(campaign.code, {
          type: "player_scored",
          code: campaign.code,
          playerId,
          employeeCode: result.player.employee_code,
          fullName: result.player.full_name,
          stationSlug: station.slug,
          gameType: station.game_type,
          deltaPoints: opts.deltaPoints ?? 0,
          multiplierValue: opts.reward?.type === "multiplier" ? opts.reward.value : null,
          rewardLabel: opts.reward?.label ?? null,
          totalScore: Number(result.player.total_score ?? 0),
          updatedAt,
        }),
      );
    }
    await Promise.allSettled(jobs);
  }
  return result;
}

export async function broadcastLeaderboard(code: string, extra: { stationSlug?: string; playerId?: string } = {}) {
  await broadcastEventGames(code, { type: "leaderboard_updated", updatedAt: new Date().toISOString(), ...extra });
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                 */
/* -------------------------------------------------------------------------- */

export function stationScoreFromAttempt(station: EventGameStation, a: EventGameAttemptRow): LeaderboardStationScore {
  return {
    stationId: station.id,
    stationSlug: station.slug,
    gameType: station.game_type,
    status: a.status,
    rawPoints: Number(a.raw_points ?? 0),
    multiplierValue: a.multiplier_value === null || a.multiplier_value === undefined ? null : Number(a.multiplier_value),
    rewardLabel: a.reward_result?.label ?? null,
    correctCount: Number(a.correct_count ?? 0),
    totalQuestions: Number(a.total_questions ?? 0),
    elapsedMs: Number(a.total_elapsed_ms ?? 0),
  };
}

export function buildLeaderboardEntries(
  players: readonly EventGamePlayerRow[],
  attempts: readonly EventGameAttemptRow[],
  stations: readonly EventGameStation[],
  opts: { includeIdle?: boolean } = {},
): LeaderboardEntry[] {
  const stationById = new Map(stations.map((s) => [s.id, s]));
  const byPlayer = new Map<string, EventGameAttemptRow[]>();
  for (const a of attempts) {
    if (!stationById.has(a.station_id)) continue;
    const list = byPlayer.get(a.player_id);
    if (list) list.push(a);
    else byPlayer.set(a.player_id, [a]);
  }
  const entries: LeaderboardEntry[] = [];
  for (const p of players) {
    const list = byPlayer.get(p.id) ?? [];
    if (!opts.includeIdle && list.length === 0) continue;
    const stationScores: Record<string, LeaderboardStationScore> = {};
    for (const a of list) {
      const station = stationById.get(a.station_id);
      if (station) stationScores[station.id] = stationScoreFromAttempt(station, a);
    }
    entries.push({
      rank: 0,
      playerId: p.id,
      employeeCode: p.employee_code,
      fullName: p.full_name,
      department: p.department,
      reconcileStatus: p.reconcile_status,
      rosterImported: p.roster_imported,
      basePoints: Number(p.base_points ?? 0),
      multiplier: Number(p.multiplier ?? 1),
      totalScore: Number(p.total_score ?? 0),
      totalElapsedMs: Number(p.total_elapsed_ms ?? 0),
      gamesCompleted: Number(p.games_completed ?? 0),
      totalStations: stations.length,
      stationScores,
      lastActiveAt: p.last_active_at,
    });
  }
  const createdAt = new Map(players.map((p) => [p.id, Date.parse(p.created_at) || 0]));
  entries.sort((a, b) => compareLeaderboardEntries(a, b) || (createdAt.get(a.playerId) ?? 0) - (createdAt.get(b.playerId) ?? 0));
  entries.forEach((e, i) => {
    e.rank = i + 1;
  });
  return entries;
}

export function buildStationLeaderboard(
  station: EventGameStation,
  players: readonly EventGamePlayerRow[],
  attempts: readonly EventGameAttemptRow[],
): StationLeaderboardEntry[] {
  const playerById = new Map(players.map((p) => [p.id, p]));
  const rows: StationLeaderboardEntry[] = [];
  for (const a of attempts) {
    if (a.station_id !== station.id) continue;
    const p = playerById.get(a.player_id);
    if (!p) continue;
    rows.push({
      rank: 0,
      playerId: p.id,
      employeeCode: p.employee_code,
      fullName: p.full_name,
      department: p.department,
      status: a.status,
      rawPoints: Number(a.raw_points ?? 0),
      multiplierValue: a.multiplier_value === null || a.multiplier_value === undefined ? null : Number(a.multiplier_value),
      rewardLabel: a.reward_result?.label ?? null,
      correctCount: Number(a.correct_count ?? 0),
      totalQuestions: Number(a.total_questions ?? 0),
      elapsedMs: Number(a.total_elapsed_ms ?? 0),
      completedAt: a.completed_at,
    });
  }
  const ts = (s: string | null) => (s ? Date.parse(s) || Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER);
  rows.sort(
    (a, b) =>
      b.rawPoints - a.rawPoints ||
      (b.multiplierValue ?? 0) - (a.multiplierValue ?? 0) ||
      a.elapsedMs - b.elapsedMs ||
      ts(a.completedAt) - ts(b.completedAt) ||
      a.employeeCode.localeCompare(b.employeeCode),
  );
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}

/* -------------------------------------------------------------------------- */
/* Campaign input validation                                                   */
/* -------------------------------------------------------------------------- */

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateCampaignCode(prefix = "EG"): string {
  let suffix = "";
  for (let i = 0; i < 5; i += 1) suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${prefix}-${suffix}`;
}

export function validateCampaignCode(raw: unknown): { code: string } | { error: string } {
  if (typeof raw !== "string" || !raw.trim()) return { error: "Mã chương trình không được để trống." };
  const code = normalizeCampaignCode(raw);
  if (!CAMPAIGN_CODE_RE.test(code)) return { error: "Mã chương trình chỉ gồm A-Z, 0-9, dấu gạch ngang (3–24 ký tự)." };
  return { code };
}

function cleanText(raw: unknown, max: number): string {
  return typeof raw === "string" ? raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max) : "";
}

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function cleanUrl(raw: unknown): string | null {
  if (raw === null) return null;
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value) return null;
  if (value.length > 1000) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function sanitizeTheme(raw: unknown, current?: CampaignTheme | null): CampaignTheme {
  const base: CampaignTheme = { ...DEFAULT_CAMPAIGN_THEME, ...(current ?? {}) };
  if (!raw || typeof raw !== "object") return base;
  const input = raw as Record<string, unknown>;
  const presetId = typeof input.presetId === "string" && input.presetId in THEME_PRESETS ? (input.presetId as ThemePresetId) : base.presetId;
  let theme: CampaignTheme = { ...base, presetId };
  if (presetId !== base.presetId && presetId !== "custom") {
    const preset = THEME_PRESETS[presetId];
    theme = {
      ...theme,
      primaryColor: preset.primaryColor,
      secondaryColor: preset.secondaryColor,
      accentColor: preset.accentColor,
      backgroundColor: preset.backgroundColor,
      surfaceColor: preset.surfaceColor,
      textColor: preset.textColor,
      mutedTextColor: preset.mutedTextColor,
    };
  }
  const colorKeys = [
    "primaryColor",
    "secondaryColor",
    "accentColor",
    "backgroundColor",
    "surfaceColor",
    "textColor",
    "mutedTextColor",
  ] as const;
  for (const key of colorKeys) {
    const v = input[key];
    if (typeof v === "string" && HEX_RE.test(v.trim())) theme[key] = v.trim();
  }
  if ("logoUrl" in input) theme.logoUrl = cleanUrl(input.logoUrl);
  if ("bannerUrl" in input) theme.bannerUrl = cleanUrl(input.bannerUrl);
  if ("brandName" in input) theme.brandName = cleanText(input.brandName, 120) || null;
  if ("tagline" in input) theme.tagline = cleanText(input.tagline, 200) || null;
  if ("eventLabel" in input) theme.eventLabel = cleanText(input.eventLabel, 120) || null;
  return theme;
}

export function sanitizeSettings(raw: unknown, current?: CampaignSettings | null): CampaignSettings {
  const base: CampaignSettings = { ...DEFAULT_CAMPAIGN_SETTINGS, ...(current ?? {}) };
  if (!raw || typeof raw !== "object") return base;
  const input = raw as Record<string, unknown>;
  const boolKeys = ["showLeaderboardToPlayers", "allowStationSkip", "showStationQrCodes"] as const;
  for (const key of boolKeys) if (typeof input[key] === "boolean") base[key] = input[key] as boolean;
  if (typeof input.leaderboardTopN === "number" && Number.isFinite(input.leaderboardTopN)) {
    base.leaderboardTopN = Math.max(3, Math.min(500, Math.trunc(input.leaderboardTopN)));
  }
  if ("customDomain" in input) {
    const rawDomain = typeof input.customDomain === "string" ? input.customDomain.trim() : "";
    if (!rawDomain) {
      base.customDomain = null;
    } else {
      const normalized = normalizeEventGamesOrigin(rawDomain);
      if (normalized) base.customDomain = normalized;
    }
  }
  return base;
}

/** Builds a validated campaign patch from admin input (camelCase or snake_case accepted). */
export function buildCampaignPatch(
  body: Record<string, unknown>,
  current: EventGameCampaign | null,
): { patch: Record<string, unknown> } | { error: string } {
  const patch: Record<string, unknown> = {};
  if ("title" in body) {
    const title = cleanText(body.title, 160);
    if (!title) return { error: "Tên chương trình không được để trống." };
    patch.title = title;
  }
  if ("subtitle" in body) patch.subtitle = cleanText(body.subtitle, 300);
  if ("description" in body) patch.description = cleanText(body.description, 4000);
  if ("status" in body) {
    if (!CAMPAIGN_STATUSES.includes(body.status as CampaignStatus)) return { error: "Trạng thái không hợp lệ." };
    patch.status = body.status;
  }
  const mode = body.identityMode ?? body.identity_mode;
  if (mode !== undefined) {
    if (!IDENTITY_MODES.includes(mode as IdentityMode)) return { error: "Chế độ định danh không hợp lệ." };
    patch.identity_mode = mode;
  }
  const label = body.identityLabel ?? body.identity_label;
  if (label !== undefined) patch.identity_label = cleanText(label, 60) || "Mã định danh";
  const placeholder = body.identityPlaceholder ?? body.identity_placeholder;
  if (placeholder !== undefined) patch.identity_placeholder = cleanText(placeholder, 80);
  const reqName = body.requireFullName ?? body.require_full_name;
  if (typeof reqName === "boolean") patch.require_full_name = reqName;
  const reqDept = body.requireDepartment ?? body.require_department;
  if (typeof reqDept === "boolean") patch.require_department = reqDept;
  if ("theme" in body) patch.theme = sanitizeTheme(body.theme, current?.theme);
  if ("settings" in body) patch.settings = sanitizeSettings(body.settings, current?.settings);
  if ("code" in body && body.code !== undefined && body.code !== null && body.code !== "") {
    const res = validateCampaignCode(body.code);
    if ("error" in res) return res;
    patch.code = res.code;
  }
  return { patch };
}

/* -------------------------------------------------------------------------- */
/* Station input validation                                                    */
/* -------------------------------------------------------------------------- */

function num(raw: unknown, fallback: number): number {
  const n = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
  return typeof n === "number" && Number.isFinite(n) ? n : fallback;
}

function cleanRules(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.map((r) => cleanText(r, 300)).filter(Boolean).slice(0, 20);
}

function validateQuestions(raw: unknown, label: string): { questions: QuizQuestion[] } | { error: string } {
  if (!Array.isArray(raw)) return { questions: [] };
  if (raw.length > 200) return { error: `${label}: tối đa 200 câu hỏi.` };
  const seen = new Set<string>();
  const questions: QuizQuestion[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const q = (raw[i] ?? {}) as Record<string, unknown>;
    const n = i + 1;
    const text = cleanText(q.text ?? q.prompt, 1000);
    if (!text) return { error: `${label}: câu ${n} chưa có nội dung.` };
    if (!Array.isArray(q.options) || q.options.length !== 4) return { error: `${label}: câu ${n} cần đúng 4 lựa chọn.` };
    const options = q.options.map((o) => cleanText(typeof o === "number" ? String(o) : o, 300));
    if (options.some((o) => !o)) return { error: `${label}: câu ${n} có lựa chọn trống.` };
    const correctIndex = num(q.correctIndex, -1);
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
      return { error: `${label}: câu ${n} chưa chọn đáp án đúng (0–3).` };
    }
    let id = cleanText(q.id, 80);
    if (!id || seen.has(id)) id = `q-${randomUUID().slice(0, 8)}`;
    seen.add(id);
    let timeLimitSec: number | null = null;
    if (q.timeLimitSec !== undefined && q.timeLimitSec !== null && q.timeLimitSec !== "") {
      const t = num(q.timeLimitSec, NaN);
      if (!Number.isFinite(t) || t < 3 || t > 600) return { error: `${label}: câu ${n} thời gian riêng phải từ 3–600 giây.` };
      timeLimitSec = Math.round(t);
    }
    questions.push({
      id,
      text,
      options,
      correctIndex,
      imageUrl: cleanUrl(q.imageUrl),
      explanation: cleanText(q.explanation, 1000) || null,
      timeLimitSec,
    });
  }
  return { questions };
}

function validateQuizCommon(
  input: Record<string, unknown>,
  label: string,
): { common: Omit<QuizConfig, "questions" | "rules" | "shuffleQuestions" | "shuffleOptions" | "showExplanation">; questions: QuizQuestion[] } | { error: string } {
  const scoringMode = input.scoringMode === "speed" ? "speed" : input.scoringMode === "fixed" || input.scoringMode === undefined ? "fixed" : null;
  if (!scoringMode) return { error: `${label}: chế độ tính điểm không hợp lệ.` };
  const timePerQuestionSec = num(input.timePerQuestionSec, 10);
  if (timePerQuestionSec < 3 || timePerQuestionSec > 600) return { error: `${label}: thời gian mỗi câu phải từ 3–600 giây.` };
  const pointsPerCorrect = num(input.pointsPerCorrect, 100);
  if (pointsPerCorrect < 0 || pointsPerCorrect > 100000) return { error: `${label}: điểm mỗi câu đúng không hợp lệ.` };
  const speedBonusMax = num(input.speedBonusMax, 0);
  if (speedBonusMax < 0 || speedBonusMax > 100000) return { error: `${label}: điểm thưởng tốc độ không hợp lệ.` };
  const qs = validateQuestions(input.questions, label);
  if ("error" in qs) return qs;
  return {
    common: {
      scoringMode,
      timePerQuestionSec: Math.round(timePerQuestionSec),
      pointsPerCorrect: Math.round(pointsPerCorrect),
      speedBonusMax: Math.round(speedBonusMax),
    },
    questions: qs.questions,
  };
}

export function validateStationConfig(
  gameType: GameType,
  raw: unknown,
): { config: StationConfig } | { error: string } {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (gameType === "quiz") {
    const res = validateQuizCommon(input, "Quiz");
    if ("error" in res) return res;
    const config: QuizConfig = {
      ...res.common,
      rules: cleanRules(input.rules),
      shuffleQuestions: input.shuffleQuestions === true,
      shuffleOptions: input.shuffleOptions === true,
      showExplanation: input.showExplanation === true,
      questions: res.questions,
    };
    return { config };
  }
  if (gameType === "memory_quiz") {
    const res = validateQuizCommon(input, "Thử Tài Ghi Nhớ");
    if ("error" in res) return res;
    const imageUrl = cleanUrl(input.imageUrl) ?? (input.imageUrl === undefined ? DEFAULT_MEMORY_IMAGE_URL : null);
    if (!imageUrl) return { error: "Thử Tài Ghi Nhớ: ảnh quan sát không hợp lệ." };
    const observeDurationSec = num(input.observeDurationSec, 60);
    if (observeDurationSec < 5 || observeDurationSec > 600) return { error: "Thử Tài Ghi Nhớ: thời gian quan sát phải từ 5–600 giây." };
    const config: MemoryQuizConfig = {
      ...res.common,
      imageUrl,
      imageCaption: cleanText(input.imageCaption, 500) || null,
      observeDurationSec: Math.round(observeDurationSec),
      rules: cleanRules(input.rules),
      questions: res.questions,
    };
    return { config };
  }
  // lucky_envelope
  const countdownSec = num(input.countdownSec, 10);
  if (countdownSec < 3 || countdownSec > 120) return { error: "Săn Lì Xì: thời gian đếm ngược phải từ 3–120 giây." };
  if (!Array.isArray(input.rewards) || input.rewards.length === 0) return { error: "Săn Lì Xì: cần ít nhất 1 phần thưởng." };
  if (input.rewards.length > 50) return { error: "Săn Lì Xì: tối đa 50 phần thưởng." };
  const rewards: LuckyReward[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < input.rewards.length; i += 1) {
    const r = (input.rewards[i] ?? {}) as Record<string, unknown>;
    const n = i + 1;
    const label = cleanText(r.label, 80);
    if (!label) return { error: `Săn Lì Xì: phần thưởng ${n} chưa có tên.` };
    if (r.type !== "points" && r.type !== "multiplier") return { error: `Săn Lì Xì: phần thưởng ${n} có loại không hợp lệ.` };
    const value = num(r.value, NaN);
    if (!Number.isFinite(value) || value <= 0) return { error: `Săn Lì Xì: giá trị phần thưởng ${n} phải lớn hơn 0.` };
    if (r.type === "multiplier" && value > 100) return { error: `Săn Lì Xì: hệ số phần thưởng ${n} tối đa x100.` };
    if (r.type === "points" && value > 1_000_000) return { error: `Săn Lì Xì: điểm phần thưởng ${n} quá lớn.` };
    const weight = num(r.weight, NaN);
    if (!Number.isFinite(weight) || weight < 0) return { error: `Săn Lì Xì: tỷ lệ phần thưởng ${n} phải ≥ 0.` };
    let maxStock: number | null = null;
    if (r.maxStock !== undefined && r.maxStock !== null && r.maxStock !== "") {
      const s = num(r.maxStock, NaN);
      if (!Number.isInteger(s) || s < 0) return { error: `Săn Lì Xì: số lượng phần thưởng ${n} phải là số nguyên ≥ 0 hoặc để trống.` };
      maxStock = s;
    }
    let id = cleanText(r.id, 80);
    if (!id || seen.has(id)) id = `reward-${randomUUID().slice(0, 8)}`;
    seen.add(id);
    const color = typeof r.color === "string" && HEX_RE.test(r.color.trim()) ? r.color.trim() : undefined;
    const reward: LuckyReward = {
      id,
      label,
      type: r.type,
      value: r.type === "points" ? Math.round(value) : Math.round(value * 100) / 100,
      weight,
      maxStock,
      ...(color ? { color } : {}),
    };
    if (r.type === "multiplier") reward.multiplierScope = r.multiplierScope === "previous_games" ? "previous_games" : "all_points";
    rewards.push(reward);
  }
  if (!rewards.some((r) => r.weight > 0 && (r.maxStock === null || r.maxStock > 0))) {
    return { error: "Săn Lì Xì: cần ít nhất 1 phần thưởng có tỷ lệ > 0 và còn số lượng." };
  }
  const allowShake = input.allowShake !== false;
  const allowTap = input.allowTap !== false;
  if (!allowShake && !allowTap) return { error: "Săn Lì Xì: cần bật ít nhất Lắc điện thoại hoặc Chạm mở bao." };
  const config: LuckyEnvelopeConfig = {
    countdownSec: Math.round(countdownSec),
    allowShake,
    allowTap,
    interactionMode: allowShake && allowTap ? "shake_or_tap" : allowShake ? "shake_only" : "tap_only",
    envelopeStyle:
      input.envelopeStyle === "gold-luxury" || input.envelopeStyle === "corporate" ? input.envelopeStyle : "tet-red",
    greetingText: cleanText(input.greetingText, 300) || undefined,
    instructionText: cleanText(input.instructionText, 500) || undefined,
    rules: cleanRules(input.rules),
    rewards,
  };
  return { config };
}

/** Default config for a new station of the given type (copied from the YEP preset). */
export function defaultStationConfig(gameType: GameType): StationConfig {
  const preset = buildYepTetPresetStations().find((s) => s.game_type === gameType);
  return JSON.parse(JSON.stringify(preset?.config ?? {})) as StationConfig;
}

export function validateStationSlug(raw: unknown): { slug: string } | { error: string } {
  if (typeof raw !== "string" || !raw.trim()) return { error: "Đường dẫn game không được để trống." };
  const slug = normalizeStationSlug(raw);
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return { error: "Đường dẫn game chỉ gồm a-z, 0-9, dấu gạch ngang (2–60 ký tự)." };
  return { slug };
}

export function normalizeStationParam(raw: string): string | null {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  const slug = normalizeStationSlug(decoded);
  return /^[a-z0-9-]{1,60}$/.test(slug) ? slug : null;
}

/* -------------------------------------------------------------------------- */
/* Players                                                                     */
/* -------------------------------------------------------------------------- */

export interface RosterRowInput {
  employeeCode: string;
  fullName: string;
  department: string;
  email: string;
  phone: string;
  rawEmployeeCode: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseRosterRow(raw: unknown): { row: RosterRowInput } | { error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawCodeValue = r.employeeCode ?? r.employee_code ?? r.code;
  const rawCode = typeof rawCodeValue === "number" ? String(rawCodeValue) : typeof rawCodeValue === "string" ? rawCodeValue : "";
  const employeeCode = normalizeEmployeeCode(rawCode);
  if (!employeeCode || !isValidEmployeeCode(employeeCode)) return { error: "Thiếu hoặc sai mã định danh." };
  const email = cleanText(r.email, 200).toLowerCase();
  return {
    row: {
      employeeCode,
      rawEmployeeCode: cleanText(rawCode, 120),
      fullName: cleanText(r.fullName ?? r.full_name, 160),
      department: cleanText(r.department, 160),
      email: email && EMAIL_RE.test(email) ? email : "",
      phone: cleanText(typeof r.phone === "number" ? String(r.phone) : r.phone, 40),
    },
  };
}

export function reconcileStats(players: readonly EventGamePlayerRow[]) {
  const stats = {
    total: players.length,
    rosterImported: 0,
    selfRegistered: 0,
    pending: 0,
    matched: 0,
    unmatched: 0,
    verified: 0,
    played: 0,
    notPlayed: 0,
  };
  for (const p of players) {
    if (p.roster_imported) stats.rosterImported += 1;
    else stats.selfRegistered += 1;
    if (p.reconcile_status in stats) stats[p.reconcile_status] += 1;
    if (Number(p.games_completed ?? 0) > 0 || p.last_active_at) stats.played += 1;
    else stats.notPlayed += 1;
  }
  return stats;
}
