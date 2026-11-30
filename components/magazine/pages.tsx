/* eslint-disable @next/next/no-img-element -- covers are remote CDN images laid out freely on the page */
"use client";

import * as React from "react";
import { Creature } from "@/components/companion/creature";
import type { CompanionPayload } from "@/hooks/use-companion";
import { worn } from "@/lib/companion";
import type { Issue, MagEntry } from "@/lib/magazine";
import { cn } from "@/lib/utils";

const SERIF = "Georgia, 'Iowan Old Style', 'Times New Roman', serif";
const INK = "#1b1815";
const PAPER = "#f7f2e8";

export function accentOf(issue: Issue): string {
  const c = issue.star?.color;
  return c && /^#[0-9a-f]{6}$/i.test(c) ? c : "#e63946";
}

const longDate = (ms: number) => new Date(ms).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/** A page: paper, its own container (all sizes are in cqw, so it scales with the page). */
export function Paper({ children, className, dark = false, number }: { children?: React.ReactNode; className?: string; dark?: boolean; number?: number }) {
  return (
    <div
      className={cn("@container relative h-full w-full overflow-hidden", className)}
      style={{ background: dark ? "#111" : PAPER, color: dark ? "#fff" : INK }}
    >
      {/* Paper grain */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.35] mix-blend-multiply"
        style={{ backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.45 0 0 0 0 0.4 0 0 0 0 0.33 0 0 0 0.18 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")" }}
      />
      <div className="relative h-full w-full">{children}</div>
      {number !== undefined && (
        <span className="absolute bottom-[2.5cqw] left-1/2 -translate-x-1/2 font-mono text-[2cqw] opacity-50">{number}</span>
      )}
    </div>
  );
}

function Cover({ entry, className, alt = "" }: { entry: MagEntry | null; className?: string; alt?: string }) {
  if (!entry?.cover) return <div className={cn("bg-neutral-300", className)} style={{ background: entry?.color ?? undefined }} />;
  return <img src={entry.cover} alt={alt} className={cn("object-cover", className)} draggable={false} />;
}

function Kicker({ children, accent }: { children: React.ReactNode; accent: string }) {
  return (
    <span className="inline-block px-[1.2cqw] py-[0.4cqw] text-[2.3cqw] font-black tracking-[0.15em] text-white uppercase" style={{ background: accent }}>
      {children}
    </span>
  );
}

