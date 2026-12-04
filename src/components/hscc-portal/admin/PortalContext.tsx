"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAdminAccess } from "@/components/auth/AdminAccessProvider";
import type { HsccPortalAdminPayload } from "@/lib/hscc/types";
import { portalFetchJson } from "./portal-api";

export interface EventPortalContextValue {
  eventId: string;
  data: HsccPortalAdminPayload | null;
  loading: boolean;
  error: string | null;
  canWrite: boolean;
  refresh: () => Promise<void>;
  setData: React.Dispatch<React.SetStateAction<HsccPortalAdminPayload | null>>;
}

const EventPortalContext = createContext<EventPortalContextValue | null>(null);

export function EventPortalProvider({
  eventId,
  children,
}: {
  eventId: string;
  children: React.ReactNode;
}) {
  const { canManageForms } = useAdminAccess();
  const [data, setData] = useState<HsccPortalAdminPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);
  const hasDataRef = useRef(false);

  const loadPortal = useCallback(
    async (opts?: { silent?: boolean }) => {
      const seq = ++requestSeqRef.current;
      if (!opts?.silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const payload = await portalFetchJson<HsccPortalAdminPayload>(
          `/api/admin/events/${encodeURIComponent(eventId)}/portal`,
        );
        if (seq !== requestSeqRef.current) return;
        hasDataRef.current = true;
        setData(payload);
        setLoading(false);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không tải được dữ liệu Portal Sự kiện.",
        );
        setLoading(false);
      }
    },
    [eventId],
  );

  useEffect(() => {
    hasDataRef.current = false;
    const run = async () => {
      await loadPortal();
    };
    void run();
  }, [loadPortal]);

  const refresh = useCallback(async () => {
    await loadPortal({ silent: hasDataRef.current });
  }, [loadPortal]);

  const value = useMemo<EventPortalContextValue>(
    () => ({
      eventId,
      data,
      loading,
      error,
      canWrite: canManageForms,
      refresh,
      setData,
    }),
    [eventId, data, loading, error, canManageForms, refresh],
  );

  return (
    <EventPortalContext.Provider value={value}>
      {children}
    </EventPortalContext.Provider>
  );
}

export function useEventPortal(): EventPortalContextValue {
  const ctx = useContext(EventPortalContext);
  if (!ctx) {
    throw new Error("useEventPortal must be used inside EventPortalProvider");
  }
  return ctx;
}
