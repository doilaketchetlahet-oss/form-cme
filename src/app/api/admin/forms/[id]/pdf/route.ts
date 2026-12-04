import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import type { EmailOverlay } from "@/lib/email-template";
import { validateInvitePdfOverlay } from "@/lib/invite-pdf";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) {
    return NextResponse.json({ ok: false, error: "Thiếu cấu hình Supabase." }, { status: 500 });
  }

  const { id: surveyId } = await context.params;
  const payload = await request.json().catch(() => null) as { pdf_template?: unknown; pdf_attach_email?: boolean } | null;
  if (!payload) {
    return NextResponse.json({ ok: false, error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  try {
    const template = payload.pdf_template as EmailOverlay | null | undefined;
    if (template) validateInvitePdfOverlay(template);
    if (template?.pdf) {
      const url = new URL(template.pdf.url);
      if (url.origin !== new URL(supabaseUrl).origin || !url.pathname.startsWith("/storage/v1/object/public/survey-uploads/")) {
        throw new Error("PDF gốc phải nằm trong kho lưu trữ của dự án.");
      }
      if (!Array.isArray(template.fields) || template.fields.length > 40 || !Number.isInteger(template.width) || !Number.isInteger(template.height) || template.width < 1 || template.height < 1 || template.width * template.height > 16_000_000) {
        throw new Error("Mẫu PDF không hợp lệ.");
      }
    }
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Mẫu PDF không hợp lệ." }, { status: 400 });
  }

  const update: Record<string, unknown> = { pdf_template: payload.pdf_template ?? null };
  if (typeof payload.pdf_attach_email === "boolean") update.pdf_attach_email = payload.pdf_attach_email;

  const { data: updated, error } = await auth.service
    .from("surveys")
    .update(update)
    .eq("id", surveyId)
    .select("id");

  if (error) {
    const message = (error.message ?? "").toLowerCase();
    if (message.includes("pdf_template") || message.includes("pdf_attach_email")) {
      return NextResponse.json({
        ok: false,
        error: "Database chưa có cột pdf_template/pdf_attach_email. Hãy chạy file supabase/pdf-template.sql trong Supabase SQL editor.",
      }, { status: 400 });
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  // Never report a missing survey id as saved.
  if (!updated?.length) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy form hoặc bạn không có quyền sửa form này." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
