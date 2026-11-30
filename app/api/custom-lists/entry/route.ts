import { NextResponse } from "next/server";
import { entryListsSchema } from "@/lib/api-schemas";
import { isAuthenticated, jsonError, parseBody, unauthorized } from "@/lib/auth";
import { ServiceError, userMessage } from "@/lib/errors";
import { setEntryCustomLists } from "@/lib/sync";

export const dynamic = "force-dynamic";

/** Sets every AniList custom list of one anime. */
export async function POST(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();
  const body = await parseBody(req, entryListsSchema);
  if (!body.ok) return body.response;
  try {
    return NextResponse.json(await setEntryCustomLists(body.data.key, body.data.lists));
  } catch (error) {
    const status = error instanceof ServiceError && (error.status === 400 || error.status === 404) ? error.status : 502;
    return jsonError(status, userMessage(error));
  }
}
