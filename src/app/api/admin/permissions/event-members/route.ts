import { NextResponse } from "next/server";
import { authorizeAdminApi, type EventMemberRole } from "@/lib/server/admin-api";

export const runtime = "nodejs";

function isMissingEventMembersTable(err: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === "42P01" || err.code === "PGRST205") return true;
  const msg = (err.message ?? "").toLowerCase();
  return msg.includes("event_members") && (msg.includes("does not exist") || msg.includes("could not find"));
}

export async function GET(request: Request) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  if (auth.role === "viewer") {
    return NextResponse.json({ ok: false, error: "Chỉ quản trị viên mới có thể xem phân quyền sự kiện." }, { status: 403 });
  }

  const [{ data: eventsData, error: eventsErr }, { data: membersData, error: membersErr }] =
    await Promise.all([
      auth.service
        .from("events")
        .select("id, name, slug")
        .order("created_at", { ascending: false })
        .limit(200),
      auth.service
        .from("event_members")
        .select("id, event_id, email, role, active, granted_by, created_at, updated_at")
        .eq("active", true)
        .order("created_at", { ascending: false })
        .limit(500),
    ]);

  if (eventsErr) {
    return NextResponse.json({ ok: false, error: eventsErr.message }, { status: 500 });
  }

  const events = ((eventsData ?? []) as Array<{ id: string; name: string; slug: string | null }>).map((e) => ({
    id: e.id,
    name: e.name,
    slug: e.slug,
  }));
  const eventMap = new Map(events.map((e) => [e.id, e]));

  if (membersErr) {
    if (isMissingEventMembersTable(membersErr)) {
      return NextResponse.json({
        ok: true,
        migrationRequired: true,
        events,
        members: [],
      });
    }
    return NextResponse.json({ ok: false, error: membersErr.message }, { status: 500 });
  }

  const members = ((membersData ?? []) as Array<Record<string, unknown>>).map((row) => {
    const evId = String(row.event_id);
    const ev = eventMap.get(evId);
    return {
      id: String(row.id),
      eventId: evId,
      eventName: ev?.name ?? "Sự kiện",
      eventSlug: ev?.slug ?? null,
      email: String(row.email ?? "").trim().toLowerCase(),
      role: (row.role === "manager" ? "manager" : "viewer") as EventMemberRole,
      active: Boolean(row.active),
      grantedBy: typeof row.granted_by === "string" ? row.granted_by : null,
      createdAt: typeof row.created_at === "string" ? row.created_at : null,
    };
  });

  return NextResponse.json(
    { ok: true, migrationRequired: false, events, members },
    { headers: { "Cache-Control": "no-store" } },
  );
}
