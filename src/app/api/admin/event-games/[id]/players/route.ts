import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import {
  broadcastLeaderboard,
  chunk,
  dbErrorResponse,
  findCampaignById,
  jsonError,
  jsonOk,
  loadAllAttempts,
  loadAllPlayers,
  loadStations,
  parseRosterRow,
  readJsonBody,
  recomputePlayerScore,
  RECONCILE_STATUSES,
  reconcileStats,
  toAdminPlayer,
  toAttemptSummary,
  UUID_RE,
  type AttemptSummary,
  type EventGamePlayerRow,
  type RosterRowInput,
} from "@/lib/server/event-games";
import { isValidEmployeeCode, normalizeEmployeeCode } from "@/lib/event-games/scoring";
import type { ReconcileStatus } from "@/lib/event-games/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const MAX_IMPORT_ROWS = 5000;

async function loadCampaign(service: SupabaseClient, id: string) {
  if (!UUID_RE.test(id)) return { response: jsonError("ID chương trình không hợp lệ.", 400) };
  const found = await findCampaignById(service, id);
  if (found.error) return { response: dbErrorResponse(found.error) };
  if (!found.campaign) return { response: jsonError("Không tìm thấy chương trình.", 404) };
  return { campaign: found.campaign };
}

function text(raw: unknown, max: number): string {
  return typeof raw === "string" ? raw.trim().slice(0, max) : "";
}

/**
 * GET /api/admin/event-games/[id]/players
 * Reads every player and attempt in 500-row pages (no 1,000-row cap).
 * → { ok, players: (EventGamePlayer & { attempts: (AttemptSummary & { rewardLabel })[] })[],
 *     stations: { id, slug, title, game_type, sort_order }[],
 *     stats: { total, rosterImported, selfRegistered, pending, matched, unmatched, verified, played, notPlayed } }
 */
export async function GET(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  const { service } = auth;
  const loaded = await loadCampaign(service, id);
  if ("response" in loaded) return loaded.response;

  const [playersRes, attemptsRes, stationsRes] = await Promise.all([
    loadAllPlayers(service, id),
    loadAllAttempts(service, id),
    loadStations(service, id),
  ]);
  const err = playersRes.error || attemptsRes.error || stationsRes.error;
  if (err) return dbErrorResponse(err, "Không tải được danh sách người chơi.");

  const sortOrder = new Map(stationsRes.stations.map((s) => [s.id, s.sort_order]));
  const byPlayer = new Map<string, (AttemptSummary & { rewardLabel: string | null })[]>();
  for (const a of attemptsRes.rows) {
    const summary = { ...toAttemptSummary(a), rewardLabel: a.reward_result?.label ?? null };
    const list = byPlayer.get(a.player_id);
    if (list) list.push(summary);
    else byPlayer.set(a.player_id, [summary]);
  }
  const players = playersRes.rows
    .map((p) => ({
      ...toAdminPlayer(p),
      attempts: (byPlayer.get(p.id) ?? []).sort((x, y) => (sortOrder.get(x.stationId) ?? 0) - (sortOrder.get(y.stationId) ?? 0)),
    }))
    .sort((a, b) => a.employee_code.localeCompare(b.employee_code, "vi", { numeric: true }));

  return jsonOk({
    players,
    stations: stationsRes.stations.map((s) => ({
      id: s.id,
      slug: s.slug,
      title: s.title,
      game_type: s.game_type,
      sort_order: s.sort_order,
    })),
    stats: reconcileStats(playersRes.rows),
  });
}

/**
 * POST /api/admin/event-games/[id]/players
 * - Import: { action: "import", rows: [{ employeeCode, fullName, department?, email?, phone? }], mode?: "upsert" | "skip_existing" }
 *   New codes → roster_imported=true, reconcile_status='pending'. Existing self-registered codes → roster_imported=true,
 *   roster_matched=true, reconcile_status='matched' (scores/attempts preserved). "upsert" overwrites name/department/email
 *   with non-empty Excel values; "skip_existing" keeps existing profile fields (still flags them as on the roster).
 *   → { ok, inserted, updated, matched, skipped, invalid: [{ row, employeeCode, reason }], total }
 * - Manual add: { action: "add", employeeCode, fullName, department?, email? } → 201 { ok, player }
 */
