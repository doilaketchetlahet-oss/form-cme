import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import {
  buildCampaignPatch,
  dbErrorResponse,
  fetchAllPages,
  generateCampaignCode,
  jsonError,
  jsonOk,
  loadStations,
  readJsonBody,
  validateCampaignCode,
} from "@/lib/server/event-games";
import {
  DEFAULT_CAMPAIGN_SETTINGS,
  DEFAULT_CAMPAIGN_THEME,
  buildYepTetPresetStations,
  type EventGameCampaign,
} from "@/lib/event-games/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function countByCampaign(service: SupabaseClient, table: string) {
  const { rows, error } = await fetchAllPages<{ campaign_id: string }>((from, to) =>
    service.from(table).select("campaign_id").order("id", { ascending: true }).range(from, to),
  );
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.campaign_id, (counts.get(r.campaign_id) ?? 0) + 1);
  return { counts, error };
}

/**
 * GET /api/admin/event-games
 * → { ok, campaigns: (EventGameCampaign & { playerCount, stationCount })[] }
 */
export async function GET(request: NextRequest) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { service } = auth;

  const { data, error } = await service
    .from("event_game_campaigns")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return dbErrorResponse(error, "Không tải được danh sách chương trình.");

  const [players, stations] = await Promise.all([
    countByCampaign(service, "event_game_players"),
    countByCampaign(service, "event_game_stations"),
  ]);
  if (players.error) return dbErrorResponse(players.error);
  if (stations.error) return dbErrorResponse(stations.error);

  const campaigns = ((data ?? []) as EventGameCampaign[]).map((c) => ({
    ...c,
    playerCount: players.counts.get(c.id) ?? 0,
    stationCount: stations.counts.get(c.id) ?? 0,
  }));
  return jsonOk({ campaigns });
}

/**
 * POST /api/admin/event-games
 * Body: { title, subtitle?, description?, code?, identityMode?|identity_mode?, theme?, settings?, seedYepTet?: boolean }
 * → 201 { ok, campaign, stations }
 */
export async function POST(request: NextRequest) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { service, email } = auth;
  const body = await readJsonBody(request);
  const seedYepTet = body.seedYepTet === true;

  const input: Record<string, unknown> = { ...body };
  if (typeof input.title !== "string" || !input.title.trim()) {
    input.title = seedYepTet ? "YEP Tết — Chuỗi Mini-game" : "Chương trình Mini-game mới";
  }
  if (seedYepTet && input.subtitle === undefined) input.subtitle = "Tết Quiz · Săn Lì Xì · Thử Tài Ghi Nhớ";
  delete input.code;
  delete input.status;
  const built = buildCampaignPatch(input, null);
  if ("error" in built) return jsonError(built.error, 400);

  let customCode: string | null = null;
  if (typeof body.code === "string" && body.code.trim()) {
    const res = validateCampaignCode(body.code);
    if ("error" in res) return jsonError(res.error, 400);
    customCode = res.code;
  }

  const base = {
    subtitle: "",
    description: "",
    identity_mode: "hybrid",
    identity_label: "Mã nhân viên",
    identity_placeholder: "VD: MDT001",
    require_full_name: true,
    require_department: false,
    theme: DEFAULT_CAMPAIGN_THEME,
    settings: DEFAULT_CAMPAIGN_SETTINGS,
    ...built.patch,
    status: "draft",
    owner_email: email,
  };

  let campaign: EventGameCampaign | null = null;
  for (let attempt = 0; attempt < 6 && !campaign; attempt += 1) {
    const code = customCode ?? generateCampaignCode(seedYepTet ? "YEP" : "EG");
    const { data, error } = await service
      .from("event_game_campaigns")
      .insert({ ...base, code })
      .select("*")
      .single();
    if (!error) {
      campaign = data as EventGameCampaign;
      break;
    }
    if (error.code === "23505") {
      if (customCode) return jsonError(`Mã chương trình "${customCode}" đã được dùng.`, 409, { code: "CODE_TAKEN" });
      continue;
    }
    return dbErrorResponse(error, "Không tạo được chương trình.");
  }
  if (!campaign) return jsonError("Không tạo được mã chương trình duy nhất. Vui lòng thử lại.", 500);
  const created: EventGameCampaign = campaign;

  if (seedYepTet) {
    const rows = buildYepTetPresetStations().map((s) => ({
      campaign_id: created.id,
      slug: s.slug,
      title: s.title,
      subtitle: s.subtitle,
      game_type: s.game_type,
      sort_order: s.sort_order,
      status: s.status,
      opens_at: s.opens_at ?? null,
      closes_at: s.closes_at ?? null,
      config: s.config,
    }));
    const { error } = await service.from("event_game_stations").insert(rows);
    if (error) {
      await service.from("event_game_campaigns").delete().eq("id", created.id);
      return dbErrorResponse(error, "Không tạo được 3 game mẫu.");
    }
  }

  const { stations, error } = await loadStations(service, created.id);
  if (error) return dbErrorResponse(error);
  return jsonOk({ campaign: created, stations }, 201);
}
