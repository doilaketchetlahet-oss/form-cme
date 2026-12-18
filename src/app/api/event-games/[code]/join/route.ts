import { NextResponse, type NextRequest } from "next/server";
import { checkPublicBoothRateLimit } from "@/lib/server/booth-public-access";
import {
  clearSessionCookie,
  createEventGamesService,
  dbErrorResponse,
  findCampaignByCode,
  hashSessionToken,
  issueSessionToken,
  jsonError,
  jsonOk,
  loadPlayerAttempts,
  loadStations,
  readJsonBody,
  serviceUnavailable,
  setSessionCookie,
  toPublicAttempt,
  toPublicCampaign,
  toPublicPlayer,
  toPublicStation,
  type EventGamePlayerRow,
} from "@/lib/server/event-games";
import { isValidEmployeeCode, normalizeEmployeeCode } from "@/lib/event-games/scoring";
import type { EventGameCampaign, ReconcileStatus } from "@/lib/event-games/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ code: string }> };

const NEEDS_PROFILE_MESSAGE = "Mã chưa có trong danh sách — vui lòng nhập Họ tên để tham gia và đối chiếu";

function text(raw: unknown, max: number): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function closedForNewPlayers(campaign: EventGameCampaign): string | null {
  if (campaign.status === "open") return null;
  if (campaign.status === "paused") return "Chương trình đang tạm dừng — chưa nhận người chơi mới.";
  if (campaign.status === "closed") return "Chương trình đã kết thúc — không nhận người chơi mới.";
  return "Chương trình chưa mở. Vui lòng chờ Ban tổ chức thông báo.";
}

/**
 * POST /api/event-games/[code]/join  Body: { employeeCode, fullName?, department? }
 *
 * Identity modes:
 * - whitelist: code must be roster-imported → 404 { code: "NOT_IN_ROSTER" } otherwise.
 * - hybrid: roster code logs in (pending → matched); unknown code needs fullName, else
 *   HTTP 200 { ok: false, needsProfile: true, code: "NEEDS_PROFILE", message } — then creates an 'unmatched' player.
 * - open: unknown code needs fullName (same needsProfile response) → creates a 'verified' player.
 * paused/closed campaigns: existing players can still log in to view results; new players are refused (409).
 *
 * → { ok: true, player: PublicPlayer, token, created, campaign, stations: PublicStation[], attempts: EventGameAttempt[] }
 *   Also sets HttpOnly cookie `eg_session_<campaignId>` (path /api/event-games). Send `token` back
 *   as `X-Event-Game-Token` when cookies are unavailable.
 */
