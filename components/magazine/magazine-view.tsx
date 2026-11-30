"use client";

import { ChevronLeftIcon, ChevronRightIcon, NewspaperIcon, PrinterIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useCompanion } from "@/hooks/use-companion";
import { useList } from "@/hooks/use-list";
import { useStats } from "@/hooks/use-stats";
import { ELEMENTS, MOODS, STAGES } from "@/lib/companion";
import { buildIssue, type Issue, type MagRow } from "@/lib/magazine";
import { genreLabel } from "@/lib/stats/labels";
import { cn } from "@/lib/utils";
import { Book, type BookHandle } from "./book";
import {
  BackPage,
  BriefsPage,
  CoverPage,
  EditoPage,
  FeatureArticle,
  FeatureOpener,
  HoroscopePage,
  InterviewPage,
  QuizPage,
  TopPage,
} from "./pages";

const CONTENTS = [
  { page: 3, label: "Grand reportage" },
  { page: 5, label: "Le Top 5" },
  { page: 6, label: "Faits divers" },
  { page: 7, label: "L'interview exclusive" },
  { page: 8, label: "Horoscope otaku" },
  { page: 9, label: "Jeux : devine l'anime" },
];

const iconBtn =
  "inline-flex size-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white backdrop-blur outline-none transition-transform hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/70 motion-safe:active:scale-90 disabled:opacity-30";

export function MagazineView() {
  const router = useRouter();
  const stats = useStats();
  const list = useList();
  const companion = useCompanion();
  const bookRef = React.useRef<BookHandle>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState<{ w: number; h: number } | null>(null);
  const [turned, setTurned] = React.useState(0);
  const [now] = React.useState(() => Date.now());

  React.useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      ro.disconnect();
      document.body.style.overflow = prev;
    };
  }, []);

  const issue = React.useMemo<Issue | null>(() => {
    if (!stats.data) return null;
    const colors = new Map<string, string | null>();
    for (const e of list.data?.entries ?? []) colors.set(e.key, e.color);
    const rows: MagRow[] = stats.data.rows.map((r) => ({
      key: r.key,
      title: r.title,
      cover: r.cover,
      color: colors.get(r.key) ?? null,
      status: r.status,
      score: r.score,
      community: r.community,
      genres: r.genres,
      studios: r.studios,
      progress: r.progress,
      episodes: r.episodes,
      repeat: r.repeat,
      year: r.year,
      minutesWatched: r.minutesWatched,
      startedAt: r.startedAt,
      completedAt: r.completedAt,
      addedAt: r.addedAt,
      updatedAt: r.updatedAt,
    }));
    const c = companion.data;
    return buildIssue(rows, {
      name: list.data?.connections.anilist?.username ?? list.data?.connections.mal?.username ?? null,
      now,
      genreLabel,
      companion:
        c && c.record.name
          ? { name: c.record.name, element: ELEMENTS[c.state.element].label, level: c.state.level, stage: STAGES[c.state.stage].name, mood: MOODS[c.state.mood] }
          : null,
    });
  }, [stats.data, list.data, companion.data, now]);

  const pages = React.useMemo(() => {
    if (!issue) return [];
    return [
      <CoverPage key="cover" issue={issue} />,
      <EditoPage key="edito" issue={issue} contents={CONTENTS} />,
      <FeatureOpener key="opener" issue={issue} />,
      <FeatureArticle key="article" issue={issue} />,
      <TopPage key="top" issue={issue} />,
      <BriefsPage key="briefs" issue={issue} />,
      <InterviewPage key="interview" issue={issue} companion={companion.data ?? null} />,
      <HoroscopePage key="horoscope" issue={issue} />,
      <QuizPage key="quiz" issue={issue} />,
      <BackPage key="back" issue={issue} />,
    ];
  }, [issue, companion.data]);

  const spread = Boolean(size && size.w > size.h * 1.05 && size.w >= 760);
  const total = spread ? Math.ceil(pages.length / 2) : pages.length - 1;
  // The book restarts on the cover when it switches between one and two pages.
  React.useEffect(() => setTurned(0), [spread]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown") bookRef.current?.next();
      else if (e.key === "ArrowLeft" || e.key === "PageUp") bookRef.current?.prev();
      else if (e.key === "Escape") router.back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const label = spread
    ? turned === 0
      ? "Couverture"
      : turned >= total
        ? "Quatrième de couverture"
        : `Pages ${turned * 2}–${turned * 2 + 1}`
    : turned === 0
      ? "Couverture"
      : `Page ${turned + 1} / ${pages.length}`;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[radial-gradient(120%_80%_at_50%_0%,#3a3127,#15110d_70%)] text-white print:static print:block print:bg-white">
      <style>{`@media print { @page { size: A4; margin: 0; } body * { visibility: hidden; } .mag-print, .mag-print * { visibility: visible; } .mag-print { position: absolute; inset: 0; } .mag-print > div { width: 210mm; height: 297mm; break-after: page; } }`}</style>

      <header className="flex items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:px-5 print:hidden">
        <button type="button" onClick={() => router.back()} aria-label="Fermer le magazine" className={iconBtn}>
          <XIcon className="size-5" />
        </button>
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <NewspaperIcon className="size-4 shrink-0 text-white/70" aria-hidden />
          <span className="truncate">AniSync Mag{issue ? ` · n° ${issue.number}` : ""}</span>
        </div>
        <button type="button" onClick={() => window.print()} aria-label="Imprimer le magazine" className={iconBtn} disabled={!issue}>
          <PrinterIcon className="size-5" />
        </button>
      </header>

      <div ref={stageRef} className="relative flex min-h-0 flex-1 items-center justify-center px-3 py-2 sm:px-8 print:hidden">
        {!issue ? (
          <div className="flex items-center gap-3 rounded-full border border-white/10 bg-white/10 px-5 py-3 text-sm" aria-live="polite">
            <NewspaperIcon className="size-4 motion-safe:animate-pulse" aria-hidden />
            {stats.isError ? `Impression impossible : ${stats.error.message}` : "La rédaction boucle le numéro…"}
          </div>
        ) : (
          size && <Book key={spread ? "spread" : "single"} ref={bookRef} pages={pages} spread={spread} width={size.w - 8} height={size.h - 8} onTurn={setTurned} />
        )}
      </div>

      {issue && (
        <footer className="flex items-center justify-center gap-4 px-3 pt-1 pb-[max(0.9rem,env(safe-area-inset-bottom))] print:hidden">
          <button type="button" onClick={() => bookRef.current?.prev()} disabled={turned === 0} aria-label="Page précédente" className={iconBtn}>
            <ChevronLeftIcon className="size-5" />
          </button>
          <div className="flex min-w-36 flex-col items-center gap-1.5">
            <span className="text-xs font-medium text-white/80 tabular-nums" aria-live="polite">
              {label}
            </span>
            <div className="flex gap-1" aria-hidden>
              {Array.from({ length: total + 1 }, (_, i) => (
                <span key={i} className={cn("h-1 rounded-full transition-all", i === turned ? "w-5 bg-white" : "w-1.5 bg-white/30")} />
              ))}
            </div>
          </div>
          <button type="button" onClick={() => bookRef.current?.next()} disabled={turned >= total} aria-label="Page suivante" className={iconBtn}>
            <ChevronRightIcon className="size-5" />
          </button>
        </footer>
      )}

      {/* Print: every page, one per sheet. */}
      {issue && (
        <div className="mag-print hidden print:block" aria-hidden>
          {pages.map((p, i) => (
            <div key={i}>{p}</div>
          ))}
        </div>
      )}
    </div>
  );
}
