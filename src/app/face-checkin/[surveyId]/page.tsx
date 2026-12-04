"use client";
import { useEffect, useState } from "react";
import { VIPFaceCheckin } from "@/components/ekyc/VIPFaceCheckin";
import { PinGate } from "@/components/ui/PinGate";
import { supabase } from "@/lib/supabase";
import { recordGeneralCheckin, recordSessionCheckin } from "@/lib/session-checkin-client";
import { normalizeSessionConfig, type CheckinSession } from "@/lib/checkin-sessions";

function getInitialFaceCheckinQuery() {
  if (typeof window === "undefined") return { hall: "", session: "" };
  const url = new URL(window.location.href);
  return {
    hall: url.searchParams.get("hall") ?? "",
    session: url.searchParams.get("session") ?? "",
  };
}

export default function FaceCheckinPage({ params }: { params: Promise<{ surveyId: string }> }) {
  const initialQuery = getInitialFaceCheckinQuery();
  const [sid, setSid] = useState("");
  const [hall] = useState(initialQuery.hall);
  const [session] = useState(initialQuery.session);

  useEffect(() => {
    params.then(({ surveyId }) => setSid(surveyId));
  }, [params]);

  if (!sid) return <div className="min-h-dvh bg-sky-50" />;

  return (
    <PinGate surveyId={sid}>
      <VIPFaceCheckinInner surveyId={sid} hall={hall} session={session} />
    </PinGate>
  );
}

function VIPFaceCheckinInner({ surveyId, hall, session }: { surveyId: string; hall: string; session: string }) {
  const [display, setDisplay] = useState({ name: session, hall });
  const [configured, setConfigured] = useState<CheckinSession | null>(null);
  const [scanHall, setScanHall] = useState(hall);
  const [halls, setHalls] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    void supabase.from("surveys").select("checkin_theme").eq("id", surveyId).single().then(({ data }) => {
      const configured = normalizeSessionConfig(data?.checkin_theme?.sessionConfig)?.sessions.find((item) => item.id === session);
      if (active && configured) { setDisplay({ name: configured.name, hall: configured.hall }); setConfigured(configured); }
    });
    void (async () => {
      const hallSet = new Set<string>();
      let after: string | undefined;
      while (active) {
        let query = supabase
          .from("survey_responses")
          .select("id, hall")
          .eq("survey_id", surveyId)
          .order("id", { ascending: true })
          .limit(500);
        if (after) query = query.gt("id", after);
        const { data, error } = await query;
        if (error || !data || data.length === 0) break;
        for (const row of data) {
          if (typeof row.hall === "string" && row.hall.trim()) {
            hallSet.add(row.hall.trim());
          }
        }
        if (data.length < 500) break;
        after = data[data.length - 1].id;
      }
      if (active) setHalls([...hallSet].sort((a, b) => a.localeCompare(b, "vi")));
    })();
    return () => { active = false; };
  }, [surveyId, session]);
  const handleManualConfirm = async (responseId: string) => {
    if (session) {
      const result = await recordSessionCheckin(surveyId, responseId, session, "checkin", "face", scanHall);
      if (!result.ok) throw new Error(result.error ?? "Chưa ghi nhận được check-in.");
      if (result.code === "already") throw new Error("Người này đã check-in buổi này. Không ghi nhận thêm.");
    } else {
      const { data: form, error } = await supabase.from("surveys").select("checkin_theme").eq("id", surveyId).single();
      if (error) throw new Error("Không tải được cấu hình check-in.");
      if (normalizeSessionConfig(form?.checkin_theme?.sessionConfig)) throw new Error("Mở link VIP Face của từng buổi từ Danh sách khách.");
      // Server-side: refuses unpaid registrations, keeps the first arrival time
      // and reports a failed write instead of showing a false welcome.
      const result = await recordGeneralCheckin(surveyId, responseId, "checkin", "face", hall);
      if (!result.ok) throw new Error(result.error ?? "Chưa ghi nhận được check-in.");
    }
  };

  return <>
    {configured?.checkHall && <label className="fixed bottom-4 left-4 z-[60] rounded-xl bg-white p-3 text-sm text-slate-900">Hội trường tại quầy quét
      <select aria-label="Hội trường tại quầy quét" value={scanHall} onChange={(e) => setScanHall(e.target.value)} className="ml-2 rounded border p-2">
        <option value="">Chọn hội trường</option>{[...new Set([...halls, ...(scanHall ? [scanHall] : [])])].map((value) => <option key={value}>{value}</option>)}
      </select>
    </label>}
    <VIPFaceCheckin surveyId={surveyId} hall={configured?.checkHall ? scanHall : display.hall} session={display.name} onManualConfirm={handleManualConfirm} />
  </>;
}
