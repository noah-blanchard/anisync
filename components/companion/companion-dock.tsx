"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import * as React from "react";
import { COMPANION_KEY, useCompanion, useCompanionDock } from "@/hooks/use-companion";
import { useList } from "@/hooks/use-list";
import { MOODS, STAGES, worn } from "@/lib/companion";
import { displayState } from "@/lib/merge";
import { Creature } from "./creature";

const YUM = ["Miam !", "+1 XP", "Encore un !", "Trop bien !", "Yes !"];

/**
 * The companion in the home header: it reacts every time an episode is added
 * (it watches the episode total of the list) and opens its page on tap.
 */
export function CompanionDock() {
  const [on] = useCompanionDock();
  const { data } = useCompanion();
  const list = useList();
  const qc = useQueryClient();
  const [petKey, setPetKey] = React.useState(0);
  const [bubble, setBubble] = React.useState<string | null>(null);
  const total = React.useMemo(
    () => (list.data?.entries ?? []).reduce((n, e) => n + (e.kind === "anime" ? (displayState(e)?.progress ?? 0) : 0), 0),
    [list.data],
  );
  const previous = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (!list.data) return;
    const before = previous.current;
    previous.current = total;
    if (before === null || total <= before) return;
    setPetKey((k) => k + 1);
    setBubble(YUM[Math.floor(Math.random() * YUM.length)]!);
    const t = setTimeout(() => setBubble(null), 1600);
    // The XP and the mood come from the server: refresh them a moment later.
    const r = setTimeout(() => void qc.invalidateQueries({ queryKey: COMPANION_KEY }), 4000);
    return () => {
      clearTimeout(t);
      clearTimeout(r);
    };
  }, [total, list.data, qc]);

  if (!on || !data) return null;
  const { state, record } = data;
  const evolved = record.stageSeen !== null && state.stage > record.stageSeen;
  const name = record.name ?? "ton compagnon";

  return (
    <div className="relative">
      {(bubble || evolved || record.name === null) && (
        <span className="pointer-events-none absolute top-1/2 right-full z-10 mr-1 -translate-y-1/2 rounded-2xl rounded-r-sm border border-border bg-card px-3 py-1.5 text-xs font-semibold whitespace-nowrap shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-90">
          {bubble ?? (evolved ? "Il se passe un truc… ✨" : state.stage === 0 ? "Un œuf ? 👀" : "Donne-moi un nom !")}
        </span>
      )}
      <Link
        href="/companion"
        aria-label={`${record.name ?? "Ton compagnon"} : ${STAGES[state.stage].name}, ${MOODS[state.mood].toLowerCase()}. Ouvrir sa page`}
        className="block rounded-full outline-none focus-visible:ring-4 focus-visible:ring-ring/50"
        title={name}
      >
        <Creature
          element={state.element}
          secondary={state.secondary}
          stage={state.stage}
          mood={bubble ? "joyeux" : state.mood}
          accessories={worn(state.accessories)}
          crack={state.stage === 0 ? (state.xp - state.levelFrom) / Math.max(1, state.levelTo - state.levelFrom) : 0}
          petKey={petKey}
          className="-my-3 size-14 drop-shadow-md"
        />
      </Link>
    </div>
  );
}
