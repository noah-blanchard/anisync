/**
 * AniSync Mag: a weekly magazine about me, written from my list.
 * Pure and deterministic for a given week (unit-tested in tests/magazine.test.ts).
 */
import type { CanonicalStatus } from "./mapping";

export interface MagRow {
  key: string;
  title: string;
  cover: string | null;
  color: string | null;
  status: CanonicalStatus;
  /** 1-10 */
  score: number | null;
  /** AniList average, 0-10 */
  community: number | null;
  genres: string[];
  studios: string[];
  progress: number;
  episodes: number | null;
  repeat: number;
  year: number | null;
  minutesWatched: number;
  startedAt: number | null;
  completedAt: number | null;
  addedAt: number | null;
  updatedAt: number | null;
}

export interface MagEntry {
  key: string;
  title: string;
  cover: string | null;
  color: string | null;
}

export interface Brief {
  kicker: string;
  title: string;
  body: string;
  entry: MagEntry | null;
}

export interface Horoscope {
  sign: string;
  symbol: string;
  genre: string;
  text: string;
}

export interface Issue {
  number: number;
  /** epoch ms */
  date: number;
  name: string;
  star: MagEntry | null;
  headline: string;
  coverLines: string[];
  edito: { title: string; paragraphs: string[] };
  feature: {
    entry: MagEntry;
    kicker: string;
    title: string;
    standfirst: string;
    paragraphs: string[];
    quote: string;
    verdict: string;
    facts: { label: string; value: string }[];
  } | null;
  top: (MagEntry & { rank: number; score: number | null; line: string })[];
  briefs: Brief[];
  horoscope: Horoscope[];
  interview: { question: string; answer: string }[];
  quiz: (MagEntry & { hint: string })[];
  teaser: string;
  week: { episodes: number; completed: number; started: number; minutes: number };
}

const DAY = 86_400_000;
const WEEK = 7 * DAY;

const fr = (n: number) => new Intl.NumberFormat("fr-FR").format(Math.round(n));
const dec = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const month = (ms: number) => new Date(ms).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
const plural = (n: number, one: string, many = `${one}s`) => `${fr(n)} ${n > 1 ? many : one}`;

