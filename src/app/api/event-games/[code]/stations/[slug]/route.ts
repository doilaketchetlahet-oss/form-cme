import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  advanceToQuiz,
  afterScoreChange,
  answerQuestion,
  buildAttemptState,
  checkPlayable,
  createEventGamesService,
  dbErrorResponse,
  findCampaignByCode,
  jsonError,
  jsonOk,
  loadAttempt,
  loadSessionPlayer,
  normalizeStationParam,
  readJsonBody,
  serviceUnavailable,
  setSessionCookie,
  startQuizAttempt,
  toPublicAttempt,
  toPublicCampaign,
  toPublicPlayer,
  toPublicStationForAttempt,
  type EventGameAttemptRow,
  type EventGamePlayerRow,
  type RefereeFailure,
} from "@/lib/server/event-games";
import type { EventGameCampaign, EventGameStation, LuckyEnvelopeConfig } from "@/lib/event-games/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ code: string; slug: string }> };

async function loadContext(service: SupabaseClient, request: NextRequest, context: Context) {
  const { code, slug } = await context.params;
  const found = await findCampaignByCode(service, code);
  if (found.error) return { response: dbErrorResponse(found.error) };
  if (!found.campaign) return { response: jsonError("Không tìm thấy chương trình mini-game.", 404, { code: "CAMPAIGN_NOT_FOUND" }) };
  const campaign = found.campaign;
  const stationSlug = normalizeStationParam(slug);
  if (!stationSlug) return { response: jsonError("Không tìm thấy game.", 404, { code: "STATION_NOT_FOUND" }) };
  const { data, error } = await service
    .from("event_game_stations")
    .select("*")
    .eq("campaign_id", campaign.id)
    .eq("slug", stationSlug)
    .maybeSingle();
  if (error) return { response: dbErrorResponse(error) };
  if (!data) return { response: jsonError("Không tìm thấy game.", 404, { code: "STATION_NOT_FOUND" }) };
  const station = normalizeStation(data as EventGameStation);
  const session = await loadSessionPlayer(service, request, campaign);
  if (session.error) return { response: dbErrorResponse(session.error) };
  return { campaign, station, player: session.player, sessionToken: session.token };
}

function normalizeStation(station: EventGameStation): EventGameStation {
  const cfg = (station.config ?? {}) as unknown as Record<string, unknown>;
  if (station.game_type === "lucky_envelope") {
    return { ...station, config: { ...(cfg as unknown as LuckyEnvelopeConfig), rewards: Array.isArray(cfg.rewards) ? (cfg.rewards as LuckyEnvelopeConfig["rewards"]) : [] } };
  }
  return { ...station, config: { ...station.config, questions: Array.isArray(cfg.questions) ? station.config.questions : [] } } as EventGameStation;
}

function snapshot(
  campaign: EventGameCampaign,
  station: EventGameStation,
  player: EventGamePlayerRow | null,
  attempt: EventGameAttemptRow | null,
) {
  const now = Date.now();
  return {
    campaign: toPublicCampaign(campaign),
    station: toPublicStationForAttempt(station, attempt),
    player: player ? toPublicPlayer(player) : null,
    attempt: attempt ? toPublicAttempt(station, attempt) : null,
    state: buildAttemptState(station, attempt, now),
    serverNow: new Date(now).toISOString(),
  };
}

function refereeError(
  failure: RefereeFailure,
  campaign: EventGameCampaign,
  station: EventGameStation,
  player: EventGamePlayerRow,
) {
  return jsonError(failure.message, failure.status, {
    code: failure.code,
    ...(failure.attempt !== undefined ? snapshot(campaign, station, player, failure.attempt ?? null) : {}),
  });
}

/**
 * GET /api/event-games/[code]/stations/[slug]
 * → { ok, campaign, station: PublicStation, player: PublicPlayer | null, attempt: EventGameAttempt | null,
 *     state: AttemptState, serverNow }
 * `station.config.questions` only contains questions this player has reached (answered + current),
 * in display order, without correctIndex → `station.config.questions[attempt.current_index]` is current.
 */
export async function GET(request: NextRequest, context: Context) {
  const service = createEventGamesService();
  if (!service) return serviceUnavailable();
  const loaded = await loadContext(service, request, context);
  if ("response" in loaded) return loaded.response;
  const { campaign, station, player, sessionToken } = loaded;
  let attempt: EventGameAttemptRow | null = null;
  if (player) {
    const res = await loadAttempt(service, station.id, player.id);
    if (res.error) return dbErrorResponse(res.error);
    attempt = res.attempt;
  }
  const response = jsonOk(snapshot(campaign, station, player, attempt));
  if (player && sessionToken) {
    setSessionCookie(response, request, campaign.id, sessionToken);
  }
  return response;
}

/**
 * POST /api/event-games/[code]/stations/[slug]   (requires player session)
 * Body: { action: "start" | "advance_to_quiz" | "answer" | "draw_envelope", questionIndex?, selectedIndex? }
 * Every success response includes { campaign, station, player, attempt, state, serverNow } plus:
 * - start (quiz/memory_quiz): { resumed }   start (lucky_envelope): { alreadyDrawn, reward, countdownSec }
 * - answer: { answerResult: { correct, correctIndex, selectedIndex, points, elapsedMs, timedOut, questionIndex, explanation },
 *             nextQuestion: PublicQuestion | null, completed }
 * - draw_envelope: { alreadyDrawn, reward: EnvelopeRewardResult }
 * Errors: { ok: false, error, code, ...snapshot when an attempt exists } e.g. 409 STALE_QUESTION / ALREADY_COMPLETED.
 */
