import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import { listSmtpAccounts, saveSmtpAccount } from "@/lib/server/smtp-accounts";
import { decryptSmtpPassword, verifyMergeSmtp } from "@/lib/server/mail-merge-smtp";
import type { SmtpAccount } from "@/lib/mail-merge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/smtp-accounts — danh sách tài khoản (không có mật khẩu). */
export async function GET(request: NextRequest) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });

  return NextResponse.json({ ok: true, accounts: await listSmtpAccounts(auth.service, auth.email) });
}

/** POST /api/admin/smtp-accounts — tạo/cập nhật, hoặc kiểm tra kết nối. */
export async function POST(request: NextRequest) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ ok: false, error: "Dữ liệu không hợp lệ." }, { status: 400 });

  const action = String(body.action ?? "save");
  const id = typeof body.id === "string" && body.id ? body.id : null;

  try {
    if (action === "verify") {
      if (!id) return NextResponse.json({ ok: false, error: "Thiếu tài khoản cần kiểm tra." }, { status: 400 });
      const { data: row } = await auth.service
        .from("smtp_accounts")
        .select("config, secret")
        .eq("id", id)
        .eq("owner_email", auth.email)
        .maybeSingle();
      if (!row) return NextResponse.json({ ok: false, error: "Không tìm thấy tài khoản." }, { status: 404 });
      const account = {
        ...(row.config as Omit<SmtpAccount, "password">),
        password: decryptSmtpPassword(row.secret as string, auth.email),
      } as SmtpAccount;
      await verifyMergeSmtp(account);
      return NextResponse.json({ ok: true });
    }

    const account = await saveSmtpAccount(auth.service, auth.email, id, {
      name: body.name,
      host: body.host,
      port: Number(body.port),
      secure: body.secure === true,
      user: body.user,
      password: body.password,
      fromEmail: body.fromEmail,
      fromName: body.fromName,
      replyTo: body.replyTo,
    });
    return NextResponse.json({ ok: true, account });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Không lưu được tài khoản SMTP.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

/** DELETE /api/admin/smtp-accounts?id=... — xoá tài khoản. */
export async function DELETE(request: NextRequest) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });

  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!id) return NextResponse.json({ ok: false, error: "Thiếu id." }, { status: 400 });

  const { error } = await auth.service.from("smtp_accounts").delete().eq("id", id).eq("owner_email", auth.email);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
