import type { Metadata } from "next";
import { CompanionView } from "@/components/companion/companion-view";

export const metadata: Metadata = { title: "Compagnon" };

export default function CompanionPage() {
  return <CompanionView />;
}
