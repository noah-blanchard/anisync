/**
 * Galaxy: where each anime of my list sits in 3D, for every view (galaxy, helix, sphere, tunnel).
 * Pure and deterministic (seeded by the entry key), unit-tested in tests/galaxy.test.ts.
 */
import type { CanonicalStatus } from "./mapping";

export interface GalaxyItem {
  key: string;
  anilistId: number | null;
  title: string;
  cover: string | null;
  /** Dominant cover colour (#rrggbb) */
  color: string | null;
  status: CanonicalStatus;
  /** 1-10, null when not rated */
  score: number | null;
  genres: string[];
  /** When it entered my story: completion, else start, else added (epoch ms) */
  date: number | null;
  year: number | null;
  studios: string[];
  minutesWatched: number;
}

export type GalaxyMode = "galaxy" | "helix" | "sphere" | "tunnel";

export const GALAXY_MODES: { id: GalaxyMode; label: string }[] = [
  { id: "galaxy", label: "Galaxie" },
  { id: "helix", label: "Spirale" },
  { id: "sphere", label: "Sphère" },
  { id: "tunnel", label: "Tunnel" },
];

export interface Cluster {
  /** AniList genre, or "" for the rest */
  genre: string;
  center: [number, number, number];
  radius: number;
  count: number;
}

export interface Marker {
  label: string;
  position: [number, number, number];
}

export interface Layout {
  /** x, y, z per item */
  positions: Float32Array;
  /** Cover width per item (height is 1.5 ×) */
  sizes: Float32Array;
  clusters: Cluster[];
  /** Year labels (helix, tunnel) */
  markers: Marker[];
  /** Where the camera looks first, and from how far */
  focus: { target: [number, number, number]; distance: number; elevation: number };
}

export const COVER_RATIO = 1.5;

// ---------------------------------------------------------------------------
// Seeded randomness
// ---------------------------------------------------------------------------

export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ACTIVE: ReadonlySet<CanonicalStatus> = new Set(["watching", "rewatching"]);

export function coverSize(item: Pick<GalaxyItem, "status" | "score">): number {
  if (item.status === "dropped") return 0.85;
  if (item.status === "plan_to_watch") return 1;
  const score = item.score ?? 5.5;
  return 1.05 + (score / 10) ** 2 * 1.75;
}

/** Order used by the helix and the tunnel: oldest first, undated at the start. */
export function chronological(items: readonly GalaxyItem[]): number[] {
  return items
    .map((item, index) => ({ index, date: item.date ?? -Infinity, key: item.key }))
    .sort((a, b) => a.date - b.date || a.key.localeCompare(b.key))
    .map((x) => x.index);
}

/** 0-1 per item along my history, for the time machine (undated = always there). */
export function births(items: readonly GalaxyItem[]): { births: Float32Array; from: number | null; to: number | null } {
  const dates = items.map((i) => i.date).filter((d): d is number => d !== null);
  const out = new Float32Array(items.length);
  if (dates.length === 0) return { births: out, from: null, to: null };
  const from = Math.min(...dates);
  const to = Math.max(...dates);
  const span = Math.max(to - from, 1);
  items.forEach((item, i) => {
    out[i] = item.date === null ? 0 : (item.date - from) / span;
  });
  return { births: out, from, to };
}

/** The genres that get their own cluster: the most common ones, up to `max`. */
export function topGenres(items: readonly GalaxyItem[], max = 8): string[] {
  const counts = new Map<string, number>();
  for (const item of items) for (const g of item.genres) counts.set(g, (counts.get(g) ?? 0) + 1);
  return [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([g]) => g);
}

