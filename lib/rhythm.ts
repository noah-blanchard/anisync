/**
 * Rhythm mode: my opening's song turned into a playable chart.
 * Notes come from the music itself (kicks, snares, arpeggios, the chorus melody), so every hit is on the beat.
 * Pure, unit-tested in tests/rhythm.test.ts.
 */
import type { Section } from "./opening";

export type Difficulty = "facile" | "normal" | "difficile";

export const DIFFICULTIES: { id: Difficulty; label: string }[] = [
  { id: "facile", label: "Facile" },
  { id: "normal", label: "Normal" },
  { id: "difficile", label: "Difficile" },
];

export const LANES = 4;

/** A note of the song as the synth plays it (only the fields the chart needs). */
export interface SourceEvent {
  beat: number;
  kind: string;
  midi?: number;
  length?: number;
}

export interface ChartNote {
  id: number;
  beat: number;
  lane: number;
  /** Hold length in beats, 0 for a tap */
  hold: number;
}

const PRIORITY: Record<string, number> = { lead: 0, snare: 1, kick: 2, pluck: 3, stab: 4, openhat: 5, hat: 6 };

interface Rules {
  grid: number;
  maxPerSlot: number;
  kinds: ReadonlySet<string>;
  holds: boolean;
  intro: boolean;
}

const RULES: Record<Difficulty, Rules> = {
  facile: { grid: 1, maxPerSlot: 1, kinds: new Set(["lead", "snare", "kick", "stab"]), holds: false, intro: false },
  normal: { grid: 0.5, maxPerSlot: 1, kinds: new Set(["lead", "snare", "kick", "pluck", "stab"]), holds: true, intro: true },
  difficile: { grid: 0.5, maxPerSlot: 2, kinds: new Set(["lead", "snare", "kick", "pluck", "stab", "openhat"]), holds: true, intro: true },
};

function sectionOf(sections: readonly Section[], beat: number): Section | undefined {
  const bar = Math.floor(beat / 4);
  return sections.find((s) => bar >= s.startBar && bar < s.startBar + s.bars);
}

