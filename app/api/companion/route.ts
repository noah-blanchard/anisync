import { NextResponse } from "next/server";
import { companionPatchSchema } from "@/lib/api-schemas";
import { isAuthenticated, jsonError, parseBody, unauthorized } from "@/lib/auth";
import { companionOf, type CompanionRow } from "@/lib/companion";
import { readCompanion, updateCompanion } from "@/lib/companion-store";
import { userMessage } from "@/lib/errors";
import { getStats } from "@/lib/stats/service";

export const dynamic = "force-dynamic";

/** The stored record plus the state derived from my list (small payload for the home dock). */
export async function GET() {
  if (!(await isAuthenticated())) return unauthorized();
  try {
    const stats = await getStats();
    const rows: CompanionRow[] = stats.rows.map((r) => ({
      key: r.key,
      title: r.title,
      status: r.status,
      score: r.score,
      genres: r.genres,
      progress: r.progress,
      episodes: r.episodes,
      repeat: r.repeat,
      completedAt: r.completedAt,
      updatedAt: r.updatedAt,
    }));
    return NextResponse.json({ record: readCompanion(), state: companionOf(rows, Date.now()) });
  } catch (error) {
    return jsonError(502, userMessage(error));
  }
}

export async function PATCH(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();
  const body = await parseBody(req, companionPatchSchema);
  if (!body.ok) return body.response;
  const { name, stageSeen, pet } = body.data;
  return NextResponse.json(updateCompanion({ name: name === "" ? null : name, stageSeen, pet }));
}
