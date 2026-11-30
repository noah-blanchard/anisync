import type { Metadata } from "next";
import { OpeningView } from "@/components/opening/opening-view";

export const metadata: Metadata = { title: "Ton opening" };

export default function OpeningPage() {
  return <OpeningView />;
}