export async function POST(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  const { service } = auth;
  const loaded = await loadCampaign(service, id);
  if ("response" in loaded) return loaded.response;
  const campaign = loaded.campaign;
  const body = await readJsonBody(request);
  const action = body.action ?? (Array.isArray(body.rows) ? "import" : "add");

  if (action === "add") {
    const parsed = parseRosterRow(body);
    if ("error" in parsed) return jsonError(parsed.error, 400);
    const row = parsed.row;
    if (!row.fullName) return jsonError("Vui lòng nhập Họ và tên.", 400);
    const { data, error } = await service
      .from("event_game_players")
      .insert({
        campaign_id: id,
        employee_code: row.employeeCode,
        raw_employee_code: row.rawEmployeeCode,
        full_name: row.fullName,
        department: row.department,
        email: row.email,
        phone: row.phone,
        roster_imported: true,
        roster_matched: false,
        reconcile_status: "pending",
      })
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505") return jsonError(`Mã "${row.employeeCode}" đã có trong danh sách.`, 409, { code: "CODE_EXISTS" });
      return dbErrorResponse(error, "Không thêm được người chơi.");
    }
    return jsonOk({ player: toAdminPlayer(data as EventGamePlayerRow) }, 201);
  }

  if (action !== "import") return jsonError("Hành động không hợp lệ.", 400);
  if (!Array.isArray(body.rows) || body.rows.length === 0) return jsonError("Không có dòng dữ liệu để nhập.", 400);
  if (body.rows.length > MAX_IMPORT_ROWS) return jsonError(`Mỗi lần nhập tối đa ${MAX_IMPORT_ROWS} dòng.`, 400);
  const mode = body.mode === "skip_existing" ? "skip_existing" : "upsert";

  const invalid: { row: number; employeeCode: string; reason: string }[] = [];
  const byCode = new Map<string, RosterRowInput>();
  body.rows.forEach((raw, index) => {
    const parsed = parseRosterRow(raw);
    if ("error" in parsed) {
      const r = (raw ?? {}) as Record<string, unknown>;
      invalid.push({ row: index + 1, employeeCode: String(r.employeeCode ?? r.employee_code ?? ""), reason: parsed.error });
      return;
    }
    const prev = byCode.get(parsed.row.employeeCode);
    // Duplicate codes inside one file: merge, later non-empty values win.
    byCode.set(
      parsed.row.employeeCode,
      prev
        ? {
            ...prev,
            fullName: parsed.row.fullName || prev.fullName,
            department: parsed.row.department || prev.department,
            email: parsed.row.email || prev.email,
            phone: parsed.row.phone || prev.phone,
          }
        : parsed.row,
    );
  });

  const codes = Array.from(byCode.keys());
  const existing = new Map<string, EventGamePlayerRow>();
  for (const part of chunk(codes, 200)) {
    const { data, error } = await service.from("event_game_players").select("*").eq("campaign_id", id).in("employee_code", part);
    if (error) return dbErrorResponse(error, "Không đối chiếu được danh sách hiện có.");
    for (const p of (data ?? []) as EventGamePlayerRow[]) existing.set(p.employee_code, p);
  }

  const inserts: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  let matched = 0;
  let skipped = 0;
  const nowIso = new Date().toISOString();

  for (const row of byCode.values()) {
    const current = existing.get(row.employeeCode);
    if (!current) {
      inserts.push({
        campaign_id: id,
        employee_code: row.employeeCode,
        raw_employee_code: row.rawEmployeeCode,
        full_name: row.fullName,
        department: row.department,
        email: row.email,
        phone: row.phone,
        roster_imported: true,
        roster_matched: false,
        reconcile_status: "pending",
      });
      continue;
    }
    const selfRegistered = !current.roster_imported;
    const overwrite = mode === "upsert";
    const fullName = overwrite && row.fullName ? row.fullName : current.full_name || row.fullName;
    const department = overwrite && row.department ? row.department : current.department || row.department;
    const email = overwrite && row.email ? row.email : current.email || row.email;
    const phone = overwrite && row.phone ? row.phone : current.phone || row.phone;
    let reconcileStatus: ReconcileStatus = current.reconcile_status;
    let rosterMatched = current.roster_matched;
    let note = current.reconcile_note ?? "";
    if (selfRegistered) {
      reconcileStatus = "matched";
      rosterMatched = true;
      matched += 1;
      if (current.full_name && fullName && current.full_name.trim().toLowerCase() !== fullName.trim().toLowerCase()) {
        note = `${note ? `${note} · ` : ""}Tự điền: ${current.full_name}`.slice(0, 500);
      }
    }
    const changed =
      selfRegistered ||
      fullName !== current.full_name ||
      department !== current.department ||
      email !== current.email ||
      phone !== current.phone;
    if (!changed) {
      skipped += 1;
      continue;
    }
    updates.push({
      id: current.id,
      campaign_id: id,
      employee_code: current.employee_code,
      full_name: fullName,
      department,
      email,
      phone,
      roster_imported: true,
      roster_matched: rosterMatched,
      reconcile_status: reconcileStatus,
      reconcile_note: note,
      updated_at: nowIso,
    });
  }

  let inserted = 0;
  for (const part of chunk(inserts, 500)) {
    const { data, error } = await service
      .from("event_game_players")
      .upsert(part, { onConflict: "campaign_id,employee_code", ignoreDuplicates: true })
      .select("id");
    if (error) return dbErrorResponse(error, `Nhập dở dang: đã thêm ${inserted} người. Vui lòng thử lại.`);
    inserted += data?.length ?? 0;
  }
  let updated = 0;
  for (const part of chunk(updates, 500)) {
    const { data, error } = await service
      .from("event_game_players")
      .upsert(part, { onConflict: "id" })
      .select("id");
    if (error) return dbErrorResponse(error, `Nhập dở dang: đã thêm ${inserted}, cập nhật ${updated} người. Vui lòng thử lại.`);
    updated += data?.length ?? 0;
  }

  if (updates.length > 0) await broadcastLeaderboard(campaign.code);
  return jsonOk({ inserted, updated, matched, skipped, invalid, total: body.rows.length });
}

