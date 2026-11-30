import { describe, expect, it } from "vitest";
import {
  accessoriesOf,
  companionOf,
  elementOf,
  levelOf,
  moodOf,
  stageOf,
  traitsOf,
  worn,
  xpForLevel,
  type CompanionRow,
} from "@/lib/companion";

const NOW = Date.UTC(2026, 10, 30);
const DAY = 86_400_000;

function row(i: number, extra: Partial<CompanionRow> = {}): CompanionRow {
  return {
    key: `mal:${i}`,
    title: `Anime ${i}`,
    status: "completed",
    score: 7,
    genres: ["Action"],
    progress: 12,
    episodes: 12,
    repeat: 0,
    completedAt: NOW - 100 * DAY,
    updatedAt: NOW - 100 * DAY,
    ...extra,
  };
}

describe("levels and stages", () => {
  it("grows on a square-root curve", () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(11)).toBe(1);
    expect(levelOf(12)).toBe(2);
    expect(xpForLevel(levelOf(500))).toBeLessThanOrEqual(500);
    expect(xpForLevel(levelOf(500) + 1)).toBeGreaterThan(500);
  });

  it("evolves at levels 2, 6, 13 and 25", () => {
    expect([1, 2, 5, 6, 12, 13, 24, 25, 90].map(stageOf)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it("starts as an egg and counts episodes and completions as XP", () => {
    expect(companionOf([], NOW).stage).toBe(0);
    const s = companionOf([row(1, { progress: 10, repeat: 1 })], NOW);
    expect(s.xp).toBe(20 + 25);
  });
});

describe("element", () => {
  it("follows the genres I watch", () => {
    expect(elementOf([row(1, { genres: ["Drama"] }), row(2, { genres: ["Mystery"] })]).element).toBe("ombre");
    expect(elementOf([row(1, { genres: ["Fantasy"] })]).element).toBe("astral");
  });

  it("adds a secondary element when it is close", () => {
    const e = elementOf([row(1, { genres: ["Action"] }), row(2, { genres: ["Comedy"] })]);
    expect(e.secondary).not.toBeNull();
    expect(elementOf([row(1, { genres: ["Action"] }), row(2, { genres: ["Action"] }), row(3, { genres: ["Action"] }), row(4, { genres: ["Comedy"] })]).secondary).toBeNull();
  });

  it("ignores the backlog and defaults to Pétale", () => {
    expect(elementOf([row(1, { status: "plan_to_watch", genres: ["Horror"] })]).element).toBe("petale");
  });
});

describe("mood", () => {
  it("is proud right after a completion, moved after a great one", () => {
    expect(moodOf([row(1, { completedAt: NOW - DAY, updatedAt: NOW - DAY })], NOW).mood).toBe("fier");
    expect(moodOf([row(1, { completedAt: NOW - DAY, updatedAt: NOW - DAY, score: 10 })], NOW).mood).toBe("emu");
  });

  it("gets bored, then falls asleep without me", () => {
    expect(moodOf([row(1, { status: "watching", completedAt: null, updatedAt: NOW - 4 * DAY })], NOW).mood).toBe("ennuye");
    expect(moodOf([row(1, { status: "watching", completedAt: null, updatedAt: NOW - 9 * DAY })], NOW).mood).toBe("endormi");
    expect(moodOf([row(1, { status: "watching", completedAt: null, updatedAt: NOW - 3_600_000 })], NOW).mood).toBe("joyeux");
  });

  it("sulks after a drop", () => {
    expect(moodOf([row(1, { status: "dropped", completedAt: null, updatedAt: NOW - DAY })], NOW).mood).toBe("boudeur");
  });
});

describe("traits, accessories and lines", () => {
  it("finds traits", () => {
    const rows = Array.from({ length: 25 }, (_, i) => row(i, { score: 9 }));
    const ids = traitsOf(rows, NOW).map((t) => t.id);
    expect(ids).toContain("tendre");
    expect(ids).toContain("fidele");
  });

  it("unlocks accessories with progress", () => {
    const acc = accessoriesOf(Array.from({ length: 30 }, (_, i) => row(i)));
    expect(acc.find((a) => a.id === "echarpe")!.unlocked).toBe(true);
    expect(acc.find((a) => a.id === "couronne")!.progress).toBeCloseTo(0.3);
  });

  it("wears one head accessory at most", () => {
    const acc = accessoriesOf(Array.from({ length: 120 }, (_, i) => row(i, { score: 10, genres: ["Action", "Romance"] })));
    const w = worn(acc);
    expect(w.filter((id) => ["couronne", "casque", "bandeau", "fleur"].includes(id))).toEqual(["couronne"]);
    expect(w).toContain("echarpe");
  });

  it("talks about what I am watching", () => {
    const s = companionOf([row(1, { status: "watching", title: "Frieren", progress: 26, episodes: 28, completedAt: null, updatedAt: NOW - DAY })], NOW);
    expect(s.lines.some((l) => l.includes("Plus que 2 épisodes et Frieren"))).toBe(true);
  });
});
