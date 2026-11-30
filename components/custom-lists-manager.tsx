"use client";

import { ArrowDownIcon, ArrowLeftIcon, ArrowUpIcon, CheckIcon, PencilIcon, Trash2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app-shell";
import { NewListForm } from "@/components/custom-lists";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/list-states";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useListCounts, useSaveListNames } from "@/hooks/use-custom-lists";
import { useList } from "@/hooks/use-list";
import { cleanListName, CUSTOM_LIST_NAME_MAX, listNameError } from "@/lib/custom-lists";

function plural(n: number) {
  return `${n} anime`;
}

function RenameForm({
  name,
  existing,
  onSave,
  onCancel,
}: {
  name: string;
  existing: readonly string[];
  onSave: (next: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = React.useState(name);
  const error = listNameError(value, existing, name);
  const id = React.useId();
  return (
    <form
      className="flex min-w-0 flex-1 flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (error) return;
        const next = cleanListName(value);
        if (next === name) onCancel();
        else onSave(next);
      }}
    >
      <div className="flex items-center gap-1.5">
        <Input
          autoFocus
          aria-label={`Nouveau nom pour ${name}`}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          value={value}
          maxLength={CUSTOM_LIST_NAME_MAX + 10}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              onCancel();
            }
          }}
          onFocus={(e) => e.currentTarget.select()}
          className="h-10 flex-1"
        />
        <Button type="submit" size="icon" disabled={!!error} aria-label="Enregistrer le nom">
          <CheckIcon />
        </Button>
        <Button type="button" variant="ghost" size="icon" onClick={onCancel} aria-label="Annuler le renommage">
          <XIcon />
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

export function CustomListsManager() {
  const { data, isPending, error, refetch } = useList();
  const counts = useListCounts();
  const save = useSaveListNames();
  const [editing, setEditing] = React.useState<string | null>(null);
  const lists = data?.customLists ?? null;

  const move = (index: number, delta: -1 | 1) => {
    if (!lists) return;
    const next = [...lists];
    const [item] = next.splice(index, 1);
    if (item === undefined) return;
    next.splice(index + delta, 0, item);
    save.mutate({ names: next });
  };

  const rename = (from: string, to: string) => {
    if (!lists) return;
    setEditing(null);
    save.mutate(
      { names: lists.map((n) => (n === from ? to : n)), renames: [{ from, to }] },
      { onSuccess: () => toast.success(`« ${from} » renommée en « ${to} »`) },
    );
  };

  const remove = (name: string) => {
    if (!lists) return;
    save.mutate(
      { names: lists.filter((n) => n !== name) },
      { onSuccess: () => toast.success(`Liste « ${name} » supprimée`) },
    );
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader
        title="Mes listes perso"
        subtitle="Les listes perso de ton compte AniList. MyAnimeList n'en a pas : elles n'existent que sur AniList."
        actions={
          <Button variant="ghost" asChild>
            <Link href="/settings">
              <ArrowLeftIcon />
              Paramètres
            </Link>
          </Button>
        }
      />

      {isPending ? (
        <ListSkeleton />
      ) : error ? (
        <ErrorState message={error.message} onRetry={() => refetch()} />
      ) : lists === null ? (
        <EmptyState
          title="AniList indisponible"
          description={
            data?.connections.anilist
              ? (data.errors.anilist ?? "Ta liste AniList n'a pas pu être chargée.")
              : "Connecte AniList dans les paramètres pour gérer tes listes perso."
          }
          cta={{ href: "/settings", label: "Ouvrir les paramètres" }}
        />
      ) : (
        <>
          {lists.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              Aucune liste perso pour l&apos;instant. Crée la première ci-dessous, puis range tes anime depuis leur fiche
              ou avec « Remplir une liste » dans la bibliothèque.
            </p>
          ) : (
            <ol aria-label="Listes perso" className="divide-y divide-border rounded-2xl border border-border bg-card">
              {lists.map((name, index) => (
                <li key={name} className="flex items-center gap-2 p-3">
                  {editing === name ? (
                    <RenameForm name={name} existing={lists} onSave={(to) => rename(name, to)} onCancel={() => setEditing(null)} />
                  ) : (
                    <>
                      <Link
                        href={`/library?list=${encodeURIComponent(name)}`}
                        className="min-w-0 flex-1 rounded-lg px-1 py-1.5 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="block truncate font-medium">{name}</span>
                        <span className="text-sm text-muted-foreground tabular-nums">{plural(counts[name] ?? 0)}</span>
                      </Link>
                      <div className="flex shrink-0 items-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={index === 0 || save.isPending}
                          onClick={() => move(index, -1)}
                          aria-label={`Monter ${name}`}
                        >
                          <ArrowUpIcon />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={index === lists.length - 1 || save.isPending}
                          onClick={() => move(index, 1)}
                          aria-label={`Descendre ${name}`}
                        >
                          <ArrowDownIcon />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={save.isPending}
                          onClick={() => setEditing(name)}
                          aria-label={`Renommer ${name}`}
                        >
                          <PencilIcon />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={save.isPending}
                              className="text-destructive hover:text-destructive"
                              aria-label={`Supprimer ${name}`}
                            >
                              <Trash2Icon />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Supprimer « {name} » ?</AlertDialogTitle>
                              <AlertDialogDescription>
                                La liste disparaît de ton compte AniList.{" "}
                                {(counts[name] ?? 0) > 0
                                  ? `Les ${plural(counts[name] ?? 0)} qu'elle contient restent dans ta liste, avec leur statut, leur progression et leur note.`
                                  : "Elle est vide."}
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Annuler</AlertDialogCancel>
                              <AlertDialogAction onClick={() => remove(name)}>Supprimer</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Nouvelle liste</h2>
            <NewListForm
              existing={lists}
              autoFocus={false}
              onCreate={async (name) => {
                await save.mutateAsync({ names: [...lists, name] });
                toast.success(`Liste « ${name} » créée`);
              }}
            />
          </section>

          <section className="flex flex-col gap-1.5 text-sm text-muted-foreground">
            <h2 className="text-base font-semibold text-foreground">Ranger tes anime</h2>
            <p>
              <span className="font-medium text-foreground">Un anime :</span> ouvre sa fiche et touche une liste dans
              « Listes perso ».
            </p>
            <p>
              <span className="font-medium text-foreground">Plusieurs d&apos;un coup :</span> dans la bibliothèque, garde
              le doigt appuyé sur une jaquette (ou « Sélectionner »), coche, puis « Ajouter ».
            </p>
            <p>
              <span className="font-medium text-foreground">Remplir une liste :</span> dans la bibliothèque, choisis la
              liste puis touche les jaquettes une par une.
            </p>
            <div className="pt-2">
              <Button variant="outline" asChild>
                <Link href="/library">Ouvrir la bibliothèque</Link>
              </Button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
