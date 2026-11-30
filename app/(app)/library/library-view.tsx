"use client";

import { CheckSquareIcon, ListChecksIcon, SearchIcon, SparklesIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { PageHeader } from "@/components/app-shell";
import { ALL_LISTS, ListFilter } from "@/components/custom-lists";
import { ENTRY_GRID, EntryCard } from "@/components/entry-card";
import { FillCard, ListModeBar, type ListMode } from "@/components/list-mode";
import { Button } from "@/components/ui/button";
import { countKinds, KindFilter, matchesKind, useKindFilter } from "@/components/kind-filter";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/list-states";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { canHaveLists, useCustomListNames, useListCounts } from "@/hooks/use-custom-lists";
import { useList } from "@/hooks/use-list";
import { useStableOrder } from "@/hooks/use-stable-order";
import type { CanonicalStatus } from "@/lib/mapping";
import { displayState, type MergedEntry } from "@/lib/merge";

const ALL_STATUSES: CanonicalStatus[] = ["watching", "rewatching", "completed", "on_hold", "dropped", "plan_to_watch"];

const TABS: { id: string; label: string; statuses: CanonicalStatus[] }[] = [
  { id: "all", label: "Tous", statuses: ALL_STATUSES },
  { id: "watching", label: "En cours", statuses: ["watching", "rewatching"] },
  { id: "completed", label: "Terminés", statuses: ["completed"] },
  { id: "on_hold", label: "En pause", statuses: ["on_hold"] },
  { id: "dropped", label: "Abandonnés", statuses: ["dropped"] },
  { id: "plan_to_watch", label: "À voir", statuses: ["plan_to_watch"] },
];

type Sort = "updated" | "title" | "score";

const SORTERS: Record<Sort, (a: MergedEntry, b: MergedEntry) => number> = {
  updated: (a, b) => b.updatedAt - a.updatedAt,
  title: (a, b) => a.title.localeCompare(b.title, "fr", { sensitivity: "base" }),
  score: (a, b) => (displayState(b)?.score ?? 0) - (displayState(a)?.score ?? 0) || a.title.localeCompare(b.title, "fr"),
};

function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function LibraryView() {
  const { data, isPending, error, refetch } = useList();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [tab, setTab] = React.useState("watching");
  const [mode, setMode] = React.useState<ListMode>(null);
  const customLists = useCustomListNames();
  const listCounts = useListCounts();
  const listParam = params.get("list") ?? ALL_LISTS;
  // A list removed or renamed elsewhere falls back to every list.
  const list = customLists?.includes(listParam) ? listParam : ALL_LISTS;

  const setList = React.useCallback(
    (next: string) => {
      const query = new URLSearchParams(params.toString());
      if (next) query.set("list", next);
      else query.delete("list");
      // A custom list mixes statuses: show them all.
      if (next) setTab("all");
      else setTab((t) => (t === "all" ? "watching" : t));
      router.replace(query.size ? `${pathname}?${query.toString()}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  // Escape leaves selection / fill mode.
  React.useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setMode(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode]);
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<Sort>("updated");
  const searchRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (params.get("focus") === "search") searchRef.current?.focus();
  }, [params]);

  const kindAvailable = Boolean(data?.tmdbEnabled || data?.entries.some((e) => e.kind !== "anime"));
  const [kind, setKind] = useKindFilter(kindAvailable);
  const kindCounts = React.useMemo(() => countKinds(data?.entries ?? []), [data]);

  const counts = React.useMemo(() => {
    const result: Record<string, number> = {};
    for (const t of TABS) result[t.id] = 0;
    for (const entry of data?.entries ?? []) {
      if (!matchesKind(entry, kind)) continue;
      if (list && !entry.customLists?.includes(list)) continue;
      const status = displayState(entry)?.status;
      for (const t of TABS) if (status && t.statuses.includes(status)) result[t.id] = (result[t.id] ?? 0) + 1;
    }
    return result;
  }, [data, kind, list]);

  const filtered = React.useMemo(() => {
    const statuses = TABS.find((t) => t.id === tab)?.statuses ?? [];
    const q = normalize(query.trim());
    return (data?.entries ?? [])
      .filter((e) => {
        const status = displayState(e)?.status;
        if (!matchesKind(e, kind)) return false;
        if (list && !e.customLists?.includes(list)) return false;
        if (!status || !statuses.includes(status)) return false;
        if (!q) return true;
        return normalize(`${e.title} ${e.englishTitle ?? ""}`).includes(q);
      })
      .sort(SORTERS[sort]);
  }, [data, tab, query, sort, kind, list]);

  const ordered = useStableOrder(filtered, `${data?.fetchedAt}|${tab}|${query}|${sort}|${kind}|${list}`);
  const listsAvailable = customLists !== null;
  const selectable = React.useMemo(() => ordered.filter(canHaveLists), [ordered]);
  const visibleTabs = TABS.filter((t) => t.id !== "all" || list || tab === "all");

  const toggleSelected = (key: string) =>
    setMode((m) => {
      if (m?.type !== "select") return m;
      const keys = new Set(m.keys);
      if (keys.has(key)) keys.delete(key);
      else keys.add(key);
      return { ...m, keys };
    });

  return (
    <>
      <PageHeader
        title="Bibliothèque"
        subtitle={data ? `${data.entries.length} entrées au total` : " "}
        actions={
          !mode ? (
            <>
              <Button variant="outline" size="icon" asChild>
                <Link href="/galaxy" aria-label="Ouvrir la galaxie 3D">
                  <SparklesIcon />
                </Link>
              </Button>
              {listsAvailable && (
                <Button variant="outline" onClick={() => setMode({ type: "select", keys: new Set() })} aria-label="Sélectionner">
                  <CheckSquareIcon />
                  <span className="hidden sm:inline">Sélectionner</span>
                </Button>
              )}
              {listsAvailable && customLists.length > 0 && (
                <Button
                  variant="outline"
                  onClick={() => setMode({ type: "fill", list: list || customLists[0] || "" })}
                  aria-label="Remplir une liste perso"
                >
                  <ListChecksIcon />
                  <span className="hidden sm:inline">Remplir une liste</span>
                  <span className="sm:hidden">Remplir</span>
                </Button>
              )}
            </>
          ) : null
        }
      />

      <div className="mb-5 flex flex-col gap-3">
        {kindAvailable && <KindFilter value={kind} onChange={setKind} counts={kindCounts} />}
        {listsAvailable && customLists.length > 0 && mode?.type !== "fill" && (
          <ListFilter lists={customLists} value={list} onChange={setList} counts={listCounts} />
        )}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList aria-label="Statut">
            {visibleTabs.map((t) => (
              <TabsTrigger key={t.id} value={t.id}>
                {t.label}
                <span className="text-xs text-muted-foreground tabular-nums">{counts[t.id] ?? 0}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex gap-2">
          <div className="relative flex-1 md:max-w-sm">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              data-search-input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer par titre"
              aria-label="Filtrer par titre"
              className="pr-10 pl-10"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Effacer le filtre"
                className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
              >
                <XIcon className="size-4" />
              </button>
            )}
          </div>
          <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
            <SelectTrigger aria-label="Trier par" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="updated">Mise à jour</SelectItem>
              <SelectItem value="title">Titre</SelectItem>
              <SelectItem value="score">Note</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {isPending ? (
        <ListSkeleton />
      ) : error ? (
        <ErrorState message={error.message} onRetry={() => refetch()} />
      ) : ordered.length === 0 ? (
        <EmptyState
          title={query ? "Aucun résultat" : list ? `« ${list} » est vide ici` : "Rien ici"}
          description={
            query
              ? "Essaie un autre titre."
              : list
                ? "Change d'onglet, ou utilise « Remplir une liste » pour y ranger tes anime."
                : undefined
          }
          cta={query || list ? undefined : { href: "/add", label: "Ajouter un titre" }}
        />
      ) : (
        <div className={ENTRY_GRID}>
          {ordered.map((entry) => {
            const showKind = kindAvailable && kind === "all";
            if (mode?.type === "fill") {
              return <FillCard key={entry.key} entry={entry} list={mode.list} showKind={showKind} />;
            }
            const eligible = canHaveLists(entry);
            return (
              <EntryCard
                key={entry.key}
                entry={entry}
                showKind={showKind}
                onLongPress={listsAvailable && eligible ? () => setMode({ type: "select", keys: new Set([entry.key]) }) : undefined}
                select={
                  mode?.type === "select"
                    ? {
                        checked: mode.keys.has(entry.key),
                        disabled: !eligible,
                        label: eligible ? `Sélectionner ${entry.title}` : `${entry.title} : pas de liste perso possible`,
                        onToggle: () => toggleSelected(entry.key),
                      }
                    : undefined
                }
              />
            );
          })}
        </div>
      )}

      {mode && customLists && (
        <ListModeBar
          mode={mode}
          lists={customLists}
          visibleKeys={selectable.map((e) => e.key)}
          onChange={setMode}
          onExit={() => setMode(null)}
        />
      )}
    </>
  );
}
