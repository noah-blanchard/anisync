"use client";

import { useQuery } from "@tanstack/react-query";
import {
  CameraIcon,
  CompassIcon,
  CrosshairIcon,
  ExternalLinkIcon,
  InfoIcon,
  PauseIcon,
  PlayIcon,
  SmartphoneIcon,
  XIcon,
  ZapIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { useOverlay } from "@/components/overlay-context";
import { useList } from "@/hooks/use-list";
import { useStats } from "@/hooks/use-stats";
import { api } from "@/lib/client-api";
import { births as computeBirths, GALAXY_MODES, type GalaxyItem, type GalaxyMode } from "@/lib/galaxy";
import { scoreLabel, STATUS_LABELS } from "@/lib/labels";
import { genreLabel } from "@/lib/stats/labels";
import { cn } from "@/lib/utils";
import type { GalaxyEngine } from "./engine";

const PLAY_SECONDS = 14;
const glass = "border border-white/10 bg-black/45 text-white shadow-2xl backdrop-blur-xl";
const iconBtn = cn(
  glass,
  "inline-flex size-11 items-center justify-center rounded-full outline-none transition-[transform,background-color] hover:bg-black/60 focus-visible:ring-2 focus-visible:ring-white/70 motion-safe:active:scale-90 disabled:opacity-40",
);

function coverUrl(url: string) {
  return `/api/cover?u=${encodeURIComponent(url)}`;
}

function monthLabel(ms: number) {
  return new Date(ms).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

type MotionPermission = { requestPermission?: () => Promise<"granted" | "denied"> };

/** Gyroscope + shake. iOS asks for permission, from a tap. */
function useDeviceMotion(engine: GalaxyEngine | null, enabled: boolean) {
  React.useEffect(() => {
    if (!engine || !enabled) {
      engine?.setTilt(0, 0);
      return;
    }
    let base: { beta: number; gamma: number } | null = null;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      base ??= { beta: e.beta, gamma: e.gamma };
      engine.setTilt(((e.gamma - base.gamma) * Math.PI) / 180 * 0.9, ((e.beta - base.beta) * Math.PI) / 180 * 0.6);
    };
    let lastShake = 0;
    let prev: { x: number; y: number; z: number } | null = null;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x === null || a.y === null || a.z === null) return;
      if (prev) {
        const jolt = Math.abs(a.x - prev.x) + Math.abs(a.y - prev.y) + Math.abs(a.z - prev.z);
        const now = Date.now();
        if (jolt > 32 && now - lastShake > 4500) {
          lastShake = now;
          navigator.vibrate?.([30, 40, 60]);
          engine.gravity();
        }
      }
      prev = { x: a.x, y: a.y, z: a.z };
    };
    window.addEventListener("deviceorientation", onOrientation);
    window.addEventListener("devicemotion", onMotion);
    return () => {
      window.removeEventListener("deviceorientation", onOrientation);
      window.removeEventListener("devicemotion", onMotion);
      engine.setTilt(0, 0);
    };
  }, [engine, enabled]);
}

