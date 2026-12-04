import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { id: surveyId } = await context.params;
  const payload = await request.json().catch(() => null) as {
    email_subject?: string | null;
    email_body?: string | null;
    email_provider?: string | null;
    smtp_account_id?: string | null;
  } | null;
  if (!payload) {
    return NextResponse.json({ ok: false, error: "Dữ liệu thư không hợp lệ." }, { status: 400 });
  }

  const provider = payload.email_provider === "resend" || payload.email_provider === "smtp"
    ? payload.email_provider
    : null;

  // Tài khoản SMTP mới chọn phải tồn tại và thuộc đúng người đang lưu.
  // Giữ nguyên tài khoản form đang dùng (do quản trị viên khác chọn) thì được phép,
  // để người cùng quản lý form vẫn sửa được nội dung thư.
  let smtpAccountId: string | null = null;
  if (provider === "smtp" && payload.smtp_account_id) {
    const { data: current } = await auth.service.from("surveys").select("smtp_account_id").eq("id", surveyId).maybeSingle();
    const unchanged = (current as { smtp_account_id?: string | null } | null)?.smtp_account_id === payload.smtp_account_id;
    const { data: account } = await (unchanged
      ? auth.service.from("smtp_accounts").select("id").eq("id", payload.smtp_account_id).maybeSingle()
      : auth.service.from("smtp_accounts").select("id").eq("id", payload.smtp_account_id).eq("owner_email", auth.email).maybeSingle());
    if (!account) {
      return NextResponse.json({ ok: false, error: "Tài khoản SMTP không tồn tại hoặc bạn không có quyền dùng." }, { status: 400 });
    }
    smtpAccountId = payload.smtp_account_id;
  }

  const baseUpdate = {
    email_subject: payload.email_subject?.trim() || null,
    email_body: payload.email_body?.trim() || null,
  };

  const { data: updated, error } = await auth.service
    .from("surveys")
    .update({ ...baseUpdate, email_provider: provider, smtp_account_id: smtpAccountId })
    .eq("id", surveyId)
    .select("id");

  if (error) {
    const message = (error.message ?? "").toLowerCase();
    if (message.includes("email_provider") || message.includes("smtp_account_id")) {
      const { error: fallbackError } = await auth.service
        .from("surveys")
        .update({ ...baseUpdate, email_provider: provider })
        .eq("id", surveyId);
      if (fallbackError) {
        return NextResponse.json({ ok: false, error: fallbackError.message }, { status: 500 });
      }
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!updated?.length) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy form hoặc bạn không có quyền sửa form này." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
