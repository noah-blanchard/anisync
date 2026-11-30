/**
 * "Ton opening": an anime opening starring my list, written from my stats.
 * Pure and seeded: the same seed always gives the same title, cast, song and cuts.
 * Unit-tested in tests/opening.test.ts.
 */
import type { CanonicalStatus } from "./mapping";

export interface OpeningRow {
  key: string;
  title: string;
  cover: string | null;
  color: string | null;
  status: CanonicalStatus;
  /** 1-10 */
  score: number | null;
  genres: string[];
  studios: string[];
  progress: number;
  repeat: number;
  minutesWatched: number;
  completedAt: number | null;
  updatedAt: number | null;
}

export type OpeningStyle = "hype" | "epic" | "bright" | "dark";

export const STYLE_LABELS: Record<OpeningStyle, string> = {
  hype: "Shōnen survolté",
  epic: "Épopée",
  bright: "Lumineux",
  dark: "Sombre",
};

export interface CastMember {
  key: string;
  title: string;
  cover: string | null;
  color: string | null;
  role: string;
  detail: string;
}

export type SectionKind = "intro" | "verse" | "pre" | "chorus" | "outro";

export interface Section {
  kind: SectionKind;
  startBar: number;
  bars: number;
}

export interface Note {
  /** in beats from the start of the song */
  beat: number;
  /** in beats */
  length: number;
  midi: number;
  velocity: number;
}

export interface Song {
  bpm: number;
  /** MIDI note of the key's tonic (octave 3) */
  root: number;
  mode: "major" | "minor";
  /** Chord per bar: scale degree 0-6 */
  chords: number[];
  melody: Note[];
  totalBars: number;
}

export interface OpeningStat {
  value: string;
  label: string;
}

export interface OpeningScript {
  seed: number;
  style: OpeningStyle;
  title: string;
  subtitle: string;
  kicker: string;
  cast: CastMember[];
  stats: OpeningStat[];
  /** Words slammed during the chorus */
  slams: string[];
  /** Keys of the covers of the chorus montage, one per cut */
  montage: string[];
  sections: Section[];
  song: Song;
}

// ---------------------------------------------------------------------------
// Randomness
// ---------------------------------------------------------------------------

export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length) % list.length]!;
}

