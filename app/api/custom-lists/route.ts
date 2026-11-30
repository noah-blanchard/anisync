import { NextResponse } from "next/server";
import { listNamesSchema } from "@/lib/api-schemas";
import { isAuthenticated, jsonError, parseBody, unauthorized } from "@/lib/auth";
import { ServiceError, userMessage } from "@/lib/errors";
import { saveCustomListNames } from "@/lib/sync";

export const dynamic = "force-dynamic";

/** Replaces the AniList custom list names (create, rename, delete, reorder). */
export async function PUT(req: Request) {
  if (!(await isAuthenticated())) return unauthorized();
  const body = await parseBody(req, listNamesSchema);
  if (!body.ok) return body.response;
  try {
    return NextResponse.json(await saveCustomListNames(body.data.names, body.data.renames ?? []));
  } catch (error) {
    return jsonError(error instanceof ServiceError && error.status === 400 ? 400 : 502, userMessage(error));
  }
}

