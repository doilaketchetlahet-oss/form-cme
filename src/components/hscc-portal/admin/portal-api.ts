import { supabase } from "@/lib/supabase";

export class PortalApiError extends Error {
  status: number;
  code?: string;
  payload?: unknown;

  constructor(message: string, status: number, code?: string, payload?: unknown) {
    super(message);
    this.name = "PortalApiError";
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

export async function getPortalAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new PortalApiError(
      "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
      401,
      "UNAUTHORIZED",
    );
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function portalFetchJson<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const authHeaders = await getPortalAuthHeaders();
  const headers = new Headers(init?.headers);
  if (!headers.has("Authorization")) {
    headers.set("Authorization", authHeaders.Authorization);
  }
  if (
    init?.body !== undefined &&
    typeof init.body === "string" &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers,
      cache: init?.cache ?? "no-store",
    });
  } catch (error) {
    throw new PortalApiError(
      error instanceof Error
        ? `Không kết nối được tới máy chủ: ${error.message}`
        : "Không kết nối được tới máy chủ.",
      0,
      "NETWORK_ERROR",
    );
  }

  const parsed = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  const errorMessage =
    (typeof parsed?.error === "string" && parsed.error.trim()) ||
    (typeof parsed?.message === "string" && parsed.message.trim()) ||
    null;
  const errorCode =
    typeof parsed?.code === "string" && parsed.code.trim()
      ? parsed.code.trim()
      : undefined;

  if (!res.ok) {
    throw new PortalApiError(
      errorMessage ?? `Yêu cầu thất bại (HTTP ${res.status}).`,
      res.status,
      errorCode,
      parsed,
    );
  }

  if (parsed && parsed.ok === false) {
    throw new PortalApiError(
      errorMessage ?? "Máy chủ trả về lỗi không xác định.",
      res.status,
      errorCode,
      parsed,
    );
  }

  return parsed as T;
}

export async function uploadPortalAsset(
  eventId: string,
  file: File,
  slot = "section",
): Promise<string> {
  const authHeaders = await getPortalAuthHeaders();
  const formData = new FormData();
  formData.append("file", file);
  formData.append("slot", slot);

  let res: Response;
  try {
    res = await fetch(
      `/api/admin/events/${encodeURIComponent(eventId)}/landing/assets`,
      {
        method: "POST",
        headers: authHeaders,
        body: formData,
      },
    );
  } catch (error) {
    throw new PortalApiError(
      error instanceof Error
        ? `Không tải được tệp lên máy chủ: ${error.message}`
        : "Không tải được tệp lên máy chủ.",
      0,
      "NETWORK_ERROR",
    );
  }

  const parsed = (await res.json().catch(() => null)) as {
    ok?: boolean;
    url?: string;
    error?: string;
    code?: string;
  } | null;

  if (!res.ok || !parsed?.ok || typeof parsed.url !== "string" || !parsed.url) {
    throw new PortalApiError(
      parsed?.error ?? `Tải tệp lên thất bại (HTTP ${res.status}).`,
      res.status,
      parsed?.code,
      parsed,
    );
  }

  return parsed.url;
}