/**
 * PUT /api/admin/event-games/[id]/players
 * - { action: "reconcile" | "update", playerId, reconcileStatus?, fullName?, department?, employeeCode?, email?, phone?, note? }
 *   → { ok, player }
 * - { action: "reset_attempt", playerId, stationId } → deletes that single attempt, recomputes score, broadcasts.
 *   → { ok, player, deletedAttemptId }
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

  const playerId = body.playerId ?? body.player_id;
  if (typeof playerId !== "string" || !UUID_RE.test(playerId)) return jsonError("Thiếu ID người chơi.", 400);
  const { data: playerRow, error: playerError } = await service
    .from("event_game_players")
    .select("*")
    .eq("id", playerId)
    .eq("campaign_id", id)
    .maybeSingle();
  if (playerError) return dbErrorResponse(playerError);
  if (!playerRow) return jsonError("Không tìm thấy người chơi.", 404);
  const player = playerRow as EventGamePlayerRow;

  if (body.action === "reset_attempt") {
    const stationId = body.stationId ?? body.station_id;
    if (typeof stationId !== "string" || !UUID_RE.test(stationId)) return jsonError("Thiếu ID game.", 400);
    const { data, error } = await service
      .from("event_game_attempts")
      .delete()
      .eq("player_id", playerId)
      .eq("station_id", stationId)
      .eq("campaign_id", id)
      .select("id");
    if (error) return dbErrorResponse(error, "Không reset được lượt chơi.");
    if (!data || data.length === 0) return jsonError("Người chơi chưa có lượt ở game này.", 404, { code: "NO_ATTEMPT" });
    const recomputed = await recomputePlayerScore(service, playerId);
    if (recomputed.error) return dbErrorResponse(recomputed.error, "Đã xoá lượt nhưng chưa tính lại được điểm.");
    await broadcastLeaderboard(campaign.code, { playerId });
    return jsonOk({
      player: recomputed.player ? toAdminPlayer(recomputed.player) : toAdminPlayer(player),
      deletedAttemptId: (data[0] as { id: string }).id,
    });
  }

  if (body.action !== "reconcile" && body.action !== "update") return jsonError("Hành động không hợp lệ.", 400);

  const patch: Record<string, unknown> = {};
  const status = body.reconcileStatus ?? body.reconcile_status;
  if (status !== undefined) {
    if (!RECONCILE_STATUSES.includes(status as ReconcileStatus)) return jsonError("Trạng thái đối chiếu không hợp lệ.", 400);
    patch.reconcile_status = status;
    if (status === "matched") patch.roster_matched = true;
  }
  const fullName = body.fullName ?? body.full_name;
  if (fullName !== undefined) {
    const value = text(fullName, 160);
    if (!value) return jsonError("Họ và tên không được để trống.", 400);
    patch.full_name = value;
  }
  if (body.department !== undefined) patch.department = text(body.department, 160);
  if (body.email !== undefined) {
    const email = text(body.email, 200).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError("Email không hợp lệ.", 400);
    patch.email = email;
  }
  if (body.phone !== undefined) patch.phone = text(body.phone, 40);
  const note = body.note ?? body.reconcileNote ?? body.reconcile_note;
  if (note !== undefined) patch.reconcile_note = text(note, 500);
  const code = body.employeeCode ?? body.employee_code;
  if (code !== undefined && code !== null && code !== "") {
    const normalized = normalizeEmployeeCode(typeof code === "number" ? String(code) : String(code));
    if (!normalized || !isValidEmployeeCode(normalized)) return jsonError("Mã định danh không hợp lệ.", 400);
    if (normalized !== player.employee_code) {
      const { data: clash, error: clashError } = await service
        .from("event_game_players")
        .select("id, full_name")
        .eq("campaign_id", id)
        .eq("employee_code", normalized)
        .maybeSingle();
      if (clashError) return dbErrorResponse(clashError);
      if (clash) {
        return jsonError(`Mã "${normalized}" đã thuộc người chơi khác (${(clash as { full_name: string }).full_name || "không tên"}).`, 409, {
          code: "CODE_EXISTS",
          conflictPlayerId: (clash as { id: string }).id,
        });
      }
      patch.employee_code = normalized;
      patch.raw_employee_code = text(String(code), 120);
    }
  }
  if (Object.keys(patch).length === 0) return jsonOk({ player: toAdminPlayer(player) });

  const { data, error } = await service
    .from("event_game_players")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", playerId)
    .eq("campaign_id", id)
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") return jsonError("Mã định danh đã thuộc người chơi khác.", 409, { code: "CODE_EXISTS" });
    return dbErrorResponse(error, "Không lưu được người chơi.");
  }
  if (patch.full_name !== undefined || patch.department !== undefined || patch.employee_code !== undefined) {
    await broadcastLeaderboard(campaign.code, { playerId });
  }
  return jsonOk({ player: toAdminPlayer(data as EventGamePlayerRow) });
}

/** DELETE /api/admin/event-games/[id]/players?playerId=<uuid> (or body { playerId }) → { ok, deleted } */
export async function DELETE(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  const { service } = auth;
  const loaded = await loadCampaign(service, id);
  if ("response" in loaded) return loaded.response;

  let playerId = request.nextUrl.searchParams.get("playerId");
  if (!playerId) {
    const body = await readJsonBody(request);
    playerId = typeof body.playerId === "string" ? body.playerId : null;
  }
  if (!playerId || !UUID_RE.test(playerId)) return jsonError("Thiếu ID người chơi.", 400);

  const { data, error } = await service
    .from("event_game_players")
    .delete()
    .eq("id", playerId)
    .eq("campaign_id", id)
    .select("id");
  if (error) return dbErrorResponse(error, "Không xoá được người chơi.");
  if (!data || data.length === 0) return jsonError("Không tìm thấy người chơi.", 404);
  await broadcastLeaderboard(loaded.campaign.code, { playerId });
  return jsonOk({ deleted: playerId });
}
