import type { Metadata } from "next";
import { GalaxyView } from "@/components/galaxy/galaxy-view";

export const metadata: Metadata = { title: "Galaxie" };

export default function GalaxyPage() {
  return <GalaxyView />;
}
