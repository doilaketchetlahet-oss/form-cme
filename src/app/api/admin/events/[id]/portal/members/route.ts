import { NextResponse } from "next/server";
import { authorizeAdminApi, type EventMemberRole } from "@/lib/server/admin-api";
import { isValidUuid, verifyEventExists } from "@/lib/server/hscc-portal";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MISSING_TABLE_HINT =
  "Bảng event_members chưa được khởi tạo trên Supabase. Hãy chạy supabase/event-members.sql.";

function isMissingEventMembersTable(err: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === "42P01" || err.code === "PGRST205") return true;
  const msg = (err.message ?? "").toLowerCase();
  return msg.includes("event_members") && (msg.includes("does not exist") || msg.includes("could not find"));
}

function mapMemberRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    email: String(row.email ?? "").trim().toLowerCase(),
    role: (row.role === "manager" ? "manager" : "viewer") as EventMemberRole,
    active: Boolean(row.active),
    grantedBy: typeof row.granted_by === "string" ? row.granted_by : null,
    createdAt: typeof row.created_at === "string" ? row.created_at : null,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
  };
}

export async function GET(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  if (auth.role === "viewer") {
    return NextResponse.json({ ok: false, error: "Chỉ quản trị viên mới có thể xem phân quyền sự kiện." }, { status: 403 });
  }

  const { id: eventId } = await context.params;
  if (!isValidUuid(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const { data, error } = await auth.service
    .from("event_members")
    .select("id, event_id, email, role, active, granted_by, created_at, updated_at")
    .eq("event_id", eventId)
    .eq("active", true)
    .order("created_at", { ascending: true });

  if (error) {
    if (isMissingEventMembersTable(error)) {
      return NextResponse.json({
        ok: true,
        migrationRequired: true,
        error: MISSING_TABLE_HINT,
        members: [],
        globalAdmins: [],
      });
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const { data: globalRows } = await auth.service
    .from("admin_members")
    .select("email, role")
    .eq("active", true);

  const globalAdmins = ((globalRows ?? []) as Array<{ email: string; role: string }>).map((r) => ({
    email: String(r.email ?? "").trim().toLowerCase(),
    role: r.role,
  }));

  return NextResponse.json(
    {
      ok: true,
      members: ((data ?? []) as Array<Record<string, unknown>>).map(mapMemberRow),
      globalAdmins,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  if (auth.role !== "owner") {
    return NextResponse.json(
      { ok: false, error: "Chỉ Chủ sở hữu hệ thống mới có quyền cấp quyền quản trị sự kiện." },
      { status: 403 },
    );
  }

  const { id: eventId } = await context.params;
  if (!isValidUuid(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const eventRow = await verifyEventExists(auth.service, eventId);
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as {
    email?: string;
    role?: string;
  } | null;

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !EMAIL_RE.test(email)) {
    return NextResponse.json({ ok: false, error: "Địa chỉ email không hợp lệ." }, { status: 400 });
  }

  const role: EventMemberRole = body?.role === "viewer" ? "viewer" : "manager";

  // Check if user is already a global owner/admin
  const { data: globalRow } = await auth.service
    .from("admin_members")
    .select("role, active")
    .ilike("email", email)
    .eq("active", true)
    .maybeSingle();

  if (globalRow?.active && (globalRow.role === "owner" || globalRow.role === "admin")) {
    return NextResponse.json(
      {
        ok: false,
        error: `${email} đã là ${globalRow.role === "owner" ? "Chủ sở hữu" : "Quản trị viên"} toàn hệ thống nên đã có toàn quyền với sự kiện này.`,
      },
      { status: 409 },
    );
  }

  // Upsert case-insensitively by checking existing row first
  const { data: existing, error: findErr } = await auth.service
    .from("event_members")
    .select("id")
    .eq("event_id", eventId)
    .ilike("email", email)
    .maybeSingle();

  if (findErr) {
    if (isMissingEventMembersTable(findErr)) {
      return NextResponse.json(
        { ok: false, migrationRequired: true, error: MISSING_TABLE_HINT },
        { status: 503 },
      );
    }
    return NextResponse.json({ ok: false, error: findErr.message }, { status: 500 });
  }

  const now = new Date().toISOString();
  let savedRow: Record<string, unknown> | null = null;
  let saveErr: { message: string } | null = null;

  if (existing?.id) {
    const res = await auth.service
      .from("event_members")
      .update({
        email,
        role,
        active: true,
        granted_by: auth.email,
        updated_at: now,
      })
      .eq("id", existing.id)
      .eq("event_id", eventId)
      .select("id, event_id, email, role, active, granted_by, created_at, updated_at")
      .single();
    savedRow = res.data as Record<string, unknown> | null;
    saveErr = res.error;
  } else {
    const res = await auth.service
      .from("event_members")
      .insert({
        event_id: eventId,
        email,
        role,
        active: true,
        granted_by: auth.email,
        updated_at: now,
      })
      .select("id, event_id, email, role, active, granted_by, created_at, updated_at")
      .single();
    savedRow = res.data as Record<string, unknown> | null;
    saveErr = res.error;
  }

  if (saveErr || !savedRow) {
    return NextResponse.json(
      { ok: false, error: saveErr?.message || "Không thể lưu phân quyền sự kiện." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, member: mapMemberRow(savedRow) });
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  if (auth.role !== "owner") {
    return NextResponse.json(
      { ok: false, error: "Chỉ Chủ sở hữu hệ thống mới có quyền thay đổi vai trò sự kiện." },
      { status: 403 },
    );
  }

  const { id: eventId } = await context.params;
  if (!isValidUuid(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    role?: string;
  } | null;

  const memberId = typeof body?.id === "string" ? body.id.trim() : "";
  if (!isValidUuid(memberId)) {
    return NextResponse.json({ ok: false, error: "ID thành viên không hợp lệ." }, { status: 400 });
  }
  const role: EventMemberRole = body?.role === "viewer" ? "viewer" : "manager";

  const { data, error } = await auth.service
    .from("event_members")
    .update({ role, updated_at: new Date().toISOString() })
    .eq("id", memberId)
    .eq("event_id", eventId)
    .eq("active", true)
    .select("id, event_id, email, role, active, granted_by, created_at, updated_at")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy thành viên trong sự kiện này." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, member: mapMemberRow(data as Record<string, unknown>) });
}

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  if (auth.role !== "owner") {
    return NextResponse.json(
      { ok: false, error: "Chỉ Chủ sở hữu hệ thống mới có quyền thu hồi phân quyền sự kiện." },
      { status: 403 },
    );
  }

  const { id: eventId } = await context.params;
  if (!isValidUuid(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const url = new URL(request.url);
  const memberId = url.searchParams.get("memberId")?.trim() || "";
  if (!isValidUuid(memberId)) {
    return NextResponse.json({ ok: false, error: "ID thành viên không hợp lệ." }, { status: 400 });
  }

  const { error } = await auth.service
    .from("event_members")
    .delete()
    .eq("id", memberId)
    .eq("event_id", eventId);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deletedId: memberId });
}
