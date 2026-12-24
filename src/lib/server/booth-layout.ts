import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanLayout, type BoothLayout } from "@/lib/booth-layout";

/** True until supabase/booth-draw-layout.sql has been run on this project. */
export function isMissingLayoutColumn(error: { code?: string; message?: string }) {
  return (error.code === "42703" || error.code === "PGRST204") && (error.message ?? "").includes("layout");
}

/**
 * Read separately from the session row so everything else keeps working before
 * the migration. Returns null on any other error: showing an empty layout then
 * would let the next save wipe the real one.
 */
export async function loadBoothLayout(service: SupabaseClient, sessionId: string): Promise<BoothLayout | null> {
  const { data, error } = await service.from("booth_draw_sessions").select("layout").eq("id", sessionId).maybeSingle();
  if (error && !isMissingLayoutColumn(error)) return null;
  return cleanLayout(data?.layout);
}
