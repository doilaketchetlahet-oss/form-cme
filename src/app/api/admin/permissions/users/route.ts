import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import { createDbClient } from "@/lib/server/db";

export const runtime = "nodejs";

type RegisteredUser = {
  email: string;
  created_at: string | null;
};

export async function GET(request: Request) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  if (auth.role !== "owner") {
    return NextResponse.json({ ok: false, error: "Chỉ owner mới được xem danh sách tài khoản." }, { status: 403 });
  }

  const { data, error: listError } = await auth.service.auth.admin.listUsers({ perPage: 1000 });
  if (!listError) {
    const users: RegisteredUser[] = (data.users ?? [])
      .map((user) => ({ email: (user.email ?? "").trim().toLowerCase(), created_at: user.created_at ?? null }))
      .filter((user) => user.email.includes("@"))
      .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
    return NextResponse.json({ ok: true, users });
  }

  const client = createDbClient();
  if (!client) {
    return NextResponse.json(
      { ok: false, error: listError.message || "Cần SUPABASE_SERVICE_ROLE_KEY hoặc SUPABASE_DB_URL để liệt kê tài khoản đã đăng ký." },
      { status: 400 },
    );
  }

  try {
    await client.connect();
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Không kết nối được database." },
      { status: 500 },
    );
  }

  try {
    const result = await client.query<RegisteredUser>(
      "select lower(email) as email, created_at::text as created_at from auth.users where email is not null order by created_at desc limit 1000",
    );
    return NextResponse.json({ ok: true, users: result.rows.filter((row) => row.email.includes("@")) });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Không tải được danh sách tài khoản." },
      { status: 500 },
    );
  } finally {
    await client.end().catch(() => {});
  }
}
