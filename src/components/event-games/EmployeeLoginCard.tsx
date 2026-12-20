"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { IdCard, Loader2, Play } from "lucide-react";
import type { EventGameAttempt, EventGamePlayer, IdentityMode, SafeEventGameStation } from "@/lib/event-games/types";
import {
  EventGameApiError,
  GoldButton,
  calmCopy,
  eventGameApiPath,
  eventGameFetch,
  formatEventLabel,
  readSavedEmployeeIdentity,
  storeEventGameToken,
  storeSavedEmployeeIdentity,
} from "./EventGameThemeShell";

export type JoinResponse = {
  ok?: boolean;
  needsProfile?: boolean;
  message?: string;
  player?: EventGamePlayer;
  token?: string;
  stations?: SafeEventGameStation[];
  attempts?: EventGameAttempt[];
};

export type EmployeeLoginCardProps = {
  slug: string;
  identityMode: IdentityMode;
  identityLabel?: string | null;
  identityPlaceholder?: string | null;
  requireDepartment?: boolean;
  /** Badge e.g. "GAME 1". */
  badge?: string | null;
  title?: string | null;
  subtitle?: string | null;
  rules?: string[];
  disabledReason?: string | null;
  /** Shows a live auto-open indicator while waiting for MC to open the campaign. */
  waitingLive?: boolean;
  ctaLabel?: string;
  onJoined: (result: {
    player: EventGamePlayer;
    token: string | null;
    stations?: SafeEventGameStation[];
    attempts?: EventGameAttempt[];
  }) => void;
};