/** Pushes overlapping covers apart in the x/z plane (a few relaxation passes). */
function relax(indices: readonly number[], positions: Float32Array, sizes: Float32Array, passes = 6) {
  for (let pass = 0; pass < passes; pass++) {
    for (let a = 0; a < indices.length; a++) {
      const i = indices[a]!;
      for (let b = a + 1; b < indices.length; b++) {
        const j = indices[b]!;
        const dx = positions[j * 3]! - positions[i * 3]!;
        const dz = positions[j * 3 + 2]! - positions[i * 3 + 2]!;
        const dy = positions[j * 3 + 1]! - positions[i * 3 + 1]!;
        const min = ((sizes[i]! + sizes[j]!) / 2) * 1.15;
        if (Math.abs(dy) > min * COVER_RATIO) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 0.01;
        const push = (min - d) / 2;
        const ux = d2 === 0 ? 1 : dx / d;
        const uz = d2 === 0 ? 0 : dz / d;
        positions[i * 3] = positions[i * 3]! - ux * push;
        positions[i * 3 + 2] = positions[i * 3 + 2]! - uz * push;
        positions[j * 3] = positions[j * 3]! + ux * push;
        positions[j * 3 + 2] = positions[j * 3 + 2]! + uz * push;
      }
    }
  }
}

function set(positions: Float32Array, i: number, x: number, y: number, z: number) {
  positions[i * 3] = x;
  positions[i * 3 + 1] = y;
  positions[i * 3 + 2] = z;
}

// ---------------------------------------------------------------------------
// Layouts
// ---------------------------------------------------------------------------

/**
 * A spiral galaxy: what I am watching orbits the core, each common genre is a cluster on the arms
 * (the better the score, the bigger and the closer to its heart), the backlog is an outer halo
 * and dropped titles are an asteroid belt.
 */
export function galaxyLayout(items: readonly GalaxyItem[]): Layout {
  const n = items.length;
  const positions = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const genres = topGenres(items);
  const members = new Map<string, number[]>();
  for (const g of [...genres, ""]) members.set(g, []);

  items.forEach((item, i) => {
    sizes[i] = coverSize(item);
    const rand = rng(hashString(item.key));
    if (ACTIVE.has(item.status)) {
      const angle = rand() * Math.PI * 2;
      const r = 6 + rand() * 4;
      set(positions, i, Math.cos(angle) * r, gaussian(rand) * 0.8, Math.sin(angle) * r);
    } else if (item.status === "plan_to_watch") {
      const angle = rand() * Math.PI * 2;
      const r = 62 + rand() * 16;
      set(positions, i, Math.cos(angle) * r, gaussian(rand) * 5, Math.sin(angle) * r);
    } else if (item.status === "dropped") {
      const angle = rand() * Math.PI * 2;
      const r = 88 + rand() * 6;
      set(positions, i, Math.cos(angle) * r, gaussian(rand) * 1.2, Math.sin(angle) * r);
    } else {
      const genre = item.genres.find((g) => genres.includes(g)) ?? "";
      members.get(genre)!.push(i);
    }
  });

  const groups = [...members.entries()].filter(([, list]) => list.length > 0);
  const clusters: Cluster[] = [];
  groups.forEach(([genre, list], c) => {
    // Clusters wind outwards along a two-armed spiral.
    const arm = c % 2;
    const step = Math.floor(c / 2);
    const angle = arm * Math.PI + step * 1.15;
    const radius = 22 + step * 9;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const spread = 3 + Math.sqrt(list.length) * 1.9;
    for (const i of list) {
      const item = items[i]!;
      const rand = rng(hashString(`${item.key}:${genre}`));
      const quality = (item.score ?? 5.5) / 10;
      const r = Math.sqrt(rand()) * spread * (1.25 - quality * 0.75);
      const a = rand() * Math.PI * 2;
      // Swirl: the farther from the core, the more the cluster bends with the arm.
      const swirl = r * 0.05;
      const lx = Math.cos(a + swirl) * r;
      const lz = Math.sin(a + swirl) * r * 0.8;
      set(positions, i, cx + lx, gaussian(rand) * (0.6 + r * 0.06), cz + lz);
    }
    relax(list, positions, sizes);
    clusters.push({ genre, center: [cx, 0, cz], radius: spread + 3, count: list.length });
  });

  return { positions, sizes, clusters, markers: [], focus: { target: [0, 0, 0], distance: 82, elevation: 0.62 } };
}

