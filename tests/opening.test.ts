import { describe, expect, it } from "vitest";
import { countUp } from "@/components/opening/director";
import { composeEvents } from "@/components/opening/synth";
import {
  buildOpening,
  castOf,
  degreeToMidi,
  detectStyle,
  sectionAt,
  sectionsFor,
  seededRandom,
  type OpeningRow,
} from "@/lib/opening";
import type { CanonicalStatus } from "@/lib/mapping";

function row(i: number, extra: Partial<OpeningRow> = {}): OpeningRow {
  return {
    key: `mal:${i}`,
    title: `Anime ${i}`,
    cover: `https://s4.anilist.co/${i}.jpg`,
    color: "#ff0000",
    status: "completed",
    score: 7,
    genres: ["Action"],
    studios: ["MAPPA"],
    progress: 12,
    repeat: 0,
    minutesWatched: 288,
    completedAt: Date.UTC(2020, i % 12, 1) + i,
    updatedAt: Date.UTC(2024, 0, 1) + i,
    ...extra,
  };
}

const statuses: CanonicalStatus[] = ["completed", "completed", "watching", "dropped", "plan_to_watch"];
const rows = Array.from({ length: 40 }, (_, i) => row(i, { status: statuses[i % 5]!, score: (i % 10) + 1 }));

describe("opening script", () => {
  it("is deterministic for a seed and changes with it", () => {
    const a = buildOpening(rows, { name: "Noah", seed: 42 });
    expect(buildOpening(rows, { name: "Noah", seed: 42 })).toEqual(a);
    const titles = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => buildOpening(rows, { name: "Noah", seed }).song.melody.map((n) => n.midi).join()));
    expect(titles.size).toBeGreaterThan(1);
  });

  it("puts my name in the title, uppercase", () => {
    const s = buildOpening(rows, { name: "Noah", seed: 1 });
    expect(s.title).toContain("NOAH");
    expect(s.title).toBe(s.title.toUpperCase());
  });

  it("builds a song that covers every bar, with a melody in the chorus only", () => {
    const s = buildOpening(rows, { name: null, seed: 9 });
    expect(s.song.chords).toHaveLength(s.song.totalBars);
    const chorus = s.sections.find((x) => x.kind === "chorus")!;
    expect(s.song.melody.length).toBeGreaterThan(10);
    for (const n of s.song.melody) {
      expect(n.beat).toBeGreaterThanOrEqual(chorus.startBar * 4);
      expect(n.beat).toBeLessThan((chorus.startBar + chorus.bars) * 4);
    }
  });

  it("cuts the chorus on every beat, faster at the end", () => {
    const s = buildOpening(rows, { name: null, seed: 3 });
    expect(s.montage).toHaveLength(6 * 4 + 2 * 8);
  });

  it("counts my stats", () => {
    const s = buildOpening([row(1, { progress: 10, repeat: 1 }), row(2, { progress: 5 })], { name: null, seed: 1 });
    expect(s.stats[0]).toEqual({ value: "2", label: "anime" });
    expect(s.stats[1]!.value).toBe("25");
  });

  it("schedules drums, bass and the lead in order", () => {
    const events = composeEvents(buildOpening(rows, { name: null, seed: 5 }));
    expect(events.length).toBeGreaterThan(200);
    expect(events.every((e, i) => i === 0 || e.beat >= events[i - 1]!.beat)).toBe(true);
    expect(events.some((e) => e.kind === "lead")).toBe(true);
    expect(events.some((e) => e.kind === "impact")).toBe(true);
  });
});

describe("style and cast", () => {
  it("detects the style from the genres", () => {
    expect(detectStyle([row(1, { genres: ["Drama", "Psychological"] }), row(2, { genres: ["Mystery"] })])).toBe("dark");
    expect(detectStyle([row(1, { genres: ["Slice of Life"] })])).toBe("bright");
  });

  it("gives each title one role, the best rated first", () => {
    const cast = castOf(rows, seededRandom(1));
    expect(cast[0]!.role).toBe("La référence");
    expect(new Set(cast.map((c) => c.key)).size).toBe(cast.length);
    expect(cast.length).toBeLessThanOrEqual(6);
    expect(cast.some((c) => c.role === "L'abandon qui hante")).toBe(true);
  });

  it("works with a tiny list", () => {
    const s = buildOpening([row(1)], { name: null, seed: 1 });
    expect(s.cast).toHaveLength(1);
    expect(s.sections.find((x) => x.kind === "verse")!.bars).toBe(4);
    expect(s.title).toContain("TOI");
  });
});

describe("music helpers", () => {
  it("maps scale degrees to notes across octaves", () => {
    expect(degreeToMidi(48, "major", 0)).toBe(48);
    expect(degreeToMidi(48, "major", 2)).toBe(52);
    expect(degreeToMidi(48, "minor", 2)).toBe(51);
    expect(degreeToMidi(48, "major", 7)).toBe(60);
    expect(degreeToMidi(48, "major", -1)).toBe(47);
  });

  it("finds the section at a beat", () => {
    const sections = sectionsFor(4);
    expect(sectionAt(sections, 0)!.section.kind).toBe("intro");
    expect(sectionAt(sections, 16)!.section.kind).toBe("verse");
    expect(sectionAt(sections, 10_000)).toBeNull();
  });

  it("counts numbers up in French format", () => {
    expect(countUp("1 200", 0.5)).toBe(new Intl.NumberFormat("fr-FR").format(600));
    expect(countUp("MAPPA", 0.2)).toBe("MAPPA");
  });
});
