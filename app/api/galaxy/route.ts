import { NextResponse } from "next/server";
import { fetchSequelLinks } from "@/lib/anilist";
import { isAuthenticated, jsonError, unauthorized } from "@/lib/auth";
import { userMessage } from "@/lib/errors";
import { getStats } from "@/lib/stats/service";

export const dynamic = "force-dynamic";

const TTL_MS = 6 * 60 * 60 * 1000;
const cache = globalThis as unknown as { __anisyncLinks?: { ids: string; links: Array<[number, number]>; expiresAt: number } };

/** Sequel links between the anime of my list, drawn as constellations in the galaxy. */
export async function GET() {
  if (!(await isAuthenticated())) return unauthorized();
  try {
    const stats = await getStats();
    const ids = [...new Set(stats.rows.map((r) => r.anilistId).filter((id): id is number => id !== null))].sort((a, b) => a - b);
    const signature = ids.join(",");
    const hit = cache.__anisyncLinks;
    if (hit && hit.ids === signature && hit.expiresAt > Date.now()) return NextResponse.json({ links: hit.links });
    const links = await fetchSequelLinks(ids);
    cache.__anisyncLinks = { ids: signature, links, expiresAt: Date.now() + TTL_MS };
    return NextResponse.json({ links });
  } catch (error) {
    return jsonError(502, userMessage(error));
  }
}