function seeded(seed: number): () => number {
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

const entryOf = (r: MagRow): MagEntry => ({ key: r.key, title: r.title, cover: r.cover, color: r.color });

/** Monday 00:00 of the week of `now` (local time). */
export function weekStart(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const day = (d.getDay() + 6) % 7;
  return d.getTime() - day * DAY;
}

/** Issue number: weeks since the first anime was added (at least 1). */
export function issueNumber(rows: readonly MagRow[], now: number): number {
  const first = rows.reduce((m, r) => Math.min(m, r.addedAt ?? r.startedAt ?? r.completedAt ?? Infinity), Infinity);
  if (!Number.isFinite(first)) return 1;
  return Math.max(1, Math.floor((weekStart(now) - weekStart(first)) / WEEK) + 1);
}

const WATCHED: ReadonlySet<CanonicalStatus> = new Set(["watching", "rewatching", "completed", "on_hold", "dropped"]);

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

function weekOf(rows: readonly MagRow[], now: number) {
  const from = now - WEEK;
  const recent = (t: number | null) => t !== null && t >= from && t <= now;
  const completed = rows.filter((r) => r.status === "completed" && recent(r.completedAt));
  const started = rows.filter((r) => recent(r.startedAt));
  const touched = rows.filter((r) => recent(r.updatedAt) && WATCHED.has(r.status));
  // Episodes of the week are not stored: estimate them from titles finished or started this week.
  const episodes = touched.reduce((n, r) => {
    if (r.completedAt && recent(r.completedAt) && r.startedAt && recent(r.startedAt)) return n + r.progress;
    if (r.completedAt && recent(r.completedAt)) return n + Math.min(r.progress, 6);
    return n + Math.min(r.progress, 3);
  }, 0);
  const minutes = touched.reduce((n, r) => n + (r.progress ? (r.minutesWatched / Math.max(1, r.progress)) * Math.min(r.progress, 3) : 0), 0);
  return { completed, started, touched, stats: { episodes, completed: completed.length, started: started.length, minutes } };
}

function featureOf(rows: readonly MagRow[], week: ReturnType<typeof weekOf>, rand: () => number, label: (g: string) => string): Issue["feature"] {
  const done = [...week.completed].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const watching = rows
    .filter((r) => r.status === "watching" || r.status === "rewatching")
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const best = rows.filter((r) => r.status === "completed" && r.cover).sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const r = done.find((x) => x.cover) ?? watching.find((x) => x.cover) ?? best[0];
  if (!r) return null;

  const finished = r.status === "completed";
  const studio = r.studios[0];
  const hours = r.minutesWatched / 60;
  const gap = r.score !== null && r.community !== null ? r.score - r.community : null;
  const days = r.startedAt && r.completedAt ? Math.max(1, Math.round((r.completedAt - r.startedAt) / DAY)) : null;

  const kicker = finished ? "Grand reportage" : "Enquête";
  const title = finished
    ? pick(rand, [`${r.title} : le récit d'une victoire`, `Dans les coulisses de ${r.title}`, `${r.title}, la fin d'une aventure`])
    : pick(rand, [`${r.title} : où en est-on vraiment ?`, `${r.title}, l'obsession du moment`, `Au cœur de ${r.title}`]);
  const standfirst = finished
    ? `${days ? `En ${plural(days, "jour")}` : "Au terme d'un long voyage"}, tu as bouclé ${plural(r.progress, "épisode")}. Retour sur une histoire qui ${r.score && r.score >= 8 ? "a marqué ta saison" : "n'a pas fait l'unanimité… dans ta tête"}.`
    : `Épisode ${r.progress}${r.episodes ? ` sur ${r.episodes}` : ""} : notre rédaction a suivi de près ton visionnage en cours.`;

  const paragraphs: string[] = [];
  paragraphs.push(
    `${r.year ? `Sorti en ${r.year}` : "Arrivé dans ta liste sans prévenir"}${studio ? ` et signé ${studio}` : ""}, ${r.title} ${r.genres.length ? `mélange ${r.genres.slice(0, 3).map(label).join(", ").toLowerCase()}` : "ne rentre dans aucune case"}. ${r.addedAt ? `Tu l'avais ajouté en ${month(r.addedAt)}` : "On ignore quand tu l'as découvert"}, et ${finished ? "il aura fallu attendre le bon moment pour lui donner sa chance." : "le voilà au centre de tes soirées."}`,
  );
  paragraphs.push(
    hours >= 1
      ? `Au total, ${dec(hours)} heures passées devant l'écran${r.repeat ? `, revisionnage${r.repeat > 1 ? "s" : ""} compris (${r.repeat} de plus)` : ""}. ${hours > 20 ? "Un investissement que peu de gens comprendraient." : "Un format qui se dévore."}`
      : "Un format court, mais qui laisse des traces.",
  );
  if (gap !== null && r.score !== null && r.community !== null) {
    paragraphs.push(
      Math.abs(gap) < 0.6
        ? `Ta note, ${r.score}/10, rejoint presque celle de la communauté AniList (${dec(r.community)}). Pour une fois, tout le monde est d'accord.`
        : gap > 0
          ? `Là où la communauté AniList s'arrête à ${dec(r.community)}, tu tranches : ${r.score}/10. « Ils n'ont pas compris », confie une source proche du dossier.`
          : `Douche froide : la communauté lui donne ${dec(r.community)}, tu n'accordes que ${r.score}/10. Un avis qui ne passera pas inaperçu.`,
    );
  } else if (!finished) {
    const left = r.episodes ? r.episodes - r.progress : null;
    paragraphs.push(left ? `Il reste ${plural(left, "épisode")}. Les paris sont ouverts sur la date de fin.` : "Personne ne sait quand cette histoire s'arrêtera.");
  }
  const quote =
    r.score === 10
      ? "« Il y aura un avant et un après. »"
      : r.score && r.score >= 8
        ? "« Je ne pensais pas que ça me toucherait autant. »"
        : finished
          ? "« Je l'ai fini. C'est déjà ça. »"
          : "« Juste un épisode de plus, et je dors. »";
  const facts = [
    { label: "Épisodes", value: r.episodes ? `${r.progress} / ${r.episodes}` : String(r.progress) },
    { label: "Ta note", value: r.score ? `${r.score}/10` : "—" },
    { label: "AniList", value: r.community !== null ? `${dec(r.community)}/10` : "—" },
    { label: "Temps", value: `${dec(hours)} h` },
  ];
  const verdict = !finished
    ? "Verdict en attente : la suite au prochain numéro."
    : r.score === 10
      ? "Chef-d'œuvre. La rédaction s'incline."
      : (r.score ?? 0) >= 8
        ? "Incontournable. À recommander sans hésiter."
        : (r.score ?? 0) >= 6
          ? "Sympathique, sans plus. Un bon moment."
          : "À oublier. On passe à la suite.";
  return { entry: entryOf(r), kicker, title, standfirst, paragraphs, quote, verdict, facts };
}

function briefsOf(rows: readonly MagRow[], now: number, rand: () => number): Brief[] {
  const briefs: Brief[] = [];
  const stale = rows
    .filter((r) => (r.status === "watching" || r.status === "rewatching") && r.updatedAt && now - r.updatedAt > 14 * DAY)
    .sort((a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0))[0];
  if (stale) {
    const days = Math.floor((now - stale.updatedAt!) / DAY);
    briefs.push({ kicker: "Disparition", title: `${stale.title} introuvable depuis ${days} jours`, body: `Dernier signe de vie : l'épisode ${stale.progress}. Toute personne disposant d'informations est priée de reprendre le visionnage.`, entry: entryOf(stale) });
  }
  const drop = rows.filter((r) => r.status === "dropped").sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
  if (drop) {
    briefs.push({ kicker: "Rupture", title: `Tu as quitté ${drop.title} à l'épisode ${drop.progress}`, body: pick(rand, ["Les proches évoquent un « manque d'alchimie ».", "Aucune réconciliation n'est prévue à ce stade.", "« Ce n'est pas toi, c'est moi », aurait-on entendu."]), entry: entryOf(drop) });
  }
  const planned = rows.filter((r) => r.status === "plan_to_watch").length;
  if (planned >= 10) briefs.push({ kicker: "Alerte", title: `La pile « À voir » atteint ${planned} titres`, body: planned > 100 ? "Les experts parlent d'un phénomène sans précédent." : "La situation reste sous contrôle. Pour l'instant.", entry: null });
  const rated = rows.filter((r) => r.score !== null && r.community !== null && WATCHED.has(r.status));
  const hated = [...rated].sort((a, b) => (a.score! - a.community!) - (b.score! - b.community!))[0];
  if (hated && hated.community! - hated.score! >= 1.5) briefs.push({ kicker: "Polémique", title: `${hated.score}/10 pour ${hated.title}`, body: `La communauté AniList lui accorde ${dec(hated.community!)}. Tu assumes.`, entry: entryOf(hated) });
  const loved = [...rated].sort((a, b) => (b.score! - b.community!) - (a.score! - a.community!))[0];
  if (loved && loved.score! - loved.community! >= 1.5 && loved !== hated) briefs.push({ kicker: "Coup de cœur", title: `${loved.title}, ton trésor caché`, body: `${loved.score}/10 de ton côté, ${dec(loved.community!)} pour le reste du monde. Tu avais raison avant tout le monde.`, entry: entryOf(loved) });
  const oldest = rows.filter((r) => r.year && WATCHED.has(r.status)).sort((a, b) => a.year! - b.year!)[0];
  if (oldest && oldest.year! < 2005) briefs.push({ kicker: "Archéologie", title: `Une pièce de ${oldest.year} retrouvée dans ta liste`, body: `${oldest.title} : les historiens sont formels, c'est le doyen de ta collection.`, entry: entryOf(oldest) });
  const rewatch = rows.filter((r) => r.repeat > 0).sort((a, b) => b.repeat - a.repeat)[0];
  if (rewatch) briefs.push({ kicker: "Récidive", title: `${rewatch.title} revu ${rewatch.repeat} fois`, body: "Le parquet n'a pas souhaité commenter.", entry: entryOf(rewatch) });
  const studios = new Map<string, number>();
  for (const r of rows) if (WATCHED.has(r.status)) for (const s of r.studios.slice(0, 1)) studios.set(s, (studios.get(s) ?? 0) + 1);
  const topStudio = [...studios.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topStudio && topStudio[1] >= 3) briefs.push({ kicker: "Économie", title: `${topStudio[0]}, premier employeur de tes soirées`, body: `${plural(topStudio[1], "anime")} au compteur. Les actionnaires se frottent les mains.`, entry: null });
  return briefs.slice(0, 6);
}

const SIGNS: [string, string][] = [
  ["Bélier", "♈"], ["Taureau", "♉"], ["Gémeaux", "♊"], ["Cancer", "♋"], ["Lion", "♌"], ["Vierge", "♍"],
  ["Balance", "♎"], ["Scorpion", "♏"], ["Sagittaire", "♐"], ["Capricorne", "♑"], ["Verseau", "♒"], ["Poissons", "♓"],
];

function horoscopeOf(rows: readonly MagRow[], rand: () => number, label: (g: string) => string): Horoscope[] {
  const counts = new Map<string, number>();
  for (const r of rows) if (WATCHED.has(r.status)) for (const g of r.genres) counts.set(g, (counts.get(g) ?? 0) + 1);
  const genres = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g).slice(0, 6);
  const backlog = rows.filter((r) => r.status === "plan_to_watch");
  const signs = [...SIGNS].sort(() => rand() - 0.5);
  return genres.map((genre, i) => {
    const next = backlog.filter((r) => r.genres.includes(genre)).sort(() => rand() - 0.5)[0];
    const mood = pick(rand, ["Les astres sont formels", "Mercure rétrograde, mais", "Une rencontre se profile", "Jupiter te sourit", "Prudence cette semaine", "La lune est pleine"]);
    const text = next
      ? `${mood} : ${next.title} t'attend dans ta pile. ${pick(rand, ["Lance le premier épisode avant dimanche.", "Ce soir, c'est le bon soir.", "Ne le fais pas attendre plus longtemps."])}`
      : `${mood} : ${counts.get(genre)} titres déjà vus dans ce genre. ${pick(rand, ["Ose sortir de ta zone de confort.", "Ta réputation te précède.", "Continue, tu es sur la bonne voie."])}`;
    const [sign, symbol] = signs[i % signs.length]!;
    return { sign, symbol, genre: label(genre), text };
  });
}

