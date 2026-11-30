import { describe, expect, it } from "vitest";
import { composeEvents } from "@/components/opening/synth";
import { buildOpening, type OpeningRow } from "@/lib/opening";
import { accuracy, chartOf, dailySeed, gradeOf, judge, LANES, multiplier, points, type Difficulty } from "@/lib/rhythm";

function row(i: number): OpeningRow {
  return {
    key: `mal:${i}`, title: `Anime ${i}`, cover: "x", color: null, status: i % 4 === 0 ? "watching" : "completed",
    score: (i % 10) + 1, genres: ["Action"], studios: [], progress: 12, repeat: 0, minutesWatched: 288,
    completedAt: Date.UTC(2021, i % 12, 1), updatedAt: Date.UTC(2024, 0, 1),
  };
}

const script = buildOpening(Array.from({ length: 30 }, (_, i) => row(i)), { name: "Noah", seed: 7 });
const events = composeEvents(script);
const chart = (d: Difficulty) => chartOf(events, script.sections, d);

describe("charts", () => {
  it("get denser with the difficulty", () => {
    const [e, n, h] = [chart("facile"), chart("normal"), chart("difficile")];
    expect(e.length).toBeGreaterThan(40);
    expect(n.length).toBeGreaterThan(e.length);
    expect(h.length).toBeGreaterThan(n.length);
  });

  it("stay in the lanes, sorted, on the grid", () => {
    for (const d of ["facile", "normal", "difficile"] as const) {
      const c = chart(d);
      expect(c.every((x) => x.lane >= 0 && x.lane < LANES)).toBe(true);
      expect(c.every((x, i) => i === 0 || x.beat >= c[i - 1]!.beat)).toBe(true);
      expect(c.every((x) => (x.beat * 2) % 1 === 0)).toBe(true);
    }
  });

  it("never stack two notes or a note inside a hold on the same lane", () => {
    const c = chart("difficile");
    for (let lane = 0; lane < LANES; lane++) {
      const own = c.filter((x) => x.lane === lane);
      for (let i = 1; i < own.length; i++) expect(own[i]!.beat).toBeGreaterThan(own[i - 1]!.beat + own[i - 1]!.hold);
    }
  });

  it("has no holds in easy, some in normal", () => {
    expect(chart("facile").some((x) => x.hold > 0)).toBe(false);
    expect(chart("normal").some((x) => x.hold > 0)).toBe(true);
  });

  it("leaves the intro empty in easy", () => {
    const verse = script.sections.find((s) => s.kind === "verse")!;
    expect(chart("facile")[0]!.beat).toBeGreaterThanOrEqual(verse.startBar * 4);
  });
});

describe("judging", () => {
  it("uses timing windows", () => {
    expect(judge(10)).toBe("parfait");
    expect(judge(-70)).toBe("super");
    expect(judge(120)).toBe("bien");
    expect(judge(200)).toBeNull();
  });

  it("scores with a combo multiplier", () => {
    expect(multiplier(0, false)).toBe(1);
    expect(multiplier(25, false)).toBeCloseTo(1.2);
    expect(multiplier(500, false)).toBe(2);
    expect(points("parfait", 0, true)).toBe(450);
  });

  it("grades", () => {
    expect(accuracy({ parfait: 10, super: 0, bien: 0, rate: 0 })).toBe(1);
    expect(gradeOf(0.96, false)).toBe("S");
    expect(gradeOf(0.91, true)).toBe("S");
    expect(gradeOf(0.6, false)).toBe("C");
  });

  it("has a song of the day", () => {
    expect(dailySeed(new Date(2026, 10, 30, 8))).toBe(dailySeed(new Date(2026, 10, 30, 23)));
    expect(dailySeed(new Date(2026, 10, 30))).not.toBe(dailySeed(new Date(2026, 11, 1)));
  });
});
