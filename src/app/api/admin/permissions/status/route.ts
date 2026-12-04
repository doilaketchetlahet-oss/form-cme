import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createDbClient } from "@/lib/server/db";
import { createSupabaseAdmin } from "@/lib/server/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isMissingAdminTable(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01"
    || error.code === "PGRST205"
    || message.includes("does not exist")
    || message.includes("could not find the table")
    || message.includes("schema cache")
  );
}

export async function GET(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ ok: false, setupRequired: false, ownerCount: 0, error: "Thiếu cấu hình Supabase." }, { status: 503 });
  }

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return NextResponse.json({ ok: false, setupRequired: false, ownerCount: 0, error: "Bạn cần đăng nhập." }, { status: 401 });
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData.user?.email) {
    return NextResponse.json({ ok: false, setupRequired: false, ownerCount: 0, error: "Phiên đăng nhập không hợp lệ." }, { status: 401 });
  }

  // Prefer service-role PostgREST check (SUPABASE_DB_URL is optional after setup).
  const service = createSupabaseAdmin();
  if (service) {
    const { count, error } = await service
      .from("admin_members")
      .select("id", { count: "exact", head: true })
      .eq("role", "owner")
      .eq("active", true);

    if (error) {
      if (isMissingAdminTable(error)) {
        return NextResponse.json({ ok: true, setupRequired: true, ownerCount: 0 });
      }
      return NextResponse.json(
        { ok: false, setupRequired: false, ownerCount: 0, error: "Không kiểm tra được phân quyền." },
        { status: 500 },
      );
    }

    const ownerCount = count ?? 0;
    return NextResponse.json({ ok: true, setupRequired: ownerCount === 0, ownerCount });
  }

  // Fallback to direct DB connection only when service role key is unavailable.
  const client = createDbClient();
  if (!client) {
    // Fail closed: missing server credentials must never unlock setup-owner mode.
    return NextResponse.json(
      { ok: false, setupRequired: false, ownerCount: 0, error: "Thiếu cấu hình kiểm tra phân quyền trên server." },
      { status: 503 },
    );
  }

  try {
    await client.connect();
    const tableCheck = await client.query<{ exists: boolean }>("select to_regclass('public.admin_members') is not null as exists");
    const tableExists = tableCheck.rows[0]?.exists ?? false;

    if (!tableExists) {
      return NextResponse.json({ ok: true, setupRequired: true, ownerCount: 0 });
    }

    const ownerCheck = await client.query<{ count: string }>(
      "select count(*)::text as count from admin_members where role = 'owner' and active = true",
    );
    const ownerCount = Number(ownerCheck.rows[0]?.count ?? 0);

    return NextResponse.json({ ok: true, setupRequired: ownerCount === 0, ownerCount });
  } catch (error) {
    return NextResponse.json(
      { ok: false, setupRequired: false, ownerCount: 0, error: error instanceof Error ? error.message : "Không kiểm tra được phân quyền." },
      { status: 500 },
    );
  } finally {
    await client.end().catch(() => undefined);
  }
}
