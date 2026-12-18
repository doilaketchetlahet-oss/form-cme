import type { EventGameBroadcastPayload } from "./types";

/** Shared Realtime Broadcast channel name for an Event Game campaign (keyed by campaign code). */
export function eventGamesChannelName(code: string): string {
  return `event-games:${code.trim().toUpperCase()}`;
}

/** Alias kept for ergonomics. */
export const eventGameChannelName = eventGamesChannelName;

/**
 * Server-side Supabase Realtime Broadcast over HTTP REST API.
 * Mirrors `src/lib/flap/broadcast.ts`: non-blocking visual update channel
 * for LED leaderboard, admin dashboard, and active player devices.
 */
export async function broadcastEventGames(
  code: string,
  payload: EventGameBroadcastPayload,
): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !code.trim()) return false;

  try {
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic: eventGamesChannelName(code),
            event: "event_games",
            payload,
          },
        ],
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      console.warn(
        "event-games broadcast failed:",
        res.status,
        (await res.text()).slice(0, 200),
      );
      return false;
    }
    return true;
  } catch (error) {
    console.warn(
      "event-games broadcast error:",
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

/** Alias kept for ergonomics. */
export const broadcastEventGame = broadcastEventGames;