// ---------------------------------------------------------------------------
// Issue
// ---------------------------------------------------------------------------

export interface MagCompanion {
  name: string;
  element: string;
  level: number;
  stage: string;
  mood: string;
}

export function buildIssue(
  rows: readonly MagRow[],
  options: { name: string | null; now: number; companion?: MagCompanion | null; genreLabel?: (g: string) => string },
): Issue {
  const { now } = options;
  const label = options.genreLabel ?? ((g: string) => g);
  const name = options.name?.trim() || "Toi";
  const number = issueNumber(rows, now);
  const rand = seeded(number * 7919 + rows.length);
  const week = weekOf(rows, now);
  const watched = rows.filter((r) => WATCHED.has(r.status));
  const completed = rows.filter((r) => r.status === "completed");
  const totalEpisodes = watched.reduce((n, r) => n + r.progress * (1 + r.repeat), 0);
  const totalHours = watched.reduce((n, r) => n + r.minutesWatched, 0) / 60;
  const feature = featureOf(rows, week, rand, label);

  const top = [...completed]
    .filter((r) => r.score !== null)
    .sort((a, b) => b.score! - a.score! || b.minutesWatched - a.minutesWatched)
    .slice(0, 5)
    .map((r, i) => ({
      ...entryOf(r),
      rank: i + 1,
      score: r.score,
      line: [r.year, r.studios[0], r.genres.slice(0, 2).map(label).join(", ")].filter(Boolean).join(" · "),
    }));

  const headline = pick(rand, [
    `${name}, ${fr(totalEpisodes)} épisodes et pas une ride`,
    `${name} : « Je peux arrêter quand je veux »`,
    `${name} : ${fr(totalHours)} heures au compteur`,
    `Qui est vraiment ${name} ?`,
  ]).toUpperCase();

  const coverLines: string[] = [];
  if (week.stats.completed) coverLines.push(`${plural(week.stats.completed, "anime terminé")} cette semaine`);
  if (feature) coverLines.push(`${feature.kicker} : ${feature.entry.title}`);
  const planned = rows.filter((r) => r.status === "plan_to_watch").length;
  if (planned) coverLines.push(`Exclusif : la vérité sur ta pile de ${planned} titres`);
  if (options.companion) coverLines.push(`L'interview choc de ${options.companion.name}`);
  coverLines.push("Ton horoscope otaku");

  const editoParagraphs = [
    week.stats.completed || week.touched.length
      ? `Cette semaine, ${week.touched.length ? `tu as fait avancer ${plural(week.touched.length, "titre")}` : "tu as été discret"}${week.stats.completed ? ` et tu en as terminé ${fr(week.stats.completed)}` : ""}${week.stats.started ? `, sans compter ${plural(week.stats.started, "nouveau départ")}` : ""}. La rédaction est fière de toi.`
      : "Semaine calme dans ta liste : pas un épisode à se mettre sous la dent. La rédaction s'inquiète, mais ne juge pas.",
    `Depuis le premier numéro, ce sont ${fr(completed.length)} anime terminés, ${fr(totalEpisodes)} épisodes et quelque ${fr(totalHours)} heures de visionnage. De quoi remplir ${fr(totalHours / 24)} jours entiers sans dormir.`,
    pick(rand, [
      "Dans ce numéro, on t'a préparé de quoi lire entre deux épisodes. Bonne lecture.",
      "Installe-toi, prends un thé, et feuillette tranquillement. Ou lance un épisode, on ne t'en voudra pas.",
      "Comme toujours, toute ressemblance avec ta vraie vie serait parfaitement voulue.",
    ]),
  ];

  const c = options.companion;
  const interview = c
    ? [
        { question: `${c.name}, comment vas-tu en ce moment ?`, answer: `${c.mood}, merci. Je suis au niveau ${c.level}, ${c.stage.toLowerCase()} de lignée ${c.element}. Je grandis à chaque épisode, alors je compte sur ${name}.` },
        { question: "Qu'est-ce qui te rend le plus heureux ?", answer: feature ? `Quand on regarde ${feature.entry.title} ensemble. Et les 10/10, évidemment. Ça me donne des frissons partout.` : "Les soirées où on enchaîne les épisodes sans regarder l'heure." },
        { question: "Un reproche à faire ?", answer: planned > 20 ? `Sa pile « À voir » : ${planned} titres. Je dis ça, je dis rien.` : `Aucun. Enfin si : ${name} pourrait me caresser plus souvent.` },
        { question: "Tes ambitions ?", answer: "Devenir légendaire. Et porter une couronne. Je mérite une couronne." },
      ]
    : [];

  const quiz = [...completed]
    .filter((r) => r.cover && (r.score ?? 0) >= 7)
    .sort(() => rand() - 0.5)
    .slice(0, 4)
    .map((r) => ({ ...entryOf(r), hint: [r.year, r.genres[0] ? label(r.genres[0]) : null, r.episodes ? `${r.episodes} épisodes` : null].filter(Boolean).join(" · ") }));

  const nextUp = rows.filter((r) => r.status === "plan_to_watch").sort(() => rand() - 0.5)[0];
  const teaser = nextUp
    ? `La semaine prochaine : ${nextUp.title} enfin lancé ? Notre rédaction mène l'enquête.`
    : "La semaine prochaine : de nouvelles révélations sur ta liste. Ne manque pas ça.";

  return {
    number,
    date: now,
    name,
    star: feature?.entry ?? top[0] ?? null,
    headline,
    coverLines: coverLines.slice(0, 4),
    edito: { title: pick(rand, ["Le mot de la rédaction", "Édito", "Entre deux épisodes"]), paragraphs: editoParagraphs },
    feature,
    top,
    briefs: briefsOf(rows, now, rand),
    horoscope: horoscopeOf(rows, rand, label),
    interview,
    quiz,
    teaser,
    week: week.stats,
  };
}
