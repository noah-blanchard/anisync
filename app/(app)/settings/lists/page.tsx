import type { Metadata } from "next";
import { CustomListsManager } from "@/components/custom-lists-manager";

export const metadata: Metadata = { title: "Mes listes perso" };

export default function ListsPage() {
  return <CustomListsManager />;
}
