"use client";

import { CalendarClockIcon, CheckIcon, PlusIcon } from "lucide-react";
import * as React from "react";
import { Cover, ProgressBar, SyncBadges, TickNumber } from "@/components/entry-bits";
import { useOverlay } from "@/components/overlay-context";
import { useEntryActions } from "@/hooks/use-entry-actions";
import { accentStyle } from "@/lib/color";
import { episodeCode, KIND_LABELS, nextAiringLabel, STATUS_LABELS } from "@/lib/labels";
import { normalizeTotal } from "@/lib/mapping";
import { displayState, type MergedEntry } from "@/lib/merge";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

function PlusOneButton({
  entry,
  onClick,
  disabled,
  className,
}: {
  entry: MergedEntry;
  onClick: () => void;
  disabled: boolean;
  className?: string;
}) {
  const movie = entry.kind === "movie";
  const [popping, setPopping] = React.useState(0);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setPopping((n) => n + 1);
        onClick();
      }}
      disabled={disabled}
      aria-label={movie ? `Marquer ${entry.title} comme vu` : `Ajouter un épisode à ${entry.title}`}
      className={cn(
        "relative z-10 inline-flex shrink-0 items-center justify-center gap-0.5 rounded-2xl bg-entry-accent font-semibold text-background tabular-nums transition-[transform,opacity] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-safe:active:scale-90 disabled:opacity-40",
        className,
      )}
    >
      <span key={popping} className={cn("inline-flex items-center gap-0.5", popping > 0 && "motion-safe:animate-pop")}>
        {movie ? (
          <>
            <CheckIcon className="size-4" strokeWidth={3} aria-hidden />
            Vu
          </>
        ) : (
          <>
            <PlusIcon className="size-4" strokeWidth={3} aria-hidden />1
          </>
        )}
      </span>
    </button>
  );
}

/** Selection / "fill a list" mode: the whole card toggles instead of opening the detail. */
export interface CardSelect {
  checked: boolean;
  disabled?: boolean;
  /** Accessible name of the toggle, e.g. "Sélectionner Frieren" */
  label: string;
  onToggle: () => void;
}

const LONG_PRESS_MS = 450;

/** Long press (touch or mouse) on the card, cancelled when the finger moves (scrolling). */
function useLongPress(onLongPress: (() => void) | undefined) {
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = React.useRef<{ x: number; y: number } | null>(null);
  const fired = React.useRef(false);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  React.useEffect(() => cancel, []);
  if (!onLongPress) return { fired, handlers: {} };
  return {
    fired,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        cancel();
        timer.current = setTimeout(() => {
          fired.current = true;
          // Only the click right after the release is swallowed.
          setTimeout(() => (fired.current = false), 800);
          navigator.vibrate?.(10);
          onLongPress();
        }, LONG_PRESS_MS);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!start.current) return;
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu: (e: React.MouseEvent) => {
        // Long press on touch screens opens the context menu: it is the selection gesture here.
        if (e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType !== "mouse") e.preventDefault();
      },
    },
  };
}

