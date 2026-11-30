"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";
import { api, type ListPayload } from "@/lib/client-api";
import { toggleList, type ListRename } from "@/lib/custom-lists";
import type { MergedEntry } from "@/lib/merge";
import type { CustomListNamesResult, CustomListsResult } from "@/lib/sync";
import { getEntry, LIST_KEY, setEntry, useList } from "./use-list";

/** Custom lists only exist on AniList, for anime that AniList knows. */
export function canHaveLists(entry: Pick<MergedEntry, "kind" | "availability" | "anilistId" | "malId">): boolean {
  return entry.kind === "anime" && entry.availability !== "mal_only" && (entry.anilistId !== null || entry.malId !== null);
}

/** The user's AniList custom lists; null when AniList is not connected or its list did not load. */
export function useCustomListNames(): string[] | null {
  const { data } = useList();
  return data?.customLists ?? null;
}

/** Number of anime in each list. */
export function useListCounts(): Record<string, number> {
  const { data } = useList();
  return React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const name of data?.customLists ?? []) counts[name] = 0;
    for (const entry of data?.entries ?? []) {
      for (const name of entry.customLists ?? []) if (name in counts) counts[name] = (counts[name] ?? 0) + 1;
    }
    return counts;
  }, [data]);
}

function applyResult(qc: QueryClient, result: CustomListsResult) {
  if (!result.ok) return;
  setEntry(qc, result.key, (entry) => ({
    ...entry,
    customLists: result.customLists ?? entry.customLists,
    anilist: result.anilist !== undefined ? result.anilist : entry.anilist,
  }));
}

function setLocalLists(qc: QueryClient, key: string, lists: string[]) {
  setEntry(qc, key, (entry) => ({ ...entry, customLists: lists }));
}

/** Toggles one list on one anime, optimistically; writes are queued per entry. */
export function useEntryLists(key: string) {
  const qc = useQueryClient();
  const mutation = useMutation<CustomListsResult, Error, { lists: string[] }, { prev: string[] }>({
    scope: { id: `lists:${key}` },
    mutationFn: ({ lists }) =>
      api<CustomListsResult>("/api/custom-lists/entry", { method: "POST", body: JSON.stringify({ key, lists }) }),
    onMutate: async ({ lists }) => {
      await qc.cancelQueries({ queryKey: LIST_KEY });
      const prev = getEntry(qc, key)?.customLists ?? [];
      setLocalLists(qc, key, lists);
      return { prev };
    },
    onSuccess: (result) => applyResult(qc, result),
    onError: (error, vars, ctx) => {
      if (ctx) setLocalLists(qc, key, ctx.prev);
      toast.error(`Listes non mises à jour : ${error.message}`, {
        action: { label: "Réessayer", onClick: () => mutation.mutate(vars) },
      });
    },
  });

  const toggle = React.useCallback(
    (list: string, on: boolean) => {
      const entry = getEntry(qc, key);
      const order = qc.getQueryData<ListPayload>(LIST_KEY)?.customLists ?? [];
      if (!entry) return;
      mutation.mutate({ lists: toggleList(entry.customLists ?? [], list, on, order) });
    },
    [qc, key, mutation],
  );

  return { toggle, pending: mutation.isPending };
}

interface BulkVars {
  keys: string[];
  list: string;
  action: "add" | "remove";
}

/** Adds many anime to a list (or removes them) in one request; the cache is updated optimistically. */
export function useBulkList() {
  const qc = useQueryClient();
  const mutation = useMutation<{ results: CustomListsResult[] }, Error, BulkVars, { prev: Map<string, string[]> }>({
    mutationFn: (vars) => api("/api/custom-lists/bulk", { method: "POST", body: JSON.stringify(vars) }),
    onMutate: async ({ keys, list, action }) => {
      await qc.cancelQueries({ queryKey: LIST_KEY });
      const order = qc.getQueryData<ListPayload>(LIST_KEY)?.customLists ?? [];
      const prev = new Map<string, string[]>();
      for (const key of keys) {
        const current = getEntry(qc, key)?.customLists ?? [];
        prev.set(key, current);
        setLocalLists(qc, key, toggleList(current, list, action === "add", order));
      }
      return { prev };
    },
    onSuccess: ({ results }, vars, ctx) => {
      const failed = results.filter((r) => !r.ok);
      for (const r of results) {
        if (r.ok) applyResult(qc, r);
        else setLocalLists(qc, r.key, ctx?.prev.get(r.key) ?? []);
      }
      const done = results.length - failed.length;
      const verb = vars.action === "add" ? `ajouté${done > 1 ? "s" : ""} à` : `retiré${done > 1 ? "s" : ""} de`;
      if (failed.length === 0) {
        toast.success(`${done} anime ${verb} « ${vars.list} »`, { id: "bulk-lists" });
      } else {
        toast.error(`${failed.length} anime non traités : ${failed[0]?.error ?? "erreur inconnue"}`, {
          description: done > 0 ? `${done} anime ${verb} « ${vars.list} »` : undefined,
          action: {
            label: "Réessayer",
            onClick: () => mutation.mutate({ ...vars, keys: failed.map((f) => f.key) }),
          },
          duration: 10_000,
          id: "bulk-lists",
        });
      }
    },
    onError: (error, vars, ctx) => {
      for (const [key, lists] of ctx?.prev ?? []) setLocalLists(qc, key, lists);
      toast.error(`Listes non mises à jour : ${error.message}`, {
        id: "bulk-lists",
        action: { label: "Réessayer", onClick: () => mutation.mutate(vars) },
      });
    },
  });
  return mutation;
}

/** Saves the full set of list names (create, rename, delete, reorder). */
export function useSaveListNames() {
  const qc = useQueryClient();
  return useMutation<CustomListNamesResult, Error, { names: string[]; renames?: ListRename[] }, { prev: string[] | null }>({
    mutationFn: (vars) => api("/api/custom-lists", { method: "PUT", body: JSON.stringify(vars) }),
    onMutate: async ({ names }) => {
      await qc.cancelQueries({ queryKey: LIST_KEY });
      const prev = qc.getQueryData<ListPayload>(LIST_KEY)?.customLists ?? null;
      qc.setQueryData<ListPayload>(LIST_KEY, (p) => (p ? { ...p, customLists: names } : p));
      return { prev };
    },
    onSuccess: (result) => {
      qc.setQueryData<ListPayload>(LIST_KEY, (p) => (p ? { ...p, customLists: result.customLists } : p));
      if (result.failed > 0) toast.error(`${result.failed} anime n'ont pas suivi le renommage, réessaie depuis la bibliothèque`);
      void qc.invalidateQueries({ queryKey: LIST_KEY });
    },
    onError: (error, _vars, ctx) => {
      qc.setQueryData<ListPayload>(LIST_KEY, (p) => (p ? { ...p, customLists: ctx?.prev ?? p.customLists } : p));
      toast.error(`Listes non enregistrées : ${error.message}`);
    },
  });
}
