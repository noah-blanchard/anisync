import { describe, expect, it } from "vitest";
import {
  births,
  chronological,
  coverSize,
  galaxyLayout,
  helixLayout,
  layoutFor,
  sphereLayout,
  topGenres,
  tunnelLayout,
  type GalaxyItem,
} from "@/lib/galaxy";
import type { CanonicalStatus } from "@/lib/mapping";

function item(i: number, extra: Partial<GalaxyItem> = {}): GalaxyItem {
  return {
    key: `mal:${i}`,
    anilistId: 100 + i,
    title: `Anime ${i}`,
    cover: null,
    color: null,
    status: "completed",
    score: 7,
    genres: ["Action"],
    date: Date.UTC(2020, 0, 1) + i * 86_400_000,
    year: 2020,
    studios: [],
    minutesWatched: 0,
    ...extra,
  };
}

const statuses: CanonicalStatus[] = ["watching", "completed", "plan_to_watch", "dropped", "on_hold"];
const sample = Array.from({ length: 60 }, (_, i) =>
  item(i, { status: statuses[i % statuses.length]!, genres: i % 3 ? ["Action", "Drama"] : ["Comedy"], score: (i % 10) + 1 }),
);

const finite = (a: Float32Array) => a.every((v) => Number.isFinite(v));

describe("galaxy layouts", () => {
  it("place every item, with finite positions and sizes, in every mode", () => {
    for (const mode of ["galaxy", "helix", "sphere", "tunnel"] as const) {
      const l = layoutFor(mode, sample);
      expect(l.positions).toHaveLength(sample.length * 3);
      expect(l.sizes).toHaveLength(sample.length);
      expect(finite(l.positions)).toBe(true);
      expect([...l.sizes].every((s) => s > 0)).toBe(true);
    }
  });

  it("is deterministic", () => {
    expect([...galaxyLayout(sample).positions]).toEqual([...galaxyLayout(sample).positions]);
  });

  it("puts what I watch near the core, the backlog in a halo and drops in the belt", () => {
    const l = galaxyLayout(sample);
    const radius = (i: number) => Math.hypot(l.positions[i * 3]!, l.positions[i * 3 + 2]!);
    sample.forEach((it, i) => {
      if (it.status === "watching") expect(radius(i)).toBeLessThan(11);
      if (it.status === "plan_to_watch") expect(radius(i)).toBeGreaterThan(60);
      if (it.status === "dropped") expect(radius(i)).toBeGreaterThan(85);
    });
  });

  it("makes one cluster per common genre", () => {
    const l = galaxyLayout(sample);
    expect(l.clusters.map((c) => c.genre).sort()).toEqual(["Action", "Comedy"]);
    expect(l.clusters.reduce((n, c) => n + c.count, 0)).toBe(sample.filter((s) => s.status === "completed" || s.status === "on_hold").length);
  });

  it("grows covers with the score", () => {
    expect(coverSize({ status: "completed", score: 10 })).toBeGreaterThan(coverSize({ status: "completed", score: 5 }));
    expect(coverSize({ status: "dropped", score: 10 })).toBeLessThan(1);
  });

  it("orders the helix and the tunnel by date, with one marker per year", () => {
    const items = [item(1, { date: Date.UTC(2022, 5, 1) }), item(2, { date: Date.UTC(2019, 1, 1) }), item(3, { date: null })];
    expect(chronological(items)).toEqual([2, 1, 0]);
    expect(helixLayout(items).markers.map((m) => m.label)).toEqual(["2019", "2022"]);
    const t = tunnelLayout(items);
    expect(t.markers).toHaveLength(2);
    // Older is closer to the entrance (higher z).
    expect(t.positions[1 * 3 + 2]!).toBeGreaterThanOrEqual(t.positions[0 * 3 + 2]!);
  });

  it("puts the best rated at the top of the sphere", () => {
    const items = [item(1, { score: 2 }), item(2, { score: 10 }), item(3, { score: 6 })];
    const l = sphereLayout(items);
    expect(l.positions[1 * 3 + 1]!).toBeGreaterThan(l.positions[0 * 3 + 1]!);
  });
});

describe("births and genres", () => {
  it("normalizes dates between the first and the last", () => {
    const b = births([item(1, { date: 1000 }), item(2, { date: 3000 }), item(3, { date: null })]);
    expect([...b.births]).toEqual([0, 1, 0]);
    expect(b.from).toBe(1000);
    expect(b.to).toBe(3000);
  });

  it("handles a list without dates", () => {
    expect(births([item(1, { date: null })]).from).toBeNull();
  });

  it("keeps genres seen at least twice, most common first", () => {
    expect(topGenres([item(1, { genres: ["A", "B"] }), item(2, { genres: ["A"] }), item(3, { genres: ["C"] })])).toEqual(["A"]);
  });

  it("handles an empty list", () => {
    expect(galaxyLayout([]).positions).toHaveLength(0);
  });
});
