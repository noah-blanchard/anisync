"use client";

import { ListMinusIcon, ListPlusIcon, XIcon } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { NewListForm } from "@/components/custom-lists";
import { EntryCard } from "@/components/entry-card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { canHaveLists, useBulkList, useEntryLists, useListCounts, useSaveListNames } from "@/hooks/use-custom-lists";
import type { MergedEntry } from "@/lib/merge";

/** Library modes: pick several anime then act, or tap covers to fill one list directly. */
export type ListMode = { type: "select"; keys: ReadonlySet<string> } | { type: "fill"; list: string } | null;

const NEW_LIST = "\u0000new";

/** In fill mode, a tap adds the anime to the list (or removes it) right away. */
export function FillCard({ entry, list, showKind }: { entry: MergedEntry; list: string; showKind: boolean }) {
  const { toggle } = useEntryLists(entry.key);
  const inList = entry.customLists?.includes(list) ?? false;
  const eligible = canHaveLists(entry);
  return (
    <EntryCard
      entry={entry}
      showKind={showKind}
      select={{
        checked: inList,
        disabled: !eligible,
        label: !eligible
          ? `${entry.title} : pas de liste perso possible`
          : inList
            ? `Retirer ${entry.title} de « ${list} »`
            : `Ajouter ${entry.title} à « ${list} »`,
        onToggle: () => toggle(list, !inList),
      }}
    />
  );
}

/** List picker with a "Nouvelle liste…" item that opens a small dialog. */
function ListPicker({
  lists,
  value,
  onChange,
  label,
}: {
  lists: readonly string[];
  value: string;
  onChange: (list: string) => void;
  label: string;
}) {
  const [creating, setCreating] = React.useState(false);
  const saveNames = useSaveListNames();
  const counts = useListCounts();
  return (
    <>
      <Select
        value={value || undefined}
        onValueChange={(v) => (v === NEW_LIST ? setCreating(true) : onChange(v))}
      >
        <SelectTrigger aria-label={label} className="h-10 min-w-0 flex-1 sm:w-56 sm:flex-none">
          {/* Only the name in the trigger (the items also show a count). */}
          <SelectValue placeholder="Choisir une liste">
            {value ? <span className="truncate">{value}</span> : undefined}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {lists.map((name) => (
            <SelectItem key={name} value={name}>
              <span className="truncate">{name}</span>
              <span className="ml-auto pl-2 text-xs text-muted-foreground tabular-nums">{counts[name] ?? 0}</span>
            </SelectItem>
          ))}
          <SelectItem value={NEW_LIST}>
            <ListPlusIcon className="size-4" aria-hidden />
            Nouvelle liste…
          </SelectItem>
        </SelectContent>
      </Select>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle liste perso</DialogTitle>
            <DialogDescription>Elle est créée sur ton compte AniList.</DialogDescription>
          </DialogHeader>
          <NewListForm
            existing={lists}
            onCreate={async (name) => {
              await saveNames.mutateAsync({ names: [...lists, name] });
              onChange(name);
              setCreating(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Floating action bar for the selection and fill modes, above the mobile tab bar. */
export function ListModeBar({
  mode,
  lists,
  visibleKeys,
  onChange,
  onExit,
}: {
  mode: Exclude<ListMode, null>;
  lists: readonly string[];
  /** Selectable anime currently shown (for "Tout sélectionner") */
  visibleKeys: readonly string[];
  onChange: (mode: ListMode) => void;
  onExit: () => void;
}) {
  const bulk = useBulkList();
  const [target, setTarget] = React.useState(() => lists[0] ?? "");
  const counts = useListCounts();
  const list = mode.type === "fill" ? mode.list : lists.includes(target) ? target : (lists[0] ?? "");

  const selected = mode.type === "select" ? mode.keys : null;
  const allVisibleSelected = selected !== null && visibleKeys.length > 0 && visibleKeys.every((k) => selected.has(k));

  const run = (action: "add" | "remove") => {
    if (!selected || selected.size === 0 || !list) return;
    // The cache is updated optimistically and the result arrives as a toast: leave the mode right away.
    bulk.mutate({ keys: [...selected], list, action });
    if (selected.size > 3) toast(`Mise à jour de ${selected.size} anime sur AniList…`, { id: "bulk-lists" });
    onExit();
  };

  return (
    <>
      {/* Room so the last cards are not hidden under the bar. */}
      <div aria-hidden className="h-36 sm:h-24" />
      <div
        role="toolbar"
        aria-label={mode.type === "fill" ? "Remplir une liste" : "Sélection"}
        className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-3xl rounded-2xl border border-border bg-background/95 p-3 shadow-2xl backdrop-blur-lg lg:bottom-6 lg:left-[calc(16rem+1.5rem)]"
      >
        {mode.type === "fill" ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="shrink-0 text-sm font-medium">Remplir</span>
              <ListPicker lists={lists} value={list} onChange={(l) => onChange({ type: "fill", list: l })} label="Liste à remplir" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                Touche une jaquette · <span className="tabular-nums">{counts[list] ?? 0}</span> dans la liste
              </p>
              <Button onClick={onExit}>Terminé</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={onExit} aria-label="Quitter la sélection">
                <XIcon />
              </Button>
              <p className="flex-1 text-sm font-medium" aria-live="polite">
                <span className="tabular-nums">{selected?.size ?? 0}</span> sélectionné{(selected?.size ?? 0) > 1 ? "s" : ""}
              </p>
              <Button
                variant="ghost"
                size="sm"
                disabled={visibleKeys.length === 0}
                onClick={() =>
                  onChange({ type: "select", keys: allVisibleSelected ? new Set() : new Set([...(selected ?? []), ...visibleKeys]) })
                }
              >
                {allVisibleSelected ? "Tout désélectionner" : "Tout sélectionner"}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ListPicker lists={lists} value={list} onChange={setTarget} label="Liste cible" />
              <div className="flex flex-1 gap-2 sm:flex-none">
                <Button
                  className="flex-1"
                  disabled={!list || !selected?.size || bulk.isPending}
                  onClick={() => run("add")}
                >
                  <ListPlusIcon />
                  Ajouter
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={!list || !selected?.size || bulk.isPending}
                  onClick={() => run("remove")}
                >
                  <ListMinusIcon />
                  Retirer
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
