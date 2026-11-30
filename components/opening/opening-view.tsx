"use client";

import { GeistSans } from "geist/font/sans";
import { ClapperboardIcon, DownloadIcon, Gamepad2Icon, PlayIcon, RefreshCwIcon, ShuffleIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { useList } from "@/hooks/use-list";
import { useStats } from "@/hooks/use-stats";
import { buildOpening, STYLE_LABELS, type OpeningRow, type OpeningScript } from "@/lib/opening";
import { genreLabel } from "@/lib/stats/labels";
import { cn } from "@/lib/utils";
import { OpeningDirector } from "./director";
import { OpeningSynth } from "./synth";

type Phase = "loading" | "ready" | "playing" | "ended";

const glass = "border border-white/10 bg-black/55 text-white shadow-2xl backdrop-blur-xl";
const button =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold outline-none transition-transform focus-visible:ring-2 focus-visible:ring-white/70 motion-safe:active:scale-95 disabled:opacity-40";

function coverUrl(url: string) {
  return `/api/cover?u=${encodeURIComponent(url)}`;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Best recording format this browser offers (MP4 where possible: it plays everywhere). */
function recorderMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  // MP4 only with H.264: other codecs in MP4 do not play on iPhones.
  const candidates = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export function OpeningView() {
  const router = useRouter();
  const stats = useStats();
  const list = useList();
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [seed, setSeed] = React.useState<number | null>(null);
  const [phase, setPhase] = React.useState<Phase>("loading");
  const [loaded, setLoaded] = React.useState({ done: 0, total: 0 });
  const [recording, setRecording] = React.useState(false);
  const [size, setSize] = React.useState<{ w: number; h: number } | null>(null);
  const imagesRef = React.useRef(new Map<string, HTMLImageElement>());
  const directorRef = React.useRef<OpeningDirector | null>(null);
  const audioRef = React.useRef<AudioContext | null>(null);
  const synthRef = React.useRef<OpeningSynth | null>(null);
  const rafRef = React.useRef(0);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const [canRecord, setCanRecord] = React.useState(false);

  React.useEffect(() => {
    setSeed(Math.floor(Math.random() * 2 ** 31));
    // Vertical for phones (stories), horizontal for screens.
    setSize(window.innerHeight > window.innerWidth ? { w: 1080, h: 1920 } : { w: 1920, h: 1080 });
    setCanRecord(Boolean(recorderMime()) && "captureStream" in HTMLCanvasElement.prototype);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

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

  const dataReady = stats.isSuccess && (list.isSuccess || list.isError);
  const script = React.useMemo<OpeningScript | null>(
    () => (dataReady && seed !== null && rows.length > 0 ? buildOpening(rows, { name, seed, genreLabel }) : null),
    [dataReady, seed, rows, name],
  );

  // Load the covers the opening needs (same-origin, so the canvas can be recorded), then the font.
  React.useEffect(() => {
    if (!script || !size) return;
    let cancelled = false;
    setPhase("loading");
    const byKey = new Map(rows.map((r) => [r.key, r]));
    const keys = [...new Set([...script.cast.map((c) => c.key), ...script.montage])].filter(
      (k) => !imagesRef.current.has(k) && byKey.get(k)?.cover,
    );
    setLoaded({ done: 0, total: keys.length });
    let done = 0;
    const family = GeistSans.style.fontFamily;
    void Promise.all([
      document.fonts.load(`900 100px ${family}`).catch(() => null),
      ...keys.map(async (key) => {
        const img = await loadImage(coverUrl(byKey.get(key)!.cover!));
        if (img) imagesRef.current.set(key, img);
        done++;
        if (!cancelled) setLoaded({ done, total: keys.length });
      }),
    ]).then(() => {
      if (cancelled || !canvasRef.current) return;
      directorRef.current = new OpeningDirector(canvasRef.current, script, imagesRef.current, family, name ?? "toi");
      // Poster frame: the dim wall of covers from the intro.
      directorRef.current.render(2.5);
      setPhase("ready");
    });
    return () => {
      cancelled = true;
    };
  }, [script, size, rows, name]);

  const stopAll = React.useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    synthRef.current?.stop();
    synthRef.current = null;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  React.useEffect(
    () => () => {
      stopAll();
      void audioRef.current?.close();
    },
    [stopAll],
  );

  const play = async (record = false) => {
    if (!script || !directorRef.current || !canvasRef.current) return;
    stopAll();
    const ctx = audioRef.current ?? new AudioContext();
    audioRef.current = ctx;
    await ctx.resume();
    const synth = new OpeningSynth(ctx, script);
    synthRef.current = synth;
    const director = directorRef.current;
    const totalBeats = script.song.totalBars * 4;

    if (record) {
      const mime = recorderMime();
      if (!mime) return;
      const video = canvasRef.current.captureStream(30);
      const stream = new MediaStream([...video.getVideoTracks(), ...synth.stream.getAudioTracks()]);
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        setRecording(false);
        if (!chunks.length) return;
        void deliver(new Blob(chunks, { type: mime.split(";")[0] }));
      };
      recorderRef.current = recorder;
      recorder.start(500);
      setRecording(true);
    }

    synth.start(0.15);
    setPhase("playing");
    const loop = () => {
      const beat = synth.beat();
      director.render(beat);
      if (beat > totalBeats + 3) {
        setPhase("ended");
        if (recorderRef.current?.state === "recording") recorderRef.current.stop();
        return;
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  };

  const deliver = async (blob: Blob) => {
    const ext = blob.type.includes("mp4") ? "mp4" : "webm";
    const file = new File([blob], `mon-opening-anisync.${ext}`, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: script?.title });
        return;
      } catch {
        // Cancelled: fall back to a download.
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast.success("Vidéo enregistrée");
  };

  const quit = () => {
    if (recording && !window.confirm("L'enregistrement est en cours. Quitter quand même ?")) return;
    stopAll();
    router.back();
  };

  const reroll = () => {
    stopAll();
    setSeed(Math.floor(Math.random() * 2 ** 31));
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") quit();
      else if ((e.key === " " || e.key === "Enter") && (phase === "ready" || phase === "ended")) {
        e.preventDefault();
        void play();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const empty = stats.isSuccess && rows.length === 0;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black text-white select-none">
      {size && (
        <canvas
          ref={canvasRef}
          width={size.w}
          height={size.h}
          className="block"
          style={{ aspectRatio: `${size.w} / ${size.h}`, width: `min(100vw, calc(100dvh * ${size.w / size.h}))` }}
          role="img"
          aria-label={script ? `Opening : ${script.title}` : "Opening"}
        />
      )}

      <button
        type="button"
        onClick={quit}
        aria-label="Quitter l'opening"
        className={cn(glass, "absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3 inline-flex size-11 items-center justify-center rounded-full sm:left-5")}
      >
        <XIcon className="size-5" />
      </button>

      {recording && (
        <div className={cn(glass, "absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold sm:right-5")} aria-live="polite">
          <span className="size-2.5 rounded-full bg-red-500 motion-safe:animate-pulse" aria-hidden />
          Enregistrement… reste sur la page
        </div>
      )}

      {phase === "loading" && !empty && !stats.isError && (
        <div className={cn(glass, "absolute flex items-center gap-3 rounded-full px-5 py-3 text-sm")} aria-live="polite">
          <ClapperboardIcon className="size-4 motion-safe:animate-pulse" aria-hidden />
          {!script ? "Écriture du scénario…" : `Casting des jaquettes ${loaded.done} / ${loaded.total}`}
        </div>
      )}

      {(empty || stats.isError) && (
        <div className={cn(glass, "absolute max-w-sm rounded-3xl p-6 text-center")}>
          <p className="text-lg font-semibold">{empty ? "Pas encore d'histoire à raconter" : "Opening indisponible"}</p>
          <p className="mt-1 text-sm text-white/70">{empty ? "Ajoute et note quelques anime d'abord." : stats.error?.message}</p>
          <Link href={empty ? "/add" : "/"} className={cn(button, "mt-4 bg-white text-black")}>
            {empty ? "Ajouter un anime" : "Retour"}
          </Link>
        </div>
      )}

      {phase === "ready" && script && (
        <div className="absolute inset-x-4 flex flex-col items-center gap-5 text-center">
          <p className="text-xs font-semibold tracking-[0.3em] text-white/70 uppercase">Ton opening est prêt</p>
          <button
            type="button"
            onClick={() => void play()}
            aria-label="Lancer l'opening"
            className="group relative inline-flex size-28 items-center justify-center rounded-full bg-white text-black shadow-[0_0_80px_rgba(255,255,255,0.35)] outline-none focus-visible:ring-4 focus-visible:ring-white/60 motion-safe:active:scale-95"
          >
            <span className="absolute inset-0 rounded-full bg-white/40 motion-safe:animate-ping" aria-hidden />
            <PlayIcon className="relative size-11 translate-x-1" fill="currentColor" />
          </button>
          <p className="text-sm text-white/80">
            Style <span className="font-semibold text-white">{STYLE_LABELS[script.style]}</span> · {Math.round((script.song.totalBars * 4 * 60) / script.song.bpm)} s · {script.song.bpm} BPM
          </p>
          <p className="text-xs text-white/60">Monte le son 🔊</p>
          <Link href={`/rhythm?seed=${script.seed}`} className="text-xs font-semibold text-white/80 underline underline-offset-4 hover:text-white">
            Ou joue ce morceau en mode rythme 🎮
          </Link>
        </div>
      )}

      {phase === "ended" && script && !recording && (
        <div className={cn(glass, "absolute inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] mx-auto flex max-w-xl flex-wrap items-center justify-center gap-2 rounded-3xl p-3")}>
          <button type="button" onClick={() => void play()} className={cn(button, "bg-white text-black")}>
            <RefreshCwIcon className="size-4" />
            Revoir
          </button>
          <button type="button" onClick={reroll} className={cn(button, "border border-white/20")}>
            <ShuffleIcon className="size-4" />
            Nouvelle version
          </button>
          {canRecord && (
            <button type="button" onClick={() => void play(true)} className={cn(button, "border border-white/20")}>
              <DownloadIcon className="size-4" />
              Exporter la vidéo
            </button>
          )}
          <Link href={`/rhythm?seed=${script.seed}`} className={cn(button, "border border-white/20")}>
            <Gamepad2Icon className="size-4" />
            Jouer ce morceau
          </Link>
        </div>
      )}
    </div>
  );
}