export function GalaxyView() {
  const router = useRouter();
  const { open } = useOverlay();
  const stats = useStats();
  const list = useList();
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = React.useState<GalaxyEngine | null>(null);
  const [mode, setMode] = React.useState<GalaxyMode>("galaxy");
  const [selected, setSelected] = React.useState<number | null>(null);
  const [reveal, setReveal] = React.useState(1);
  const [playing, setPlaying] = React.useState(false);
  const [progress, setProgress] = React.useState({ loaded: 0, total: 0 });
  const [motion, setMotion] = React.useState(false);
  const [legend, setLegend] = React.useState(false);
  const [hint, setHint] = React.useState(true);
  const [webglError, setWebglError] = React.useState(false);
  // Read after mount: the server cannot know (and must render the same markup).
  const [motionSupported, setMotionSupported] = React.useState(false);
  React.useEffect(() => setMotionSupported("DeviceOrientationEvent" in window && "ontouchstart" in window), []);

  // Stats give genres, scores and dates; the list gives the cover colours.
  const items = React.useMemo<GalaxyItem[]>(() => {
    const rows = stats.data?.rows ?? [];
    const colors = new Map<string, string | null>();
    for (const e of list.data?.entries ?? []) colors.set(e.key, e.color);
    return rows.map((r) => ({
      key: r.key,
      anilistId: r.anilistId,
      title: r.title,
      cover: r.cover,
      color: colors.get(r.key) ?? null,
      status: r.status,
      score: r.score,
      genres: r.genres,
      date: r.completedAt ?? r.startedAt ?? r.addedAt ?? r.updatedAt,
      year: r.year,
      studios: r.studios,
      minutesWatched: r.minutesWatched,
    }));
  }, [stats.data, list.data]);
  const ready = stats.isSuccess && (list.isSuccess || list.isError) && items.length > 0;
  const timeline = React.useMemo(() => computeBirths(items), [items]);

  const links = useQuery({
    queryKey: ["galaxy-links"],
    queryFn: () => api<{ links: Array<[number, number]> }>("/api/galaxy"),
    enabled: ready,
    staleTime: 6 * 60 * 60 * 1000,
  });

  // Build the engine once the data is there (and only once: refetches do not restart the show).
  const builtRef = React.useRef(false);
  React.useEffect(() => {
    if (!ready || builtRef.current || !canvasRef.current) return;
    builtRef.current = true;
    let instance: GalaxyEngine | null = null;
    let cancelled = false;
    void import("./engine").then(({ GalaxyEngine: Engine }) => {
      if (cancelled || !canvasRef.current) return;
      try {
        instance = new Engine(canvasRef.current, items, timeline.births, {
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          coverUrl,
          genreLabel,
          onSelect: setSelected,
          onProgress: (loaded, total) => setProgress({ loaded, total }),
        });
        setEngine(instance);
      } catch {
        setWebglError(true);
      }
    });
    return () => {
      cancelled = true;
      instance?.dispose();
      builtRef.current = false;
      setEngine(null);
    };
    // items / timeline are read once on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  React.useEffect(() => {
    if (!engine || !links.data) return;
    const byId = new Map<number, number>();
    items.forEach((it, i) => it.anilistId !== null && byId.set(it.anilistId, i));
    const pairs: Array<[number, number]> = [];
    for (const [a, b] of links.data.links) {
      const ia = byId.get(a);
      const ib = byId.get(b);
      if (ia !== undefined && ib !== undefined) pairs.push([ia, ib]);
    }
    engine.setLinks(pairs);
  }, [engine, links.data, items]);

  React.useEffect(() => engine?.setMode(mode), [engine, mode]);
  React.useEffect(() => engine?.setReveal(reveal, playing || reveal < 1), [engine, reveal, playing]);

  // Time machine playback.
  React.useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setReveal((r) => {
        const next = Math.min(1, r + dt / PLAY_SECONDS);
        if (next >= 1) setPlaying(false);
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useDeviceMotion(engine, motion);

  React.useEffect(() => {
    const t = setTimeout(() => setHint(false), 6000);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prev;
    };
  }, []);

  // Keyboard: 1-4 views, G gravity, Space time machine, Esc back out.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== "range") return;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey) return;
      const m = GALAXY_MODES[Number(e.key) - 1];
      if (m) setMode(m.id);
      else if (e.key === "g" || e.key === "G") engine?.gravity();
      else if (e.key === " ") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "Escape" && !document.querySelector("[role=dialog]")) {
        if (selected !== null) engine?.select(null);
        else router.back();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const togglePlay = () => {
    if (playing) return setPlaying(false);
    if (reveal >= 0.999) setReveal(0);
    setPlaying(true);
  };

  const enableMotion = async () => {
    if (motion) return setMotion(false);
    try {
      const O = window.DeviceOrientationEvent as unknown as MotionPermission;
      const M = window.DeviceMotionEvent as unknown as MotionPermission;
      if (O?.requestPermission && (await O.requestPermission()) !== "granted") throw new Error();
      if (M?.requestPermission) await M.requestPermission();
      setMotion(true);
      toast("Incline ton téléphone… et secoue-le pour voir 👀", { duration: 4000 });
    } catch {
      toast.error("Accès aux capteurs refusé");
    }
  };

  const share = async () => {
    if (!engine) return;
    const blob = await engine.capture(`AniSync · ${items.length} anime · ${GALAXY_MODES.find((m) => m.id === mode)?.label}`);
    if (!blob) return toast.error("Capture impossible");
    const file = new File([blob], `anisync-${mode}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: "Ma galaxie AniSync" }).catch(() => null);
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.success("Capture enregistrée");
  };

  const visibleCount = React.useMemo(() => {
    if (reveal >= 1) return items.length;
    let n = 0;
    for (const b of timeline.births) if (b <= reveal) n++;
    return n;
  }, [reveal, items.length, timeline.births]);
  const revealDate =
    timeline.from !== null && timeline.to !== null ? timeline.from + (timeline.to - timeline.from) * reveal : null;
  const current = selected !== null ? items[selected] : undefined;
  const loading = !ready && (stats.isPending || list.isPending);
  const empty = stats.isSuccess && items.length === 0;

  return (
    <div className="fixed inset-0 z-40 overflow-hidden bg-[#03040a] text-white select-none">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none outline-none"
        aria-label="Galaxie 3D de ta liste d'anime. Glisse pour tourner, pince ou molette pour zoomer, touche une jaquette pour t'en approcher."
        role="img"
      />

      {/* Top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-5">
        <button type="button" className={cn(iconBtn, "pointer-events-auto")} onClick={() => router.back()} aria-label="Quitter la galaxie">
          <XIcon className="size-5" />
        </button>

        <div
          role="radiogroup"
          aria-label="Forme"
          className={cn(glass, "pointer-events-auto flex gap-0.5 rounded-full p-1")}
        >
          {GALAXY_MODES.map((m, i) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              aria-keyshortcuts={String(i + 1)}
              onClick={() => setMode(m.id)}
              className={cn(
                "h-9 rounded-full px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:px-4",
                mode === m.id ? "bg-white text-black" : "text-white/75 hover:text-white",
              )}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto flex flex-col gap-2 sm:flex-row">
          <button type="button" className={iconBtn} onClick={() => engine?.recenter()} aria-label="Recentrer" disabled={!engine}>
            <CrosshairIcon className="size-5" />
          </button>
          <button type="button" className={iconBtn} onClick={() => engine?.gravity()} aria-label="Gravité : tout fait tomber" aria-keyshortcuts="G" disabled={!engine}>
            <ZapIcon className="size-5" />
          </button>
          {motionSupported && (
            <button
              type="button"
              className={cn(iconBtn, motion && "bg-white text-black hover:bg-white")}
              onClick={enableMotion}
              aria-pressed={motion}
              aria-label="Gyroscope et secousse"
            >
              <SmartphoneIcon className="size-5" />
            </button>
          )}
          <button type="button" className={iconBtn} onClick={share} aria-label="Capturer la vue" disabled={!engine}>
            <CameraIcon className="size-5" />
          </button>
          <button
            type="button"
            className={cn(iconBtn, legend && "bg-white text-black hover:bg-white")}
            onClick={() => setLegend((v) => !v)}
            aria-pressed={legend}
            aria-label="Légende"
          >
            <InfoIcon className="size-5" />
          </button>
        </div>
      </div>

      {legend && (
        <div className={cn(glass, "absolute top-20 left-3 max-w-xs rounded-2xl p-4 text-sm sm:top-24 sm:left-5")}>
          <p className="mb-2 font-semibold">Comment lire ta galaxie</p>
          <ul className="flex flex-col gap-1.5 text-white/80">
            <li><span className="text-white">Le cœur</span> : ce que tu regardes, en orbite.</li>
            <li><span className="text-white">Les amas</span> : un par genre ; plus ta note est haute, plus la jaquette est grande, brillante et proche du centre.</li>
            <li><span className="text-white">Les étoiles qui pulsent</span> : tes 10/10.</li>
            <li><span className="text-white">Les traits lumineux</span> : une saison et sa suite.</li>
            <li><span className="text-white">Le halo</span> : ton « À voir ».</li>
            <li><span className="text-white">La ceinture d&apos;astéroïdes</span> : tes abandons.</li>
          </ul>
          <p className="mt-3 text-xs text-white/60">Raccourcis : 1-4 formes · G gravité · Espace machine à remonter le temps</p>
        </div>
      )}

      {/* Loading / empty / errors */}
      {(loading || (engine && progress.total > 0 && progress.loaded < progress.total)) && (
        <div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center sm:top-24">
          <div className={cn(glass, "flex items-center gap-2 rounded-full px-4 py-2 text-sm")} aria-live="polite">
            <CompassIcon className="size-4 motion-safe:animate-spin" aria-hidden />
            {loading ? "Allumage des étoiles…" : `Jaquettes ${progress.loaded} / ${progress.total}`}
          </div>
        </div>
      )}
      {(empty || stats.isError || webglError) && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className={cn(glass, "max-w-sm rounded-3xl p-6 text-center")}>
            <p className="text-lg font-semibold">
              {webglError ? "Ton navigateur ne gère pas la 3D" : empty ? "Ta galaxie est vide" : "Galaxie indisponible"}
            </p>
            <p className="mt-1 text-sm text-white/70">
              {webglError
                ? "WebGL est désactivé ou non pris en charge."
                : empty
                  ? "Ajoute des anime pour allumer tes premières étoiles."
                  : stats.error?.message}
            </p>
            <Link href={empty ? "/add" : "/"} className="mt-4 inline-flex h-10 items-center rounded-full bg-white px-5 text-sm font-medium text-black">
              {empty ? "Ajouter un anime" : "Retour"}
            </Link>
          </div>
        </div>
      )}

      {hint && engine && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 mt-24 text-center text-sm text-white/70 motion-safe:animate-pulse">
          Glisse pour tourner · pince pour zoomer · touche une jaquette
        </p>
      )}

      {/* Selected cover */}
      {current && (
        <div className="absolute inset-x-3 bottom-[calc(7.5rem+env(safe-area-inset-bottom))] mx-auto max-w-md sm:bottom-32">
          <div className={cn(glass, "flex gap-3 rounded-3xl p-3")}>
            {current.cover && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverUrl(current.cover)} alt="" className="aspect-[2/3] w-16 shrink-0 rounded-xl object-cover" />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <p className="line-clamp-2 leading-snug font-semibold">{current.title}</p>
                <button type="button" onClick={() => engine?.select(null)} aria-label="Fermer" className="-mt-1 -mr-1 rounded-full p-1.5 text-white/70 hover:text-white">
                  <XIcon className="size-4" />
                </button>
              </div>
              <p className="text-xs text-white/70">
                {[STATUS_LABELS[current.status], current.score ? scoreLabel(current.score) : null, current.year]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {current.genres.length > 0 && (
                <p className="truncate text-xs text-white/60">{current.genres.slice(0, 3).map(genreLabel).join(" · ")}</p>
              )}
              <div className="mt-1 flex gap-2">
                <button
                  type="button"
                  onClick={() => open({ type: "detail", key: current.key })}
                  className="inline-flex h-9 items-center rounded-full bg-white px-4 text-sm font-medium text-black"
                >
                  Ouvrir la fiche
                </button>
                {current.anilistId !== null && (
                  <a
                    href={`https://anilist.co/anime/${current.anilistId}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Ouvrir sur AniList"
                    className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 text-white/80 hover:text-white"
                  >
                    <ExternalLinkIcon className="size-4" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Time machine */}
      {engine && timeline.from !== null && (
        <div className="absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] mx-auto max-w-2xl sm:bottom-5">
          <div className={cn(glass, "flex items-center gap-3 rounded-full py-2 pr-5 pl-2")}>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? "Mettre en pause" : "Rejouer mon histoire"}
              aria-keyshortcuts="Space"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-black outline-none focus-visible:ring-2 focus-visible:ring-white/70 motion-safe:active:scale-90"
            >
              {playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4 translate-x-px" />}
            </button>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="block truncate font-medium first-letter:uppercase">
                  {reveal >= 1 && !playing ? "Machine à remonter le temps" : revealDate !== null ? monthLabel(revealDate) : ""}
                </span>
                <span className="shrink-0 text-white/70 tabular-nums">{visibleCount} anime</span>
              </div>
              <input
                type="range"
                min={0}
                max={1000}
                value={Math.round(reveal * 1000)}
                onChange={(e) => {
                  setPlaying(false);
                  setReveal(Number(e.target.value) / 1000);
                }}
                aria-label="Date dans ton historique"
                aria-valuetext={revealDate !== null ? `${monthLabel(revealDate)}, ${visibleCount} anime` : undefined}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
