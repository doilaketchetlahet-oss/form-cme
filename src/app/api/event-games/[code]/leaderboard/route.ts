import { NextRequest } from "next/server";
import {
  buildLeaderboardEntries,
  buildStationLeaderboard,
  createEventGamesService,
  dbErrorResponse,
  findCampaignByCode,
  jsonError,
  jsonOk,
  loadAllAttempts,
  loadAllPlayers,
  loadStations,
  serviceUnavailable,
  toPublicCampaign,
  toPublicStation,
  UUID_RE,
} from "@/lib/server/event-games";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ code: string }> };

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 5000;

/**
 * GET /api/event-games/[code]/leaderboard?stationId=<uuid>&limit=<n>
 * Public (LED board / admin). All rows are read in 500-row pages, so >1,000 players work.
 * → EventGameLeaderboardSnapshot & {
 *     ok, campaign, stations: PublicStation[], leaderboard: LeaderboardEntry[] (top `limit`, ranked by
 *     total_score desc, total_elapsed_ms asc, games_completed desc, code; includes per-station breakdown),
 *     totalPlayers (players with ≥1 attempt), rosterSize, updatedAt,
 *     station?: PublicStation, stationLeaderboard?: StationLeaderboardEntry[] (raw_points desc, elapsed asc) }
 */
export async function GET(request: NextRequest, context: Context) {
  const service = createEventGamesService();
  if (!service) return serviceUnavailable();
  const { code } = await context.params;
  const found = await findCampaignByCode(service, code);
  if (found.error) return dbErrorResponse(found.error);
  if (!found.campaign) return jsonError("Không tìm thấy chương trình mini-game.", 404, { code: "CAMPAIGN_NOT_FOUND" });
  const campaign = found.campaign;

  const params = request.nextUrl.searchParams;
  const limitRaw = Number(params.get("limit") ?? DEFAULT_LIMIT);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(MAX_LIMIT, Math.trunc(limitRaw)) : DEFAULT_LIMIT;
  const stationId = params.get("stationId");
  if (stationId && !UUID_RE.test(stationId)) return jsonError("stationId không hợp lệ.", 400);

  const [stationsRes, playersRes, attemptsRes] = await Promise.all([
    loadStations(service, campaign.id),
    loadAllPlayers(service, campaign.id),
    loadAllAttempts(service, campaign.id),
  ]);
  const err = stationsRes.error || playersRes.error || attemptsRes.error;
  if (err) return dbErrorResponse(err, "Không tải được bảng xếp hạng.");

  const stations = stationsRes.stations;
  const entries = buildLeaderboardEntries(playersRes.rows, attemptsRes.rows, stations);
  const body: Record<string, unknown> = {
    campaign: toPublicCampaign(campaign),
    stations: stations.map(toPublicStation),
    leaderboard: entries.slice(0, limit),
    totalPlayers: entries.length,
    rosterSize: playersRes.rows.length,
    updatedAt: new Date().toISOString(),
  };

  if (stationId) {
    const station = stations.find((s) => s.id === stationId);
    if (!station) return jsonError("Không tìm thấy game.", 404, { code: "STATION_NOT_FOUND" });
    const ranking = buildStationLeaderboard(station, playersRes.rows, attemptsRes.rows);
    body.station = toPublicStation(station);
    body.stationLeaderboard = ranking.slice(0, limit);
    body.stationTotalPlayers = ranking.length;
  }

  return jsonOk(body);
}