const HELIX_PER_TURN = 30;
const HELIX_RADIUS = 20;
const HELIX_RISE = 0.12;

/** A tower: my history as a helix, one floor after the other, oldest at the bottom. */
export function helixLayout(items: readonly GalaxyItem[]): Layout {
  const n = items.length;
  const positions = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const markers: Marker[] = [];
  let lastYear: number | null = null;
  chronological(items).forEach((index, rank) => {
    const item = items[index]!;
    const angle = (rank / HELIX_PER_TURN) * Math.PI * 2;
    const y = rank * HELIX_RISE - (n * HELIX_RISE) / 2;
    set(positions, index, Math.cos(angle) * HELIX_RADIUS, y, Math.sin(angle) * HELIX_RADIUS);
    sizes[index] = Math.min(2.4, coverSize(item) * 0.9);
    const year = item.date !== null ? new Date(item.date).getFullYear() : null;
    if (year !== null && year !== lastYear) {
      markers.push({ label: String(year), position: [0, y, 0] });
      lastYear = year;
    }
  });
  return {
    positions,
    sizes,
    clusters: [],
    markers,
    focus: { target: [0, (n * HELIX_RISE) / 2 - 4, 0], distance: 58, elevation: 0.12 },
  };
}

/** Everything on a globe, the best rated at the top. */
export function sphereLayout(items: readonly GalaxyItem[]): Layout {
  const n = items.length;
  const positions = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const radius = Math.max(12, Math.sqrt(n) * 1.55);
  const order = items
    .map((item, index) => ({ index, score: item.score ?? 0, key: item.key }))
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const golden = Math.PI * (3 - Math.sqrt(5));
  order.forEach(({ index }, rank) => {
    const y = n === 1 ? 0 : 1 - (rank / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = golden * rank;
    set(positions, index, Math.cos(theta) * r * radius, y * radius, Math.sin(theta) * r * radius);
    sizes[index] = Math.min(2.2, coverSize(items[index]!) * 0.85);
  });
  return { positions, sizes, clusters: [], markers: [], focus: { target: [0, 0, 0], distance: radius * 2.6, elevation: 0.25 } };
}

export const TUNNEL_PER_RING = 12;
export const TUNNEL_RADIUS = 9;
export const TUNNEL_STEP = 3.6;

/** An endless corridor lined with covers, oldest at the entrance; each year is a gate. */
export function tunnelLayout(items: readonly GalaxyItem[]): Layout {
  const n = items.length;
  const positions = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const markers: Marker[] = [];
  let lastYear: number | null = null;
  chronological(items).forEach((index, rank) => {
    const item = items[index]!;
    const ring = Math.floor(rank / TUNNEL_PER_RING);
    const angle = ((rank % TUNNEL_PER_RING) / TUNNEL_PER_RING) * Math.PI * 2 + ring * 0.26;
    const z = -ring * TUNNEL_STEP;
    set(positions, index, Math.cos(angle) * TUNNEL_RADIUS, Math.sin(angle) * TUNNEL_RADIUS, z);
    sizes[index] = 1.9;
    const year = item.date !== null ? new Date(item.date).getFullYear() : null;
    if (year !== null && year !== lastYear) {
      markers.push({ label: String(year), position: [0, 0, z - TUNNEL_STEP / 2] });
      lastYear = year;
    }
  });
  return { positions, sizes, clusters: [], markers, focus: { target: [0, 0, 12], distance: 0.01, elevation: 0 } };
}

export function layoutFor(mode: GalaxyMode, items: readonly GalaxyItem[]): Layout {
  switch (mode) {
    case "helix":
      return helixLayout(items);
    case "sphere":
      return sphereLayout(items);
    case "tunnel":
      return tunnelLayout(items);
    default:
      return galaxyLayout(items);
  }
}

/** Length of the tunnel (camera travel), in world units. */
export function tunnelLength(count: number): number {
  return Math.ceil(count / TUNNEL_PER_RING) * TUNNEL_STEP;
}
