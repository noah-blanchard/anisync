import type { Metadata } from "next";
import { Suspense } from "react";
import { RhythmView } from "@/components/rhythm/rhythm-view";

export const metadata: Metadata = { title: "Mode rythme" };

export default function RhythmPage() {
  return (
    <Suspense fallback={null}>
      <RhythmView />
    </Suspense>
  );
}