function shuffle<T>(rand: () => number, list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const fr = (n: number) => new Intl.NumberFormat("fr-FR").format(Math.round(n));

// ---------------------------------------------------------------------------
// Style
// ---------------------------------------------------------------------------

const STYLE_GENRES: Record<OpeningStyle, readonly string[]> = {
  hype: ["Action", "Sports", "Mecha", "Adventure", "Supernatural"],
  epic: ["Fantasy", "Sci-Fi", "Mahou Shoujo"],
  bright: ["Comedy", "Slice of Life", "Romance", "Music", "Ecchi"],
  dark: ["Drama", "Psychological", "Mystery", "Horror", "Thriller"],
};

/** The style that weighs most in my list (completed and watching count double, scores add weight). */
export function detectStyle(rows: readonly OpeningRow[]): OpeningStyle {
  const weight: Record<OpeningStyle, number> = { hype: 0, epic: 0, bright: 0, dark: 0 };
  for (const row of rows) {
    if (row.status === "plan_to_watch") continue;
    const w = (row.status === "completed" || row.status === "watching" ? 2 : 1) * (1 + (row.score ?? 6) / 10);
    for (const style of Object.keys(STYLE_GENRES) as OpeningStyle[]) {
      if (row.genres.some((g) => STYLE_GENRES[style].includes(g))) weight[style] += w;
    }
  }
  return (Object.entries(weight) as [OpeningStyle, number][]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
}

// ---------------------------------------------------------------------------
// Cast
// ---------------------------------------------------------------------------

const dateFr = (ms: number) => new Date(ms).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

/** The "characters" of the opening: titles that played a part in my story, each with a role. */
export function castOf(rows: readonly OpeningRow[], rand: () => number, max = 6): CastMember[] {
  const used = new Set<string>();
  const cast: CastMember[] = [];
  const add = (row: OpeningRow | undefined, role: string, detail: string) => {
    if (!row || used.has(row.key) || cast.length >= max) return;
    used.add(row.key);
    cast.push({ key: row.key, title: row.title, cover: row.cover, color: row.color, role, detail });
  };
  const withCover = rows.filter((r) => r.cover);
  const done = withCover.filter((r) => r.status === "completed" || r.status === "watching" || r.status === "rewatching");
  const byScore = [...done].sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.minutesWatched - a.minutesWatched);
  const loved = done.filter((r) => (r.score ?? 0) >= 8 && r.completedAt !== null).sort((a, b) => a.completedAt! - b.completedAt!);

  const best = byScore[0];
  add(best, "La référence", best?.score ? `${best.score}/10` : "Au sommet");
  const first = loved[0];
  add(first, "Le premier amour", first?.completedAt ? `Terminé en ${dateFr(first.completedAt)}` : "");
  const obsession = [...done].sort((a, b) => b.repeat - a.repeat || b.minutesWatched - a.minutesWatched)[0];
  add(
    obsession,
    "L'obsession",
    obsession && obsession.repeat > 0 ? `Revu ${obsession.repeat} fois` : `${fr((obsession?.minutesWatched ?? 0) / 60)} heures`,
  );
  const latest = loved[loved.length - 1];
  add(latest, "Le dernier coup de cœur", latest?.score ? `${latest.score}/10` : "");
  const fighting = withCover
    .filter((r) => r.status === "watching" || r.status === "rewatching")
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
  add(fighting, "Le combat en cours", fighting ? `Épisode ${fighting.progress}` : "");
  const haunting = withCover.filter((r) => r.status === "dropped").sort((a, b) => b.progress - a.progress)[0];
  add(haunting, "L'abandon qui hante", haunting ? `Lâché à l'épisode ${haunting.progress}` : "");
  const waiting = withCover.filter((r) => r.status === "plan_to_watch");
  if (waiting.length) add(pick(rand, waiting), "Celui qui t'attend", "Toujours dans « À voir »");
  // Not enough story yet: fill with the best rated.
  for (const row of byScore) add(row, "Un pilier", row.score ? `${row.score}/10` : "");
  return cast;
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

const TITLES: Record<OpeningStyle, readonly string[]> = {
  hype: ["{N} : la voie des {EP} épisodes", "Brise tes limites, {N} !", "{N} ne dort jamais", "{N} contre le monde entier"],
  epic: ["La chronique de {N}", "{N} et les {C} mondes", "{N}, l'arpenteur des saisons", "La légende de {N}"],
  bright: ["Les jours tranquilles de {N}", "{N}, encore un épisode", "Le printemps de {N}", "{N} et le ciel bleu"],
  dark: ["{N} : ce qui reste après la fin", "Le silence de {N}", "{N} ne se réveillera pas", "Les nuits blanches de {N}"],
};

const KICKERS: Record<OpeningStyle, readonly string[]> = {
  hype: ["第一話", "限界突破"],
  epic: ["伝説", "第一章"],
  bright: ["日常", "青春"],
  dark: ["終焉", "記憶"],
};

export function titleOf(style: OpeningStyle, name: string, counts: { episodes: number; completed: number }, rand: () => number) {
  return pick(rand, TITLES[style])
    .replaceAll("{N}", name)
    .replaceAll("{EP}", fr(counts.episodes))
    .replaceAll("{C}", fr(counts.completed))
    // French spacing before "!" and ":" must never break the line.
    .replace(/ ([!:?])/g, "\u00a0$1")
    .toUpperCase();
}

// ---------------------------------------------------------------------------
// Song
// ---------------------------------------------------------------------------

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** MIDI note of a scale degree (any integer, wraps over octaves). */
export function degreeToMidi(root: number, mode: Song["mode"], degree: number): number {
  const scale = mode === "major" ? MAJOR : MINOR;
  const octave = Math.floor(degree / 7);
  const step = ((degree % 7) + 7) % 7;
  return root + octave * 12 + scale[step]!;
}

/** The chord (three scale degrees) built on a degree. */
export function triad(degree: number): [number, number, number] {
  return [degree, degree + 2, degree + 4];
}

const STYLE_SONG: Record<OpeningStyle, { bpm: number; mode: Song["mode"] }> = {
  hype: { bpm: 174, mode: "minor" },
  epic: { bpm: 158, mode: "minor" },
  bright: { bpm: 150, mode: "major" },
  dark: { bpm: 138, mode: "minor" },
};

/** Four-bar progressions, as scale degrees (0 = I). */
const PROGRESSIONS: Record<Song["mode"], Record<"verse" | "pre" | "chorus", readonly (readonly number[])[]>> = {
  major: {
    verse: [[5, 3, 0, 4], [0, 4, 5, 3]],
    pre: [[3, 4, 2, 5], [1, 4, 0, 4]],
    // The "royal road" (IV-V-iii-vi), the progression of countless anime openings.
    chorus: [[3, 4, 2, 5], [3, 4, 2, 5]],
  },
  minor: {
    verse: [[0, 5, 2, 6], [0, 3, 6, 2]],
    pre: [[5, 6, 4, 4], [3, 4, 5, 6]],
    chorus: [[5, 6, 4, 0], [5, 6, 2, 0]],
  },
};

/** Eighth-note rhythm motifs for one bar (positions 0-7). */
const MOTIFS: readonly (readonly number[])[] = [
  [0, 2, 3, 4, 6],
  [0, 1, 2, 4, 5, 6],
  [0, 3, 4, 6, 7],
  [0, 2, 4, 5, 6],
  [0, 1, 3, 4, 6],
];

function chorusMelody(song: Pick<Song, "chords" | "root" | "mode">, startBar: number, bars: number, rand: () => number): Note[] {
  const notes: Note[] = [];
  const motifA = pick(rand, MOTIFS);
  const motifB = pick(rand, MOTIFS);
  // Melody lives around degree 7-11 (an octave above the root).
  let current = 7 + Math.floor(rand() * 3);
  for (let bar = 0; bar < bars; bar++) {
    const chord = song.chords[startBar + bar] ?? 0;
    const tones = triad(chord).map((d) => d + 7);
    const motif = bar % 4 === 2 ? motifB : motifA;
    const last = bar === bars - 1;
    motif.forEach((pos, k) => {
      const strong = pos % 4 === 0;
      if (strong) {
        // Nearest chord tone: the melody follows the harmony.
        current = tones.reduce((best, t) => (Math.abs(t - current) < Math.abs(best - current) ? t : best), tones[0]!);
      } else {
        current += rand() < 0.5 ? 1 : -1;
        if (rand() < 0.2) current += rand() < 0.5 ? 2 : -2;
      }
      current = Math.min(13, Math.max(5, current));
      const next = motif[k + 1] ?? 8;
      let length = (next - pos) / 2;
      // The last note of the chorus lands on the tonic and rings.
      if (last && k === motif.length - 1) {
        current = 7;
        length = Math.max(length, 2);
      }
      notes.push({
        beat: (startBar + bar) * 4 + pos / 2,
        length: Math.max(0.25, length * 0.95),
        midi: degreeToMidi(song.root + 12, song.mode, current),
        velocity: strong ? 1 : 0.8,
      });
    });
  }
  return notes;
}

export function songOf(style: OpeningStyle, sections: readonly Section[], rand: () => number): Song {
  const { bpm, mode } = STYLE_SONG[style];
  // Keys that sit well for a synth lead: A, B, C, D, E (octave 3).
  const root = pick(rand, [45, 47, 48, 50, 52]);
  const totalBars = sections.reduce((n, s) => n + s.bars, 0);
  const verseProg = pick(rand, PROGRESSIONS[mode].verse);
  const preProg = pick(rand, PROGRESSIONS[mode].pre);
  const chorusProg = pick(rand, PROGRESSIONS[mode].chorus);
  const chords: number[] = [];
  for (const section of sections) {
    const prog = section.kind === "chorus" ? chorusProg : section.kind === "pre" ? preProg : verseProg;
    for (let b = 0; b < section.bars; b++) chords.push(section.kind === "outro" ? (b === 0 ? prog[0]! : 0) : prog[b % 4]!);
  }
  const base = { root, mode, chords };
  const chorus = sections.find((s) => s.kind === "chorus");
  const melody = chorus ? chorusMelody(base, chorus.startBar, chorus.bars, rand) : [];
  return { bpm, root, mode, chords, melody, totalBars };
}

// ---------------------------------------------------------------------------
// Script
// ---------------------------------------------------------------------------

export function sectionsFor(castCount: number): Section[] {
  const verseBars = Math.max(4, Math.min(12, castCount * 2));
  const plan: [SectionKind, number][] = [
    ["intro", 4],
    ["verse", verseBars],
    ["pre", 4],
    ["chorus", 8],
    ["outro", 3],
  ];
  let start = 0;
  return plan.map(([kind, bars]) => {
    const section = { kind, startBar: start, bars };
    start += bars;
    return section;
  });
}

export function buildOpening(
  rows: readonly OpeningRow[],
  options: { name: string | null; seed: number; genreLabel?: (genre: string) => string },
): OpeningScript {
  const rand = seededRandom(options.seed);
  const style = detectStyle(rows);
  const label = options.genreLabel ?? ((g: string) => g);
  const name = (options.name?.trim() || "Toi").slice(0, 18);

  const watched = rows.filter((r) => r.status !== "plan_to_watch");
  const completed = rows.filter((r) => r.status === "completed").length;
  const episodes = watched.reduce((n, r) => n + r.progress * (1 + r.repeat), 0);
  const hours = watched.reduce((n, r) => n + r.minutesWatched, 0) / 60;

  const genreCounts = new Map<string, number>();
  for (const r of watched) for (const g of r.genres) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
  const topGenres = [...genreCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g);
  const studioCounts = new Map<string, number>();
  for (const r of watched) for (const s of r.studios) studioCounts.set(s, (studioCounts.get(s) ?? 0) + 1);
  const topStudio = [...studioCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];

  const cast = castOf(rows, rand);
  const sections = sectionsFor(cast.length);
  const song = songOf(style, sections, rand);

  const stats: OpeningStat[] = [
    { value: fr(watched.length), label: "anime" },
    { value: fr(episodes), label: "épisodes" },
    { value: fr(hours), label: "heures" },
    topStudio
      ? { value: topStudio[0], label: `studio fétiche · ${topStudio[1]} anime` }
      : { value: topGenres[0] ? label(topGenres[0]) : "∞", label: "genre de cœur" },
  ];

  // The chorus cuts on every beat (and every half beat in the last two bars): the best titles first, shuffled a bit.
  const chorus = sections.find((s) => s.kind === "chorus")!;
  const cuts = (chorus.bars - 2) * 4 + 2 * 8;
  const pool = watched
    .filter((r) => r.cover)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) + (rand() - 0.5) * 3)
    .map((r) => r.key);
  const montage: string[] = [];
  for (let i = 0; i < cuts && pool.length; i++) montage.push(pool[i % pool.length]!);

  const years = new Set(watched.map((r) => r.completedAt && new Date(r.completedAt).getFullYear()).filter(Boolean)).size;

  return {
    seed: options.seed,
    style,
    title: titleOf(style, name, { episodes, completed }, rand),
    subtitle: `Saison ${Math.max(1, years)} · ${fr(hours)} heures · ${fr(watched.length)} anime`.toUpperCase(),
    kicker: pick(rand, KICKERS[style]),
    cast,
    stats,
    slams: shuffle(rand, topGenres.slice(0, 4).map(label)).map((g) => `${g.toUpperCase()}\u00a0!`),
    montage,
    sections,
    song,
  };
}

/** Seconds per beat and the section playing at a beat. */
export function beatSeconds(bpm: number): number {
  return 60 / bpm;
}

export function sectionAt(sections: readonly Section[], beat: number): { section: Section; barInSection: number; beatInSection: number } | null {
  const bar = Math.floor(beat / 4);
  for (const section of sections) {
    if (bar >= section.startBar && bar < section.startBar + section.bars) {
      return { section, barInSection: bar - section.startBar, beatInSection: beat - section.startBar * 4 };
    }
  }
  return null;
}
