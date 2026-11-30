"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { api } from "@/lib/client-api";
import type { CompanionState } from "@/lib/companion";
import type { CompanionRecord } from "@/lib/companion-store";

export const COMPANION_KEY = ["companion"] as const;

export interface CompanionPayload {
  record: CompanionRecord;
  state: CompanionState;
}

export function useCompanion() {
  return useQuery({
    queryKey: COMPANION_KEY,
    queryFn: () => api<CompanionPayload>("/api/companion"),
    staleTime: 60_000,
  });
}

export function useUpdateCompanion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { name?: string | null; stageSeen?: number; pet?: true }) =>
      api<CompanionRecord>("/api/companion", { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: (record) => qc.setQueryData<CompanionPayload>(COMPANION_KEY, (p) => (p ? { ...p, record } : p)),
  });
}

const DOCK_KEY = "anisync:companion-dock";

/** Whether the companion shows on the home screen (per device). */
export function useCompanionDock(): [boolean, (value: boolean) => void] {
  const [on, setOn] = React.useState(true);
  React.useEffect(() => {
    try {
      setOn(window.localStorage.getItem(DOCK_KEY) !== "off");
    } catch {
      // Storage blocked: keep the default.
    }
  }, []);
  const set = React.useCallback((value: boolean) => {
    setOn(value);
    try {
      window.localStorage.setItem(DOCK_KEY, value ? "on" : "off");
    } catch {
      // Storage blocked: only this session remembers.
    }
  }, []);
  return [on, set];
}
