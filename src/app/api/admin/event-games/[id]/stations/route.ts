import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import {
  dbErrorResponse,
  defaultStationConfig,
  fetchAllPages,
  findCampaignById,
  GAME_TYPES,
  jsonError,
  jsonOk,
  loadStations,
  readJsonBody,
  STATION_STATUSES,
  UUID_RE,
  validateStationConfig,
  validateStationSlug,
} from "@/lib/server/event-games";
import { broadcastEventGames } from "@/lib/event-games/broadcast";
import type { EventGameCampaign, EventGameStation, GameType, StationStatus } from "@/lib/event-games/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

function pick(body: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) if (body[key] !== undefined) return body[key];
  return undefined;
}

function cleanTitle(raw: unknown, max: number): string {
  return typeof raw === "string" ? raw.trim().slice(0, max) : "";
}

function parseTimestamp(raw: unknown): { value: string | null } | { error: string } {
  if (raw === null || raw === "") return { value: null };
  if (typeof raw !== "string") return { error: "Thời gian mở/đóng không hợp lệ." };
  const t = Date.parse(raw);
  if (!Number.isFinite(t)) return { error: "Thời gian mở/đóng không hợp lệ." };
  return { value: new Date(t).toISOString() };
}

async function loadCampaign(service: SupabaseClient, id: string) {
  if (!UUID_RE.test(id)) return { response: jsonError("ID chương trình không hợp lệ.", 400) };
  const found = await findCampaignById(service, id);
  if (found.error) return { response: dbErrorResponse(found.error) };
  if (!found.campaign) return { response: jsonError("Không tìm thấy chương trình.", 404) };
  return { campaign: found.campaign };
}

async function broadcastStation(campaign: EventGameCampaign, station: EventGameStation) {
  await broadcastEventGames(campaign.code, {
    type: "station_state",
    code: campaign.code,
    stationId: station.id,
    stationSlug: station.slug,
    status: station.status,
    updatedAt: station.updated_at ?? new Date().toISOString(),
  });
}

/** GET /api/admin/event-games/[id]/stations → { ok, stations } (full config). */
export async function GET(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  const loaded = await loadCampaign(auth.service, id);
  if ("response" in loaded) return loaded.response;
  const { stations, error } = await loadStations(auth.service, id);
  if (error) return dbErrorResponse(error);
  return jsonOk({ stations });
}

/**
 * POST /api/admin/event-games/[id]/stations
 * Body: { game_type|gameType, title, subtitle?, slug?, sort_order|sortOrder?, status?, opens_at?, closes_at?, config? }
 * Missing config → copied from the YEP preset of the same game type.
 * → 201 { ok, station }
 */