export async function POST(request: NextRequest, context: Context) {
  const service = createEventGamesService();
  if (!service) return serviceUnavailable();
  const loaded = await loadContext(service, request, context);
  if ("response" in loaded) return loaded.response;
  const { campaign, station } = loaded;
  const player = loaded.player;
  if (!player) return jsonError("Vui lòng nhập mã định danh để tham gia.", 401, { code: "NOT_LOGGED_IN" });

  const body = await readJsonBody(request);
  const action = typeof body.action === "string" ? body.action : "";

  if (action === "start") {
    if (station.game_type === "lucky_envelope") {
      const res = await loadAttempt(service, station.id, player.id);
      if (res.error) return dbErrorResponse(res.error);
      const attempt = res.attempt;
      if (!attempt) {
        const gate = checkPlayable(campaign, station, "start");
        if (!gate.ok) return jsonError(gate.message, gate.status, { code: gate.code, ...snapshot(campaign, station, player, null) });
      }
      return jsonOk({
        ...snapshot(campaign, station, player, attempt),
        alreadyDrawn: attempt?.status === "completed",
        reward: attempt?.reward_result ?? null,
        countdownSec: station.config.countdownSec,
      });
    }
    const result = await startQuizAttempt(service, campaign, station, player);
    if (!result.ok) {
      if ("dbError" in result) return dbErrorResponse(result.dbError, "Không bắt đầu được game.");
      return refereeError(result, campaign, station, player);
    }
    return jsonOk({ ...snapshot(campaign, station, player, result.attempt), resumed: result.resumed });
  }

  if (action === "advance_to_quiz") {
    const result = await advanceToQuiz(service, campaign, station, player);
    if (!result.ok) {
      if ("dbError" in result) return dbErrorResponse(result.dbError);
      return refereeError(result, campaign, station, player);
    }
    const snap = snapshot(campaign, station, player, result.attempt);
    return jsonOk({ ...snap, nextQuestion: snap.state.currentQuestion });
  }

  if (action === "answer") {
    if (station.game_type === "lucky_envelope") return jsonError("Game này không có câu hỏi.", 400, { code: "WRONG_GAME_TYPE" });
    const questionIndex = typeof body.questionIndex === "number" ? body.questionIndex : Number.NaN;
    const selected = body.selectedIndex;
    const selectedIndex = selected === null || selected === undefined ? null : typeof selected === "number" ? selected : Number.NaN;
    const result = await answerQuestion(service, campaign, station, player, questionIndex, selectedIndex);
    if (!result.ok) {
      if ("dbError" in result) return dbErrorResponse(result.dbError, "Không ghi nhận được câu trả lời.");
      return refereeError(result, campaign, station, player);
    }
    const scored = await afterScoreChange(service, campaign, station, player.id, {
      broadcast: result.completed,
      deltaPoints: result.completed ? Number(result.attempt.raw_points ?? 0) : result.answerResult.points,
    });
    const snap = snapshot(campaign, station, scored.player ?? player, result.attempt);
    return jsonOk({
      ...snap,
      answerResult: result.answerResult,
      nextQuestion: snap.state.currentQuestion,
      completed: result.completed,
    });
  }

  if (action === "draw_envelope") {
    if (station.game_type !== "lucky_envelope") return jsonError("Game này không phải Săn Lì Xì.", 400, { code: "WRONG_GAME_TYPE" });
    const existing = await loadAttempt(service, station.id, player.id);
    if (existing.error) return dbErrorResponse(existing.error);
    if (existing.attempt) {
      return jsonOk({
        ...snapshot(campaign, station, player, existing.attempt),
        alreadyDrawn: true,
        reward: existing.attempt.reward_result,
      });
    }
    const gate = checkPlayable(campaign, station, "start");
    if (!gate.ok) return jsonError(gate.message, gate.status, { code: gate.code, ...snapshot(campaign, station, player, null) });

    const { data, error } = await service.rpc("event_games_draw_envelope", { p_station_id: station.id, p_player_id: player.id });
    if (error) return dbErrorResponse(error, "Không mở được lì xì. Vui lòng thử lại.");
    const payload = (data ?? {}) as { alreadyDrawn?: boolean; attempt?: EventGameAttemptRow | null; player?: EventGamePlayerRow | null };
    let attempt = payload.attempt ?? null;
    if (!attempt) {
      const reread = await loadAttempt(service, station.id, player.id);
      if (reread.error) return dbErrorResponse(reread.error);
      attempt = reread.attempt;
    }
    const alreadyDrawn = payload.alreadyDrawn === true;
    let latestPlayer: EventGamePlayerRow = payload.player && payload.player.id ? { ...player, ...payload.player } : player;
    if (!alreadyDrawn) {
      const scored = await afterScoreChange(service, campaign, station, player.id, {
        broadcast: true,
        deltaPoints: Number(attempt?.raw_points ?? 0),
        reward: attempt?.reward_result ?? null,
      });
      if (scored.player) latestPlayer = scored.player;
    }
    return jsonOk({
      ...snapshot(campaign, station, latestPlayer, attempt),
      alreadyDrawn,
      reward: attempt?.reward_result ?? null,
    });
  }

  return jsonError("Hành động không hợp lệ.", 400, { code: "UNKNOWN_ACTION" });
}
