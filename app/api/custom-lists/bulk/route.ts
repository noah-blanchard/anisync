import { NextResponse } from "next/server";
import { bulkListSchema } from "@/lib/api-schemas";
import { isAuthenticated, jsonError, parseBody, unauthorized } from "@/lib/auth";
import { ServiceError, userMessage } from "@/lib/errors";
import { bulkCustomList } from "@/lib/sync";

export const dynamic = "force-dynamic";

/** Adds several anime to an AniList custom list, or removes them from it. */
export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();
  const body = await parseBody(req, bulkListSchema);
  if (!body.ok) return body.response;
  try {
    const results = await bulkCustomList(body.data.keys, body.data.list, body.data.action === "add");
    return NextResponse.json({ results });
  } catch (error) {
    return jsonError(error instanceof ServiceError && error.status === 400 ? 400 : 502, userMessage(error));
  }
}