export function EntryCard({
  entry,
  priority = false,
  showKind = false,
  select,
  onLongPress,
}: {
  entry: MergedEntry;
  priority?: boolean;
  /** Show the Série / Film badge (kind filter on "Tout"). */
  showKind?: boolean;
  /** Selection mode: tapping toggles, +1 is hidden. */
  select?: CardSelect;
  /** Long press on the card (enters selection mode in the library). */
  onLongPress?: () => void;
}) {
  const { open } = useOverlay();
  const actions = useEntryActions(entry.key);
  const state = displayState(entry);
  const total = normalizeTotal(entry.totalEpisodes);
  const progress = state?.progress ?? 0;
  const atEnd = total !== null && progress >= total;
  const airing = nextAiringLabel(entry.nextAiring);
  const isMovie = entry.kind === "movie";
  const isShow = entry.kind === "show";
  const canIncrement = isMovie
    ? state !== null && state.status !== "completed"
    : isShow
      ? state !== null && entry.nextEpisode !== null && state.status !== "completed"
      : state !== null && !atEnd && state.status !== "completed";
  const upToDate = isShow && state !== null && state.status === "watching" && entry.nextEpisode === null;
  const onAction = isMovie ? () => actions.setStatus("completed") : actions.increment;
  const stepKeys = !isMovie;

  const openDetail = () => open({ type: "detail", key: entry.key });
  const longPress = useLongPress(select ? undefined : onLongPress);

  return (
    <article
      className={cn(
        "entry-accent group relative flex items-center gap-3 rounded-2xl border border-border bg-card p-2.5 transition-[border-color,opacity] hover:border-foreground/15 md:flex-col md:items-stretch md:gap-0 md:p-0 [-webkit-touch-callout:none]",
        select?.checked && "border-transparent ring-2 ring-primary hover:border-transparent",
        select?.disabled && "opacity-45",
      )}
      style={accentStyle(entry.color)}
      onKeyDown={(e) => {
        if (!stepKeys || select) return;
        if ((e.key === "+" || e.key === "=") && canIncrement) {
          e.preventDefault();
          actions.increment();
        } else if (e.key === "-" && progress > 0) {
          e.preventDefault();
          actions.decrement();
        }
      }}
    >
      {/* Stretched button: the whole card opens the detail, +1 and badges sit above it. */}
      {select ? (
        <button
          type="button"
          onClick={() => {
            // Releasing the long press that entered selection mode must not toggle the card back.
            if (longPress.fired.current) {
              longPress.fired.current = false;
              return;
            }
            select.onToggle();
          }}
          disabled={select.disabled}
          aria-pressed={select.checked}
          aria-label={select.label}
          className="absolute inset-0 z-20 rounded-2xl outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed"
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            // The long press already acted: do not also open the detail on release.
            if (longPress.fired.current) {
              longPress.fired.current = false;
              return;
            }
            openDetail();
          }}
          aria-label={`Ouvrir ${entry.title}`}
          aria-keyshortcuts="+"
          className="absolute inset-0 z-0 rounded-2xl outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          {...longPress.handlers}
        />
      )}

      {select && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-2 left-2 z-10 inline-flex size-6 items-center justify-center rounded-full border-2 shadow-sm transition-colors md:top-3 md:left-3 md:size-7",
            select.checked ? "border-primary bg-primary text-primary-foreground" : "border-white/80 bg-black/35",
          )}
        >
          {select.checked && <CheckIcon className="size-4" strokeWidth={3} />}
        </span>
      )}

      <Cover
        src={entry.cover}
        alt=""
        priority={priority}
        className="pointer-events-none w-16 rounded-xl md:w-full md:rounded-t-2xl md:rounded-b-none"
      />

      <div className="pointer-events-none flex min-w-0 flex-1 flex-col gap-1.5 md:p-3">
        <h3 className="line-clamp-2 text-[15px] leading-snug font-semibold md:min-h-[2lh] md:text-sm">{entry.title}</h3>

        <div className="flex items-baseline gap-2 text-sm text-muted-foreground">
          {isMovie ? (
            <span className="truncate text-foreground">{state ? STATUS_LABELS[state.status] : "Film"}</span>
          ) : (
            <>
              <span className="text-foreground">
                {isShow && entry.nextEpisode ? (
                  <span className="font-semibold">{episodeCode(entry.nextEpisode)} · </span>
                ) : (
                  "Ép. "
                )}
                <TickNumber value={progress} className="font-semibold" />
                <span className="tabular-nums"> / {total ?? "?"}</span>
              </span>
              {upToDate && <span className="truncate text-xs">À jour</span>}
              {state && state.status !== "watching" && (
                <span className="truncate text-xs">{STATUS_LABELS[state.status]}</span>
              )}
            </>
          )}
        </div>

        {!isMovie && <ProgressBar value={progress} total={total} />}

        <div className="flex min-h-6 items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {showKind && entry.kind !== "anime" && <Badge variant="secondary">{KIND_LABELS[entry.kind]}</Badge>}
            {airing && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <CalendarClockIcon className="size-3.5" aria-hidden />
                {airing}
              </span>
            )}
            <SyncBadges entry={entry} onCompare={() => open({ type: "compare", key: entry.key })} />
          </div>
          {!select && (
            <PlusOneButton
              entry={entry}
              onClick={onAction}
              disabled={!canIncrement}
              className="pointer-events-auto hidden h-10 px-3.5 text-sm md:inline-flex"
            />
          )}
        </div>
      </div>

      {!select && (
        <PlusOneButton
          entry={entry}
          onClick={onAction}
          disabled={!canIncrement}
          className="size-14 text-base md:hidden"
        />
      )}
    </article>
  );
}

export function EntryCardSkeleton() {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-2.5 md:flex-col md:items-stretch md:p-0">
      <div className="aspect-[2/3] w-16 shrink-0 rounded-xl bg-muted motion-safe:animate-pulse md:w-full md:rounded-b-none md:rounded-t-2xl" />
      <div className="flex flex-1 flex-col gap-2 md:p-3">
        <div className="h-4 w-3/4 rounded-md bg-muted motion-safe:animate-pulse" />
        <div className="h-3 w-1/3 rounded-md bg-muted motion-safe:animate-pulse" />
        <div className="h-1 w-full rounded-full bg-muted" />
        <div className="hidden h-10 w-16 self-end rounded-2xl bg-muted motion-safe:animate-pulse md:block" />
      </div>
      <div className="size-14 shrink-0 rounded-2xl bg-muted motion-safe:animate-pulse md:hidden" />
    </div>
  );
}

export const ENTRY_GRID = "grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6";
