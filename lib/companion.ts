/**
 * The companion: a little creature that lives in AniSync and grows with the way I watch.
 * Everything is derived from my list (pure, unit-tested in tests/companion.test.ts);
 * only its name, the pets and the last evolution I saw are stored.
 */
import type { CanonicalStatus } from "./mapping";

export interface CompanionRow {
  key: string;
  title: string;
  status: CanonicalStatus;
  /** 1-10 */
  score: number | null;
  genres: string[];
  progress: number;
  /** null when unknown */
  episodes: number | null;
  repeat: number;
  completedAt: number | null;
  updatedAt: number | null;
}

export type Element = "flamme" | "astral" | "petale" | "ombre";

export const ELEMENTS: Record<Element, { label: string; description: string; genres: readonly string[] }> = {
  flamme: { label: "Flamme", description: "Né de tes shōnen, de tes combats et de tes matchs.", genres: ["Action", "Sports", "Mecha", "Adventure", "Supernatural"] },
  astral: { label: "Astral", description: "Né des mondes lointains de ta fantasy et de ta SF.", genres: ["Fantasy", "Sci-Fi", "Mahou Shoujo"] },
  petale: { label: "Pétale", description: "Né de tes comédies, de ta romance et de tes tranches de vie.", genres: ["Comedy", "Slice of Life", "Romance", "Music", "Ecchi"] },
  ombre: { label: "Ombre", description: "Né de tes drames, de tes mystères et de tes thrillers.", genres: ["Drama", "Psychological", "Mystery", "Horror", "Thriller"] },
};

export const STAGES = [
  { name: "Œuf", minLevel: 1 },
  { name: "Bébé", minLevel: 2 },
  { name: "Jeune", minLevel: 6 },
  { name: "Adulte", minLevel: 13 },
  { name: "Légendaire", minLevel: 25 },
] as const;

export type Stage = 0 | 1 | 2 | 3 | 4;

export type MoodId = "joyeux" | "fier" | "emu" | "calme" | "ennuye" | "endormi" | "boudeur";

export const MOODS: Record<MoodId, string> = {
  joyeux: "Joyeux",
  fier: "Fier de toi",
  emu: "Ému",
  calme: "Tranquille",
  ennuye: "S'ennuie",
  endormi: "Endormi",
  boudeur: "Boudeur",
};

export type AccessoryId = "echarpe" | "couronne" | "casque" | "lunettes" | "bandeau" | "fleur" | "etoile";

export interface Accessory {
  id: AccessoryId;
  label: string;
  /** How to unlock it */
  condition: string;
  unlocked: boolean;
  /** 0-1 toward the unlock */
  progress: number;
}

export interface Trait {
  id: string;
  label: string;
  description: string;
}

export interface CompanionState {
  element: Element;
  secondary: Element | null;
  xp: number;
  level: number;
  /** XP at the start of this level and of the next */
  levelFrom: number;
  levelTo: number;
  stage: Stage;
  /** Level of the next evolution, null when legendary */
  nextStageLevel: number | null;
  mood: MoodId;
  traits: Trait[];
  accessories: Accessory[];
  lines: string[];
  episodes: number;
  completed: number;
  daysIdle: number | null;
}

const DAY = 86_400_000;
const XP_PER_COMPLETION = 25;
const LEVEL_STEP = 12;

export function levelOf(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / LEVEL_STEP)) + 1;
}

export function xpForLevel(level: number): number {
  return LEVEL_STEP * (level - 1) ** 2;
}

export function stageOf(level: number): Stage {
  let stage = 0;
  STAGES.forEach((s, i) => {
    if (level >= s.minLevel) stage = i;
  });
  return stage as Stage;
}

const WATCHED: ReadonlySet<CanonicalStatus> = new Set(["watching", "rewatching", "completed", "on_hold", "dropped"]);