export async function POST(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  const { service } = auth;
  const loaded = await loadCampaign(service, id);
  if ("response" in loaded) return loaded.response;

  const body = await readJsonBody(request);
  const gameType = pick(body, "game_type", "gameType") as GameType;
  if (!GAME_TYPES.includes(gameType)) return jsonError("Loại game không hợp lệ.", 400);

  const existing = await loadStations(service, id);
  if (existing.error) return dbErrorResponse(existing.error);
  if (existing.stations.length >= 30) return jsonError("Mỗi chương trình tối đa 30 game.", 400);

  const defaultTitles: Record<GameType, string> = {
    quiz: "Tết Quiz",
    lucky_envelope: "Săn Lì Xì Online",
    memory_quiz: "Thử Tài Ghi Nhớ",
  };
  const title = cleanTitle(body.title, 160) || `GAME ${existing.stations.length + 1} - ${defaultTitles[gameType].toUpperCase()}`;

  let slug: string;
  const rawSlug = pick(body, "slug", "stationKey", "station_key");
  if (typeof rawSlug === "string" && rawSlug.trim()) {
    const res = validateStationSlug(rawSlug);
    if ("error" in res) return jsonError(res.error, 400);
    slug = res.slug;
  } else {
    const used = new Set(existing.stations.map((s) => s.slug));
    let n = existing.stations.length + 1;
    while (used.has(`game-${n}`)) n += 1;
    slug = `game-${n}`;
  }
  if (existing.stations.some((s) => s.slug === slug)) {
    return jsonError(`Đường dẫn "${slug}" đã được dùng trong chương trình.`, 409, { code: "SLUG_TAKEN" });
  }

  const rawConfig = body.config === undefined ? defaultStationConfig(gameType) : body.config;
  const validated = validateStationConfig(gameType, rawConfig);
  if ("error" in validated) return jsonError(validated.error, 400);

  const status = (pick(body, "status") ?? "open") as StationStatus;
  if (!STATION_STATUSES.includes(status)) return jsonError("Trạng thái game không hợp lệ.", 400);

  const sortRaw = pick(body, "sort_order", "sortOrder");
  const maxOrder = existing.stations.reduce((m, s) => Math.max(m, s.sort_order), 0);
  const sortOrder = typeof sortRaw === "number" && Number.isFinite(sortRaw) ? Math.trunc(sortRaw) : maxOrder + 1;

  const opens = parseTimestamp(pick(body, "opens_at", "opensAt") ?? null);
  if ("error" in opens) return jsonError(opens.error, 400);
  const closes = parseTimestamp(pick(body, "closes_at", "closesAt") ?? null);
  if ("error" in closes) return jsonError(closes.error, 400);
  if (opens.value && closes.value && Date.parse(closes.value) <= Date.parse(opens.value)) {
    return jsonError("Giờ đóng phải sau giờ mở.", 400);
  }

  const { data, error } = await service
    .from("event_game_stations")
    .insert({
      campaign_id: id,
      slug,
      title,
      subtitle: cleanTitle(body.subtitle, 400),
      game_type: gameType,
      sort_order: sortOrder,
      status,
      opens_at: opens.value,
      closes_at: closes.value,
      config: validated.config,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") return jsonError(`Đường dẫn "${slug}" đã được dùng.`, 409, { code: "SLUG_TAKEN" });
    return dbErrorResponse(error, "Không tạo được game.");
  }
  return jsonOk({ station: data as EventGameStation }, 201);
}

/**
 * PUT /api/admin/event-games/[id]/stations
 * - Reorder: { action: "reorder", order: stationId[] } → { ok, stations }
 * - Edit/toggle: { stationId, title?, subtitle?, slug?, status?, sort_order?, opens_at?, closes_at?, config?, game_type? }
 *   → { ok, station }. Changing game_type is only allowed while the game has no attempts.
 */
export async function PUT(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  const { service } = auth;
  const loaded = await loadCampaign(service, id);
  if ("response" in loaded) return loaded.response;
  const campaign = loaded.campaign;
  const body = await readJsonBody(request);

  if (body.action === "reorder") {
    const order = Array.isArray(body.order) ? body.order.filter((x): x is string => typeof x === "string" && UUID_RE.test(x)) : [];
    if (order.length === 0) return jsonError("Thiếu thứ tự game.", 400);
    const current = await loadStations(service, id);
    if (current.error) return dbErrorResponse(current.error);
    const known = new Set(current.stations.map((s) => s.id));
    const ordered = [...order.filter((sid) => known.has(sid)), ...current.stations.map((s) => s.id).filter((sid) => !order.includes(sid))];
    const nowIso = new Date().toISOString();
    const results = await Promise.all(
      ordered.map((sid, index) =>
        service
          .from("event_game_stations")
          .update({ sort_order: index + 1, updated_at: nowIso })
          .eq("id", sid)
          .eq("campaign_id", id),
      ),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) return dbErrorResponse(failed.error, "Không sắp xếp được game.");
    const after = await loadStations(service, id);
    if (after.error) return dbErrorResponse(after.error);
    await broadcastEventGames(campaign.code, { type: "leaderboard_updated", updatedAt: nowIso });
    return jsonOk({ stations: after.stations });
  }

  const stationId = pick(body, "stationId", "station_id", "id");
  if (typeof stationId !== "string" || !UUID_RE.test(stationId)) return jsonError("Thiếu ID game.", 400);
  const { data: currentRow, error: loadError } = await service
    .from("event_game_stations")
    .select("*")
    .eq("id", stationId)
    .eq("campaign_id", id)
    .maybeSingle();
  if (loadError) return dbErrorResponse(loadError);
  if (!currentRow) return jsonError("Không tìm thấy game.", 404);
  const station = currentRow as EventGameStation;

  const patch: Record<string, unknown> = {};
  let gameType: GameType = station.game_type;
  const newType = pick(body, "game_type", "gameType");
  if (newType !== undefined && newType !== station.game_type) {
    if (!GAME_TYPES.includes(newType as GameType)) return jsonError("Loại game không hợp lệ.", 400);
    const { count, error } = await service
      .from("event_game_attempts")
      .select("id", { count: "exact", head: true })
      .eq("station_id", stationId);
    if (error) return dbErrorResponse(error);
    if ((count ?? 0) > 0) return jsonError("Game đã có người chơi, không thể đổi loại game.", 409, { code: "HAS_ATTEMPTS" });
    gameType = newType as GameType;
    patch.game_type = gameType;
    if (body.config === undefined) patch.config = defaultStationConfig(gameType);
  }
  if (body.title !== undefined) {
    const title = cleanTitle(body.title, 160);
    if (!title) return jsonError("Tên game không được để trống.", 400);
    patch.title = title;
  }
  if (body.subtitle !== undefined) patch.subtitle = cleanTitle(body.subtitle, 400);
  const rawSlug = pick(body, "slug", "stationKey", "station_key");
  if (rawSlug !== undefined && rawSlug !== station.slug) {
    const res = validateStationSlug(rawSlug);
    if ("error" in res) return jsonError(res.error, 400);
    patch.slug = res.slug;
  }
  const status = pick(body, "status");
  if (status !== undefined) {
    if (!STATION_STATUSES.includes(status as StationStatus)) return jsonError("Trạng thái game không hợp lệ.", 400);
    patch.status = status;
  }
  const sortRaw = pick(body, "sort_order", "sortOrder");
  if (typeof sortRaw === "number" && Number.isFinite(sortRaw)) patch.sort_order = Math.trunc(sortRaw);
  const opensRaw = pick(body, "opens_at", "opensAt");
  if (opensRaw !== undefined) {
    const res = parseTimestamp(opensRaw);
    if ("error" in res) return jsonError(res.error, 400);
    patch.opens_at = res.value;
  }
  const closesRaw = pick(body, "closes_at", "closesAt");
  if (closesRaw !== undefined) {
    const res = parseTimestamp(closesRaw);
    if ("error" in res) return jsonError(res.error, 400);
    patch.closes_at = res.value;
  }
  const opensAt = (patch.opens_at !== undefined ? patch.opens_at : station.opens_at) as string | null;
  const closesAt = (patch.closes_at !== undefined ? patch.closes_at : station.closes_at) as string | null;
  if (opensAt && closesAt && Date.parse(closesAt) <= Date.parse(opensAt)) return jsonError("Giờ đóng phải sau giờ mở.", 400);
  if (body.config !== undefined) {
    const validated = validateStationConfig(gameType, body.config);
    if ("error" in validated) return jsonError(validated.error, 400);
    patch.config = validated.config;
  }
  if (Object.keys(patch).length === 0) return jsonOk({ station });

  const { data, error } = await service
    .from("event_game_stations")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", stationId)
    .eq("campaign_id", id)
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") return jsonError("Đường dẫn game đã được dùng.", 409, { code: "SLUG_TAKEN" });
    return dbErrorResponse(error, "Không lưu được game.");
  }
  const updated = data as EventGameStation;
  if (updated.status !== station.status || updated.slug !== station.slug) await broadcastStation(campaign, updated);
  return jsonOk({ station: updated });
}