export function EmployeeLoginCard({
  slug,
  identityMode,
  identityLabel,
  identityPlaceholder,
  requireDepartment = false,
  badge,
  title,
  subtitle,
  rules,
  disabledReason,
  waitingLive = false,
  ctaLabel = "Bắt đầu chơi",
  onJoined,
}: EmployeeLoginCardProps) {
  const reduce = useReducedMotion();
  const [code, setCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [department, setDepartment] = useState("");
  const [needsProfile, setNeedsProfile] = useState(identityMode === "open");
  const [profileNote, setProfileNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hydratedSlugRef = useRef<string | null>(null);

  // Restore remembered employee code/profile on this phone so refresh never wipes it.
  useEffect(() => {
    if (!slug || hydratedSlugRef.current === slug) return;
    hydratedSlugRef.current = slug;
    const saved = readSavedEmployeeIdentity(slug);
    if (!saved) return;
    queueMicrotask(() => {
      setCode((prev) => prev || saved.employeeCode);
      setFullName((prev) => prev || saved.fullName || "");
      setDepartment((prev) => prev || saved.department || "");
    });
  }, [slug]);

  function persistDraft(nextCode: string, nextName: string, nextDept: string) {
    const normalized = nextCode.trim().toUpperCase();
    if (!normalized) {
      storeSavedEmployeeIdentity(slug, null, { updateGlobal: false });
      return;
    }
    storeSavedEmployeeIdentity(
      slug,
      { employeeCode: normalized, fullName: nextName, department: nextDept },
      { updateGlobal: false },
    );
  }

  const showProfile = identityMode === "open" || needsProfile;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || disabledReason) return;
    const employeeCode = code.trim().toUpperCase();
    if (!employeeCode) {
      setError(`Vui lòng nhập ${identityLabel || "mã định danh"}`);
      return;
    }
    if (showProfile && needsProfile && !fullName.trim() && identityMode !== "open") {
      setError("Vui lòng nhập họ và tên để tham gia");
      return;
    }
    if (showProfile && requireDepartment && !department.trim()) {
      setError("Vui lòng nhập phòng ban");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, string> = { employeeCode };
      if (fullName.trim()) body.fullName = fullName.trim();
      if (department.trim()) body.department = department.trim();
      let data: JoinResponse;
      try {
        data = await eventGameFetch<JoinResponse>(slug, eventGameApiPath(slug, "/join"), { body });
      } catch (err) {
        if (err instanceof EventGameApiError && err.data?.needsProfile) {
          data = err.data as JoinResponse;
        } else {
          throw err;
        }
      }
      if (data.needsProfile || !data.player) {
        setNeedsProfile(true);
        setProfileNote(
          data.message ||
            "Mã chưa có trong danh sách sẵn — nhập họ tên để tham gia và BTC đối chiếu",
        );
        if (data.needsProfile && fullName.trim()) {
          setError(data.message || "Vui lòng bổ sung thông tin để tham gia.");
        }
        return;
      }
      storeEventGameToken(slug, data.token ?? null);
      storeSavedEmployeeIdentity(slug, {
        employeeCode: data.player.employee_code || employeeCode,
        fullName: data.player.full_name || fullName.trim(),
        department: data.player.department || department.trim(),
      });
      onJoined({
        player: data.player,
        token: data.token ?? null,
        stations: data.stations,
        attempts: data.attempts,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể kết nối, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.form
      onSubmit={submit}
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="mt-5 flex flex-col gap-4"
      data-testid="employee-login"
      noValidate
    >
      <div className="text-center">
        {badge ? (
          <span className="inline-block rounded-lg border border-[color:var(--eg-frame)] bg-black/20 px-3 py-1 text-xs font-medium tracking-[0.02em] text-[color:var(--eg-gold)]">
            {formatEventLabel(badge, badge)}
          </span>
        ) : null}
        {title ? (
          <h1
            className="mt-3 text-2xl font-semibold leading-tight text-[color:var(--eg-ivory)] sm:text-[26px]"
            style={{ textWrap: "balance" }}
          >
            {title}
          </h1>
        ) : null}
        {subtitle ? (
          <p className="mx-auto mt-2 max-w-[34ch] text-sm text-[color:var(--eg-ivory)]/85">{calmCopy(subtitle)}</p>
        ) : null}
      </div>

      {rules && rules.length > 0 ? (
        <ul className="space-y-2.5 rounded-2xl border border-[color:var(--eg-frame)] bg-black/20 p-4 text-sm text-[color:var(--eg-ivory)]">
          {rules.map((rule, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[color:var(--eg-gold)] text-xs font-semibold tabular-nums text-[color:var(--eg-on-gold)]">
                {i + 1}
              </span>
              <span className="leading-snug">{calmCopy(rule)}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="rounded-2xl border border-amber-200/35 bg-[color:var(--eg-surface)] p-4 text-[color:var(--eg-surface-text)] shadow-[0_2px_10px_rgba(0,0,0,0.16)] sm:p-5">
        <label className="block text-xs font-medium text-[#5c3a21]" htmlFor="eg-code">
          {identityLabel || "Mã định danh (Mã nhân viên)"}
        </label>
        <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-stone-300/80 bg-white px-3 transition-[border-color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-within:border-[color:var(--eg-accent)] focus-within:ring-2 focus-within:ring-[color:var(--eg-accent)]/25">
          <IdCard size={17} strokeWidth={1.75} className="shrink-0 text-stone-400" />
          <input
            id="eg-code"
            name="employeeCode"
            value={code}
            onChange={(e) => {
              const next = e.target.value.toUpperCase();
              setCode(next);
              persistDraft(next, fullName, department);
              setError(null);
            }}
            autoComplete="username"
            autoCapitalize="characters"
            enterKeyHint="go"
            spellCheck={false}
            inputMode="text"
            placeholder={identityPlaceholder || "VD: MDT1234"}
            className="h-12 w-full min-w-0 bg-transparent text-base font-semibold uppercase tracking-wide text-stone-900 outline-none placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-stone-400"
            data-testid="employee-code-input"
          />
        </div>

        <AnimatePresence initial={false}>
          {showProfile ? (
            <motion.div
              key="profile"
              initial={reduce ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={reduce ? undefined : { height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              {identityMode !== "open" ? (
                <p
                  className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
                  data-testid="needs-profile-note"
                >
                  {profileNote || "Mã chưa có trong danh sách sẵn — nhập họ tên để tham gia và BTC đối chiếu"}
                </p>
              ) : null}
              <label className="mt-3 block text-xs font-medium text-[#5c3a21]" htmlFor="eg-name">
                Họ và tên <span className="text-red-600">*</span>
              </label>
              <input
                id="eg-name"
                value={fullName}
                onChange={(e) => {
                  const next = e.target.value;
                  setFullName(next);
                  persistDraft(code, next, department);
                  setError(null);
                }}
                autoComplete="name"
                enterKeyHint="next"
                placeholder="Nguyễn Văn A"
                className="mt-1.5 h-12 w-full rounded-xl border border-stone-300/80 bg-white px-3 text-base font-medium text-stone-900 outline-none transition-[border-color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] placeholder:text-stone-400 focus:border-[color:var(--eg-accent)] focus:ring-2 focus:ring-[color:var(--eg-accent)]/25"
                data-testid="full-name-input"
              />
              <label className="mt-3 block text-xs font-medium text-[#5c3a21]" htmlFor="eg-dept">
                Phòng ban {requireDepartment ? <span className="text-red-600">*</span> : <span className="font-normal text-stone-500">(không bắt buộc)</span>}
              </label>
              <input
                id="eg-dept"
                value={department}
                onChange={(e) => {
                  const next = e.target.value;
                  setDepartment(next);
                  persistDraft(code, fullName, next);
                }}
                autoComplete="organization-title"
                enterKeyHint="go"
                placeholder="VD: Sales miền Nam"
                className="mt-1.5 h-12 w-full rounded-xl border border-stone-300/80 bg-white px-3 text-base font-medium text-stone-900 outline-none transition-[border-color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] placeholder:text-stone-400 focus:border-[color:var(--eg-accent)] focus:ring-2 focus:ring-[color:var(--eg-accent)]/25"
                data-testid="department-input"
              />
            </motion.div>
          ) : null}
        </AnimatePresence>

        {error ? (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700" role="alert" data-testid="login-error">
            {error}
          </p>
        ) : null}
        {disabledReason ? (
          <div
            className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/90 px-3 py-2.5 text-sm font-medium text-amber-950"
            data-testid="login-waiting-notice"
          >
            <div className="flex items-start gap-2">
              {waitingLive ? (
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-500 ${reduce ? "" : "animate-pulse"}`}
                  aria-hidden
                />
              ) : null}
              <div className="min-w-0">
                <p>{disabledReason}</p>
                {waitingLive ? (
                  <p className="mt-0.5 text-xs font-normal text-amber-900/80">
                    Màn hình tự động cập nhật khi MC mở — bạn có thể nhập sẵn mã định danh, không cần tải lại trang.
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <GoldButton type="submit" disabled={busy || !!disabledReason} testId="join-submit">
        {busy ? <Loader2 size={18} strokeWidth={1.75} className="animate-spin" /> : <Play size={18} strokeWidth={1.75} fill="currentColor" />}
        {ctaLabel}
      </GoldButton>
    </motion.form>
  );
}
