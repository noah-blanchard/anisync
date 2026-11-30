import type { NextRequest } from "next/server";
import { isAuthenticated, jsonError, unauthorized } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Only the CDNs our covers come from: never an arbitrary URL. */
const ALLOWED_HOSTS = new Set(["s4.anilist.co", "img.anili.st", "cdn.myanimelist.net", "image.tmdb.org"]);
const MAX_BYTES = 3 * 1024 * 1024;

/**
 * Same-origin copy of a cover, so WebGL can use it as a texture (the CDNs do not all send CORS headers).
 * Cached for a week by the browser and the service worker.
 */
export async function GET(req: NextRequest) {
  if (!(await isAuthenticated())) return unauthorized();
  const raw = req.nextUrl.searchParams.get("u");
  let url: URL;
  try {
    url = new URL(raw ?? "");
  } catch {
    return jsonError(400, "URL invalide");
  }
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname)) return jsonError(400, "Hôte non autorisé");

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: "error" });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) return jsonError(502, "Jaquette indisponible");
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return jsonError(502, "Jaquette trop lourde");
    return new Response(body, {
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, max-age=604800, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return jsonError(502, "Jaquette indisponible");
  }
}
