"use client";

import { CheckIcon, Gamepad2Icon, HeartIcon, LockIcon, PencilIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app-shell";
import { ErrorState, ListSkeleton } from "@/components/list-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useCompanion, useCompanionDock, useUpdateCompanion } from "@/hooks/use-companion";
import { ELEMENTS, MOODS, STAGES, worn, type AccessoryId, type Stage } from "@/lib/companion";
import { formatDate } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { Creature, PALETTES } from "./creature";
import { Evolution } from "./evolution";

const PET_REACTIONS = ["Hihi !", "Encore !", "♥", "Ça chatouille !", "Mmmh…", "Tu es le meilleur !", "Prrr…"];

function NameForm({ initial, onSave, onCancel, cta = "Enregistrer" }: { initial: string; onSave: (name: string) => void; onCancel?: () => void; cta?: string }) {
  const [value, setValue] = React.useState(initial);
  const clean = value.trim().slice(0, 24);
  return (
    <form
      className="flex w-full max-w-sm gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean) onSave(clean);
      }}
    >
      <Input
        autoFocus
        aria-label="Nom du compagnon"
        value={value}
        maxLength={24}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel?.()}
        placeholder="Mochi, Kuro, Hikari…"
        className="flex-1"
      />
      <Button type="submit" disabled={!clean}>
        {cta === "Enregistrer" ? <CheckIcon /> : null}
        {cta}
      </Button>
    </form>
  );
}

interface Floater {
  id: number;
  x: number;
  text: string;
}

