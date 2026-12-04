import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { createSupabaseAdmin } from "@/lib/server/supabase-admin";

export const runtime = "nodejs";

type ResendEvent = {
  type: string;
  data?: {
    email_id?: string;
    to?: string[] | string;
    from?: string;
    subject?: string;
    bounce?: {
      type?: string;
      subType?: string;
      message?: string;
      diagnosticCode?: string | string[];
    };
    [key: string]: unknown;
  };
};

function verifySvix(secret: string, headers: Headers, rawBody: string): boolean {
  const id = headers.get("svix-id");
  const timestamp = headers.get("svix-timestamp");
  const signature = headers.get("svix-signature");
  if (!id || !timestamp || !signature) return false;
  // Svix signs every delivery attempt with a fresh timestamp; rejecting old
  // ones stops a captured request from being replayed later.
  const sentAt = Number(timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(Date.now() / 1000 - sentAt) > 5 * 60) return false;

  const secretBytes = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signedContent = `${id}.${timestamp}.${rawBody}`;
  const expected = crypto.createHmac("sha256", secretBytes).update(signedContent).digest("base64");
  const expectedBuffer = Buffer.from(expected);

  return signature.split(" ").some((part) => {
    const value = part.split(",")[1];
    if (!value) return false;
    const provided = Buffer.from(value);
    return provided.length === expectedBuffer.length && crypto.timingSafeEqual(provided, expectedBuffer);
  });
}

const EVENT_COLUMNS: Record<string, string> = {
  "email.delivered": "email_delivered_at",
  "email.opened": "email_opened_at",
  "email.bounced": "email_bounced_at",
};

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();

  if (!secret) {
    if (process.env.NODE_ENV === "production" || process.env.VERCEL) {
      return NextResponse.json({ ok: false, error: "Webhook secret is not configured" }, { status: 503 });
    }
  } else if (!verifySvix(secret, request.headers, rawBody)) {
    return NextResponse.json({ ok: false, error: "Invalid signature" }, { status: 401 });
  }

  let event: ResendEvent;
  try {
    event = JSON.parse(rawBody) as ResendEvent;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const messageId = event.data?.email_id;

  const supabase = createSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ ok: true });
  }

  let responseId: string | null = null;
  if (messageId) {
    const { data } = await supabase
      .from("survey_responses")
      .select("id")
      .eq("resend_email_id", messageId)
      .maybeSingle();
    responseId = data?.id ?? null;
  }

  const shortType = event.type?.replace(/^email\./, "") || event.type || "unknown";

  const patch: Record<string, string | null> = { email_last_event: shortType };
  const column = EVENT_COLUMNS[event.type];
  if (column) patch[column] = new Date().toISOString();
  if (event.type === "email.bounced") {
    patch.email_status = "failed";
    // Keep the provider reason so the admin UI can explain the failure.
    const bounce = event.data?.bounce;
    const diagnostic = Array.isArray(bounce?.diagnosticCode)
      ? bounce.diagnosticCode.join(" ")
      : typeof bounce?.diagnosticCode === "string"
        ? bounce.diagnosticCode
        : "";
    const reason = [bounce?.subType ? `Bounce (${bounce.subType})` : "Bounce", diagnostic || bounce?.message || ""]
      .filter(Boolean)
      .join(": ");
    patch.email_error = reason.slice(0, 500);
  }
  if (event.type === "email.failed") {
    patch.email_status = "failed";
    patch.email_error = "Nhà cung cấp từ chối gửi thư";
  }
  if (event.type === "email.complained") {
    patch.email_status = "failed";
    patch.email_error = "Người nhận đánh dấu thư là spam";
  }

  if (responseId) {
    await supabase.from("survey_responses").update(patch).eq("id", responseId);
  }

  await supabase.from("email_events").insert({
    response_id: responseId,
    provider_message_id: messageId ?? null,
    event_type: event.type ?? "unknown",
    payload: event as unknown as Record<string, unknown>,
  });

  return NextResponse.json({ ok: true });
}

export async function GET() {
  return NextResponse.json({ ok: true, endpoint: "resend-webhook" });
}
