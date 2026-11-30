/* eslint-disable @next/next/no-img-element -- a tiny remote cover inside a mock magazine */
"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useList } from "@/hooks/use-list";
import { displayState } from "@/lib/merge";

const weekday = () => new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

/** Home entry to the weekly magazine: a tiny cover with the masthead. */
export function MagazineCard() {
  const { data } = useList();
  const star = data?.entries
    .filter((e) => e.kind === "anime" && e.cover)
    .sort((a, b) => (displayState(b)?.score ?? 0) - (displayState(a)?.score ?? 0) || b.updatedAt - a.updatedAt)[0];
  return (
    <Link
      href="/mag"
      className="group relative mb-6 flex items-center gap-4 overflow-hidden rounded-3xl border border-border bg-card p-3 pr-4 outline-none focus-visible:ring-2 focus-visible:ring-ring md:max-w-xl"
    >
      <div className="relative h-24 w-[4.25rem] shrink-0 -rotate-3 overflow-hidden rounded-sm bg-neutral-800 shadow-[0_8px_16px_rgb(0_0_0/0.35)] transition-transform duration-300 motion-safe:group-hover:rotate-0">
        {star?.cover && <img src={star.cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/60" />
        <span className="absolute inset-x-1 top-1 text-[11px] leading-none font-black tracking-tighter text-white">ANISYNC</span>
        <span className="absolute inset-x-1 bottom-1 text-[6px] leading-tight font-bold text-white/90 uppercase">Le mag de la semaine</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">AniSync Mag</h2>
          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">Nouveau numéro</span>
        </div>
        <p className="mt-0.5 text-sm text-muted-foreground">Ton magazine du {weekday()} : reportage, top 5, faits divers et horoscope, écrits à partir de ta liste.</p>
      </div>
      <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