export function CompanionView() {
  const { data, isPending, error, refetch } = useCompanion();
  const update = useUpdateCompanion();
  const [dock, setDock] = useCompanionDock();
  const [petKey, setPetKey] = React.useState(0);
  const [line, setLine] = React.useState(0);
  const [floaters, setFloaters] = React.useState<Floater[]>([]);
  const [renaming, setRenaming] = React.useState(false);
  const [evolving, setEvolving] = React.useState<Stage | null>(null);
  const floaterId = React.useRef(0);

  const state = data?.state;
  const record = data?.record;
  const name = record?.name ?? "Ton compagnon";

  // A new evolution since the last visit: play the cinematic (once).
  React.useEffect(() => {
    if (!state || !record || record.stageSeen === null || record.name === null) return;
    if (state.stage > record.stageSeen) setEvolving(record.stageSeen as Stage);
  }, [state, record]);

  // Start on a line chosen by the day, so it does not always open on the same one.
  React.useEffect(() => {
    if (state) setLine(new Date().getDate() % Math.max(1, state.lines.length));
  }, [state]);

  if (isPending) return <ListSkeleton />;
  if (error || !state || !record) return <ErrorState message={error?.message ?? "Compagnon introuvable"} onRetry={() => refetch()} />;

  const palette = PALETTES[state.element];
  const accessories = worn(state.accessories);
  const levelProgress = (state.xp - state.levelFrom) / Math.max(1, state.levelTo - state.levelFrom);
  const crack = state.stage === 0 ? levelProgress : 0;
  const firstVisit = record.stageSeen === null || record.name === null;

  const pet = () => {
    setPetKey((k) => k + 1);
    setLine((l) => (l + 1) % state.lines.length);
    navigator.vibrate?.(12);
    const id = ++floaterId.current;
    const text = PET_REACTIONS[id % PET_REACTIONS.length]!;
    setFloaters((f) => [...f, { id, x: 30 + Math.random() * 40, text }]);
    setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 1400);
    update.mutate({ pet: true });
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={firstVisit ? "Ton compagnon" : name} subtitle={`Lignée ${ELEMENTS[state.element].label} · ${STAGES[state.stage].name}`} />

      {/* Scene */}
      <section
        className="relative flex flex-col items-center overflow-hidden rounded-3xl border border-border px-4 pt-6 pb-5"
        style={{ background: `radial-gradient(120% 90% at 50% 100%, ${palette.light}55, transparent 60%), radial-gradient(80% 60% at 50% 0%, ${palette.main}22, transparent 70%)` }}
      >
        {!firstVisit && (
          <button
            type="button"
            onClick={() => setLine((l) => (l + 1) % state.lines.length)}
            className="relative z-10 mb-2 max-w-sm rounded-2xl border border-border bg-card px-4 py-3 text-sm leading-snug shadow-sm after:absolute after:-bottom-2 after:left-1/2 after:size-4 after:-translate-x-1/2 after:rotate-45 after:border-r after:border-b after:border-border after:bg-card"
            aria-live="polite"
          >
            {state.lines[line % state.lines.length]}
          </button>
        )}
        <div className="relative">
          <button
            type="button"
            onClick={pet}
            aria-label={`Caresser ${name}`}
            className="relative block rounded-full outline-none focus-visible:ring-4 focus-visible:ring-ring/50"
          >
            <Creature
              element={state.element}
              secondary={state.secondary}
              stage={state.stage}
              mood={state.mood}
              accessories={accessories}
              crack={crack}
              petKey={petKey}
              className="size-56 sm:size-64"
              title={`${name}, ${STAGES[state.stage].name.toLowerCase()} de lignée ${ELEMENTS[state.element].label}, ${MOODS[state.mood].toLowerCase()}`}
            />
          </button>
          {floaters.map((f) => (
            <span
              key={f.id}
              aria-hidden
              className="pointer-events-none absolute top-6 flex items-center gap-1 text-sm font-bold text-pink-500 motion-safe:animate-[companion-float_1.4s_ease-out_forwards]"
              style={{ left: `${f.x}%` }}
            >
              <HeartIcon className="size-4 fill-current" />
              {f.text}
            </span>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
          <span className="rounded-full bg-card/80 px-3 py-1 font-medium shadow-sm">{MOODS[state.mood]}</span>
          <span className="rounded-full bg-card/80 px-3 py-1 font-medium shadow-sm tabular-nums">
            <HeartIcon className="mr-1 inline size-3 fill-pink-500 text-pink-500" />
            {record.pets} caresse{record.pets > 1 ? "s" : ""}
          </span>
        </div>

        {firstVisit ? (
          <div className="mt-5 flex w-full flex-col items-center gap-3 text-center">
            <p className="text-lg font-semibold">{state.stage === 0 ? "Un œuf est apparu !" : "Un compagnon est apparu !"}</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Il grandit avec chaque épisode que tu regardes, change d&apos;humeur selon ton rythme et évolue cinq fois. Donne-lui un nom.
            </p>
            <NameForm
              initial=""
              cta="C'est parti"
              onSave={(n) => update.mutate({ name: n, stageSeen: state.stage }, { onSuccess: () => toast.success(`Bienvenue, ${n} !`) })}
            />
          </div>
        ) : renaming ? (
          <div className="mt-4 flex w-full justify-center">
            <NameForm
              initial={record.name ?? ""}
              onCancel={() => setRenaming(false)}
              onSave={(n) => update.mutate({ name: n }, { onSuccess: () => setRenaming(false) })}
            />
          </div>
        ) : (
          <button type="button" onClick={() => setRenaming(true)} className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <PencilIcon className="size-3.5" />
            Renommer
          </button>
        )}
      </section>

      {/* Level and evolution path */}
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold">Niveau {state.level}</h2>
          <span className="text-sm text-muted-foreground tabular-nums">
            {state.xp - state.levelFrom} / {state.levelTo - state.levelFrom} XP
          </span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(levelProgress * 100)} aria-label="Progression du niveau">
          <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${levelProgress * 100}%`, background: `linear-gradient(90deg, ${palette.light}, ${palette.dark})` }} />
        </div>
        <p className="text-xs text-muted-foreground">
          1 XP par épisode vu, 25 XP par anime terminé.{" "}
          {state.nextStageLevel !== null ? `Prochaine évolution au niveau ${state.nextStageLevel}.` : "Forme ultime atteinte."}
        </p>
        <ol className="grid grid-cols-5 gap-1" aria-label="Évolutions">
          {STAGES.map((s, i) => {
            const reached = i <= state.stage;
            return (
              <li key={s.name} className={cn("flex flex-col items-center gap-1 rounded-xl p-1.5 text-center", i === state.stage && "bg-muted ring-1 ring-primary/40")}>
                <Creature
                  element={state.element}
                  stage={i as Stage}
                  mood="calme"
                  crack={i === 0 ? 0.3 : 0}
                  silhouette={reached ? undefined : "dark"}
                  className={cn("size-14 sm:size-16", !reached && "opacity-25")}
                />
                <span className="text-[11px] leading-tight font-medium">{reached ? s.name : "???"}</span>
                <span className="text-[10px] text-muted-foreground">niv. {s.minLevel}</span>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Traits */}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Caractère</h2>
        <p className="text-sm text-muted-foreground">{ELEMENTS[state.element].description}{state.secondary ? ` Un soupçon de ${ELEMENTS[state.secondary].label.toLowerCase()} brille sur son front.` : ""}</p>
        {state.traits.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {state.traits.map((t) => (
              <li key={t.id} className="rounded-2xl border border-border bg-card px-3 py-2 text-sm">
                <span className="font-medium">{t.label}</span>
                <span className="ml-1.5 text-muted-foreground">{t.description}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Son caractère se forgera au fil de tes visionnages.</p>
        )}
      </section>

      {/* Accessories */}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">
          Accessoires <span className="text-sm font-normal text-muted-foreground tabular-nums">{state.accessories.filter((a) => a.unlocked).length} / {state.accessories.length}</span>
        </h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {state.accessories.map((a) => (
            <li key={a.id} className={cn("flex flex-col items-center gap-1 rounded-2xl border border-border bg-card p-3 text-center", !a.unlocked && "bg-muted/40")}>
              <div className="relative">
                <Creature
                  element={state.element}
                  stage={Math.max(2, state.stage) as Stage}
                  mood={a.unlocked ? "joyeux" : "calme"}
                  accessories={[a.id as AccessoryId]}
                  silhouette={a.unlocked ? undefined : "dark"}
                  className={cn("size-16", !a.unlocked && "opacity-20")}
                />
                {!a.unlocked && <LockIcon className="absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />}
              </div>
              <span className="text-sm font-medium">{a.unlocked ? a.label : "???"}</span>
              <span className="text-xs text-muted-foreground">{a.condition}</span>
              {!a.unlocked && (
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className="h-full rounded-full bg-primary" style={{ width: `${a.progress * 100}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {!firstVisit && (
        <Link
          href="/rhythm"
          className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/20"
          style={{ background: `linear-gradient(110deg, ${palette.main}26, transparent 60%)` }}
        >
          <Gamepad2Icon className="size-6 shrink-0" style={{ color: palette.dark }} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Danser avec {name}</span>
            <span className="block text-sm text-muted-foreground">Le morceau du jour, composé à partir de ta liste, en mode rythme.</span>
          </span>
        </Link>
      )}

      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="companion-dock">Sur l&apos;accueil</Label>
            <p className="mt-1 text-muted-foreground">Il se tient en haut de l&apos;accueil et réagit à chaque épisode que tu ajoutes.</p>
          </div>
          <Switch id="companion-dock" checked={dock} onCheckedChange={setDock} />
        </div>
        <p className="text-muted-foreground">
          <SparklesIcon className="mr-1 inline size-3.5" />
          Avec toi depuis le {formatDate(record.bornAt)} · {state.episodes} épisodes · {state.completed} anime terminés.
        </p>
      </section>

      {evolving !== null && (
        <Evolution
          name={name}
          from={evolving}
          state={state}
          onDone={() => {
            setEvolving(null);
            update.mutate({ stageSeen: state.stage });
          }}
        />
      )}
    </div>
  );
}
