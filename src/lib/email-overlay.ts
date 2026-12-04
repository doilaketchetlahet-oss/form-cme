import { copyFile, mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import QRCode from "qrcode";
import type { EmailAttachment, EmailOverlay, OverlayField } from "@/lib/email-template";
import { overlayFontFile, resolveOverlayFont } from "@/lib/overlay-fonts";
import { createSupabaseAdmin } from "@/lib/server/supabase-admin";
import { resolveCustomFontFile } from "@/lib/server/custom-fonts";
import { fetchSafeAssetBuffer } from "@/lib/server/safe-fetch";

function tokenKey(token: string) {
  return token.replace(/^\{\{|\}\}$/g, "").trim();
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isQrField(field: OverlayField) {
  const key = tokenKey(field.token);
  return field.kind === "qr" || key === "qr_url" || key === "qr_image";
}

const FONT_DIR = path.join(process.cwd(), "public", "fonts");
let fontsPrepared = false;

// Serverless images (Vercel lambda) ship without usable system fonts, so we
// bundle the invitation fonts and register them via fontconfig before any text
// rendering. The @font-face trick inside SVG does not work with librsvg.
async function prepareFonts() {
  if (fontsPrepared) return;
  fontsPrepared = true;
  if (process.platform !== "linux") return;
  try {
    const fontsDir = "/tmp/form-cme-fonts";
    const confDir = "/tmp/form-cme-fontconfig";
    const cacheDir = "/tmp/form-cme-fontcache";
    await mkdir(fontsDir, { recursive: true });
    await mkdir(confDir, { recursive: true });
    await mkdir(cacheDir, { recursive: true });
    // Copy mọi font đã bundle (mỗi family có Regular + Bold).
    const files = await readdir(FONT_DIR).catch(() => [] as string[]);
    await Promise.all(
      files
        .filter((name) => name.toLowerCase().endsWith(".ttf"))
        .map((name) => copyFile(path.join(FONT_DIR, name), path.join(fontsDir, name))),
    );
    const conf = `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${fontsDir}</dir><cachedir>${cacheDir}</cachedir></fontconfig>`;
    await writeFile(path.join(confDir, "fonts.conf"), conf);
    process.env.FONTCONFIG_FILE = path.join(confDir, "fonts.conf");
  } catch {
    // fall back to fontfile-only rendering
  }
}

function fontFile(fontId: string | null | undefined, bold?: boolean) {
  return overlayFontFile(fontId, bold, FONT_DIR);
}

/** Font tải lên dùng id dạng `custom:<uuid>`; font có sẵn dùng id tĩnh. */
async function resolveFontSources(fontId: string | null | undefined, bold?: boolean) {
  const value = fontId ?? "";
  if (value.startsWith("custom:")) {
    const admin = createSupabaseAdmin();
    const found = admin ? await resolveCustomFontFile(admin, value.slice("custom:".length)) : null;
    if (found) return { file: found.file, family: found.family };
    // Font bị xoá: rơi về Noto Sans để thiệp vẫn xuất được.
  }
  const font = resolveOverlayFont(value);
  return { file: fontFile(value, bold), family: font.family };
}

async function renderTextField(
  field: OverlayField,
  value: string,
  width: number,
  height: number,
): Promise<{ input: Buffer; left: number; top: number } | null> {
  const text = (value ?? "").trim();
  if (!text) return null;

  const left = (field.x / 100) * width;
  const top = (field.y / 100) * height;
  const boxW = Math.max(8, (field.w / 100) * width);
  const boxH = Math.max(8, (field.h / 100) * height);
  const fontSize = Math.max(12, Math.min(200, Number(field.fontSize) || Math.round(boxH * 0.55)));
  const color = /^#[0-9a-fA-F]{6}$/.test(field.color ?? "") ? field.color! : "#0f172a";

  // Pango markup: size is in 1024ths of a point; at 72dpi 1pt === 1px.
  const markup = `<span foreground="${color}" size="${Math.round(fontSize * 1024)}">${escapeXml(text)}</span>`;
  const font = await resolveFontSources(field.fontFamily, field.bold);
  let textImage = await sharp({
    text: {
      text: markup,
      font: font.family,
      fontfile: font.file,
      dpi: 72,
      rgba: true,
    },
  }).png().toBuffer();

  let meta = await sharp(textImage).metadata();
  let w = meta.width ?? 0;
  let h = meta.height ?? 0;
  if (w > 0 && h > 0 && w > boxW) {
    const scale = boxW / w;
    textImage = await sharp(textImage)
      .resize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)))
      .png().toBuffer();
    meta = await sharp(textImage).metadata();
    w = meta.width ?? 0;
    h = meta.height ?? 0;
  }
  if (w === 0 || h === 0) return null;

  let x = left;
  if (field.align === "center") x = left + (boxW - w) / 2;
  else if (field.align === "right") x = left + boxW - w;
  x = Math.max(0, Math.min(width - w, x));
  const y = Math.max(0, Math.min(height - h, top + (boxH - h) / 2));

  return { input: textImage, left: Math.round(x), top: Math.round(y) };
}

