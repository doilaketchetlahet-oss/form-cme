import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type AdminApiRole = "owner" | "admin" | "viewer";
export type EventMemberRole = "manager" | "viewer";

export type EventPortalCapability =
  | "read"
  | "write_content"
  | "manage_forms_payos"
  | "reconcile_payments"
  | "manage_members";

export type AdminApiAuth = {
  userId: string;
  email: string;
  role: AdminApiRole;
  service: SupabaseClient;
};

export type EventPortalAuth = {
  userId: string;
  email: string;
  globalRole: AdminApiRole | null;
  eventRole: "owner" | "admin" | "manager" | "viewer";
  isGlobalAdmin: boolean;
  canWriteContent: boolean;
  canManageFormsPayos: boolean;
  canReconcilePayments: boolean;
  canManageMembers: boolean;
  service: SupabaseClient;
};

export type AdminApiAuthError = {
  error: string;
  status: number;
};

export type EventAssignmentSummary = {
  eventId: string;
  eventName: string;
  eventSlug: string | null;
  role: EventMemberRole;
};

export type AuthenticatedUserAccess = {
  userId: string;
  email: string;
  globalRole: AdminApiRole | null;
  isGlobalAdmin: boolean;
  isOwner: boolean;
  canManageForms: boolean;
  canAccessPrizeDraw: boolean;
  setupRequired: boolean;
  eventAssignments: EventAssignmentSummary[];
  service: SupabaseClient;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingTableError(err: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === "42P01" || err.code === "PGRST205") return true;
  const msg = (err.message ?? "").toLowerCase();
  return msg.includes("does not exist") || msg.includes("could not find the table");
}

async function authenticateBearerUser(
  request: Request,
): Promise<{ userId: string; email: string; service: SupabaseClient } | AdminApiAuthError> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    return { error: "Thiếu cấu hình Supabase server.", status: 500 };
  }

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return { error: "Bạn cần đăng nhập.", status: 401 };

  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  const userId = userData.user?.id?.trim() || "";
  const email = userData.user?.email?.trim().toLowerCase();
  if (userError || !email) {
    return { error: "Phiên đăng nhập không hợp lệ.", status: 401 };
  }

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return { userId, email, service };
}

/**
 * Authenticate a global admin API request (`admin_members`) and return a strict
 * service-role client. Never falls back to anon key or event-scoped members.
 */
export async function authorizeAdminApi(
  request: Request,
  writable = false,
  requiredTool?: "prize-draw",
): Promise<AdminApiAuth | AdminApiAuthError> {
  const identity = await authenticateBearerUser(request);
  if ("error" in identity) return identity;
  const { userId, email, service } = identity;

  const { data: member, error: memberError } = await service
    .from("admin_members")
    .select("*")
    .ilike("email", email)
    .eq("active", true)
    .maybeSingle();

  if (memberError) return { error: memberError.message, status: 500 };
  const role = member?.role as AdminApiRole | undefined;
  if (!role || !member?.active) return { error: "Tài khoản chưa được cấp quyền quản trị.", status: 403 };
  if (requiredTool === "prize-draw" && member.prize_draw_enabled !== true) {
    return { error: "Tài khoản chưa được cấp quyền Vòng quay nhận quà.", status: 403 };
  }
  if (writable && role === "viewer") {
    return { error: "Tài khoản chỉ có quyền xem.", status: 403 };
  }

  return { userId, email, role, service };
}

/**
 * Authenticate an event-portal API request for EITHER a global `admin_members` user
 * OR a per-event `event_members` user assigned to `eventId`.
 *
 * Scoped event `manager` can read and edit portal content (design, /dang-ky card,
 * speakers, session groups, schedule, media assets, domain verification) and view/export
 * registrations — but is strictly blocked (`403`) from editing registration forms & PayOS,
 * reconciling/confirming payments, or managing member permissions.
 */