/** The element whose genres weigh most in what I watched (the second one when it is close). */
export function elementOf(rows: readonly CompanionRow[]): { element: Element; secondary: Element | null } {
  const weight: Record<Element, number> = { flamme: 0, astral: 0, petale: 0, ombre: 0 };
  for (const row of rows) {
    if (!WATCHED.has(row.status)) continue;
    const w = 1 + (row.score ?? 6) / 10;
    for (const el of Object.keys(ELEMENTS) as Element[]) {
      if (row.genres.some((g) => ELEMENTS[el].genres.includes(g))) weight[el] += w;
    }
  }
  const ranked = (Object.entries(weight) as [Element, number][]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const [first, second] = ranked;
  return {
    element: first![1] > 0 ? first![0] : "petale",
    secondary: second && first![1] > 0 && second[1] >= first![1] * 0.6 ? second[0] : null,
  };
}

function countGenre(rows: readonly CompanionRow[], genres: readonly string[]): number {
  return rows.filter((r) => WATCHED.has(r.status) && r.genres.some((g) => genres.includes(g))).length;
}

export function accessoriesOf(rows: readonly CompanionRow[]): Accessory[] {
  const completed = rows.filter((r) => r.status === "completed").length;
  const perfect = rows.filter((r) => r.score === 10).length;
  const make = (id: AccessoryId, label: string, condition: string, have: number, need: number): Accessory => ({
    id,
    label,
    condition,
    unlocked: have >= need,
    progress: Math.min(1, have / need),
  });
  return [
    make("echarpe", "Écharpe", "Termine 25 anime", completed, 25),
    make("bandeau", "Bandeau de combat", "Regarde 20 anime d'action", countGenre(rows, ["Action"]), 20),
    make("lunettes", "Lunettes de détective", "Regarde 10 mystères ou thrillers psychologiques", countGenre(rows, ["Mystery", "Psychological"]), 10),
    make("fleur", "Fleur", "Regarde 10 romances", countGenre(rows, ["Romance"]), 10),
    make("casque", "Casque audio", "Regarde 5 anime musicaux", countGenre(rows, ["Music"]), 5),
    make("etoile", "Étoile filante", "Donne 5 fois 10/10", perfect, 5),
    make("couronne", "Couronne", "Termine 100 anime", completed, 100),
  ];
}

export function traitsOf(rows: readonly CompanionRow[], now: number): Trait[] {
  const traits: Trait[] = [];
  const rated = rows.filter((r) => r.score !== null && WATCHED.has(r.status));
  const mean = rated.length ? rated.reduce((n, r) => n + r.score!, 0) / rated.length : null;
  const recentDone = rows.filter((r) => r.status === "completed" && r.completedAt && now - r.completedAt < 14 * DAY).length;
  const rewatches = rows.reduce((n, r) => n + r.repeat, 0);
  const genres = new Set(rows.filter((r) => WATCHED.has(r.status)).flatMap((r) => r.genres));
  const planned = rows.filter((r) => r.status === "plan_to_watch").length;
  const dropped = rows.filter((r) => r.status === "dropped").length;
  const completed = rows.filter((r) => r.status === "completed").length;

  if (recentDone >= 3) traits.push({ id: "marathon", label: "Marathonien", description: `${recentDone} anime terminés en deux semaines.` });
  if (rewatches >= 3) traits.push({ id: "nostalgie", label: "Nostalgique", description: `${rewatches} revisionnages au compteur.` });
  if (genres.size >= 15) traits.push({ id: "explorateur", label: "Explorateur", description: `${genres.size} genres différents explorés.` });
  if (mean !== null && rated.length >= 10 && mean <= 6) traits.push({ id: "critique", label: "Critique impitoyable", description: `Moyenne de ${mean.toFixed(1)}/10.` });
  if (mean !== null && rated.length >= 10 && mean >= 8) traits.push({ id: "tendre", label: "Cœur tendre", description: `Moyenne de ${mean.toFixed(1)}/10.` });
  if (planned >= 50) traits.push({ id: "collection", label: "Collectionneur", description: `${planned} titres dans « À voir ».` });
  if (dropped === 0 && completed >= 20) traits.push({ id: "fidele", label: "Fidèle", description: "Jamais un abandon." });
  return traits;
}

export function moodOf(rows: readonly CompanionRow[], now: number): { mood: MoodId; daysIdle: number | null } {
  const last = rows.reduce((m, r) => Math.max(m, r.updatedAt ?? 0, r.completedAt ?? 0), 0);
  const daysIdle = last ? Math.max(0, (now - last) / DAY) : null;
  const recent = (t: number | null, days: number) => t !== null && now - t >= 0 && now - t < days * DAY;
  const justDone = rows.filter((r) => r.status === "completed" && recent(r.completedAt, 2));
  if (justDone.some((r) => (r.score ?? 0) >= 9)) return { mood: "emu", daysIdle };
  if (justDone.length) return { mood: "fier", daysIdle };
  if (daysIdle === null || daysIdle >= 7) return { mood: "endormi", daysIdle };
  if (daysIdle >= 3) return { mood: "ennuye", daysIdle };
  if (rows.some((r) => r.status === "dropped" && recent(r.updatedAt, 3))) return { mood: "boudeur", daysIdle };
  return { mood: daysIdle < 1 ? "joyeux" : "calme", daysIdle };
}

/** What the companion says, from what it sees in my list. */
export function linesOf(rows: readonly CompanionRow[], state: Omit<CompanionState, "lines">, now: number): string[] {
  const lines: string[] = [];
  const watching = rows
    .filter((r) => r.status === "watching" || r.status === "rewatching")
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  for (const r of watching.slice(0, 3)) {
    const left = r.episodes !== null ? r.episodes - r.progress : null;
    if (left !== null && left > 0 && left <= 4) lines.push(`Plus que ${left} épisode${left > 1 ? "s" : ""} et ${r.title} est terminé !`);
    else if (r.updatedAt && now - r.updatedAt > 10 * DAY) {
      lines.push(`Tu as laissé ${r.title} à l'épisode ${r.progress}… il t'attend.`);
    }
  }
  const lastTen = rows.filter((r) => r.score === 10).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
  if (lastTen) lines.push(`Un 10/10 pour ${lastTen.title} ? On a bon goût, toi et moi.`);
  if (state.daysIdle !== null && state.daysIdle >= 3) lines.push(`Ça fait ${Math.floor(state.daysIdle)} jours… on regarde un épisode ?`);
  const toNext = state.levelTo - state.xp;
  lines.push(`Encore ${toNext} XP et je passe niveau ${state.level + 1} !`);
  if (state.nextStageLevel !== null && state.nextStageLevel - state.level <= 2) lines.push("Je sens que je vais bientôt évoluer…");
  const planned = rows.filter((r) => r.status === "plan_to_watch").length;
  if (planned >= 20) lines.push(`Ton « À voir » compte ${planned} titres. Je dis ça, je dis rien.`);
  const dropped = rows.filter((r) => r.status === "dropped").length;
  if (dropped >= 5) lines.push(`${dropped} abandons… je ne juge pas. Enfin, un peu.`);
  if (state.mood === "fier") lines.push("Encore un de terminé ! Je suis fier de toi.");
  if (state.mood === "emu") lines.push("Celui-là… il m'a touché en plein cœur.");
  const flavour: Record<Element, string[]> = {
    flamme: ["Je brûle d'envie de voir la suite !", "Un épisode de plus et je deviens invincible."],
    astral: ["Chaque anime terminé ajoute une étoile à mon ciel.", "J'ai rêvé d'un monde de fantasy cette nuit."],
    petale: ["Un petit épisode avec un thé, ça te dit ?", "J'aime bien quand c'est doux et drôle."],
    ombre: ["Je n'ai toujours pas compris la fin de ton dernier thriller.", "Les meilleures histoires laissent des cicatrices."],
  };
  lines.push(...flavour[state.element]);
  lines.push(`${state.episodes} épisodes ensemble. Merci d'être là.`);
  return lines;
}

export function companionOf(rows: readonly CompanionRow[], now: number): CompanionState {
  const watched = rows.filter((r) => WATCHED.has(r.status));
  const episodes = watched.reduce((n, r) => n + r.progress * (1 + r.repeat), 0);
  const completed = rows.filter((r) => r.status === "completed").length;
  const xp = episodes + completed * XP_PER_COMPLETION;
  const level = levelOf(xp);
  const stage = stageOf(level);
  const { element, secondary } = elementOf(rows);
  const { mood, daysIdle } = moodOf(rows, now);
  const base = {
    element,
    secondary,
    xp,
    level,
    levelFrom: xpForLevel(level),
    levelTo: xpForLevel(level + 1),
    stage,
    nextStageLevel: stage < 4 ? STAGES[stage + 1]!.minLevel : null,
    mood,
    traits: traitsOf(rows, now),
    accessories: accessoriesOf(rows),
    episodes,
    completed,
    daysIdle,
  };
  return { ...base, lines: linesOf(rows, base, now) };
}

/** Accessories worn at once: one on the head, plus glasses, scarf and the orbiting star. */
export function worn(accessories: readonly Accessory[]): AccessoryId[] {
  const have = new Set(accessories.filter((a) => a.unlocked).map((a) => a.id));
  const head = (["couronne", "casque", "bandeau", "fleur"] as const).find((id) => have.has(id));
  return [...(head ? [head] : []), ...(["lunettes", "echarpe", "etoile"] as const).filter((id) => have.has(id))];
}
