import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { NextResponse } from "next/server";
import { authorizeEventPortalApi } from "@/lib/server/admin-api";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
const ALLOWED_SLOTS = new Set([
  "hero",
  "avatar",
  "logo",
  "gallery",
  "og",
  "favicon",
  "section",
  "brochure",
  "report_pdf",
  "document",
]);
const PDF_ONLY_SLOTS = new Set(["brochure", "report_pdf", "document"]);

const PRIMARY_BUCKET = "event-landing-assets";
const FALLBACK_BUCKET = "survey-uploads";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function slotResizeOptions(slot: string): { width: number; height: number; fit: "inside" | "cover"; format: "webp" | "png" } {
  switch (slot) {
    case "hero":
      return { width: 2000, height: 1600, fit: "inside", format: "webp" };
    case "avatar":
      return { width: 640, height: 640, fit: "inside", format: "webp" };
    case "logo":
      return { width: 800, height: 400, fit: "inside", format: "png" };
    case "favicon":
      return { width: 256, height: 256, fit: "cover", format: "png" };
    case "og":
      return { width: 1200, height: 630, fit: "cover", format: "webp" };
    case "gallery":
    case "section":
    default:
      return { width: 1600, height: 1600, fit: "inside", format: "webp" };
  }
}

export async function POST(request: Request, context: RouteContext) {
  const { id: eventId } = await context.params;
  if (!UUID_RE.test(eventId)) {
    return NextResponse.json({ ok: false, error: "ID sự kiện không hợp lệ." }, { status: 400 });
  }

  const auth = await authorizeEventPortalApi(request, eventId, "write_content");
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const contentLength = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_PDF_BYTES + 65_536) {
    return NextResponse.json({ ok: false, error: "Tệp vượt quá dung lượng cho phép (tối đa 10 MB)." }, { status: 413 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "Dữ liệu tải lên không hợp lệ." }, { status: 400 });
  }

  const file = formData.get("file");
  const rawSlot = String(formData.get("slot") || "section").trim().toLowerCase();
  const slot = ALLOWED_SLOTS.has(rawSlot) ? rawSlot : "section";

  if (!(file instanceof File) || file.size < 1) {
    return NextResponse.json({ ok: false, error: "Chưa chọn tệp để tải lên." }, { status: 400 });
  }

  // Verify the event exists before writing to storage
  const { data: eventRow, error: eventErr } = await auth.service
    .from("events")
    .select("id")
    .eq("id", eventId)
    .maybeSingle();

  if (eventErr) {
    return NextResponse.json({ ok: false, error: "Không kiểm tra được sự kiện." }, { status: 503 });
  }
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const mime = (file.type || "").toLowerCase();
  const fileNameLower = (file.name || "").toLowerCase();
  const isPdf = mime === "application/pdf" || PDF_ONLY_SLOTS.has(slot);

  if (mime === "image/svg+xml" || fileNameLower.endsWith(".svg")) {
    return NextResponse.json(
      { ok: false, error: "Không hỗ trợ tải SVG trực tiếp vì lý do bảo mật. Hãy dùng PNG hoặc WebP." },
      { status: 400 },
    );
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());
  let outBuffer: Buffer;
  let outContentType: string;
  let outExt: string;
  let width: number | undefined;
  let height: number | undefined;

  if (isPdf) {
    const allowedPdfMime =
      mime === "application/pdf"
      || ((mime === "" || mime === "application/octet-stream") && fileNameLower.endsWith(".pdf"));
    if (!allowedPdfMime) {
      return NextResponse.json({ ok: false, error: "Tài liệu đính kèm phải có định dạng PDF." }, { status: 400 });
    }
    if (file.size > MAX_PDF_BYTES || rawBuffer.length > MAX_PDF_BYTES) {
      return NextResponse.json({ ok: false, error: "Tệp PDF tối đa 10 MB." }, { status: 413 });
    }
    // Validate %PDF- magic header
    if (rawBuffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      return NextResponse.json({ ok: false, error: "Tệp không phải định dạng PDF hợp lệ." }, { status: 400 });
    }
    outBuffer = rawBuffer;
    outContentType = "application/pdf";
    outExt = "pdf";
  } else {
    if (!ALLOWED_IMAGE_MIME.has(mime)) {
      return NextResponse.json(
        { ok: false, error: "Chỉ hỗ trợ ảnh JPG, PNG, WebP hoặc GIF (tối đa 6 MB)." },
        { status: 400 },
      );
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json({ ok: false, error: "Ảnh tối đa 6 MB." }, { status: 413 });
    }

    const opts = slotResizeOptions(slot);
    try {
      const pipeline = sharp(rawBuffer, { limitInputPixels: 25_000_000, animated: false })
        .rotate()
        .resize(opts.width, opts.height, { fit: opts.fit, withoutEnlargement: true });

      const result = opts.format === "png"
        ? await pipeline.png({ compressionLevel: 9, palette: false }).toBuffer({ resolveWithObject: true })
        : await pipeline.webp({ quality: 86 }).toBuffer({ resolveWithObject: true });

      outBuffer = result.data;
      width = result.info.width;
      height = result.info.height;
      outContentType = opts.format === "png" ? "image/png" : "image/webp";
      outExt = opts.format;
    } catch {
      return NextResponse.json(
        { ok: false, error: "Không đọc được ảnh. Hãy chọn ảnh hợp lệ dưới 25 megapixel." },
        { status: 400 },
      );
    }
  }

  const safeFilename =
    (file.name || "")
      .trim()
      .replace(/[\u0000-\u001F\u007F/\\]/g, "_")
      .slice(0, 160)
    || `upload.${outExt}`;

  const objectPath = isPdf
    ? `events/${eventId}/docs/${randomUUID()}.${outExt}`
    : `events/${eventId}/${slot}/${randomUUID()}.${outExt}`;

  // Upload to dedicated event-landing-assets bucket; gracefully fall back to survey-uploads
  // if the event-landing migration has not yet created the dedicated bucket.
  let bucket = PRIMARY_BUCKET;
  let uploadResult = await auth.service.storage
    .from(PRIMARY_BUCKET)
    .upload(objectPath, outBuffer, { contentType: outContentType, upsert: false });

  if (uploadResult.error) {
    const errMsg = (uploadResult.error.message || "").toLowerCase();
    const bucketMissing = errMsg.includes("bucket") && (errMsg.includes("not found") || errMsg.includes("does not exist"));
    if (bucketMissing) {
      bucket = FALLBACK_BUCKET;
      const fallbackPath = `landing/${objectPath}`;
      uploadResult = await auth.service.storage
        .from(FALLBACK_BUCKET)
        .upload(fallbackPath, outBuffer, { contentType: outContentType, upsert: false });
      if (!uploadResult.error) {
        const publicUrl = auth.service.storage.from(FALLBACK_BUCKET).getPublicUrl(fallbackPath).data.publicUrl;
        return NextResponse.json({
          ok: true,
          url: publicUrl,
          filename: safeFilename,
          mimeType: outContentType,
          bucket,
          path: fallbackPath,
          size: outBuffer.length,
          ...(width ? { width } : {}),
          ...(height ? { height } : {}),
        });
      }
    }
    return NextResponse.json(
      { ok: false, error: "Không tải tệp lên kho lưu trữ. Hãy kiểm tra bucket event-landing-assets." },
      { status: 503 },
    );
  }

  const publicUrl = auth.service.storage.from(PRIMARY_BUCKET).getPublicUrl(objectPath).data.publicUrl;
  return NextResponse.json({
    ok: true,
    url: publicUrl,
    filename: safeFilename,
    mimeType: outContentType,
    bucket,
    path: objectPath,
    size: outBuffer.length,
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
  });
}
