import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";

export const runtime = "nodejs";

type TemplateRow = {
  id: string;
  name: string;
  subject: string | null;
  body: string;
  updated_at: string | null;
};

const MISSING_TABLE_HINT =
  "Chưa có bảng email_templates. Hãy chạy file supabase/email-templates.sql trong Supabase SQL editor rồi thử lại.";

function isMissingTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return error.code === "42P01"
    || error.code === "PGRST205"
    || message.includes("does not exist")
    || message.includes("could not find the table")
    || message.includes("schema cache");
}

export async function GET(request: Request) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { data, error } = await auth.service
    .from("email_templates")
    .select("id, name, subject, body, updated_at")
    .order("updated_at", { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ ok: false, error: isMissingTable(error) ? MISSING_TABLE_HINT : error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, templates: (data ?? []) as TemplateRow[] });
}

export async function POST(request: Request) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const payload = await request.json().catch(() => null) as {
    id?: string;
    name?: string;
    subject?: string | null;
    body?: string;
  } | null;

  const name = payload?.name?.trim();
  const body = payload?.body?.trim();
  const subject = payload?.subject?.trim() || null;
  if (!name || !body) {
    return NextResponse.json({ ok: false, error: "Cần tên template và nội dung." }, { status: 400 });
  }

  if (payload?.id) {
    const { data, error } = await auth.service
      .from("email_templates")
      .update({ name, subject, body, updated_at: new Date().toISOString() })
      .eq("id", payload.id)
      .select("id")
      .maybeSingle();
    if (error) {
      return NextResponse.json({ ok: false, error: isMissingTable(error) ? MISSING_TABLE_HINT : error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ ok: false, error: "Không tìm thấy template." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, id: data.id });
  }

  const { data, error } = await auth.service
    .from("email_templates")
    .insert({ owner_email: auth.email, name, subject, body })
    .select("id")
    .single();
  if (error) {
    return NextResponse.json({ ok: false, error: isMissingTable(error) ? MISSING_TABLE_HINT : error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: data.id });
}

export async function DELETE(request: Request) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ ok: false, error: "Thiếu id template." }, { status: 400 });
  }

  const { error } = await auth.service.from("email_templates").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ ok: false, error: isMissingTable(error) ? MISSING_TABLE_HINT : error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
