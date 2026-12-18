"use client";

import { useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { IdCard, Loader2, Play } from "lucide-react";
import type { EventGamePlayer, IdentityMode, SafeEventGameStation } from "@/lib/event-games/types";
import {
  EventGameApiError,
  GoldButton,
  eventGameApiPath,
  eventGameFetch,
  storeEventGameToken,
} from "./EventGameThemeShell";

export type JoinResponse = {
  ok?: boolean;
  needsProfile?: boolean;
  message?: string;
  player?: EventGamePlayer;
  token?: string;
  stations?: SafeEventGameStation[];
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
  ctaLabel?: string;
  onJoined: (result: { player: EventGamePlayer; token: string | null; stations?: SafeEventGameStation[] }) => void;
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
  ctaLabel = "BẮT ĐẦU CHƠI",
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

  const showProfile = identityMode === "open" || needsProfile;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || disabledReason) return;
    const employeeCode = code.trim().toUpperCase();
    if (!employeeCode) {
      setError(`Vui lòng nhập ${identityLabel || "mã định danh"}.`);
      return;
    }
    if (showProfile && needsProfile && !fullName.trim() && identityMode !== "open") {
      setError("Vui lòng nhập Họ và tên để tham gia.");
      return;
    }
    if (showProfile && requireDepartment && !department.trim()) {
      setError("Vui lòng nhập Phòng ban.");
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
      onJoined({ player: data.player, token: data.token ?? null, stations: data.stations });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể kết nối, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.form
      onSubmit={submit}
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      className="mt-5 flex flex-col gap-4"
      data-testid="employee-login"
      noValidate
    >
      <div className="text-center">
        {badge ? (
          <span className="inline-block rounded-full border border-[color:var(--eg-frame)] bg-black/25 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-[color:var(--eg-gold)]">
            {badge}
          </span>
        ) : null}
        {title ? (
          <h1
            className="mt-3 text-[28px] font-black leading-tight text-[color:var(--eg-gold)] drop-shadow-[0_2px_0_rgba(0,0,0,0.35)]"
            style={{ textWrap: "balance" }}
          >
            {title}
          </h1>
        ) : null}
        {subtitle ? (
          <p className="mx-auto mt-2 max-w-[34ch] text-sm text-[color:var(--eg-ivory)]/90">{subtitle}</p>
        ) : null}
      </div>

      {rules && rules.length > 0 ? (
        <ul className="space-y-2 rounded-2xl border border-[color:var(--eg-frame)] bg-black/20 p-4 text-sm text-[color:var(--eg-ivory)]">
          {rules.map((rule, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[color:var(--eg-gold)] text-[11px] font-black text-[color:var(--eg-on-gold)]">
                {i + 1}
              </span>
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="rounded-[24px] bg-[color:var(--eg-surface)] p-4 text-[color:var(--eg-surface-text)] shadow-[0_20px_40px_-20px_rgba(0,0,0,0.6)]">
        <label className="block text-xs font-bold uppercase tracking-wide opacity-75" htmlFor="eg-code">
          {identityLabel || "Mã định danh (Mã nhân viên)"}
        </label>
        <div className="mt-1.5 flex items-center gap-2 rounded-xl border-2 border-black/10 bg-white px-3 focus-within:border-[color:var(--eg-accent)]">
          <IdCard size={18} className="shrink-0 opacity-50" />
          <input
            id="eg-code"
            name="employeeCode"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setError(null);
            }}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
            placeholder={identityPlaceholder || "VD: MDT1234"}
            className="h-12 w-full min-w-0 bg-transparent text-lg font-bold uppercase tracking-wider text-[#111827] outline-none placeholder:font-medium placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400"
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
              className="overflow-hidden"
            >
              {identityMode !== "open" ? (
                <p
                  className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
                  data-testid="needs-profile-note"
                >
                  {profileNote || "Mã chưa có trong danh sách sẵn — nhập họ tên để tham gia và BTC đối chiếu"}
                </p>
              ) : null}
              <label className="mt-3 block text-xs font-bold uppercase tracking-wide opacity-75" htmlFor="eg-name">
                Họ và tên <span className="text-red-600">*</span>
              </label>
              <input
                id="eg-name"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setError(null);
                }}
                autoComplete="name"
                placeholder="Nguyễn Văn A"
                className="mt-1.5 h-12 w-full rounded-xl border-2 border-black/10 bg-white px-3 text-base font-semibold text-[#111827] outline-none placeholder:text-slate-400 focus:border-[color:var(--eg-accent)]"
                data-testid="full-name-input"
              />
              <label className="mt-3 block text-xs font-bold uppercase tracking-wide opacity-75" htmlFor="eg-dept">
                Phòng ban {requireDepartment ? <span className="text-red-600">*</span> : <span className="font-medium normal-case opacity-70">(không bắt buộc)</span>}
              </label>
              <input
                id="eg-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                autoComplete="organization-title"
                placeholder="VD: Sales miền Nam"
                className="mt-1.5 h-12 w-full rounded-xl border-2 border-black/10 bg-white px-3 text-base font-semibold text-[#111827] outline-none placeholder:text-slate-400 focus:border-[color:var(--eg-accent)]"
                data-testid="department-input"
              />
            </motion.div>
          ) : null}
        </AnimatePresence>

        {error ? (
          <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert" data-testid="login-error">
            {error}
          </p>
        ) : null}
        {disabledReason ? (
          <p className="mt-3 rounded-xl bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">{disabledReason}</p>
        ) : null}
      </div>

      <GoldButton type="submit" disabled={busy || !!disabledReason} testId="join-submit">
        {busy ? <Loader2 size={20} className="animate-spin" /> : <Play size={20} fill="currentColor" />}
        {ctaLabel}
      </GoldButton>
    </motion.form>
  );
}