export async function composeInviteImage(
  overlay: EmailOverlay,
  values: Record<string, string>,
  checkinUrl: string,
  transparent = false,
): Promise<Buffer> {
  await prepareFonts();

  let image;
  if (transparent) {
    if (!Number.isInteger(overlay.width) || !Number.isInteger(overlay.height) || overlay.width < 1 || overlay.height < 1 || overlay.width * overlay.height > 16_000_000) throw new Error("Kích thước thiệp không hợp lệ.");
    image = sharp({ create: { width: overlay.width, height: overlay.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });
  } else {
    const buffer = await fetchSafeAssetBuffer(overlay.imageUrl, {
      maxBytes: 15 * 1024 * 1024,
      timeoutMs: 15_000,
      label: "ảnh thiệp",
      fetchErrorMessage: "Không tải được ảnh thiệp.",
    });
    image = sharp(buffer, { failOn: "none" }).rotate();
  }
  const meta = await image.metadata();
  const width = Math.max(1, meta.width || overlay.width || 1200);
  const height = Math.max(1, meta.height || overlay.height || 1600);
  const composites: { input: Buffer; left: number; top: number }[] = [];

  for (const field of overlay.fields) {
    if (isQrField(field)) continue;
    const rendered = await renderTextField(field, values[tokenKey(field.token)] ?? "", width, height);
    if (rendered) composites.push(rendered);
  }

  for (const field of overlay.fields.filter(isQrField)) {
    let left = Math.round((field.x / 100) * width);
    let top = Math.round((field.y / 100) * height);
    const boxW = Math.max(8, (field.w / 100) * width), boxH = Math.max(8, (field.h / 100) * height);
    const box = Math.max(transparent ? 48 : 32, Math.round(Math.min(boxW, boxH)));
    if (transparent) {
      left = Math.round(left + (field.align === "center" ? (boxW - box) / 2 : field.align === "right" ? boxW - box : 0));
      top = Math.round(top + (boxH - box) / 2);
    }
    const qrPng = await QRCode.toBuffer(checkinUrl || values.checkin_url || "preview", {
      type: "png",
      width: box,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" },
    });
    composites.push({ input: qrPng, left, top });
  }

  if (transparent) return image.composite(composites).toColourspace("srgb").png().toBuffer();
  if (composites.length === 0) return image.toColourspace("srgb").jpeg({ quality: 88 }).toBuffer();

  return image
    .composite(composites)
    // Force sRGB so the JPEG is not CMYK (pdf-lib would render CMYK as inverted).
    .toColourspace("srgb")
    .jpeg({ quality: 88 })
    .toBuffer();
}

export function overlayEmailPayload(jpeg: Buffer) {
  return {
    html: `<div style="margin:0;padding:0;background:#ffffff"><img src="cid:invite" alt="Thư mời" width="640" style="width:100%;max-width:640px;height:auto;display:block;border:0" /></div>`,
    text: "Thư mời đính kèm.",
    attachments: [
      {
        filename: "invite.jpg",
        content: jpeg.toString("base64"),
        contentId: "invite",
        contentType: "image/jpeg",
      },
    ],
  };
}

export type ResendAttachment = {
  filename: string;
  content: string;
  contentId?: string;
  contentType?: string;
};

// Matches the 10MB/file limit of EmailAttachmentEditor (previously 8MB here,
// which silently dropped 8–10MB files the editor had accepted).
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

/**
 * Download the template's shared files. Any missing, oversized or unreachable
 * file throws a message naming it, so the caller can mark the email failed
 * instead of delivering an invitation without its attachment.
 */
export async function fetchFileAttachments(list: EmailAttachment[]): Promise<ResendAttachment[]> {
  if (list.length > 10) throw new Error("Thư chỉ được đính kèm tối đa 10 tệp. Bỏ bớt tệp trong mẫu thư.");
  const result: ResendAttachment[] = [];
  let total = 0;
  for (const attachment of list) {
    const buffer = await fetchSafeAssetBuffer(attachment.url, {
      maxBytes: MAX_FILE_BYTES,
      timeoutMs: 15_000,
      label: `tệp đính kèm “${attachment.name}”`,
      sizeErrorMessage: `Tệp đính kèm “${attachment.name}” vượt quá 10MB.`,
      fetchErrorMessage: `Không tải được tệp đính kèm “${attachment.name}”. Kiểm tra lại tệp trong mẫu thư.`,
    });
    total += buffer.length;
    if (total > MAX_TOTAL_BYTES) throw new Error("Tổng dung lượng tệp đính kèm vượt quá 20MB.");
    result.push({
      filename: attachment.name,
      content: buffer.toString("base64"),
      contentType: attachment.type || undefined,
    });
  }
  return result;
}
