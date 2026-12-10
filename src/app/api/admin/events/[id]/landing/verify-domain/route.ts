import dns from "node:dns/promises";
import { NextResponse } from "next/server";
import { authorizeEventPortalApi } from "@/lib/server/admin-api";
import { normalizeCustomDomain } from "@/lib/landing/slug";
import { getPlatformRootHosts } from "@/lib/server/event-origin";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXPECTED_CNAME = "cname.vercel-dns.com";
const EXPECTED_A_RECORD = "76.76.21.21";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function isVercelCnameTarget(target: string): boolean {
  const normalized = target.trim().toLowerCase().replace(/\.$/, "");
  return (
    normalized === "cname.vercel-dns.com"
    || normalized.endsWith(".vercel-dns.com")
    || normalized.endsWith(".vercel-dns-017.com")
    || normalized.endsWith(".vercel-dns-016.com")
    || normalized.endsWith(".vercel.app")
  );
}

function isVercelARecord(ip: string): boolean {
  const normalized = ip.trim();
  return normalized === EXPECTED_A_RECORD || normalized.startsWith("216.198.79.");
}

async function checkVercelDomainStatus(domain: string): Promise<{
  checked: boolean;
  configured: boolean;
  verified: boolean;
  note?: string;
}> {
  const token = process.env.VERCEL_API_TOKEN?.trim();
  const projectId = process.env.VERCEL_PROJECT_ID?.trim();
  if (!token || !projectId) {
    return {
      checked: false,
      configured: false,
      verified: false,
      note: "Chưa cấu hình VERCEL_API_TOKEN/VERCEL_PROJECT_ID — hãy thêm tên miền thủ công trong Vercel Project Settings → Domains.",
    };
  }

  const teamId = process.env.VERCEL_TEAM_ID?.trim();
  const teamQuery = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  const url = `https://api.vercel.com/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(domain)}${teamQuery}`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (res.status === 404) {
      return {
        checked: true,
        configured: false,
        verified: false,
        note: "Tên miền chưa được thêm vào Vercel Project Domains.",
      };
    }
    if (!res.ok) {
      return {
        checked: true,
        configured: false,
        verified: false,
        note: `Không kiểm tra được trạng thái Vercel (HTTP ${res.status}).`,
      };
    }
    const json = (await res.json().catch(() => null)) as { verified?: boolean } | null;
    return {
      checked: true,
      configured: true,
      verified: Boolean(json?.verified),
      note: json?.verified
        ? "Đã xác thực trên Vercel và sẵn sàng cấp chứng chỉ SSL."
        : "Đã thêm trên Vercel nhưng đang chờ xác thực DNS.",
    };
  } catch {
    return {
      checked: false,
      configured: false,
      verified: false,
      note: "Không thể kết nối tới Vercel API.",
    };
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

  const body = (await request.json().catch(() => ({}))) as { domain?: string | null } | null;

  const { data: eventRow, error: eventErr } = await auth.service
    .from("events")
    .select("id, custom_domain, landing_status, landing_enabled")
    .eq("id", eventId)
    .maybeSingle();

  if (eventErr) {
    return NextResponse.json({ ok: false, error: eventErr.message }, { status: 500 });
  }
  if (!eventRow) {
    return NextResponse.json({ ok: false, error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const rawDomain = body?.domain !== undefined ? body.domain : eventRow.custom_domain;
  const normalized = normalizeCustomDomain(rawDomain, {
    platformHosts: [...getPlatformRootHosts()],
    allowLocalhostSubdomain: process.env.NODE_ENV !== "production",
  });

  if (!normalized.ok) {
    return NextResponse.json({ ok: false, error: normalized.error }, { status: 400 });
  }
  if (!normalized.domain) {
    return NextResponse.json({ ok: false, error: "Chưa nhập tên miền tùy chỉnh để kiểm tra." }, { status: 400 });
  }

  const domain = normalized.domain;
  const isApex = domain.split(".").length === 2;

  const cnameRecords: string[] = [];
  const aRecords: string[] = [];
  let dnsError: string | null = null;

  try {
    const cnames = await dns.resolveCname(domain);
    cnameRecords.push(...cnames);
  } catch {
    // Domain may use A records (apex) or not have CNAME yet
  }

  try {
    const ips = await dns.resolve4(domain);
    aRecords.push(...ips);
  } catch (err) {
    if (cnameRecords.length === 0) {
      dnsError = err instanceof Error ? err.message : "Không tìm thấy bản ghi DNS";
    }
  }

  const hasValidCname = cnameRecords.some(isVercelCnameTarget);
  const hasValidA = aRecords.some(isVercelARecord);
  const dnsValid = hasValidCname || hasValidA;

  const vercel = await checkVercelDomainStatus(domain);
  const sslReady = dnsValid && (vercel.checked ? vercel.verified : true);

  let message: string;
  if (!dnsValid) {
    message = isApex
      ? `Chưa thấy bản ghi A trỏ về ${EXPECTED_A_RECORD} (hoặc CNAME ${EXPECTED_CNAME}).`
      : `Chưa thấy bản ghi CNAME của ${domain} trỏ về ${EXPECTED_CNAME}.`;
  } else if (vercel.checked && !vercel.configured) {
    message = `DNS đã trỏ đúng về Vercel, nhưng cần thêm "${domain}" trong Vercel Project → Settings → Domains.`;
  } else if (eventRow.landing_status !== "published" || !eventRow.landing_enabled) {
    message = "DNS đã trỏ đúng! Hãy bấm Xuất bản (Publish) trang sự kiện để khách truy cập được.";
  } else {
    message = `Tên miền ${domain} đã trỏ DNS đúng và sẵn sàng hoạt động.`;
  }

  return NextResponse.json({
    ok: true,
    domain,
    isApex,
    dnsValid,
    records: {
      cname: cnameRecords,
      a: aRecords,
      error: dnsError,
    },
    expected: {
      type: isApex ? "A" : "CNAME",
      host: isApex ? "@" : domain.split(".")[0],
      value: isApex ? EXPECTED_A_RECORD : EXPECTED_CNAME,
      cname: EXPECTED_CNAME,
      a: EXPECTED_A_RECORD,
    },
    vercel,
    sslReady,
    published: eventRow.landing_status === "published" && !!eventRow.landing_enabled,
    message,
  });
}
