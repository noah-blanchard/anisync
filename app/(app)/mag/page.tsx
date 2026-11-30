import type { Metadata } from "next";
import { MagazineView } from "@/components/magazine/magazine-view";

export const metadata: Metadata = { title: "AniSync Mag" };

export default function MagazinePage() {
  return <MagazineView />;
}
