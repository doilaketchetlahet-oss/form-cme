"use client";

import { supabase } from "@/lib/supabase";
import type {
  EventGameBroadcastPayload,
  EventGameCampaign,
  LeaderboardEntry,
  SafeEventGameStation,
} from "./types";

/** Shared Realtime Broadcast channel name for an Event Game campaign (keyed by campaign code). */
export function eventGamesChannelName(code: string): string {
  return `event-games:${code.trim().toUpperCase()}`;
}

/** Alias kept for ergonomics. */
export const eventGameChannelName = eventGamesChannelName;

export interface EventGameLeaderboardSnapshot {
  campaign: Pick<
    EventGameCampaign,
    "id" | "code" | "title" | "subtitle" | "status" | "theme" | "settings"
  >;
  stations: SafeEventGameStation[];
  leaderboard: LeaderboardEntry[];
  totalPlayers: number;
  updatedAt: string;
}

/**
 * Fetches the authoritative leaderboard snapshot from the public leaderboard API.
 * Used on initial mount, reconnects, and periodic polling fallback.
 */
export async function fetchEventGameLeaderboard(
  code: string,
  options?: { stationId?: string; limit?: number },
): Promise<EventGameLeaderboardSnapshot | null> {
  try {
    const params = new URLSearchParams();
    if (options?.stationId) {
      params.set("stationId", options.stationId);
    }
    if (options?.limit && Number.isFinite(options.limit)) {
      params.set("limit", String(Math.max(1, Math.trunc(options.limit))));
    }
    const qs = params.toString();
    const url = `/api/event-games/${encodeURIComponent(code)}/leaderboard${qs ? `?${qs}` : ""}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as EventGameLeaderboardSnapshot;
  } catch {
    return null;
  }
}

/**
 * Subscribes to live campaign events (leaderboard_updated, player_scored,
 * campaign_state, station_state) via Supabase Realtime Broadcast.
 */
export function subscribeEventGames(
  code: string,
  onEvent: (event: EventGameBroadcastPayload) => void,
  onStatus?: (status: string) => void,
): {
  send: (event: EventGameBroadcastPayload) => void;
  close: () => void;
} {
  const channel = supabase.channel(eventGamesChannelName(code), {
    config: { broadcast: { self: false } },
  });

  channel
    .on("broadcast", { event: "event_games" }, (payload) => {
      const data = payload.payload as EventGameBroadcastPayload | undefined;
      if (data && typeof data.type === "string") {
        onEvent(data);
      }
    })
    .subscribe((status) => {
      onStatus?.(status);
    });

  return {
    send(event) {
      void channel.send({
        type: "broadcast",
        event: "event_games",
        payload: event,
      });
    },
    close() {
      void supabase.removeChannel(channel);
    },
  };
}

/** Alias kept for ergonomics. */
export const subscribeEventGame = subscribeEventGames;