/** Builds the chart of a song for a difficulty. */
export function chartOf(events: readonly SourceEvent[], sections: readonly Section[], difficulty: Difficulty): ChartNote[] {
  const rules = RULES[difficulty];
  const melody = events.filter((e) => e.kind === "lead" && e.midi !== undefined).map((e) => e.midi!);
  const lo = melody.length ? Math.min(...melody) : 60;
  const hi = melody.length ? Math.max(...melody) : 72;
  const pitchLane = (midi: number) => Math.min(LANES - 1, Math.max(0, Math.floor(((midi - lo) / Math.max(1, hi - lo + 1)) * LANES)));

  // Group the playable events by grid slot.
  const slots = new Map<number, SourceEvent[]>();
  for (const e of events) {
    if (!rules.kinds.has(e.kind)) continue;
    const section = sectionOf(sections, e.beat);
    if (!section) continue;
    if (section.kind === "intro") {
      // The intro is a breather: its arpeggio only from bar 2, and not at all in easy.
      if (!rules.intro || e.kind !== "pluck" || e.beat < (section.startBar + 2) * 4) continue;
    }
    if (section.kind === "outro" && e.beat > section.startBar * 4 + 0.01) continue;
    // Arpeggios in the verse only on beats (they run in 16ths).
    if (e.kind === "pluck" && section.kind !== "intro" && e.beat % 1 !== 0) continue;
    const slot = Math.round(e.beat / rules.grid) * rules.grid;
    if (Math.abs(slot - e.beat) > 0.01) continue;
    const list = slots.get(slot) ?? [];
    list.push(e);
    slots.set(slot, list);
  }

  const notes: ChartNote[] = [];
  const busyUntil = new Array<number>(LANES).fill(-Infinity);
  let alternate = 0;
  for (const slot of [...slots.keys()].sort((a, b) => a - b)) {
    const section = sectionOf(sections, slot)!;
    const downbeat = slot % 4 === 0 && section.kind === "chorus";
    const max = section.kind === "outro" ? 2 : rules.maxPerSlot + (difficulty === "normal" && downbeat ? 1 : 0);
    const picked = [...slots.get(slot)!]
      .sort((a, b) => (PRIORITY[a.kind] ?? 9) - (PRIORITY[b.kind] ?? 9) || (b.midi ?? 0) - (a.midi ?? 0))
      // One note per kind and slot.
      .filter((e, i, all) => all.findIndex((x) => x.kind === e.kind) === i)
      .slice(0, max);
    const used = new Set<number>();
    for (const e of picked) {
      let lane: number;
      switch (e.kind) {
        case "lead":
        case "stab":
          lane = pitchLane(e.midi ?? lo);
          break;
        case "pluck":
          lane = (e.midi ?? 0) % LANES;
          break;
        case "kick":
          lane = Math.floor(slot) % 2;
          break;
        case "snare":
          lane = 3 - (Math.floor(slot / 2) % 2);
          break;
        default:
          lane = 1 + (alternate++ % 2);
      }
      // Lane taken (same slot, or a hold still running): next free lane.
      for (let k = 0; k < LANES && (used.has(lane) || busyUntil[lane]! > slot - 0.01); k++) lane = (lane + 1) % LANES;
      if (used.has(lane) || busyUntil[lane]! > slot - 0.01) continue;
      used.add(lane);
      const hold = rules.holds && e.kind === "lead" && (e.length ?? 0) >= 1 ? Math.round(((e.length ?? 0) - 0.25) * 4) / 4 : 0;
      busyUntil[lane] = slot + Math.max(hold, rules.grid * 0.5) + 0.01;
      notes.push({ id: notes.length, beat: slot, lane, hold });
    }
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Judging and scoring
// ---------------------------------------------------------------------------

export type Judgement = "parfait" | "super" | "bien" | "rate";

export const WINDOWS_MS = { parfait: 45, super: 90, bien: 135 } as const;

export const JUDGEMENT_LABELS: Record<Judgement, string> = {
  parfait: "PARFAIT",
  super: "SUPER",
  bien: "BIEN",
  rate: "RATÉ",
};

/** Judgement of a hit `deltaMs` away from the note, null when too far to count. */
export function judge(deltaMs: number): Exclude<Judgement, "rate"> | null {
  const d = Math.abs(deltaMs);
  if (d <= WINDOWS_MS.parfait) return "parfait";
  if (d <= WINDOWS_MS.super) return "super";
  if (d <= WINDOWS_MS.bien) return "bien";
  return null;
}

const BASE: Record<Judgement, number> = { parfait: 300, super: 200, bien: 100, rate: 0 };
const ACCURACY: Record<Judgement, number> = { parfait: 1, super: 0.7, bien: 0.4, rate: 0 };

/** Combo multiplier: ×1, then +0.1 every 10 hits, up to ×2 (×3 in Fever). */
export function multiplier(combo: number, fever: boolean): number {
  return Math.min(2, 1 + Math.floor(combo / 10) * 0.1) * (fever ? 1.5 : 1);
}

export function points(j: Judgement, combo: number, fever: boolean): number {
  return Math.round(BASE[j] * multiplier(combo, fever));
}

export interface Tally {
  parfait: number;
  super: number;
  bien: number;
  rate: number;
}

export function accuracy(t: Tally): number {
  const total = t.parfait + t.super + t.bien + t.rate;
  if (!total) return 0;
  return (t.parfait * ACCURACY.parfait + t.super * ACCURACY.super + t.bien * ACCURACY.bien) / total;
}

export type Grade = "S" | "A" | "B" | "C" | "D";

export function gradeOf(acc: number, fullCombo: boolean): Grade {
  if (acc >= 0.95 || (fullCombo && acc >= 0.9)) return "S";
  if (acc >= 0.85) return "A";
  if (acc >= 0.7) return "B";
  if (acc >= 0.5) return "C";
  return "D";
}

/** Song of the day: the same on every device, a new one at midnight. */
export function dailySeed(date: Date): number {
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2 ** 31;
}
