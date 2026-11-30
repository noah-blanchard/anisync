"use client";

import { GeistSans } from "geist/font/sans";
import { CalendarIcon, ClapperboardIcon, PlayIcon, RefreshCwIcon, ShuffleIcon, TrophyIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { Creature } from "@/components/companion/creature";
import { composeEvents, OpeningSynth } from "@/components/opening/synth";
import { useCompanion } from "@/hooks/use-companion";
import { useList } from "@/hooks/use-list";
import { useStats } from "@/hooks/use-stats";
import { worn, type MoodId } from "@/lib/companion";
import { buildOpening, STYLE_LABELS, type OpeningRow, type OpeningScript } from "@/lib/opening";
import {
  accuracy,
  chartOf,
  dailySeed,
  DIFFICULTIES,
  gradeOf,
  type ChartNote,
  type Difficulty,
  type Grade,
  type Judgement,
} from "@/lib/rhythm";
import { genreLabel } from "@/lib/stats/labels";
import { cn } from "@/lib/utils";
import { LANE_COLORS, LANE_KEYS, RhythmGame, type GameStats } from "./game";

type Phase = "loading" | "lobby" | "countdown" | "playing" | "results";

const STYLE_ACCENT: Record<OpeningScript["style"], string> = { hype: "#ff3b4e", epic: "#7c6cff", bright: "#ffb020", dark: "#3fd0ff" };
const KEYMAP: Record<string, number> = { d: 0, f: 1, j: 2, k: 3, arrowleft: 0, arrowdown: 1, arrowup: 2, arrowright: 3 };
const glass = "border border-white/10 bg-black/50 text-white shadow-2xl backdrop-blur-xl";
const pill =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold outline-none transition-transform focus-visible:ring-2 focus-visible:ring-white/70 motion-safe:active:scale-95 disabled:opacity-40";

interface Best {
  score: number;
  grade: Grade;
  accuracy: number;
}

function bestKey(seed: number, d: Difficulty) {
  return `anisync:rhythm:${seed}:${d}`;
}

function readBest(seed: number, d: Difficulty): Best | null {
  try {
    const raw = window.localStorage.getItem(bestKey(seed, d));
    return raw ? (JSON.parse(raw) as Best) : null;
  } catch {
    return null;
  }
}

function writeBest(seed: number, d: Difficulty, best: Best) {
  try {
    window.localStorage.setItem(bestKey(seed, d), JSON.stringify(best));
  } catch {
    // Storage blocked: the record lives for this session only.
  }
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

const GRADE_LINES: Record<Grade, string> = {
  S: "S ?! Je n'en reviens pas. Tu es une légende.",
  A: "Quelle performance ! J'ai dansé tout du long.",
  B: "Joli ! Encore un essai et c'est le A.",
  C: "Pas mal… on s'entraîne encore un peu ?",
  D: "Aïe. On dira que c'était l'échauffement.",
};

export function RhythmView() {
  const router = useRouter();
  const params = useSearchParams();
  const stats = useStats();
  const list = useList();
  const companion = useCompanion();
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const gameRef = React.useRef<RhythmGame | null>(null);
  const synthRef = React.useRef<OpeningSynth | null>(null);
  const audioRef = React.useRef<AudioContext | null>(null);
  const imagesRef = React.useRef(new Map<string, HTMLImageElement>());
  const pointerLanes = React.useRef(new Map<number, number>());
  const [seed, setSeed] = React.useState<number | null>(null);
  const [daily, setDaily] = React.useState(true);
  const [difficulty, setDifficulty] = React.useState<Difficulty>("normal");
  const [phase, setPhase] = React.useState<Phase>("loading");
  const [count, setCount] = React.useState(3);
  const [result, setResult] = React.useState<{ stats: GameStats; grade: Grade; accuracy: number; record: boolean } | null>(null);
  const [dance, setDance] = React.useState<{ key: number; mood: MoodId }>({ key: 0, mood: "calme" });
  const [bests, setBests] = React.useState<Partial<Record<Difficulty, Best>>>({});

  React.useEffect(() => {
    const fromUrl = Number(params.get("seed"));
    if (Number.isFinite(fromUrl) && fromUrl > 0) {
      setSeed(fromUrl);
      setDaily(fromUrl === dailySeed(new Date()));
    } else {
      setSeed(dailySeed(new Date()));
    }
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [params]);

  const name = list.data?.connections.anilist?.username ?? list.data?.connections.mal?.username ?? null;
  const rows = React.useMemo<OpeningRow[]>(() => {
    const colors = new Map<string, string | null>();
    for (const e of list.data?.entries ?? []) colors.set(e.key, e.color);
    return (stats.data?.rows ?? []).map((r) => ({
      key: r.key,
      title: r.title,
      cover: r.cover,
      color: colors.get(r.key) ?? null,
      status: r.status,
      score: r.score,
      genres: r.genres,
      studios: r.studios,
      progress: r.progress,
      repeat: r.repeat,
      minutesWatched: r.minutesWatched,
      completedAt: r.completedAt,
      updatedAt: r.updatedAt,
    }));
  }, [stats.data, list.data]);

  const ready = stats.isSuccess && (list.isSuccess || list.isError) && rows.length > 0 && seed !== null;
  const script = React.useMemo(() => (ready ? buildOpening(rows, { name, seed: seed!, genreLabel }) : null), [ready, rows, name, seed]);
  const charts = React.useMemo(() => {
    if (!script) return null;
    const events = composeEvents(script);
    return Object.fromEntries(DIFFICULTIES.map((d) => [d.id, chartOf(events, script.sections, d.id)])) as Record<Difficulty, ChartNote[]>;
  }, [script]);
  const accent = script ? STYLE_ACCENT[script.style] : "#fff";

  // Covers for the background.
  React.useEffect(() => {
    if (!script) return;
    let cancelled = false;
    setPhase("loading");
    const byKey = new Map(rows.map((r) => [r.key, r]));
    const keys = [...new Set([...script.cast.map((c) => c.key), ...script.montage])].filter((k) => !imagesRef.current.has(k) && byKey.get(k)?.cover);
    void Promise.all([
      document.fonts.load(`900 60px ${GeistSans.style.fontFamily}`).catch(() => null),
      ...keys.map(async (k) => {
        const img = await loadImage(`/api/cover?u=${encodeURIComponent(byKey.get(k)!.cover!)}`);
        if (img) imagesRef.current.set(k, img);
      }),
    ]).then(() => {
      if (cancelled) return;
      setBests(Object.fromEntries(DIFFICULTIES.map((d) => [d.id, readBest(script.seed, d.id) ?? undefined])));
      setPhase("lobby");
    });
    return () => {
      cancelled = true;
    };
  }, [script, rows]);

  const stop = React.useCallback(() => {
    gameRef.current?.dispose();
    gameRef.current = null;
    synthRef.current?.stop();
    synthRef.current = null;
  }, []);

  React.useEffect(
    () => () => {
      stop();
      void audioRef.current?.close();
    },
    [stop],
  );

  const onJudge = React.useCallback((j: Judgement, s: GameStats) => {
    if (j === "rate") setDance((d) => ({ key: d.key, mood: "boudeur" }));
    else if (s.combo % 10 === 0 || j === "parfait") setDance((d) => ({ key: s.combo % 10 === 0 ? d.key + 1 : d.key, mood: s.fever ? "fier" : s.combo >= 20 ? "joyeux" : "calme" }));
  }, []);

  const start = async () => {
    if (!script || !charts || !canvasRef.current) return;
    stop();
    const ctx = audioRef.current ?? new AudioContext({ latencyHint: "interactive" });
    audioRef.current = ctx;
    await ctx.resume();
    const synth = new OpeningSynth(ctx, script);
    synthRef.current = synth;
    // Development only: lets the automated tests play on the real audio clock.
    if (process.env.NODE_ENV === "development") (window as unknown as { __rhythmSynth?: OpeningSynth }).__rhythmSynth = synth;
    setResult(null);
    setDance({ key: 0, mood: "calme" });
    setPhase("countdown");
    setCount(3);
    // The song starts after the countdown; notes are already on their way.
    const lead = 2.4;
    synth.start(lead);
    gameRef.current = new RhythmGame(
      canvasRef.current,
      { chart: charts[difficulty], script, images: imagesRef.current, synth, difficulty, accent, font: GeistSans.style.fontFamily },
      {
        onJudge,
        onEnd: (s) => {
          const acc = accuracy(s.tally);
          const grade = gradeOf(acc, s.tally.rate === 0);
          const prev = readBest(script.seed, difficulty);
          const record = !prev || s.score > prev.score;
          if (record) writeBest(script.seed, difficulty, { score: s.score, grade, accuracy: acc });
          setBests((b) => ({ ...b, [difficulty]: record ? { score: s.score, grade, accuracy: acc } : b[difficulty] }));
          setResult({ stats: { ...s, tally: { ...s.tally } }, grade, accuracy: acc, record });
          setPhase("results");
          navigator.vibrate?.(grade === "S" ? [60, 50, 60, 50, 160] : 40);
        },
      },
    );
    for (const [i, delay] of [[2, 800], [1, 1600], [0, 2400]] as const) setTimeout(() => setCount(i), delay);
    setTimeout(() => setPhase((p) => (p === "countdown" ? "playing" : p)), 2400);
  };

  const quit = () => {
    stop();
    router.back();
  };

  // Keyboard: D F J K (or the arrows).
  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (phase === "playing" || phase === "countdown") {
          stop();
          setPhase("lobby");
        } else quit();
        return;
      }
      const lane = KEYMAP[e.key.toLowerCase()];
      if (lane === undefined || !gameRef.current || e.repeat) return;
      e.preventDefault();
      gameRef.current.press(lane);
    };
    const up = (e: KeyboardEvent) => {
      const lane = KEYMAP[e.key.toLowerCase()];
      if (lane !== undefined) gameRef.current?.release(lane);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  });

  const onPointerDown = (e: React.PointerEvent) => {
    const game = gameRef.current;
    if (!game) return;
    e.preventDefault();
    const lane = game.laneAt(e.clientX);
    pointerLanes.current.set(e.pointerId, lane);
    game.press(lane);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const lane = pointerLanes.current.get(e.pointerId);
    pointerLanes.current.delete(e.pointerId);
    if (lane !== undefined) gameRef.current?.release(lane);
  };

  const pet = companion.data;
  const empty = stats.isSuccess && rows.length === 0;
  const seconds = script ? Math.round((script.song.totalBars * 4 * 60) / script.song.bpm) : 0;

  return (
    <div className="fixed inset-0 z-40 overflow-hidden bg-[#06060d] text-white select-none">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Piste du jeu de rythme : touche les quatre colonnes, ou D, F, J et K, quand les notes atteignent la ligne."
        role="application"
      />

      <button
        type="button"
        onClick={quit}
        aria-label="Quitter"
        className={cn(glass, "absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-10 inline-flex size-11 items-center justify-center rounded-full sm:left-5")}
      >
        <XIcon className="size-5" />
      </button>

      {/* The companion dances along. */}
      {pet && (phase === "playing" || phase === "countdown") && (
        <div className="pointer-events-none absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-3 z-10 sm:left-6">
          <Creature
            element={pet.state.element}
            secondary={pet.state.secondary}
            stage={pet.state.stage}
            mood={dance.mood}
            accessories={worn(pet.state.accessories)}
            petKey={dance.key}
            className="size-20 drop-shadow-[0_0_20px_rgba(255,255,255,0.25)] sm:size-28"
          />
        </div>
      )}

      {phase === "countdown" && count > 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span key={count} className="text-[28vmin] font-black motion-safe:animate-in motion-safe:zoom-in-150 motion-safe:fade-in" style={{ color: accent, textShadow: `0 0 60px ${accent}` }}>
            {count}
          </span>
        </div>
      )}

      {phase === "loading" && !empty && !stats.isError && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className={cn(glass, "flex items-center gap-3 rounded-full px-5 py-3 text-sm")} aria-live="polite">
            <ClapperboardIcon className="size-4 motion-safe:animate-pulse" aria-hidden />
            Accordage des instruments…
          </div>
        </div>
      )}

      {(empty || stats.isError) && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className={cn(glass, "max-w-sm rounded-3xl p-6 text-center")}>
            <p className="text-lg font-semibold">{empty ? "Pas encore de morceau" : "Jeu indisponible"}</p>
            <p className="mt-1 text-sm text-white/70">{empty ? "Ajoute et note quelques anime : ta musique naît de ta liste." : stats.error?.message}</p>
            <Link href={empty ? "/add" : "/"} className={cn(pill, "mt-4 bg-white text-black")}>
              {empty ? "Ajouter un anime" : "Retour"}
            </Link>
          </div>
        </div>
      )}

      {phase === "lobby" && script && charts && (
        <div className="absolute inset-0 flex items-center justify-center overflow-y-auto p-4" style={{ background: `radial-gradient(90% 70% at 50% 30%, ${accent}33, transparent 70%), #06060d` }}>
          <div className="flex w-full max-w-md flex-col items-center gap-5 py-10 text-center">
            <span className={cn(glass, "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold tracking-wider uppercase")}>
              {daily ? <CalendarIcon className="size-3.5" /> : <ShuffleIcon className="size-3.5" />}
              {daily ? "Morceau du jour" : "Morceau libre"}
            </span>
            <div>
              <h1 className="text-3xl leading-tight font-black italic sm:text-4xl" style={{ textShadow: `0 0 30px ${accent}` }}>
                {script.title}
              </h1>
              <p className="mt-2 text-sm text-white/70">
                {STYLE_LABELS[script.style]} · {script.song.bpm} BPM · {seconds} s
              </p>
            </div>
            {pet && (
              <Creature element={pet.state.element} secondary={pet.state.secondary} stage={pet.state.stage} mood="joyeux" accessories={worn(pet.state.accessories)} className="size-28" />
            )}
            <div role="radiogroup" aria-label="Difficulté" className="grid w-full grid-cols-3 gap-2">
              {DIFFICULTIES.map((d) => {
                const best = bests[d.id];
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={difficulty === d.id}
                    onClick={() => setDifficulty(d.id)}
                    className={cn(
                      "flex flex-col items-center gap-0.5 rounded-2xl border px-2 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-white/70",
                      difficulty === d.id ? "border-transparent bg-white text-black" : "border-white/15 bg-white/5 text-white/80",
                    )}
                  >
                    <span className="font-bold">{d.label}</span>
                    <span className="text-xs opacity-70 tabular-nums">{charts[d.id].length} notes</span>
                    <span className="text-xs tabular-nums">{best ? `${best.grade} · ${new Intl.NumberFormat("fr-FR").format(best.score)}` : "—"}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => void start()} className={cn(pill, "h-14 w-full max-w-xs bg-white text-base text-black")} style={{ boxShadow: `0 0 40px ${accent}88` }}>
              <PlayIcon className="size-5" fill="currentColor" />
              Jouer
            </button>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-white/60">
              <span>Touche les colonnes au bon moment, ou</span>
              {LANE_KEYS.map((k, i) => (
                <kbd key={k} className="rounded-md border px-1.5 py-0.5 font-mono font-bold" style={{ borderColor: LANE_COLORS[i], color: LANE_COLORS[i] }}>
                  {k.toUpperCase()}
                </kbd>
              ))}
              <span>· Garde le doigt sur les notes longues · 30 de combo au refrain = Fever</span>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => { setSeed(Math.floor(Math.random() * 2 ** 31)); setDaily(false); }} className={cn(pill, "h-10 border border-white/20 px-4")}>
                <ShuffleIcon className="size-4" />
                Autre morceau
              </button>
              {!daily && (
                <button type="button" onClick={() => { setSeed(dailySeed(new Date())); setDaily(true); }} className={cn(pill, "h-10 border border-white/20 px-4")}>
                  <CalendarIcon className="size-4" />
                  Morceau du jour
                </button>
              )}
              <Link href="/opening" className={cn(pill, "h-10 border border-white/20 px-4")}>
                <ClapperboardIcon className="size-4" />
                Voir l&apos;opening
              </Link>
            </div>
          </div>
        </div>
      )}

      {phase === "results" && result && (
        <div className="absolute inset-0 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-md flex-col items-center gap-4 py-8 text-center motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95">
            <p className="text-xs font-semibold tracking-[0.3em] text-white/60 uppercase">{DIFFICULTIES.find((d) => d.id === difficulty)?.label}</p>
            <div className="relative">
              <span
                className="block text-[34vmin] leading-none font-black italic motion-safe:animate-in motion-safe:zoom-in-[3] motion-safe:duration-500 sm:text-[11rem]"
                style={{ color: result.grade === "S" ? "#ffd84a" : accent, textShadow: `0 0 50px ${result.grade === "S" ? "#ffd84a" : accent}` }}
              >
                {result.grade}
              </span>
            </div>
            {result.stats.tally.rate === 0 && <p className="text-lg font-black tracking-wider text-[#7df0ff]">FULL COMBO !</p>}
            <p className="text-4xl font-black tabular-nums">{new Intl.NumberFormat("fr-FR").format(result.stats.score)}</p>
            {result.record && (
              <p className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-black">
                <TrophyIcon className="size-3.5" />
                Nouveau record
              </p>
            )}
            <dl className="grid w-full grid-cols-3 gap-2 text-sm">
              {[
                ["Précision", `${(result.accuracy * 100).toFixed(1)} %`],
                ["Combo max", String(result.stats.maxCombo)],
                ["Notes", String(result.stats.total)],
                ["Parfait", String(result.stats.tally.parfait)],
                ["Super / Bien", `${result.stats.tally.super} / ${result.stats.tally.bien}`],
                ["Raté", String(result.stats.tally.rate)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl border border-white/10 bg-white/5 p-2">
                  <dt className="text-xs text-white/60">{k}</dt>
                  <dd className="font-bold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            {pet && (
              <div className="flex items-center gap-3 text-left">
                <Creature
                  element={pet.state.element}
                  secondary={pet.state.secondary}
                  stage={pet.state.stage}
                  mood={result.grade === "S" ? "emu" : result.grade === "A" ? "fier" : result.grade === "B" ? "joyeux" : "boudeur"}
                  accessories={worn(pet.state.accessories)}
                  petKey={1}
                  className="size-20 shrink-0"
                />
                <p className="rounded-2xl rounded-bl-sm bg-white/10 px-3 py-2 text-sm">
                  <span className="font-semibold">{pet.record.name ?? "Ton compagnon"} :</span> {GRADE_LINES[result.grade]}
                </p>
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" autoFocus onClick={() => void start()} className={cn(pill, "bg-white text-black")}>
                <RefreshCwIcon className="size-4" />
                Rejouer
              </button>
              <button type="button" onClick={() => setPhase("lobby")} className={cn(pill, "border border-white/20")}>
                Changer de difficulté
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
