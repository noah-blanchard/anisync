"use client";

import { CheckIcon, ListPlusIcon, PlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canHaveLists, useCustomListNames, useEntryLists, useSaveListNames } from "@/hooks/use-custom-lists";
import { cleanListName, CUSTOM_LIST_NAME_MAX, listNameError } from "@/lib/custom-lists";
import type { MergedEntry } from "@/lib/merge";
import { cn } from "@/lib/utils";

export const chip =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:active:scale-95 disabled:opacity-50";
export const chipOn = "border-transparent bg-primary/15 text-foreground ring-1 ring-primary/50";
export const chipOff = "border-border bg-card text-muted-foreground hover:text-foreground";

/** Inline "name + Créer" form. Resolves with the created name, or stays open on error. */
export function NewListForm({
  existing,
  onCreate,
  onCancel,
  autoFocus = true,
  submitLabel = "Créer",
}: {
  existing: readonly string[];
  onCreate: (name: string) => Promise<unknown> | void;
  onCancel?: () => void;
  autoFocus?: boolean;
  submitLabel?: string;
}) {
  const [name, setName] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const error = listNameError(name, existing);
  const id = React.useId();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (error || pending) return;
    setPending(true);
    try {
      await onCreate(cleanListName(name));
      setName("");
      setTouched(false);
    } catch {
      // The mutation reports the error with a toast.
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <Input
          aria-label="Nom de la nouvelle liste"
          aria-invalid={touched && !!error}
          aria-describedby={touched && error ? `${id}-error` : undefined}
          autoFocus={autoFocus}
          value={name}
          maxLength={CUSTOM_LIST_NAME_MAX + 10}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && onCancel) {
              e.stopPropagation();
              onCancel();
            }
          }}
          placeholder="Nom de la liste"
          className="flex-1"
        />
        <Button type="submit" disabled={pending || (touched && !!error)}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="icon" onClick={onCancel} aria-label="Annuler">
            <XIcon />
          </Button>
        )}
      </div>
      {touched && error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

/** Toggle pills for every list, in the entry detail. */
export function EntryListsSection({ entry }: { entry: MergedEntry }) {
  const lists = useCustomListNames();
  const { toggle } = useEntryLists(entry.key);
  const saveNames = useSaveListNames();
  const [creating, setCreating] = React.useState(false);

  if (entry.kind !== "anime" || lists === null) return null;
  const current = new Set(entry.customLists ?? []);

  return (
    <section className="flex flex-col gap-2.5" aria-labelledby={`lists-${entry.key}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={`lists-${entry.key}`} className="text-sm font-medium text-muted-foreground">
          Listes perso <span className="font-normal">· AniList</span>
        </h3>
        {lists.length > 0 && (
          <Link href="/settings/lists" className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            Gérer
          </Link>
        )}
      </div>

      {!canHaveLists(entry) ? (
        <p className="text-sm text-muted-foreground">Cet anime n&apos;existe pas sur AniList : pas de liste perso.</p>
      ) : (
        <>
          <div role="group" aria-label="Listes perso" className="flex flex-wrap gap-2">
            {lists.map((name) => {
              const on = current.has(name);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(name, !on)}
                  className={cn(chip, "max-w-full", on ? chipOn : chipOff)}
                >
                  {on ? <CheckIcon className="size-4 shrink-0" aria-hidden /> : <PlusIcon className="size-4 shrink-0" aria-hidden />}
                  <span className="truncate">{name}</span>
                </button>
              );
            })}
            {!creating && (
              <button type="button" onClick={() => setCreating(true)} className={cn(chip, chipOff, "border-dashed")}>
                <ListPlusIcon className="size-4" aria-hidden />
                Nouvelle liste
              </button>
            )}
          </div>
          {!entry.anilist && (current.size === 0) && (
            <p className="text-xs text-muted-foreground">
              Absent de ta liste AniList : il y sera ajouté avec ta progression actuelle.
            </p>
          )}
          {creating && (
            <NewListForm
              existing={lists}
              submitLabel="Créer et ajouter"
              onCancel={() => setCreating(false)}
              onCreate={async (name) => {
                await saveNames.mutateAsync({ names: [...lists, name] });
                setCreating(false);
                toggle(name, true);
              }}
            />
          )}
        </>
      )}
    </section>
  );
}

export const ALL_LISTS = "";

/** "Toutes · Liste A · Liste B" chips above the library. */
export function ListFilter({
  lists,
  value,
  onChange,
  counts,
  className,
}: {
  lists: readonly string[];
  value: string;
  onChange: (value: string) => void;
  counts: Record<string, number>;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <div role="radiogroup" aria-label="Liste perso" className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
        <button
          type="button"
          role="radio"
          aria-checked={value === ALL_LISTS}
          onClick={() => onChange(ALL_LISTS)}
          className={cn(chip, value === ALL_LISTS ? chipOn : chipOff)}
        >
          Toutes les listes
        </button>
        {lists.map((name) => (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={value === name}
            onClick={() => onChange(value === name ? ALL_LISTS : name)}
            className={cn(chip, "max-w-[16rem]", value === name ? chipOn : chipOff)}
          >
            <span className="truncate">{name}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{counts[name] ?? 0}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
