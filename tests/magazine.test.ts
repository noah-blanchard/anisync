import { describe, expect, it } from "vitest";
import { buildIssue, issueNumber, weekStart, type MagRow } from "@/lib/magazine";

const NOW = new Date(2026, 10, 30, 20).getTime();
const DAY = 86_400_000;

function row(i: number, extra: Partial<MagRow> = {}): MagRow {
  return {
    key: `mal:${i}`, title: `Anime ${i}`, cover: `https://img/${i}.jpg`, color: "#3366ff", status: "completed",
    score: 7, community: 7.5, genres: ["Action", "Drama"], studios: ["MAPPA"], progress: 12, episodes: 12, repeat: 0,
    year: 2020, minutesWatched: 288, startedAt: NOW - 400 * DAY, completedAt: NOW - 380 * DAY, addedAt: NOW - 420 * DAY,
    updatedAt: NOW - 380 * DAY, ...extra,
  };
}

const rows = [
  row(1, { title: "Frieren", score: 10, community: 9.1, completedAt: NOW - 2 * DAY, startedAt: NOW - 6 * DAY, updatedAt: NOW - 2 * DAY }),
  row(2, { title: "Monster", status: "watching", completedAt: null, progress: 30, episodes: 74, updatedAt: NOW - 40 * DAY }),
  row(3, { title: "Drop", status: "dropped", completedAt: null, progress: 3, updatedAt: NOW - 5 * DAY }),
  row(4, { title: "Hated", score: 3, community: 8.6 }),
  row(5, { title: "Old", year: 1988, repeat: 2 }),
  ...Array.from({ length: 15 }, (_, i) => row(10 + i, { status: "plan_to_watch", score: null, completedAt: null, genres: ["Drama"] })),
];

describe("magazine", () => {
  it("numbers issues by week since the first anime", () => {
    expect(issueNumber(rows, NOW)).toBeGreaterThan(50);
    expect(issueNumber([], NOW)).toBe(1);
    expect(new Date(weekStart(NOW)).getDay()).toBe(1);
  });

  it("puts this week's best completion on the cover and in the feature", () => {
    const issue = buildIssue(rows, { name: "Noah", now: NOW });
    expect(issue.star?.title).toBe("Frieren");
    expect(issue.feature?.entry.title).toBe("Frieren");
    expect(issue.feature?.paragraphs.join(" ")).toContain("9,1");
    expect(issue.headline).toContain("NOAH");
    expect(issue.week.completed).toBe(1);
  });

  it("writes briefs from what happened", () => {
    const kickers = buildIssue(rows, { name: "Noah", now: NOW }).briefs.map((b) => b.kicker);
    expect(kickers).toEqual(expect.arrayContaining(["Disparition", "Rupture", "Alerte", "Polémique", "Archéologie", "Récidive"]));
  });

  it("ranks the top 5 by score", () => {
    const top = buildIssue(rows, { name: "Noah", now: NOW }).top;
    expect(top[0]!.title).toBe("Frieren");
    expect(top.map((t) => t.rank)).toEqual(top.map((_, i) => i + 1));
  });

  it("interviews the companion only when it exists", () => {
    expect(buildIssue(rows, { name: "Noah", now: NOW }).interview).toHaveLength(0);
    const withPet = buildIssue(rows, { name: "Noah", now: NOW, companion: { name: "Mochi", element: "Pétale", level: 12, stage: "Jeune", mood: "Joyeux" } });
    expect(withPet.interview[0]!.question).toContain("Mochi");
  });

  it("is stable within a week and works on an empty list", () => {
    expect(buildIssue(rows, { name: "Noah", now: NOW })).toEqual(buildIssue(rows, { name: "Noah", now: NOW }));
    const empty = buildIssue([], { name: null, now: NOW });
    expect(empty.feature).toBeNull();
    expect(empty.headline).toContain("TOI");
  });
});
