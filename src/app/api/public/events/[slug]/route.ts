import { NextRequest, NextResponse } from "next/server";
import { loadPublicEventLanding } from "@/lib/server/event-landing";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ slug: string }>;
};

export async function GET(req: NextRequest, context: RouteContext) {
  const { slug } = await context.params;
  const previewToken = req.nextUrl.searchParams.get("preview");

  const payload = await loadPublicEventLanding({ slug, previewToken });
  if (!payload) {
    return NextResponse.json(
      { ok: false, error: "Không tìm thấy trang sự kiện." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const headers: Record<string, string> = payload.isPreview
    ? {
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
      }
    : {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
      };

  return NextResponse.json({ ok: true, ...payload }, { headers });
}
