import { sanitizeHsccUrl } from "./sanitize";

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const GDRIVE_ID_RE = /^[A-Za-z0-9_-]{10,120}$/;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

const YOUTU_BE_HOSTS = new Set(["youtu.be", "www.youtu.be"]);

export interface ParsedYouTubeVideo {
  videoId: string;
  embedUrl: string;
  thumbnailUrl: string;
  watchUrl: string;
}

export interface ParsedPdfReport {
  kind: "gdrive" | "direct_pdf" | "external";
  rawUrl: string;
  previewUrl: string;
  openUrl: string;
  downloadUrl: string;
  driveFileId?: string;
}

function parseHttpUrl(
  rawUrl: string | null | undefined,
  allowBareHostPattern?: RegExp,
): URL | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return null;
  }
  let candidate = trimmed;
  if (
    allowBareHostPattern
    && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)
    && !candidate.startsWith("/")
    && allowBareHostPattern.test(candidate)
  ) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Extracts a strict 11-character YouTube video ID from standard YouTube URLs:
 * youtube.com/watch?v=, m.youtube.com/watch?v=, youtu.be/, youtube.com/embed/,
 * youtube.com/shorts/, youtube.com/live/, and youtube-nocookie.com/embed/.
 */
export function extractYouTubeVideoId(rawUrl: string | null | undefined): string | null {
  const parsed = parseHttpUrl(
    rawUrl,
    /^(?:(?:www\.|m\.|music\.)?youtube(?:-nocookie)?\.com|(?:www\.)?youtu\.be)\//i,
  );
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split("/").filter(Boolean);
  let candidate: string | null = null;

  if (YOUTU_BE_HOSTS.has(host)) {
    if (segments[0] === "watch") {
      candidate = parsed.searchParams.get("v");
    } else if (segments.length >= 1) {
      candidate = segments[0];
    }
  } else if (YOUTUBE_HOSTS.has(host)) {
    const first = (segments[0] ?? "").toLowerCase();
    if (first === "watch") {
      candidate = parsed.searchParams.get("v");
    } else if (
      (first === "embed" || first === "shorts" || first === "live" || first === "v")
      && segments[1]
    ) {
      candidate = segments[1];
    }
  } else {
    return null;
  }

  if (!candidate) return null;
  const trimmedId = candidate.trim();
  return YOUTUBE_ID_RE.test(trimmedId) ? trimmedId : null;
}

export function getYouTubeThumbnailCandidates(videoId: string): string[] {
  const trimmedId = videoId.trim();
  if (!YOUTUBE_ID_RE.test(trimmedId)) return [];
  return [
    `https://i.ytimg.com/vi/${trimmedId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${trimmedId}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${trimmedId}/hqdefault.jpg`,
  ];
}

export function parseYouTubeUrl(rawUrl: string | null | undefined): ParsedYouTubeVideo | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  return {
    videoId,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

/**
 * Extracts a Google Drive file ID from common share/download URLs:
 * drive.google.com/file/d/<ID>/..., drive.google.com/open?id=<ID>,
 * drive.google.com/uc?...id=<ID>, docs.google.com/file/d/<ID>/...
 */
export function extractGoogleDriveFileId(rawUrl: string | null | undefined): string | null {
  const parsed = parseHttpUrl(
    rawUrl,
    /^(?:drive|docs)\.google\.com\//i,
  );
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase();
  if (host !== "drive.google.com" && host !== "docs.google.com") {
    return null;
  }

  let candidate: string | null = null;
  const fileMatch = /^(?:\/u\/\d+)?\/file\/d\/([^/]+)/.exec(parsed.pathname);
  if (fileMatch?.[1]) {
    candidate = fileMatch[1];
  } else if (
    host === "drive.google.com"
    && /^(?:\/u\/\d+)?\/(?:open|uc)\/?$/.test(parsed.pathname)
  ) {
    candidate = parsed.searchParams.get("id");
  }

  if (!candidate) return null;
  const trimmedId = candidate.trim();
  return GDRIVE_ID_RE.test(trimmedId) ? trimmedId : null;
}

/**
 * Sanitizes and classifies a session PDF report URL into Google Drive previewable,
 * direct PDF (including Supabase public storage PDFs), or generic safe external link.
 */
export function parsePdfReportUrl(rawUrl: string | null | undefined): ParsedPdfReport | null {
  const safeUrl = sanitizeHsccUrl(rawUrl);
  if (!safeUrl || safeUrl.startsWith("#") || /^(?:mailto:|tel:)/i.test(safeUrl)) {
    return null;
  }

  const driveFileId = extractGoogleDriveFileId(safeUrl);
  if (driveFileId) {
    return {
      kind: "gdrive",
      rawUrl: safeUrl,
      previewUrl: `https://drive.google.com/file/d/${driveFileId}/preview`,
      openUrl: `https://drive.google.com/file/d/${driveFileId}/view`,
      downloadUrl: `https://drive.google.com/uc?export=download&id=${driveFileId}`,
      driveFileId,
    };
  }

  let pathname = "";
  try {
    pathname = new URL(safeUrl, "https://local.invalid").pathname.toLowerCase();
  } catch {
    pathname = safeUrl.toLowerCase();
  }

  const isDirectPdf =
    pathname.endsWith(".pdf")
    || (pathname.includes("/storage/v1/object/public/")
      && (pathname.includes(".pdf") || pathname.includes("/docs/")));

  if (isDirectPdf) {
    return {
      kind: "direct_pdf",
      rawUrl: safeUrl,
      previewUrl: safeUrl,
      openUrl: safeUrl,
      downloadUrl: safeUrl,
    };
  }

  return {
    kind: "external",
    rawUrl: safeUrl,
    previewUrl: safeUrl,
    openUrl: safeUrl,
    downloadUrl: safeUrl,
  };
}