/** DELETE /api/admin/event-games/[id]/stations?stationId=<uuid> (or body { stationId }) → { ok, deleted } */
export async function DELETE(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  const { service } = auth;
  const loaded = await loadCampaign(service, id);
  if ("response" in loaded) return loaded.response;

  let stationId = request.nextUrl.searchParams.get("stationId");
  if (!stationId) {
    const body = await readJsonBody(request);
    stationId = typeof body.stationId === "string" ? body.stationId : null;
  }
  if (!stationId || !UUID_RE.test(stationId)) return jsonError("Thiếu ID game.", 400);

  // Players whose attempts are removed need their totals recomputed.
  const { rows: affected, error: affectedError } = await fetchAllPages<{ player_id: string }>((from, to) =>
    service
      .from("event_game_attempts")
      .select("id, player_id")
      .eq("station_id", stationId)
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (affectedError) return dbErrorResponse(affectedError);

  const { data, error } = await service
    .from("event_game_stations")
    .delete()
    .eq("id", stationId)
    .eq("campaign_id", id)
    .select("id");
  if (error) return dbErrorResponse(error, "Không xoá được game.");
  if (!data || data.length === 0) return jsonError("Không tìm thấy game.", 404);

  const playerIds = Array.from(new Set(affected.map((r) => r.player_id)));
  for (let i = 0; i < playerIds.length; i += 20) {
    await Promise.all(
      playerIds.slice(i, i + 20).map((pid) => service.rpc("event_games_recompute_player_score", { p_player_id: pid })),
    );
  }
  await broadcastEventGames(loaded.campaign.code, { type: "leaderboard_updated", updatedAt: new Date().toISOString() });
  return jsonOk({ deleted: stationId, recomputedPlayers: playerIds.length });
}