export async function authorizeEventPortalApi(
  request: Request,
  eventId: string,
  capability: EventPortalCapability = "read",
): Promise<EventPortalAuth | AdminApiAuthError> {
  if (!UUID_RE.test(eventId)) {
    return { error: "ID sự kiện không hợp lệ.", status: 400 };
  }

  const identity = await authenticateBearerUser(request);
  if ("error" in identity) return identity;
  const { userId, email, service } = identity;

  // 1. Check global admin_members first
  const { data: globalMember, error: globalError } = await service
    .from("admin_members")
    .select("role, active")
    .ilike("email", email)
    .eq("active", true)
    .maybeSingle();

  if (globalError && !isMissingTableError(globalError)) {
    return { error: globalError.message, status: 500 };
  }

  const globalRole = (globalMember?.active ? globalMember.role : null) as AdminApiRole | null;
  if (globalRole) {
    const canWrite = globalRole === "owner" || globalRole === "admin";
    const isOwner = globalRole === "owner";

    if (capability === "manage_members" && !isOwner) {
      return { error: "Chỉ Chủ sở hữu hệ thống mới có quyền phân quyền sự kiện.", status: 403 };
    }
    if (
      (capability === "write_content" ||
        capability === "manage_forms_payos" ||
        capability === "reconcile_payments") &&
      !canWrite
    ) {
      return { error: "Tài khoản chỉ có quyền xem.", status: 403 };
    }

    return {
      userId,
      email,
      globalRole,
      eventRole: globalRole,
      isGlobalAdmin: true,
      canWriteContent: canWrite,
      canManageFormsPayos: canWrite,
      canReconcilePayments: canWrite,
      canManageMembers: isOwner,
      service,
    };
  }

  // 2. Fall back to per-event `event_members` assignment for this exact eventId
  const { data: eventMember, error: eventErr } = await service
    .from("event_members")
    .select("role, active")
    .eq("event_id", eventId)
    .ilike("email", email)
    .eq("active", true)
    .maybeSingle();

  if (eventErr) {
    if (isMissingTableError(eventErr)) {
      return { error: "Tài khoản chưa được cấp quyền quản trị sự kiện này.", status: 403 };
    }
    return { error: eventErr.message, status: 500 };
  }

  const eventMemberRole = (eventMember?.active ? eventMember.role : null) as EventMemberRole | null;
  if (!eventMemberRole) {
    return { error: "Tài khoản không có quyền truy cập sự kiện này.", status: 403 };
  }

  const canWriteContent = eventMemberRole === "manager";

  if (capability === "manage_members") {
    return { error: "Chỉ Chủ sở hữu hệ thống mới có quyền phân quyền sự kiện.", status: 403 };
  }
  if (capability === "manage_forms_payos") {
    return {
      error: "Tài khoản quản trị sự kiện tạm thời không được phép chỉnh sửa Biểu mẫu & PayOS.",
      status: 403,
    };
  }
  if (capability === "reconcile_payments") {
    return {
      error: "Tài khoản quản trị sự kiện tạm thời không được phép duyệt hoặc đối soát thanh toán.",
      status: 403,
    };
  }
  if (capability === "write_content" && !canWriteContent) {
    return { error: "Tài khoản chỉ có quyền xem sự kiện này.", status: 403 };
  }

  return {
    userId,
    email,
    globalRole: null,
    eventRole: eventMemberRole,
    isGlobalAdmin: false,
    canWriteContent,
    canManageFormsPayos: false,
    canReconcilePayments: false,
    canManageMembers: false,
    service,
  };
}

/**
 * Resolve complete admin + per-event access profile for the currently logged-in user
 * (used by `/api/admin/my-access` and `AdminAccessProvider`).
 */
export async function loadAuthenticatedUserAccess(
  request: Request,
): Promise<AuthenticatedUserAccess | AdminApiAuthError> {
  const identity = await authenticateBearerUser(request);
  if ("error" in identity) return identity;
  const { userId, email, service } = identity;

  const { data: globalMember, error: globalErr } = await service
    .from("admin_members")
    .select("*")
    .ilike("email", email)
    .eq("active", true)
    .maybeSingle();

  if (globalErr) {
    if (isMissingTableError(globalErr)) {
      return {
        userId,
        email,
        globalRole: "owner",
        isGlobalAdmin: true,
        isOwner: true,
        canManageForms: true,
        canAccessPrizeDraw: false,
        setupRequired: true,
        eventAssignments: [],
        service,
      };
    }
    return { error: globalErr.message, status: 500 };
  }

  // Check if admin_members table exists but has zero active members (fresh install bootstrap)
  if (!globalMember?.active) {
    const { count: activeCount } = await service
      .from("admin_members")
      .select("id", { count: "exact", head: true })
      .eq("active", true);
    if ((activeCount ?? 0) === 0) {
      return {
        userId,
        email,
        globalRole: "owner",
        isGlobalAdmin: true,
        isOwner: true,
        canManageForms: true,
        canAccessPrizeDraw: false,
        setupRequired: true,
        eventAssignments: [],
        service,
      };
    }
  }

  const globalRole = (globalMember?.active ? globalMember.role : null) as AdminApiRole | null;

  // Load any active per-event assignments for this email
  const eventAssignments: EventAssignmentSummary[] = [];
  const { data: eventRows, error: eventErr } = await service
    .from("event_members")
    .select("event_id, role, events:event_id ( id, name, slug )")
    .ilike("email", email)
    .eq("active", true)
    .order("created_at", { ascending: true });

  if (!eventErr && Array.isArray(eventRows)) {
    for (const row of eventRows as Array<Record<string, unknown>>) {
      const evId = typeof row.event_id === "string" ? row.event_id : "";
      const role = row.role === "manager" || row.role === "viewer" ? row.role : null;
      if (!evId || !role) continue;
      const joined = Array.isArray(row.events)
        ? (row.events[0] as Record<string, unknown> | undefined)
        : (row.events as Record<string, unknown> | null | undefined);
      eventAssignments.push({
        eventId: evId,
        eventName: typeof joined?.name === "string" && joined.name.trim() ? joined.name : "Sự kiện",
        eventSlug: typeof joined?.slug === "string" ? joined.slug : null,
        role,
      });
    }
  } else if (eventErr && !isMissingTableError(eventErr)) {
    return { error: eventErr.message, status: 500 };
  }

  const isGlobalAdmin = globalRole !== null;
  const isOwner = globalRole === "owner";
  const canManageForms = globalRole === "owner" || globalRole === "admin";

  return {
    userId,
    email,
    globalRole,
    isGlobalAdmin,
    isOwner,
    canManageForms,
    canAccessPrizeDraw: globalMember?.prize_draw_enabled === true,
    setupRequired: false,
    eventAssignments,
    service,
  };
}
