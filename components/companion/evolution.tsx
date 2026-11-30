"use client";

import confetti from "canvas-confetti";
import * as React from "react";
import { ELEMENTS, STAGES, type CompanionState, type Stage } from "@/lib/companion";
import { worn } from "@/lib/companion";
import { Creature, PALETTES } from "./creature";

/**
 * The evolution cinematic: the old form glows, flickers faster and faster with the new one,
 * a white burst, then the new form appears among light rays and confetti.
 */
export function Evolution({
  name,
  from,
  state,
  onDone,
}: {
  name: string;
  from: Stage;
  state: CompanionState;
  onDone: () => void;
}) {
  const [phase, setPhase] = React.useState<"intro" | "flicker" | "burst" | "reveal">("intro");
  const [showNew, setShowNew] = React.useState(false);
  const palette = PALETTES[state.element];
  const accessories = worn(state.accessories);
  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  React.useEffect(() => {
    if (reduced) {
      setPhase("reveal");
      setShowNew(true);
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(setTimeout(() => setPhase("flicker"), 1400));
    // Flicker between the two forms, faster and faster.
    let t = 1400;
    let gap = 420;
    let next = true;
    while (t < 4600) {
      const value = next;
      timers.push(setTimeout(() => setShowNew(value), t));
      t += gap;
      gap = Math.max(60, gap * 0.8);
      next = !next;
    }
    timers.push(setTimeout(() => setPhase("burst"), 4600));
    timers.push(
      setTimeout(() => {
        setShowNew(true);
        setPhase("reveal");
        navigator.vibrate?.([40, 60, 120]);
        const colors = [palette.main, palette.light, palette.accent, "#ffffff"];
        void confetti({ particleCount: 160, spread: 100, startVelocity: 45, origin: { y: 0.55 }, colors, zIndex: 100 });
        setTimeout(() => void confetti({ particleCount: 90, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors, zIndex: 100 }), 250);
        setTimeout(() => void confetti({ particleCount: 90, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors, zIndex: 100 }), 400);
      }, 5100),
    );
    return () => timers.forEach(clearTimeout);
  }, [reduced, palette]);

  const stage = showNew ? state.stage : from;
  const glowing = phase === "intro" || phase === "flicker";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Évolution de ton compagnon"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-hidden bg-[#07060f] px-6 text-center text-white"
    >
      {phase === "reveal" && (
        <div
          aria-hidden
          className="absolute top-1/2 left-1/2 size-[160vmax] -translate-x-1/2 -translate-y-1/2 opacity-60 motion-safe:animate-[spin_24s_linear_infinite]"
          style={{
            background: `repeating-conic-gradient(from 0deg, ${palette.main}55 0deg 8deg, transparent 8deg 22deg)`,
            maskImage: "radial-gradient(circle, black 15%, transparent 60%)",
          }}
        />
      )}
      <div
        aria-hidden
        className="absolute size-[70vmin] rounded-full blur-3xl transition-opacity duration-700"
        style={{ background: glowing ? "#ffffff30" : `${palette.main}66` }}
      />

      <p className="relative mb-6 h-6 text-sm font-semibold tracking-[0.25em] text-white/80 uppercase">
        {phase === "intro" ? `Hein ? ${name} réagit…` : phase === "reveal" ? "Félicitations !" : ""}
      </p>

      <div className={glowing ? "relative motion-safe:animate-pulse" : "relative"}>
        <Creature
          element={state.element}
          secondary={state.secondary}
          stage={stage}
          mood="joyeux"
          accessories={phase === "reveal" ? accessories : []}
          silhouette={glowing ? "light" : undefined}
          className="size-64 drop-shadow-[0_0_40px_rgba(255,255,255,0.45)] sm:size-80"
        />
      </div>

      {phase === "reveal" && (
        <div className="relative mt-6 flex flex-col items-center gap-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-500">
          <p className="text-2xl font-bold sm:text-3xl">
            {name} a évolué en {STAGES[state.stage].name} !
          </p>
          <p className="text-sm text-white/70">
            Lignée {ELEMENTS[state.element].label} · niveau {state.level}
          </p>
          <button
            type="button"
            autoFocus
            onClick={onDone}
            className="mt-4 inline-flex h-12 items-center rounded-full bg-white px-8 text-sm font-semibold text-black outline-none focus-visible:ring-4 focus-visible:ring-white/50 motion-safe:active:scale-95"
          >
            Génial !
          </button>
        </div>
      )}

      {phase === "burst" && <div aria-hidden className="absolute inset-0 bg-white motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150" />}
    </div>
  );
}
