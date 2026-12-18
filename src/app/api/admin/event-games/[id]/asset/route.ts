import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminApi } from "@/lib/server/admin-api";
import { dbErrorResponse, findCampaignById, jsonError, jsonOk, UUID_RE } from "@/lib/server/event-games";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const BUCKET = "event-game-assets";
const MAX_BYTES = 6 * 1024 * 1024;
const MAX_WIDTH = 1920;
const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/pjpeg", "image/png", "image/webp"]);
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);

/** Bucket is created by supabase/event-games.sql; create it here only if missing (graceful). */
async function ensureBucket(service: SupabaseClient) {
  try {
    const { data } = await service.storage.getBucket(BUCKET);
    if (data) return;
  } catch {
    /* missing → create below */
  }
  try {
    await service.storage.createBucket(BUCKET, {
      public: true,
      fileSizeLimit: MAX_BYTES,
      allowedMimeTypes: ["image/webp", "image/png", "image/jpeg"],
    });
  } catch {
    /* already exists or insufficient privileges; upload reports the real error */
  }
}

/**
 * POST /api/admin/event-games/[id]/asset (multipart: file, kind?)
 * JPG/PNG/WebP up to 6MB (SVG and other types rejected). Decoded + EXIF-rotated with sharp,
 * resized to max 1920px width, re-encoded as WebP q84, uploaded to `event-game-assets`.
 * → { ok, url, path, width, height }
 */
export async function POST(request: NextRequest, context: Context) {
  const auth = await authorizeAdminApi(request, true);
  if ("error" in auth) return jsonError(auth.error, auth.status);
  const { id } = await context.params;
  if (!UUID_RE.test(id)) return jsonError("ID chương trình không hợp lệ.", 400);
  const { service } = auth;

  const found = await findCampaignById(service, id);
  if (found.error) return dbErrorResponse(found.error);
  if (!found.campaign) return jsonError("Không tìm thấy chương trình.", 404);

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BYTES + 512 * 1024) return jsonError("Ảnh vượt quá 6MB.", 413, { code: "TOO_LARGE" });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("Dữ liệu tải lên không hợp lệ.", 400);
  }
  const file = form.get("file");
  if (!(file instanceof File)) return jsonError("Chưa chọn ảnh.", 400, { code: "NO_FILE" });
  if (file.size === 0) return jsonError("Ảnh rỗng.", 400, { code: "EMPTY_FILE" });
  if (file.size > MAX_BYTES) return jsonError("Ảnh vượt quá 6MB.", 413, { code: "TOO_LARGE" });
  if (!ALLOWED_MIME.has(file.type.toLowerCase())) {
    return jsonError("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.", 415, { code: "BAD_TYPE" });
  }

  const input = Buffer.from(await file.arrayBuffer());
  let output: Buffer;
  let width = 0;
  let height = 0;
  try {
    const meta = await sharp(input, { limitInputPixels: 64_000_000 }).metadata();
    if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) {
      return jsonError("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.", 415, { code: "BAD_TYPE" });
    }
    const result = await sharp(input, { limitInputPixels: 64_000_000 })
      .rotate()
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
    output = result.data;
    width = result.info.width;
    height = result.info.height;
  } catch {
    return jsonError("Không đọc được ảnh. Vui lòng chọn ảnh JPG, PNG hoặc WebP khác.", 415, { code: "DECODE_FAILED" });
  }

  await ensureBucket(service);
  const path = `${id}/${randomUUID()}.webp`;
  const { error } = await service.storage.from(BUCKET).upload(path, output, {
    contentType: "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) {
    console.error("[event-games] asset upload failed:", error.message);
    return jsonError("Không tải được ảnh lên kho lưu trữ. Vui lòng thử lại.", 500, { code: "UPLOAD_FAILED" });
  }
  const { data: pub } = service.storage.from(BUCKET).getPublicUrl(path);
  return jsonOk({ url: pub.publicUrl, path, width, height });
}
