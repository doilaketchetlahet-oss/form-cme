import { NextRequest } from "next/server";
import {
  createEventGamesService,
  dbErrorResponse,
  findCampaignByCode,
  jsonError,
  jsonOk,
  loadPlayerAttempts,
  loadSessionPlayer,
  loadStations,
  serviceUnavailable,
  setSessionCookie,
  toAttemptSummary,
  toPublicAttempt,
  toPublicCampaign,
  toPublicPlayer,
  toPublicStation,
  type AttemptSummary,
} from "@/lib/server/event-games";
import type { EventGameAttempt } from "@/lib/event-games/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ code: string }> };

/**
 * GET /api/event-games/[code] — hub snapshot (auth optional: cookie or X-Event-Game-Token).
 * → { ok, campaign: PublicCampaign, stations: PublicStation[] (no questions; use question_count),
 *     player: PublicPlayer | null, attempts: EventGameAttempt[] (this player's),
 *     attemptsByStation: Record<stationId, AttemptSummary>, serverNow }
 */
export async function GET(request: NextRequest, context: Context) {
  const service = createEventGamesService();
  if (!service) return serviceUnavailable();
  const { code } = await context.params;

  const found = await findCampaignByCode(service, code);
  if (found.error) return dbErrorResponse(found.error);
  if (!found.campaign) return jsonError("Không tìm thấy chương trình mini-game.", 404, { code: "CAMPAIGN_NOT_FOUND" });
  const campaign = found.campaign;

  const [stationsRes, session] = await Promise.all([loadStations(service, campaign.id), loadSessionPlayer(service, request, campaign)]);
  if (stationsRes.error) return dbErrorResponse(stationsRes.error);
  if (session.error) return dbErrorResponse(session.error);

  let attempts: EventGameAttempt[] = [];
  const attemptsByStation: Record<string, AttemptSummary> = {};
  if (session.player) {
    const res = await loadPlayerAttempts(service, session.player.id);
    if (res.error) return dbErrorResponse(res.error);
    const stationById = new Map(stationsRes.stations.map((s) => [s.id, s]));
    attempts = res.rows.filter((a) => stationById.has(a.station_id)).map((a) => toPublicAttempt(stationById.get(a.station_id), a));
    for (const a of res.rows) if (stationById.has(a.station_id)) attemptsByStation[a.station_id] = toAttemptSummary(a);
  }

  const response = jsonOk({
    campaign: toPublicCampaign(campaign),
    stations: stationsRes.stations.map(toPublicStation),
    player: session.player ? toPublicPlayer(session.player) : null,
    attempts,
    attemptsByStation,
    serverNow: new Date().toISOString(),
  });
  if (session.player && session.token) {
    setSessionCookie(response, request, campaign.id, session.token);
  }
  return response;
}
