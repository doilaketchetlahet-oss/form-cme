import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";

export const runtime = "nodejs";

const MISSING_TABLE_HINT =
  "Chưa có bảng email_campaigns. Hãy chạy file supabase/email-campaigns.sql trong Supabase SQL editor rồi thử lại.";

function isMissingTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return error.code === "42P01" || error.code === "PGRST205" || message.includes("could not find the table") || message.includes("schema cache");
}

export async function GET(request: Request) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { data, error } = await auth.service
    .from("email_campaigns")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ ok: false, error: isMissingTable(error) ? MISSING_TABLE_HINT : error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, campaigns: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const payload = await request.json().catch(() => null) as {
    id?: string;
    name?: string;
    event_id?: string | null;
    survey_id?: string | null;
    email_subject?: string | null;
    email_body?: string | null;
    filter?: Record<string, unknown>;
    send_at?: string | null;
    action?: "save" | "cancel" | "send_now" | "retry_failed";
  } | null;

  const now = new Date().toISOString();
  const action = payload?.action ?? "save";

  if (action !== "save") {
    if (!payload?.id) {
      return NextResponse.json({ ok: false, error: "Thiếu id chiến dịch." }, { status: 400 });
    }
    if (action === "cancel") {
      await auth.service.from("email_campaigns").update({ status: "cancelled", updated_at: now }).eq("id", payload.id);
      return NextResponse.json({ ok: true });
    }
    if (action === "send_now") {
      await auth.service.from("email_campaigns").update({ status: "scheduled", send_at: now, updated_at: now }).eq("id", payload.id);
      return NextResponse.json({ ok: true });
    }
    // retry_failed
    await auth.service.from("email_jobs").update({ status: "pending", last_error: null }).eq("campaign_id", payload.id).eq("status", "failed");
    await auth.service.from("email_campaigns").update({ status: "sending", updated_at: now }).eq("id", payload.id);
    return NextResponse.json({ ok: true });
  }

  const name = payload?.name?.trim();
  if (!name) {
    return NextResponse.json({ ok: false, error: "Cần tên chiến dịch." }, { status: 400 });
  }
  if (!payload?.event_id && !payload?.survey_id) {
    return NextResponse.json({ ok: false, error: "Chọn sự kiện hoặc form để gửi." }, { status: 400 });
  }

  const sendAt = payload?.send_at?.trim() || null;
  const record = {
    name,
    event_id: payload.event_id || null,
    survey_id: payload.survey_id || null,
    email_subject: payload.email_subject?.trim() || null,
    email_body: payload.email_body ?? null,
    filter: payload.filter ?? {},
    send_at: sendAt,
    status: sendAt ? "scheduled" : "draft",
    updated_at: now,
  };

  if (payload.id) {
    const { error } = await auth.service.from("email_campaigns").update(record).eq("id", payload.id);
    if (error) {
      return NextResponse.json({ ok: false, error: isMissingTable(error) ? MISSING_TABLE_HINT : error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, id: payload.id });
  }

  const { data, error } = await auth.service
    .from("email_campaigns")
    .insert({ ...record, owner_email: auth.email })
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
    return NextResponse.json({ ok: false, error: "Thiếu id." }, { status: 400 });
  }

  await auth.service.from("email_campaigns").delete().eq("id", id);
  return NextResponse.json({ ok: true });
}
