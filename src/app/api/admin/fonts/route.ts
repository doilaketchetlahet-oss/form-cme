import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import {
  deleteCustomFont,
  fontProxyUrl,
  listCustomFonts,
  MAX_FONT_BYTES,
  saveCustomFont,
} from "@/lib/server/custom-fonts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/fonts — danh sách font kèm signed URL ngắn hạn. */
export async function GET(request: NextRequest) {
  const auth = await authorizeAdminApi(request, false);
  if ("error" in auth) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });

  const fonts = await listCustomFonts(auth.service, auth.email);
  const withUrls = fonts.map((font) => ({ ...font, url: fontProxyUrl(font.id) }));
  return NextResponse.json({ ok: true, fonts: withUrls });
}

/** POST /api/admin/fonts — tải font lên (multipart: file). */
export async function POST(request: NextRequest) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ ok: false, error: "Chưa chọn file font." }, { status: 400 });
  }
  if (file.size > MAX_FONT_BYTES) {
    return NextResponse.json({ ok: false, error: "Font vượt quá 5MB." }, { status: 413 });
  }

  try {
    const font = await saveCustomFont(auth.service, auth.email, {
      buffer: Buffer.from(await file.arrayBuffer()),
      name: file.name || "font.ttf",
    });
    return NextResponse.json({ ok: true, font });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Không lưu được font." },
      { status: 400 },
    );
  }
}

/** DELETE /api/admin/fonts?id=... */
export async function DELETE(request: NextRequest) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });

  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!id) return NextResponse.json({ ok: false, error: "Thiếu id." }, { status: 400 });

  try {
    await deleteCustomFont(auth.service, auth.email, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Không xoá được font." },
      { status: 400 },
    );
  }
}