function Barcode({ seed }: { seed: number }) {
  const bars: number[] = [];
  let a = seed;
  for (let i = 0; i < 38; i++) {
    a = (a * 16807) % 2147483647;
    bars.push(1 + (a % 3));
  }
  let x = 0;
  return (
    <svg viewBox="0 0 120 50" className="h-full w-full" aria-hidden>
      <rect width="120" height="50" fill="#fff" />
      {bars.map((w, i) => {
        const r = i % 2 === 0 ? <rect key={i} x={4 + x} y="4" width={w} height="34" fill="#000" /> : null;
        x += w + 0.6;
        return r;
      })}
      <text x="60" y="47" textAnchor="middle" fontSize="7" fontFamily="monospace" fill="#000">
        3 760{String(seed).padStart(6, "0").slice(-6)} 042
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

export function CoverPage({ issue }: { issue: Issue }) {
  const accent = accentOf(issue);
  return (
    <Paper dark>
      <Cover entry={issue.star} className="absolute inset-0 h-full w-full" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/85" />
      <div className="absolute inset-x-[5cqw] top-[4cqw] flex items-end justify-between">
        <div className="text-[19cqw] leading-[0.8] font-black tracking-[-0.06em] text-white drop-shadow-[0_0.6cqw_1.5cqw_rgba(0,0,0,0.5)]">ANISYNC</div>
      </div>
      <div className="absolute inset-x-[5cqw] top-[20.5cqw] flex justify-between text-[2.3cqw] font-bold tracking-[0.2em] text-white/90 uppercase">
        <span>Le Mag · N° {issue.number}</span>
        <span>{longDate(issue.date)}</span>
      </div>
      <ul className="absolute top-[32cqw] left-[5cqw] flex w-[42cqw] flex-col gap-[3cqw]">
        {issue.coverLines.map((line) => (
          <li key={line} className="border-l-[1cqw] pl-[2cqw] text-[3.4cqw] leading-tight font-extrabold text-white drop-shadow" style={{ borderColor: accent }}>
            {line}
          </li>
        ))}
      </ul>
      <div className="absolute inset-x-[5cqw] bottom-[17cqw]">
        <Kicker accent={accent}>À la une</Kicker>
        <h1 className="mt-[2cqw] text-[8.6cqw] leading-[0.92] font-black tracking-[-0.03em] text-white drop-shadow-[0_0.5cqw_1cqw_rgba(0,0,0,0.6)]">{issue.headline}</h1>
      </div>
      <div className="absolute bottom-[4cqw] left-[5cqw] text-[2.2cqw] font-semibold text-white/80">Gratuit pour toi · Ne peut être vendu</div>
      <div className="absolute right-[5cqw] bottom-[4cqw] h-[10cqw] w-[22cqw]">
        <Barcode seed={issue.number * 97 + 13} />
      </div>
    </Paper>
  );
}

export function EditoPage({ issue, contents }: { issue: Issue; contents: { page: number; label: string }[] }) {
  const accent = accentOf(issue);
  return (
    <Paper number={2}>
      <div className="flex h-full flex-col px-[7cqw] pt-[7cqw] pb-[8cqw]">
        <div className="flex items-baseline justify-between border-b-[0.4cqw] pb-[2cqw]" style={{ borderColor: INK }}>
          <span className="text-[6cqw] font-black tracking-[-0.04em]">Sommaire</span>
          <span className="text-[2.2cqw] font-bold tracking-[0.2em] uppercase">N° {issue.number}</span>
        </div>
        <ol className="mt-[3cqw] flex flex-col">
          {contents.map((c) => (
            <li key={c.label} className="flex items-baseline gap-[2cqw] border-b border-black/15 py-[1.4cqw] text-[3cqw]">
              <span className="w-[6cqw] font-black tabular-nums" style={{ color: accent }}>
                {String(c.page).padStart(2, "0")}
              </span>
              <span className="font-semibold">{c.label}</span>
            </li>
          ))}
        </ol>
        <div className="mt-[5cqw] flex-1 overflow-hidden" style={{ fontFamily: SERIF }}>
          <h2 className="text-[5cqw] leading-none font-bold italic">{issue.edito.title}</h2>
          <div className="mt-[2.5cqw] columns-2 gap-[4cqw] text-[2.75cqw] leading-[1.45] text-justify hyphens-auto">
            {issue.edito.paragraphs.map((p, i) => (
              <p key={i} className={cn("mb-[1.6cqw]", i === 0 && "first-letter:float-left first-letter:mr-[1cqw] first-letter:text-[9cqw] first-letter:leading-[0.8] first-letter:font-bold")}>
                {p}
              </p>
            ))}
            <p className="text-right font-semibold italic">— La rédaction</p>
          </div>
        </div>
      </div>
    </Paper>
  );
}

export function FeatureOpener({ issue }: { issue: Issue }) {
  const f = issue.feature;
  const accent = accentOf(issue);
  if (!f) return <Paper number={3} />;
  return (
    <Paper dark number={undefined}>
      <Cover entry={f.entry} className="absolute inset-0 h-full w-full scale-105" />
      <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 35%, ${accent}cc 75%, #000 100%)` }} />
      <div className="absolute inset-x-[6cqw] bottom-[8cqw]">
        <Kicker accent="#000">{f.kicker}</Kicker>
        <h2 className="mt-[2.5cqw] text-[9.5cqw] leading-[0.9] font-black tracking-[-0.03em] text-white">{f.title}</h2>
        <p className="mt-[3cqw] text-[3.2cqw] leading-snug font-medium text-white/90" style={{ fontFamily: SERIF }}>
          {f.standfirst}
        </p>
      </div>
    </Paper>
  );
}

export function FeatureArticle({ issue }: { issue: Issue }) {
  const f = issue.feature;
  const accent = accentOf(issue);
  if (!f) return <Paper number={4} />;
  return (
    <Paper number={4}>
      <div className="flex h-full flex-col px-[7cqw] pt-[7cqw] pb-[8cqw]">
        <div className="text-[2.2cqw] font-black tracking-[0.2em] uppercase" style={{ color: accent }}>
          {f.kicker} · {f.entry.title}
        </div>
        <div className="mt-[3cqw] columns-2 gap-[4cqw] text-[2.75cqw] leading-[1.5] text-justify hyphens-auto" style={{ fontFamily: SERIF }}>
          {f.paragraphs.map((p, i) => (
            <p key={i} className={cn("mb-[1.8cqw]", i === 0 && "first-letter:float-left first-letter:mr-[1cqw] first-letter:text-[10cqw] first-letter:leading-[0.8] first-letter:font-bold")}>
              {p}
            </p>
          ))}
        </div>
        <blockquote className="my-[4cqw] border-y-[0.5cqw] py-[3cqw] text-center text-[5.4cqw] leading-tight font-bold italic" style={{ borderColor: accent, fontFamily: SERIF }}>
          {f.quote}
        </blockquote>
        <figure className="flex min-h-0 flex-1 gap-[3cqw] pb-[4cqw]">
          <Cover entry={f.entry} className="h-full max-h-[48cqw] min-h-0 w-auto shrink-0 rotate-[-2deg] border-[1cqw] border-white shadow-[0_1cqw_2.5cqw_rgba(0,0,0,0.25)]" />
          <figcaption className="flex min-w-0 flex-col justify-end gap-[1.5cqw]" style={{ fontFamily: SERIF }}>
            <span className="text-[2.2cqw] italic opacity-60">Ci-contre : {f.entry.title}, pièce maîtresse du dossier.</span>
            <span className="text-[2cqw] font-black tracking-[0.2em] uppercase not-italic" style={{ color: accent, fontFamily: "inherit" }}>
              Le verdict
            </span>
            <span className="text-[4.2cqw] leading-tight font-bold">{f.verdict}</span>
          </figcaption>
        </figure>
        <dl className="mt-auto grid grid-cols-4 gap-[2cqw]">
          {f.facts.map((x) => (
            <div key={x.label} className="border-t-[0.4cqw] pt-[1.2cqw]" style={{ borderColor: INK }}>
              <dt className="text-[1.9cqw] font-bold tracking-[0.15em] uppercase opacity-60">{x.label}</dt>
              <dd className="text-[4cqw] font-black tabular-nums">{x.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Paper>
  );
}

export function TopPage({ issue }: { issue: Issue }) {
  const accent = accentOf(issue);
  return (
    <Paper number={5}>
      <div className="flex h-full flex-col px-[7cqw] pt-[7cqw] pb-[8cqw]">
        <h2 className="text-[10cqw] leading-[0.85] font-black tracking-[-0.05em]">
          Le Top <span style={{ color: accent }}>5</span>
        </h2>
        <p className="mt-[1.5cqw] text-[2.8cqw] italic opacity-70" style={{ fontFamily: SERIF }}>
          Le classement officiel, établi par toi seul·e, sans possibilité de recours.
        </p>
        <ol className="mt-[4cqw] flex flex-1 flex-col justify-between gap-[2cqw]">
          {issue.top.map((t) => (
            <li key={t.key} className="flex items-center gap-[3cqw]">
              <span className="w-[10cqw] text-right text-[12cqw] leading-none font-black tracking-[-0.06em]" style={{ color: t.rank === 1 ? accent : INK, WebkitTextStroke: t.rank === 1 ? undefined : `0.3cqw ${INK}`, opacity: t.rank === 1 ? 1 : 0.9 }}>
                {t.rank}
              </span>
              <Cover entry={t} className="aspect-[2/3] w-[11cqw] shrink-0 shadow-[0_0.6cqw_1.5cqw_rgba(0,0,0,0.25)]" />
              <div className="min-w-0">
                <div className="line-clamp-2 text-[3.6cqw] leading-tight font-black">{t.title}</div>
                <div className="mt-[0.6cqw] truncate text-[2.3cqw] opacity-60">{t.line}</div>
              </div>
              <span className="ml-auto text-[4.5cqw] font-black tabular-nums">{t.score}</span>
            </li>
          ))}
          {issue.top.length === 0 && <li className="text-[3cqw] italic opacity-60">Note quelques anime terminés pour figurer ici.</li>}
        </ol>
      </div>
    </Paper>
  );
}

export function BriefsPage({ issue }: { issue: Issue }) {
  const accent = accentOf(issue);
  return (
    <Paper number={6}>
      <div className="flex h-full flex-col px-[7cqw] pt-[7cqw] pb-[8cqw]">
        <div className="flex items-end justify-between border-b-[1cqw] pb-[1.5cqw]" style={{ borderColor: INK }}>
          <h2 className="text-[8cqw] leading-[0.85] font-black tracking-[-0.04em] uppercase">Faits divers</h2>
          <span className="text-[2.2cqw] font-bold tracking-[0.2em] uppercase">Brèves</span>
        </div>
        <div className="mt-[3cqw] grid flex-1 grid-cols-2 content-start gap-x-[4cqw] gap-y-[3cqw]">
          {issue.briefs.map((b, i) => (
            <article key={i} className={cn("flex flex-col gap-[1cqw] border-t border-black/20 pt-[1.6cqw]", i === 0 && "col-span-2")}>
              <span className="text-[2cqw] font-black tracking-[0.2em] uppercase" style={{ color: accent }}>
                {b.kicker}
              </span>
              <div className="flex gap-[2cqw]">
                {i === 0 && b.entry?.cover && <Cover entry={b.entry} className="aspect-[2/3] w-[13cqw] shrink-0 grayscale" />}
                <div>
                  <h3 className={cn("leading-[1.05] font-black", i === 0 ? "text-[5cqw]" : "text-[3.3cqw]")}>{b.title}</h3>
                  <p className="mt-[1cqw] text-[2.5cqw] leading-snug" style={{ fontFamily: SERIF }}>
                    {b.body}
                  </p>
                </div>
              </div>
            </article>
          ))}
          {issue.briefs.length === 0 && <p className="col-span-2 text-[3cqw] italic opacity-60">Rien à signaler cette semaine. Suspect.</p>}
        </div>
      </div>
    </Paper>
  );
}

export function InterviewPage({ issue, companion }: { issue: Issue; companion: CompanionPayload | null }) {
  const accent = accentOf(issue);
  const name = companion?.record.name ?? "Ton compagnon";
  return (
    <Paper number={7}>
      <div className="flex h-full flex-col px-[7cqw] pt-[7cqw] pb-[8cqw]">
        <Kicker accent={accent}>Interview exclusive</Kicker>
        <div className="mt-[3cqw] flex items-center gap-[3cqw]">
          {companion && (
            <div className="shrink-0 rounded-full p-[1cqw]" style={{ background: `${accent}22` }}>
              <Creature
                element={companion.state.element}
                secondary={companion.state.secondary}
                stage={companion.state.stage}
                mood="joyeux"
                accessories={worn(companion.state.accessories)}
                className="size-[24cqw]"
              />
            </div>
          )}
          <h2 className="text-[7.5cqw] leading-[0.9] font-black tracking-[-0.03em]">
            {name} :<br />
            <span className="italic" style={{ color: accent, fontFamily: SERIF }}>
              « Je mérite une couronne »
            </span>
          </h2>
        </div>
        <div className="mt-[4cqw] flex flex-col gap-[2.6cqw] text-[2.8cqw] leading-[1.45]" style={{ fontFamily: SERIF }}>
          {issue.interview.map((qa) => (
            <div key={qa.question}>
              <p className="font-bold">— {qa.question}</p>
              <p className="mt-[0.6cqw]">{qa.answer}</p>
            </div>
          ))}
          {issue.interview.length === 0 && <p className="italic opacity-60">Ton compagnon n&apos;est pas encore né. Rendez-vous sur sa page pour l&apos;accueillir.</p>}
        </div>
        {companion && issue.interview.length > 0 && (
          <dl className="mt-auto grid grid-cols-4 gap-[2cqw] border-y-[0.4cqw] py-[2cqw]" style={{ borderColor: INK }}>
            {[
              ["Niveau", String(companion.state.level)],
              ["Stade", ["Œuf", "Bébé", "Jeune", "Adulte", "Légendaire"][companion.state.stage]!],
              ["Caresses", String(companion.record.pets)],
              ["Épisodes", String(companion.state.episodes)],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-[1.9cqw] font-bold tracking-[0.15em] uppercase opacity-60">{k}</dt>
                <dd className="text-[4cqw] font-black tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-[2.5cqw] text-[2.1cqw] italic opacity-60" style={{ fontFamily: SERIF }}>
          Propos recueillis par la rédaction, entre deux caresses.
        </p>
      </div>
    </Paper>
  );
}

export function HoroscopePage({ issue }: { issue: Issue }) {
  const accent = accentOf(issue);
  return (
    <Paper number={8} className="!bg-[#14122a]" dark>
      <div className="absolute inset-0 opacity-60" style={{ background: `radial-gradient(60% 40% at 80% 10%, ${accent}55, transparent), radial-gradient(50% 40% at 10% 90%, #6b5bff44, transparent)` }} />
      <div className="relative flex h-full flex-col px-[7cqw] pt-[7cqw] pb-[8cqw]">
        <h2 className="text-center text-[8cqw] leading-none font-black tracking-[0.05em] uppercase">Horoscope</h2>
        <p className="mt-[1cqw] text-center text-[2.4cqw] tracking-[0.3em] text-white/60 uppercase">Otaku · semaine {issue.number}</p>
        <div className="mt-[4cqw] grid flex-1 grid-cols-2 content-start gap-[3cqw]">
          {issue.horoscope.map((h) => (
            <div key={h.sign} className="flex gap-[2cqw]">
              <span className="text-[7cqw] leading-none" style={{ color: accent }}>
                {h.symbol}
              </span>
              <div>
                <div className="text-[2.9cqw] font-black uppercase">
                  {h.sign} <span className="font-semibold text-white/60 normal-case">· {h.genre}</span>
                </div>
                <p className="mt-[0.6cqw] text-[2.4cqw] leading-snug text-white/85" style={{ fontFamily: SERIF }}>
                  {h.text}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Paper>
  );
}

export function QuizPage({ issue }: { issue: Issue }) {
  const accent = accentOf(issue);
  const [shown, setShown] = React.useState<Set<string>>(new Set());
  return (
    <Paper number={9}>
      <div className="flex h-full flex-col px-[7cqw] pt-[7cqw] pb-[8cqw]">
        <Kicker accent={accent}>Jeux</Kicker>
        <h2 className="mt-[2cqw] text-[7cqw] leading-[0.9] font-black tracking-[-0.03em]">Devine l&apos;anime</h2>
        <p className="mt-[1cqw] text-[2.6cqw] italic opacity-70" style={{ fontFamily: SERIF }}>
          Ils sont tous dans ta liste. Touche une jaquette pour la révéler.
        </p>
        <div className="mt-[4cqw] grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-[3cqw]">
          {issue.quiz.map((q, i) => {
            const open = shown.has(q.key);
            return (
              <button
                key={q.key}
                type="button"
                data-no-flip
                onClick={() => setShown((s) => new Set(s).add(q.key))}
                aria-label={open ? q.title : `Jaquette mystère ${i + 1} : ${q.hint}`}
                className="group relative min-h-0 overflow-hidden text-left outline-none focus-visible:ring-[0.6cqw] focus-visible:ring-black"
              >
                <Cover entry={q} className={cn("h-full w-full transition-[filter,transform] duration-700", open ? "" : "scale-125 blur-[2.2cqw] saturate-150")} />
                <div className="absolute inset-x-0 bottom-0 bg-black/75 p-[1.6cqw] text-white">
                  <div className="text-[2.8cqw] leading-tight font-black">{open ? q.title : `N° ${i + 1} · ???`}</div>
                  <div className="text-[2cqw] opacity-75">{q.hint}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </Paper>
  );
}

export function BackPage({ issue }: { issue: Issue }) {
  const accent = accentOf(issue);
  return (
    <Paper number={10}>
      <div className="flex h-full flex-col px-[7cqw] pt-[7cqw] pb-[8cqw]">
        <div className="flex flex-1 flex-col justify-center gap-[3cqw] p-[5cqw] text-white" style={{ background: `linear-gradient(135deg, ${accent}, #111)` }}>
          <span className="text-[2.2cqw] font-black tracking-[0.3em] text-white/70 uppercase">Publicité</span>
          <p className="text-[8.5cqw] leading-[0.9] font-black tracking-[-0.04em]">
            Le temps libre.
            <br />
            Maintenant en illimité*.
          </p>
          <p className="text-[3cqw] leading-snug text-white/85" style={{ fontFamily: SERIF }}>
            {issue.week.episodes > 0 ? `Déjà ${issue.week.episodes} épisodes cette semaine ? ` : ""}Avec AniSync, chaque minute devient un épisode. Pourquoi dormir quand on peut finir la saison ?
          </p>
          <p className="text-[1.8cqw] text-white/60">*Offre soumise à conditions. Le sommeil reste recommandé par 9 médecins sur 10.</p>
        </div>
        <div className="mt-[4cqw] border-t-[0.5cqw] pt-[2.5cqw]" style={{ borderColor: INK }}>
          <span className="text-[2.2cqw] font-black tracking-[0.2em] uppercase" style={{ color: accent }}>
            Dans le prochain numéro
          </span>
          <p className="mt-[1cqw] text-[3.6cqw] leading-tight font-bold" style={{ fontFamily: SERIF }}>
            {issue.teaser}
          </p>
        </div>
        <p className="mt-[3cqw] text-[1.9cqw] opacity-50">
          AniSync Mag n° {issue.number} · Rédigé automatiquement à partir de ta liste le {longDate(issue.date)} · Toute ressemblance avec ta vie est parfaitement voulue.
        </p>
      </div>
    </Paper>
  );
}