export async function POST(request: NextRequest, context: Context) {
  const service = createEventGamesService();
  if (!service) return serviceUnavailable();
  const { code } = await context.params;

  const found = await findCampaignByCode(service, code);
  if (found.error) return dbErrorResponse(found.error);
  if (!found.campaign) return jsonError("Không tìm thấy chương trình mini-game.", 404, { code: "CAMPAIGN_NOT_FOUND" });
  const campaign = found.campaign;

  if (!checkPublicBoothRateLimit(request, `event-games-join:${campaign.id}`, 300, 60_000)) {
    return jsonError("Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.", 429, { code: "RATE_LIMITED" });
  }
  if (campaign.status === "draft") {
    return jsonError("Chương trình chưa mở. Vui lòng chờ Ban tổ chức thông báo.", 409, { code: "CAMPAIGN_DRAFT" });
  }

  const body = await readJsonBody(request);
  const rawCodeValue = body.employeeCode ?? body.employee_code;
  const rawCode = typeof rawCodeValue === "number" ? String(rawCodeValue) : typeof rawCodeValue === "string" ? rawCodeValue : "";
  const employeeCode = normalizeEmployeeCode(rawCode);
  if (!employeeCode || !isValidEmployeeCode(employeeCode)) {
    return jsonError(`Vui lòng nhập ${campaign.identity_label || "mã định danh"} hợp lệ.`, 400, { code: "INVALID_CODE" });
  }
  const fullName = text(body.fullName ?? body.full_name, 160);
  const department = text(body.department, 160);

  const { data: existingRow, error: findError } = await service
    .from("event_game_players")
    .select("*")
    .eq("campaign_id", campaign.id)
    .eq("employee_code", employeeCode)
    .maybeSingle();
  if (findError) return dbErrorResponse(findError);
  let player = existingRow as EventGamePlayerRow | null;
  let created = false;
  const patch: Record<string, unknown> = {};

  if (campaign.identity_mode === "whitelist") {
    if (!player || !player.roster_imported) {
      return jsonError(
        "Mã định danh không có trong danh sách tham gia. Vui lòng kiểm tra lại hoặc liên hệ Ban tổ chức.",
        404,
        { code: "NOT_IN_ROSTER" },
      );
    }
  }

  if (player) {
    if (player.roster_imported) {
      if (!player.roster_matched) patch.roster_matched = true;
      if (player.reconcile_status === "pending") patch.reconcile_status = "matched";
    }
    if (!player.full_name && fullName) patch.full_name = fullName;
    if (!player.department && department) patch.department = department;
  } else {
    const blocked = closedForNewPlayers(campaign);
    if (blocked) return jsonError(blocked, 409, { code: `CAMPAIGN_${campaign.status.toUpperCase()}` });
    if (!fullName || (campaign.require_department && !department)) {
      const message =
        !fullName
          ? campaign.identity_mode === "open"
            ? "Vui lòng nhập Họ tên để tham gia."
            : NEEDS_PROFILE_MESSAGE
          : "Vui lòng nhập Phòng ban để tham gia.";
      // Documented: HTTP 200 with ok:false so clients can reveal the profile fields without treating it as a failure.
      return NextResponse.json(
        {
          ok: false,
          needsProfile: true,
          code: "NEEDS_PROFILE",
          message,
          error: message,
          requireDepartment: campaign.require_department,
          identityMode: campaign.identity_mode,
        },
        { status: 200, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const reconcileStatus: ReconcileStatus = campaign.identity_mode === "open" ? "verified" : "unmatched";
    const { data, error } = await service
      .from("event_game_players")
      .insert({
        campaign_id: campaign.id,
        employee_code: employeeCode,
        raw_employee_code: text(rawCode, 120),
        full_name: fullName,
        department,
        roster_imported: false,
        roster_matched: false,
        reconcile_status: reconcileStatus,
      })
      .select("*")
      .single();
    if (error) {
      if (error.code !== "23505") return dbErrorResponse(error, "Không đăng ký được người chơi.");
      const again = await service
        .from("event_game_players")
        .select("*")
        .eq("campaign_id", campaign.id)
        .eq("employee_code", employeeCode)
        .maybeSingle();
      if (again.error || !again.data) return dbErrorResponse(again.error ?? error);
      player = again.data as EventGamePlayerRow;
    } else {
      player = data as EventGamePlayerRow;
      created = true;
    }
  }

  const token = issueSessionToken(campaign.id, player.id);
  if (!token) return serviceUnavailable();
  const tokenHash = hashSessionToken(token);
  if (player.session_token_hash !== tokenHash) patch.session_token_hash = tokenHash;
  if (Object.keys(patch).length > 0) {
    const { data, error } = await service
      .from("event_game_players")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", player.id)
      .select("*")
      .single();
    if (error) return dbErrorResponse(error, "Không đăng nhập được. Vui lòng thử lại.");
    player = data as EventGamePlayerRow;
  }

  const [stationsRes, attemptsRes] = await Promise.all([loadStations(service, campaign.id), loadPlayerAttempts(service, player.id)]);
  if (stationsRes.error) return dbErrorResponse(stationsRes.error);
  if (attemptsRes.error) return dbErrorResponse(attemptsRes.error);
  const stationById = new Map(stationsRes.stations.map((s) => [s.id, s]));

  const response = jsonOk({
    player: toPublicPlayer(player),
    token,
    created,
    campaign: toPublicCampaign(campaign),
    stations: stationsRes.stations.map(toPublicStation),
    attempts: attemptsRes.rows.filter((a) => stationById.has(a.station_id)).map((a) => toPublicAttempt(stationById.get(a.station_id), a)),
    serverNow: new Date().toISOString(),
  });
  setSessionCookie(response, request, campaign.id, token);
  return response;
}

/** DELETE /api/event-games/[code]/join — "Đổi mã nhân viên": clears this campaign's session cookie → { ok } */
export async function DELETE(request: NextRequest, context: Context) {
  const service = createEventGamesService();
  if (!service) return serviceUnavailable();
  const { code } = await context.params;
  const found = await findCampaignByCode(service, code);
  if (found.error) return dbErrorResponse(found.error);
  if (!found.campaign) return jsonError("Không tìm thấy chương trình mini-game.", 404, { code: "CAMPAIGN_NOT_FOUND" });
  const response = jsonOk({ loggedOut: true });
  clearSessionCookie(response, request, found.campaign.id);
  return response;
}
