import { NextRequest } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import {
  buildCampaignPatch,
  dbErrorResponse,
  fetchAllPages,
  findCampaignById,
  jsonError,
  jsonOk,
  loadStations,
  readJsonBody,
  UUID_RE,
  type EventGamePlayerRow,
} from "@/lib/server/event-games";
import { broadcastEventGames } from "@/lib/event-games/broadcast";
import type { EventGameCampaign } from "@/lib/event-games/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/admin/event-games/[id]
 * → { ok, campaign, stations: EventGameStation[] (full config incl. correctIndex),
 *     counts: { players, rosterImported, selfRegistered, pending, matched, unmatched, verified, played, attempts, completedAttempts } }
 */
export async function GET(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  if (!UUID_RE.test(id)) return jsonError("ID chương trình không hợp lệ.", 400);
  const { service } = auth;

  const found = await findCampaignById(service, id);
  if (found.error) return dbErrorResponse(found.error);
  if (!found.campaign) return jsonError("Không tìm thấy chương trình.", 404);

  const [stationsRes, playersRes, attemptsRes, completedRes] = await Promise.all([
    loadStations(service, id),
    fetchAllPages<Pick<EventGamePlayerRow, "roster_imported" | "reconcile_status" | "games_completed" | "last_active_at">>(
      (from, to) =>
        service
          .from("event_game_players")
          .select("id, roster_imported, reconcile_status, games_completed, last_active_at")
          .eq("campaign_id", id)
          .order("id", { ascending: true })
          .range(from, to),
    ),
    service.from("event_game_attempts").select("id", { count: "exact", head: true }).eq("campaign_id", id),
    service
      .from("event_game_attempts")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", id)
      .eq("status", "completed"),
  ]);
  const err = stationsRes.error || playersRes.error || attemptsRes.error || completedRes.error;
  if (err) return dbErrorResponse(err);

  const counts = {
    players: playersRes.rows.length,
    rosterImported: 0,
    selfRegistered: 0,
    pending: 0,
    matched: 0,
    unmatched: 0,
    verified: 0,
    played: 0,
    attempts: attemptsRes.count ?? 0,
    completedAttempts: completedRes.count ?? 0,
  };
  for (const p of playersRes.rows) {
    if (p.roster_imported) counts.rosterImported += 1;
    else counts.selfRegistered += 1;
    if (p.reconcile_status === "pending") counts.pending += 1;
    else if (p.reconcile_status === "matched") counts.matched += 1;
    else if (p.reconcile_status === "unmatched") counts.unmatched += 1;
    else if (p.reconcile_status === "verified") counts.verified += 1;
    if (Number(p.games_completed ?? 0) > 0 || p.last_active_at) counts.played += 1;
  }

  return jsonOk({ campaign: found.campaign, stations: stationsRes.stations, counts });
}

/**
 * PUT /api/admin/event-games/[id]
 * Body (partial): { title?, subtitle?, description?, status?, identity_mode?|identityMode?, identity_label?,
 *   identity_placeholder?, require_full_name?, require_department?, theme?, settings?, code? }
 * → { ok, campaign }
 */
export async function PUT(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  if (!UUID_RE.test(id)) return jsonError("ID chương trình không hợp lệ.", 400);
  const { service } = auth;

  const found = await findCampaignById(service, id);
  if (found.error) return dbErrorResponse(found.error);
  if (!found.campaign) return jsonError("Không tìm thấy chương trình.", 404);

  const body = await readJsonBody(request);
  const built = buildCampaignPatch(body, found.campaign);
  if ("error" in built) return jsonError(built.error, 400);
  if (Object.keys(built.patch).length === 0) return jsonOk({ campaign: found.campaign });

  const { data, error } = await service
    .from("event_game_campaigns")
    .update({ ...built.patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") return jsonError("Mã chương trình đã được dùng.", 409, { code: "CODE_TAKEN" });
    return dbErrorResponse(error, "Không lưu được chương trình.");
  }
  const campaign = data as EventGameCampaign;

  if (
    campaign.status !== found.campaign.status ||
    campaign.identity_mode !== found.campaign.identity_mode
  ) {
    await broadcastEventGames(campaign.code, {
      type: "campaign_state",
      code: campaign.code,
      status: campaign.status,
      updatedAt: campaign.updated_at,
    });
  }
  return jsonOk({ campaign });
}

/** DELETE /api/admin/event-games/[id] → { ok } (cascades stations, players, attempts). */
export async function DELETE(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  if (!UUID_RE.test(id)) return jsonError("ID chương trình không hợp lệ.", 400);

  const { data, error } = await auth.service.from("event_game_campaigns").delete().eq("id", id).select("id");
  if (error) return dbErrorResponse(error, "Không xoá được chương trình.");
  if (!data || data.length === 0) return jsonError("Không tìm thấy chương trình.", 404);
  return jsonOk({ deleted: id });
}
