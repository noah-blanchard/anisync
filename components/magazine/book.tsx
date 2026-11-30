"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const RATIO = 297 / 210;
const TURN_MS = 750;

interface Props {
  pages: React.ReactNode[];
  /** Two pages side by side (desktop) or one at a time (phone) */
  spread: boolean;
  /** Available space */
  width: number;
  height: number;
  onTurn?: (index: number) => void;
}

export interface BookHandle {
  next: () => void;
  prev: () => void;
  go: (leaf: number) => void;
}

/**
 * A flip book. Each leaf turns around its left edge in 3D; in spread mode its back holds the next page.
 * Drag a page to turn it by hand, tap a side, or use the arrows.
 */
export const Book = React.forwardRef<BookHandle, Props>(function Book({ pages, spread, width, height, onTurn }, ref) {
  // Leaves: in spread mode, leaf i = pages 2i (front) and 2i+1 (back); otherwise one page per leaf.
  const leaves = React.useMemo(() => {
    if (!spread) return pages.map((front) => ({ front, back: null as React.ReactNode }));
    const out: { front: React.ReactNode; back: React.ReactNode }[] = [];
    for (let i = 0; i < pages.length; i += 2) out.push({ front: pages[i], back: pages[i + 1] ?? null });
    return out;
  }, [pages, spread]);
  const count = leaves.length;
  const lastTurnable = spread ? count : count - 1;

  const [turned, setTurned] = React.useState(0);
  const [drag, setDrag] = React.useState<{ leaf: number; angle: number } | null>(null);
  const [moving, setMoving] = React.useState<number | null>(null);
  const start = React.useRef<{ x: number; y: number; dir: 1 | -1; moved: boolean } | null>(null);

  // Page size: fit the height, then the width.
  const pageH = Math.min(height, (width / (spread ? 2 : 1)) * RATIO);
  const pageW = pageH / RATIO;

  const goTo = React.useCallback(
    (target: number) => {
      const next = Math.max(0, Math.min(lastTurnable, target));
      setTurned((cur) => {
        if (next === cur) return cur;
        setMoving(next > cur ? cur : next);
        setTimeout(() => setMoving(null), TURN_MS);
        onTurn?.(next);
        return next;
      });
    },
    [lastTurnable, onTurn],
  );

  React.useImperativeHandle(ref, () => ({ next: () => goTo(turned + 1), prev: () => goTo(turned - 1), go: goTo }), [goTo, turned]);

  // Book shifts so a closed cover / back cover sits in the middle.
  const shift = spread ? (turned === 0 ? -pageW / 2 : turned === count ? pageW / 2 : 0) : 0;

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-no-flip]")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const right = e.clientX > rect.left + rect.width / 2 || !spread;
    const forward = spread ? right : e.clientX > rect.left + rect.width * 0.35;
    start.current = { x: e.clientX, y: e.clientY, dir: forward ? 1 : -1, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (!s.moved && Math.abs(dx) < 8) return;
    s.moved = true;
    // Turning forward = dragging to the left.
    const forward = dx < 0;
    const leaf = forward ? turned : turned - 1;
    if (leaf < 0 || leaf > lastTurnable - 1 + (spread ? 0 : 0) || (forward && turned >= lastTurnable) || (!forward && turned <= 0)) return;
    const span = spread ? pageW * 2 : pageW * 1.4;
    const progress = Math.min(1, Math.abs(dx) / span);
    setDrag({ leaf, angle: forward ? progress * 180 : 180 - progress * 180 });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (!s.moved) {
      goTo(turned + s.dir);
      return;
    }
    const d = drag;
    setDrag(null);
    if (!d) return;
    const forward = d.leaf === turned;
    if (forward) goTo(d.angle > 50 ? turned + 1 : turned);
    else goTo(d.angle < 130 ? turned - 1 : turned);
    // Let the leaf finish its turn from where the finger left it.
    if ((forward && d.angle <= 50) || (!forward && d.angle >= 130)) {
      setMoving(d.leaf);
      setTimeout(() => setMoving(null), TURN_MS);
    }
    void e;
  };

  return (
    <div
      className="relative touch-none select-none"
      style={{ width: pageW * (spread ? 2 : 1), height: pageH, perspective: `${pageW * 4.5}px` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        className="absolute inset-0 transition-transform ease-[cubic-bezier(.3,.7,.3,1)]"
        style={{ transform: `translateX(${shift}px)`, transitionDuration: `${TURN_MS}ms`, transformStyle: "preserve-3d" }}
      >
        {/* Spine shadow */}
        {spread && turned > 0 && turned < count && (
          <div aria-hidden className="pointer-events-none absolute top-0 bottom-0 z-[500] w-[8%] -translate-x-1/2" style={{ left: "50%", background: "linear-gradient(90deg, transparent, rgba(0,0,0,0.25) 45%, rgba(0,0,0,0.35) 50%, rgba(0,0,0,0.25) 55%, transparent)" }} />
        )}
        {leaves.map((leaf, i) => {
          const isTurned = i < turned;
          const dragging = drag?.leaf === i;
          const angle = dragging ? drag.angle : isTurned ? 180 : 0;
          const animating = moving === i || dragging;
          // Stacking: unturned leaves, first on top; turned leaves, last on top; the moving one above all.
          const z = animating ? 400 : isTurned ? 100 + i : 300 - i;
          const shade = Math.sin((angle * Math.PI) / 180);
          // On phones a turned leaf leaves the stage.
          const hidden = !spread && isTurned && !animating;
          return (
            <div
              key={i}
              className="absolute top-0"
              style={{
                left: spread ? pageW : 0,
                width: pageW,
                height: pageH,
                zIndex: z,
                transformOrigin: "left center",
                transformStyle: "preserve-3d",
                transform: `rotateY(${-angle}deg)`,
                transition: dragging ? "none" : `transform ${TURN_MS}ms cubic-bezier(.35,.6,.25,1)`,
                visibility: hidden ? "hidden" : "visible",
              }}
              aria-hidden={!(i === turned || (spread && i === turned - 1))}
            >
              <div className="absolute inset-0 overflow-hidden shadow-[0_10px_40px_rgba(0,0,0,0.45)] [backface-visibility:hidden]">
                {leaf.front}
                <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(90deg, rgba(0,0,0,${0.25 * shade}), rgba(255,255,255,${0.12 * shade}) 70%, rgba(0,0,0,${0.15 * shade}))` }} />
                {spread && <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[6%] bg-gradient-to-r from-black/20 to-transparent" />}
              </div>
              <div className="absolute inset-0 overflow-hidden shadow-[0_10px_40px_rgba(0,0,0,0.45)] [backface-visibility:hidden] [transform:rotateY(180deg)]">
                {leaf.back ?? <div className="h-full w-full bg-[#efe9dd]" />}
                <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(270deg, rgba(0,0,0,${0.25 * shade}), rgba(255,255,255,${0.1 * shade}) 70%, transparent)` }} />
                {spread && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-[6%] bg-gradient-to-l from-black/20 to-transparent" />}
              </div>
            </div>
          );
        })}
      </div>
      <span className={cn("sr-only")} aria-live="polite">
        Page {spread ? Math.max(1, turned * 2) : turned + 1} sur {pages.length}
      </span>
    </div>
  );
});
