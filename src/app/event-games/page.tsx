"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, QrCode, Trophy } from "lucide-react";
import {
  EventGameThemeShell,
  GoldButton,
  useIsShortEventGamesHost,
} from "@/components/event-games/EventGameThemeShell";
import { buildEventGameInternalHref } from "@/lib/event-games/urls";

export default function EventGamesEntryPage() {
  const router = useRouter();
  const shortHost = useIsShortEventGamesHost();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if (!clean || clean.length < 3) {
      setError("Vui lòng nhập mã sự kiện hợp lệ (ví dụ: YEP-2027)");
      return;
    }
    router.push(buildEventGameInternalHref(clean, "", shortHost));
  }

  return (
    <EventGameThemeShell
      slug=""
      theme={null}
      campaignTitle="Mini-game sự kiện"
      eventLabel="Sân chơi tương tác"
      showHubLink={false}
      showLeaderboardLink={false}
    >
      <form onSubmit={submit} className="my-auto flex flex-col gap-5 py-10" noValidate>
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[color:var(--eg-frame)] bg-black/28 text-[color:var(--eg-gold)]">
            <Trophy size={26} strokeWidth={1.75} />
          </div>
          <h1 className="mt-4 text-2xl font-semibold text-[color:var(--eg-ivory)]">
            Tham gia Mini-game
          </h1>
          <p className="mx-auto mt-2 max-w-[32ch] text-sm text-[color:var(--eg-ivory)]/80">
            Quét mã QR tại sự kiện hoặc nhập mã chương trình bên dưới để bắt đầu
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200/35 bg-[color:var(--eg-surface)] p-4 text-[color:var(--eg-surface-text)] shadow-[0_2px_10px_rgba(0,0,0,0.16)] sm:p-5">
          <label className="block text-xs font-medium text-[#5c3a21]" htmlFor="eg-campaign-code">
            Mã chương trình
          </label>
          <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-stone-300/80 bg-white px-3 transition-[border-color,box-shadow] duration-150 focus-within:border-[color:var(--eg-accent)] focus-within:ring-2 focus-within:ring-[color:var(--eg-accent)]/25">
            <QrCode size={17} strokeWidth={1.75} className="shrink-0 text-stone-400" />
            <input
              id="eg-campaign-code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                setError(null);
              }}
              autoCapitalize="characters"
              enterKeyHint="go"
              spellCheck={false}
              placeholder="VD: YEP-2027"
              className="h-12 w-full min-w-0 bg-transparent text-base font-semibold uppercase tracking-wide text-stone-900 outline-none placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-stone-400"
              data-testid="entry-campaign-code"
            />
          </div>
          {error ? (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <GoldButton type="submit" testId="entry-submit">
          Vào chơi <ArrowRight size={18} strokeWidth={1.75} />
        </GoldButton>
      </form>
    </EventGameThemeShell>
  );
}
