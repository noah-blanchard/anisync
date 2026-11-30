import "server-only";
import { z } from "zod";
import { cleanSynopsis, type PoolItem } from "./booster";
import { boosterQuery, boosterVariables, type BoosterDefinition, type BoosterFilter } from "./boosters";
import { getConnection, readAccessToken, updateExtra } from "./connections";
import { parseEntryCustomLists } from "./custom-lists";
import { getEnv, redirectUris } from "./env";
import { notConnected, ServiceError } from "./errors";
import { fetchWithRetry, readJson } from "./http";
import {
  ANILIST_STATUSES,
  clampScore,
  fromAniListScore,
  fromAniListStatus,
  normalizeTotal,
  toAniListScoreRaw,
  toAniListStatus,
  type EntryPatch,
  type EntryState,
} from "./mapping";
import type { AniListListItem } from "./merge";
import {
  rawAniListEntrySchema,
  rawMediaSchema,
  rawUserEntrySchema,
  rawUserSchema,
  type RawAniListEntry,
  type RawMedia,
  type RawUser,
  type RawUserEntry,
} from "./stats/raw";

const OAUTH_BASE = "https://anilist.co/api/v2/oauth";
const GRAPHQL_URL = "https://graphql.anilist.co";
const RESOLVE_BATCH = 50;

// ---------------------------------------------------------------------------
// GraphQL transport
// ---------------------------------------------------------------------------

const gqlErrorSchema = z.object({
  errors: z.array(z.object({ message: z.string(), status: z.number().optional() })).optional(),
});

interface GqlOptions {
  label: string;
  /** "auth" requires a connection, "optional" uses it when available, "none" never sends it */
  auth?: "auth" | "optional" | "none";
  token?: string;
}

async function gql<T>(
  query: string,
  variables: Record<string, unknown>,
  schema: z.ZodType<T>,
  options: GqlOptions,
): Promise<T> {
  let token = options.token;
  const mode = options.auth ?? "auth";
  if (!token && mode !== "none") {
    const row = getConnection("anilist");
    if (row) token = readAccessToken(row);
    else if (mode === "auth") throw notConnected("anilist");
  }

  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetchWithRetry("anilist", GRAPHQL_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({ query, variables }),
    label: options.label,
  });
  const json = await readJson(res);
  const errors = gqlErrorSchema.safeParse(json);
  const firstError = errors.success ? errors.data.errors?.[0] : undefined;

  if (!res.ok || firstError) {
    const message = firstError?.message ?? `Erreur AniList ${res.status}`;
    let status = firstError?.status ?? res.status;
    if (/invalid token|unauthorized/i.test(message)) status = 401;
    throw new ServiceError("anilist", status >= 400 ? status : 500, message);
  }

  const parsed = z.object({ data: schema }).safeParse(json);
  if (!parsed.success) throw new ServiceError("anilist", 502, "Réponse AniList invalide");
  return parsed.data.data;
}

// ---------------------------------------------------------------------------
// OAuth (authorization code grant)
// ---------------------------------------------------------------------------

export function anilistAuthorizeUrl(state: string): string {
  const env = getEnv();
  const params = new URLSearchParams({
    client_id: env.ANILIST_CLIENT_ID,
    redirect_uri: redirectUris(env).anilist,
    response_type: "code",
    state,
  });
  return `${OAUTH_BASE}/authorize?${params.toString()}`;
}

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive().optional(),
});

export async function exchangeAniListCode(code: string): Promise<{ accessToken: string; expiresAt: number }> {
  const env = getEnv();
  const res = await fetchWithRetry("anilist", `${OAUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      client_id: env.ANILIST_CLIENT_ID,
      client_secret: env.ANILIST_CLIENT_SECRET,
      redirect_uri: redirectUris(env).anilist,
      code,
    }),
    label: "POST /oauth/token",
  });
  const json = await readJson(res);
  if (!res.ok) {
    const err = z.object({ error: z.string().optional(), message: z.string().optional() }).safeParse(json);
    const detail = err.success ? [err.data.error, err.data.message].filter(Boolean).join(": ") : "";
    throw new ServiceError("anilist", res.status, detail || `Échec de l'échange de jeton (${res.status})`);
  }
  const parsed = tokenSchema.safeParse(json);
  if (!parsed.success) throw new ServiceError("anilist", 502, "Réponse de jeton AniList invalide");
  // AniList tokens last one year and cannot be refreshed.
  const expiresIn = parsed.data.expires_in ?? 365 * 24 * 60 * 60;
  return { accessToken: parsed.data.access_token, expiresAt: Date.now() + expiresIn * 1000 };
}

// ---------------------------------------------------------------------------
// Viewer
// ---------------------------------------------------------------------------

const viewerSchema = z.object({
  Viewer: z.object({
    id: z.number(),
    name: z.string(),
    avatar: z.object({ medium: z.string().nullish() }).nullish(),
    mediaListOptions: z.object({ scoreFormat: z.string().nullish() }).nullish(),
  }),
});

export async function fetchViewer(token: string) {
  const data = await gql(
    `query { Viewer { id name avatar { medium } mediaListOptions { scoreFormat } } }`,
    {},
    viewerSchema,
    { label: "query Viewer", token },
  );
  return {
    id: data.Viewer.id,
    name: data.Viewer.name,
    avatarUrl: data.Viewer.avatar?.medium ?? null,
    scoreFormat: data.Viewer.mediaListOptions?.scoreFormat ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

const titleSchema = z.object({
  romaji: z.string().nullish(),
  english: z.string().nullish(),
  native: z.string().nullish(),
  userPreferred: z.string().nullish(),
});

const listEntrySchema = z.object({
  id: z.number(),
  status: z.enum(ANILIST_STATUSES).nullish(),
  progress: z.number().nullish(),
  repeat: z.number().nullish(),
  score: z.number().nullish(),
  updatedAt: z.number().nullish(),
  customLists: z.unknown().optional(),
  media: z.object({
    id: z.number(),
    idMal: z.number().nullish(),
    episodes: z.number().nullish(),
    status: z.string().nullish(),
    format: z.string().nullish(),
    coverImage: z.object({ large: z.string().nullish(), color: z.string().nullish() }).nullish(),
    title: titleSchema.nullish(),
    nextAiringEpisode: z.object({ episode: z.number(), airingAt: z.number() }).nullish(),
  }),
});

const mediaListOptionsSchema = z
  .object({
    scoreFormat: z.string().nullish(),
    animeList: z.object({ customLists: z.array(z.string().nullish()).nullish() }).nullish(),
  })
  .nullish();

const listSchema = z.object({
  Viewer: z.object({ mediaListOptions: mediaListOptionsSchema }).nullish(),
  MediaListCollection: z
    .object({ lists: z.array(z.object({ entries: z.array(listEntrySchema).nullish() }).nullish()).nullish() })
    .nullish(),
});

const LIST_QUERY = `
query ($uid: Int) {
  Viewer { mediaListOptions { scoreFormat animeList { customLists } } }
  MediaListCollection(userId: $uid, type: ANIME, forceSingleCompletedList: true) {
    lists {
      entries {
        id status progress repeat score(format: POINT_100) updatedAt customLists
        media {
          id idMal episodes status format
          coverImage { large color }
          title { romaji english native userPreferred }
          nextAiringEpisode { episode airingAt }
        }
      }
    }
  }
}`;

function entryState(entry: {
  id: number;
  status?: z.infer<typeof listEntrySchema>["status"];
  progress?: number | null;
  score?: number | null;
  updatedAt?: number | null;
}): EntryState {
  return {
    status: fromAniListStatus(entry.status ?? "PLANNING"),
    progress: Math.max(0, entry.progress ?? 0),
    score: fromAniListScore(entry.score),
    updatedAt: entry.updatedAt ? entry.updatedAt * 1000 : null,
    entryId: entry.id,
  };
}

function userCustomLists(options: z.infer<typeof mediaListOptionsSchema>): string[] {
  return (options?.animeList?.customLists ?? []).filter((n): n is string => typeof n === "string" && n.length > 0);
}

export interface AniListList {
  items: AniListListItem[];
  /** The user's anime custom lists, in their order */
  customLists: string[];
}

export async function fetchAniListList(): Promise<AniListList> {
  const row = getConnection("anilist");
  if (!row) throw notConnected("anilist");
  const data = await gql(LIST_QUERY, { uid: Number(row.userId) }, listSchema, { label: "query MediaListCollection" });

  const scoreFormat = data.Viewer?.mediaListOptions?.scoreFormat ?? undefined;
  const customLists = userCustomLists(data.Viewer?.mediaListOptions);
  if (scoreFormat && scoreFormat !== row.extra.scoreFormat) updateExtra("anilist", { ...row.extra, scoreFormat });

  // An entry appears once per custom list it belongs to: dedupe by media id.
  const byMedia = new Map<number, AniListListItem>();
  for (const list of data.MediaListCollection?.lists ?? []) {
    for (const entry of list?.entries ?? []) {
      if (byMedia.has(entry.media.id)) continue;
      const m = entry.media;
      byMedia.set(m.id, {
        anilistId: m.id,
        malId: m.idMal ?? null,
        title: m.title?.userPreferred ?? m.title?.romaji ?? m.title?.english ?? m.title?.native ?? "Sans titre",
        englishTitle: m.title?.english ?? null,
        cover: m.coverImage?.large ?? null,
        color: m.coverImage?.color ?? null,
        totalEpisodes: normalizeTotal(m.episodes),
        format: m.format ?? null,
        nextAiring: m.nextAiringEpisode
          ? { episode: m.nextAiringEpisode.episode, airingAt: m.nextAiringEpisode.airingAt * 1000 }
          : null,
        state: entryState(entry),
        customLists: parseEntryCustomLists(entry.customLists, customLists),
      });
    }
  }
  return { items: [...byMedia.values()], customLists };
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

const saveSchema = z.object({
  SaveMediaListEntry: z.object({
    id: z.number(),
    status: z.enum(ANILIST_STATUSES).nullish(),
    progress: z.number().nullish(),
    score: z.number().nullish(),
    updatedAt: z.number().nullish(),
  }),
});

const SAVE_MUTATION = `
mutation SaveMediaListEntry($mediaId: Int, $status: MediaListStatus, $progress: Int, $scoreRaw: Int) {
  SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress, scoreRaw: $scoreRaw) {
    id status progress score(format: POINT_100) updatedAt
  }
}`;

/** Creates or updates; only the given fields are sent. */
export async function saveAniListEntry(mediaId: number, patch: EntryPatch): Promise<EntryState> {
  const variables: Record<string, unknown> = { mediaId };
  if (patch.status !== undefined) variables.status = toAniListStatus(patch.status);
  if (patch.progress !== undefined) variables.progress = Math.max(0, Math.floor(patch.progress));
  if (patch.score !== undefined) variables.scoreRaw = toAniListScoreRaw(clampScore(patch.score));
  const data = await gql(SAVE_MUTATION, variables, saveSchema, { label: "mutation SaveMediaListEntry" });
  return entryState(data.SaveMediaListEntry);
}

const customListsSaveSchema = z.object({
  SaveMediaListEntry: z.object({
    id: z.number(),
    status: z.enum(ANILIST_STATUSES).nullish(),
    progress: z.number().nullish(),
    score: z.number().nullish(),
    updatedAt: z.number().nullish(),
    customLists: z.unknown().optional(),
  }),
});

/**
 * Sets the full set of custom lists of an entry (AniList replaces it, it does not merge).
 * Creates the entry when it is not in the list yet, so pass a status for a new one.
 */
export async function saveAniListCustomLists(
  mediaId: number,
  lists: readonly string[],
  status?: EntryPatch["status"],
): Promise<{ state: EntryState; customLists: string[] }> {
  const variables: Record<string, unknown> = { mediaId, customLists: [...lists] };
  if (status !== undefined) variables.status = toAniListStatus(status);
  const data = await gql(
    `mutation ($mediaId: Int, $status: MediaListStatus, $customLists: [String]) {
      SaveMediaListEntry(mediaId: $mediaId, status: $status, customLists: $customLists) {
        id status progress score(format: POINT_100) updatedAt customLists
      }
    }`,
    variables,
    customListsSaveSchema,
    { label: "mutation SaveMediaListEntry(customLists)" },
  );
  const saved = data.SaveMediaListEntry;
  return { state: entryState(saved), customLists: parseEntryCustomLists(saved.customLists, lists) };
}

/** Replaces the user's anime custom lists (create, rename, delete and reorder all go through here). */
export async function saveAniListCustomListNames(names: readonly string[]): Promise<string[]> {
  const data = await gql(
    `mutation ($lists: [String]) {
      UpdateUser(animeListOptions: { customLists: $lists }) {
        mediaListOptions { scoreFormat animeList { customLists } }
      }
    }`,
    { lists: [...names] },
    z.object({ UpdateUser: z.object({ mediaListOptions: mediaListOptionsSchema }) }),
    { label: "mutation UpdateUser(customLists)" },
  );
  return userCustomLists(data.UpdateUser.mediaListOptions);
}

export async function deleteAniListEntry(listEntryId: number): Promise<void> {
  await gql(
    `mutation ($id: Int) { DeleteMediaListEntry(id: $id) { deleted } }`,
    { id: listEntryId },
    z.object({ DeleteMediaListEntry: z.object({ deleted: z.boolean().nullish() }).nullish() }),
    { label: "mutation DeleteMediaListEntry" },
  );
}

/** Finds my list entry id for a media (null when not in my list). */
export async function findAniListEntryId(mediaId: number): Promise<number | null> {
  const row = getConnection("anilist");
  if (!row) throw notConnected("anilist");
  try {
    const data = await gql(
      `query ($uid: Int, $mid: Int) { MediaList(userId: $uid, mediaId: $mid) { id } }`,
      { uid: Number(row.userId), mid: mediaId },
      z.object({ MediaList: z.object({ id: z.number() }).nullish() }),
      { label: "query MediaList" },
    );
    return data.MediaList?.id ?? null;
  } catch (error) {
    if (error instanceof ServiceError && error.status === 404) return null;
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Id resolution
// ---------------------------------------------------------------------------

/** AniList id for a MAL id, null when AniList has no such media. */
export async function resolveAniListId(malId: number): Promise<number | null> {
  try {
    const data = await gql(
      `query ($id: Int) { Media(idMal: $id, type: ANIME) { id idMal } }`,
      { id: malId },
      z.object({ Media: z.object({ id: z.number(), idMal: z.number().nullish() }).nullish() }),
      { label: "query Media(idMal)", auth: "optional" },
    );
    return data.Media?.id ?? null;
  } catch (error) {
    if (error instanceof ServiceError && error.status === 404) return null;
    throw error;
  }
}

/** MAL id of an AniList media, null when it has none. */
export async function resolveMalId(anilistId: number): Promise<number | null> {
  try {
    const data = await gql(
      `query ($id: Int) { Media(id: $id, type: ANIME) { id idMal } }`,
      { id: anilistId },
      z.object({ Media: z.object({ id: z.number(), idMal: z.number().nullish() }).nullish() }),
      { label: "query Media(id)", auth: "optional" },
    );
    return data.Media?.idMal ?? null;
  } catch (error) {
    if (error instanceof ServiceError && error.status === 404) return null;
    throw error;
  }
}

/** Batch resolution (50 per query). Every requested id gets an answer, null = no match. */
export async function resolveAniListIds(malIds: number[]): Promise<Array<{ malId: number; anilistId: number | null }>> {
  const result: Array<{ malId: number; anilistId: number | null }> = [];
  for (let i = 0; i < malIds.length; i += RESOLVE_BATCH) {
    const batch = malIds.slice(i, i + RESOLVE_BATCH);
    const data = await gql(
      `query ($ids: [Int]) { Page(perPage: ${RESOLVE_BATCH}) { media(idMal_in: $ids, type: ANIME) { id idMal } } }`,
      { ids: batch },
      z.object({
        Page: z.object({ media: z.array(z.object({ id: z.number(), idMal: z.number().nullish() }).nullish()) }),
      }),
      { label: "query Page(idMal_in)", auth: "optional" },
    );
    const found = new Map<number, number>();
    for (const media of data.Page.media) {
      if (media?.idMal != null) found.set(media.idMal, media.id);
    }
    for (const malId of batch) result.push({ malId, anilistId: found.get(malId) ?? null });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

const searchSchema = z.object({
  Page: z.object({
    media: z.array(
      z.object({
        id: z.number(),
        idMal: z.number().nullish(),
        episodes: z.number().nullish(),
        format: z.string().nullish(),
        seasonYear: z.number().nullish(),
        coverImage: z.object({ large: z.string().nullish(), color: z.string().nullish() }).nullish(),
        title: z
          .object({ userPreferred: z.string().nullish(), romaji: z.string().nullish(), english: z.string().nullish() })
          .nullish(),
      }),
    ),
  }),
});

export interface SearchResult {
  anilistId: number;
  malId: number | null;
  title: string;
  englishTitle: string | null;
  cover: string | null;
  color: string | null;
  totalEpisodes: number | null;
  format: string | null;
  year: number | null;
}

export async function searchAnime(q: string): Promise<SearchResult[]> {
  const data = await gql(
    `query ($q: String) {
      Page(perPage: 20) {
        media(search: $q, type: ANIME, sort: SEARCH_MATCH) {
          id idMal episodes format seasonYear
          coverImage { large color }
          title { userPreferred romaji english }
        }
      }
    }`,
    { q },
    searchSchema,
    { label: "query Page(search)", auth: "optional" },
  );
  return data.Page.media.map((m) => ({
    anilistId: m.id,
    malId: m.idMal ?? null,
    title: m.title?.userPreferred ?? m.title?.romaji ?? m.title?.english ?? "Sans titre",
    englishTitle: m.title?.english ?? null,
    cover: m.coverImage?.large ?? null,
    color: m.coverImage?.color ?? null,
    totalEpisodes: normalizeTotal(m.episodes),
    format: m.format ?? null,
    year: m.seasonYear ?? null,
  }));
}

// ---------------------------------------------------------------------------
// Booster pool
// ---------------------------------------------------------------------------

const boosterSchema = z.object({
  Page: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean().nullish() }).nullish(),
    media: z.array(
      z.object({
        id: z.number(),
        idMal: z.number().nullish(),
        episodes: z.number().nullish(),
        format: z.string().nullish(),
        seasonYear: z.number().nullish(),
        averageScore: z.number().nullish(),
        popularity: z.number().nullish(),
        isAdult: z.boolean().nullish(),
        genres: z.array(z.string().nullish()).nullish(),
        description: z.string().nullish(),
        coverImage: z
          .object({ extraLarge: z.string().nullish(), large: z.string().nullish(), color: z.string().nullish() })
          .nullish(),
        title: z
          .object({ userPreferred: z.string().nullish(), romaji: z.string().nullish(), english: z.string().nullish() })
          .nullish(),
        relations: z
          .object({
            edges: z
              .array(
                z
                  .object({ relationType: z.string().nullish(), node: z.object({ id: z.number() }).nullish() })
                  .nullish(),
              )
              .nullish(),
          })
          .nullish(),
      }),
    ),
  }),
});

const BOOSTER_FIELDS = `id idMal episodes format seasonYear averageScore popularity isAdult genres
      description(asHtml: false)
      coverImage { extraLarge large color }
      title { userPreferred romaji english }
      relations { edges { relationType node { id } } }`;

/** Relations that make a title a follow-up: a sequel or a spin-off. */
const FOLLOW_UP_RELATIONS = new Set(["PREQUEL", "PARENT"]);
/** One page of booster candidates with a MAL id (so both lists can be written). */
export async function fetchBoosterPage(
  filter: BoosterFilter,
  page: number,
  booster: Pick<BoosterDefinition, "adult" | "isAdult">,
): Promise<{ items: PoolItem[]; hasNextPage: boolean }> {
  const variables = boosterVariables(filter, page, booster);
  const data = await gql(boosterQuery(variables, BOOSTER_FIELDS), variables, boosterSchema, {
    label: "query Page(booster)",
    auth: "none",
  });
  const items: PoolItem[] = [];
  for (const m of data.Page.media) {
    const cover = m.coverImage?.extraLarge ?? m.coverImage?.large;
    if (m.idMal == null || !cover) continue;
    const followUps = (m.relations?.edges ?? [])
      .filter((e) => e?.relationType && FOLLOW_UP_RELATIONS.has(e.relationType) && e.node)
      .map((e) => e!.node!.id);
    items.push({
      anilistId: m.id,
      malId: m.idMal,
      title: m.title?.userPreferred ?? m.title?.romaji ?? m.title?.english ?? "Sans titre",
      englishTitle: m.title?.english ?? null,
      cover,
      color: m.coverImage?.color ?? null,
      year: m.seasonYear ?? null,
      format: m.format ?? null,
      episodes: normalizeTotal(m.episodes),
      genres: (m.genres ?? []).filter((g): g is string => Boolean(g)),
      score: m.averageScore ?? null,
      popularity: m.popularity ?? 0,
      synopsis: cleanSynopsis(m.description),
      isAdult: m.isAdult ?? false,
      followUps,
    });
  }
  return { items, hasNextPage: data.Page.pageInfo?.hasNextPage ?? data.Page.media.length === 50 };
}

// ---------------------------------------------------------------------------
// Stats (bronze: raw payloads, stored as received)
// ---------------------------------------------------------------------------

export const STATS_MEDIA_BATCH = 50;

const STATS_MEDIA_FIELDS = `id idMal format status episodes duration season seasonYear startDate { year month day } endDate { year month day }
      source countryOfOrigin isAdult genres averageScore meanScore popularity
      tags { name rank category isMediaSpoiler isGeneralSpoiler }
      studios(isMain: true) { nodes { name } }
      relations { edges { relationType } }`;

/**
 * Metadata of up to 50 anime by AniList id (ids AniList does not know are simply absent).
 * `adult` asks for +18 titles, which AniList may leave out otherwise.
 */
export async function fetchStatsMedia(ids: number[], adult = false): Promise<RawMedia[]> {
  const data = await gql(
    `query ($ids: [Int]) {
      Page(perPage: ${STATS_MEDIA_BATCH}) { media(id_in: $ids, type: ANIME${adult ? ", isAdult: true" : ""}) { ${STATS_MEDIA_FIELDS} } }
    }`,
    { ids: ids.slice(0, STATS_MEDIA_BATCH) },
    z.object({ Page: z.object({ media: z.array(rawMediaSchema) }) }),
    { label: "query Page(stats media)", auth: "optional" },
  );
  return data.Page.media;
}

const statsListSchema = z.object({
  MediaListCollection: z
    .object({
      lists: z.array(z.object({ entries: z.array(rawAniListEntrySchema).nullish() }).nullish()).nullish(),
    })
    .nullish(),
});

/** My AniList list with the fields the merged list leaves out: dates and rewatches. */
export async function fetchStatsListEntries(): Promise<RawAniListEntry[]> {
  const row = getConnection("anilist");
  if (!row) throw notConnected("anilist");
  const data = await gql(
    `query ($uid: Int) {
      MediaListCollection(userId: $uid, type: ANIME, forceSingleCompletedList: true) {
        lists {
          entries {
            mediaId status score(format: POINT_100) progress repeat createdAt updatedAt
            startedAt { year month day }
            completedAt { year month day }
          }
        }
      }
    }`,
    { uid: Number(row.userId) },
    statsListSchema,
    { label: "query MediaListCollection(stats)" },
  );
  // An entry appears once per custom list it belongs to.
  const byMedia = new Map<number, RawAniListEntry>();
  for (const list of data.MediaListCollection?.lists ?? []) {
    for (const entry of list?.entries ?? []) if (!byMedia.has(entry.mediaId)) byMedia.set(entry.mediaId, entry);
  }
  return [...byMedia.values()];
}

// ---------------------------------------------------------------------------
// Other users (public profiles)
// ---------------------------------------------------------------------------

/** AniList users whose name matches. */
export async function searchUsers(q: string): Promise<RawUser[]> {
  const data = await gql(
    `query ($q: String) { Page(perPage: 8) { users(search: $q) { id name avatar { medium } siteUrl } } }`,
    { q },
    z.object({ Page: z.object({ users: z.array(rawUserSchema) }) }),
    { label: "query Page(users)", auth: "optional" },
  );
  return data.Page.users;
}

const userListSchema = z.object({
  User: rawUserSchema,
  MediaListCollection: z
    .object({ lists: z.array(z.object({ entries: z.array(rawUserEntrySchema).nullish() }).nullish()).nullish() })
    .nullish(),
});

/** Someone's public anime list. AniList answers 404 for an unknown name and refuses private lists. */
export async function fetchUserList(name: string): Promise<{ user: RawUser; entries: RawUserEntry[] }> {
  const data = await gql(
    `query ($name: String) {
      User(name: $name) { id name avatar { medium } siteUrl }
      MediaListCollection(userName: $name, type: ANIME, forceSingleCompletedList: true) {
        lists {
          entries {
            mediaId status score(format: POINT_100) progress repeat createdAt updatedAt
            startedAt { year month day }
            completedAt { year month day }
            media { id idMal episodes format coverImage { large color } title { userPreferred romaji english } }
          }
        }
      }
    }`,
    { name },
    userListSchema,
    { label: "query MediaListCollection(user)", auth: "optional" },
  );
  const byMedia = new Map<number, RawUserEntry>();
  for (const list of data.MediaListCollection?.lists ?? []) {
    for (const entry of list?.entries ?? []) if (!byMedia.has(entry.mediaId)) byMedia.set(entry.mediaId, entry);
  }
  return { user: data.User, entries: [...byMedia.values()] };
}

// ---------------------------------------------------------------------------
// Galaxy: sequel links between the anime of my list
// ---------------------------------------------------------------------------

const linksSchema = z.object({
  Page: z.object({
    media: z.array(
      z
        .object({
          id: z.number(),
          relations: z
            .object({
              edges: z
                .array(z.object({ relationType: z.string().nullish(), node: z.object({ id: z.number() }).nullish() }).nullish())
                .nullish(),
            })
            .nullish(),
        })
        .nullish(),
    ),
  }),
});

/** Relations drawn as constellations: one title continues the other. */
const LINK_RELATIONS = new Set(["SEQUEL", "PREQUEL"]);

/** Pairs [earlier, later] of anime in `ids` that are a sequel of one another (50 per query). */
export async function fetchSequelLinks(ids: readonly number[]): Promise<Array<[number, number]>> {
  const known = new Set(ids);
  const seen = new Set<string>();
  const links: Array<[number, number]> = [];
  for (let i = 0; i < ids.length; i += RESOLVE_BATCH) {
    const batch = ids.slice(i, i + RESOLVE_BATCH);
    const data = await gql(
      `query ($ids: [Int]) { Page(perPage: ${RESOLVE_BATCH}) { media(id_in: $ids, type: ANIME) { id relations { edges { relationType node { id } } } } } }`,
      { ids: batch },
      linksSchema,
      { label: "query Page(relations)", auth: "optional" },
    );
    for (const media of data.Page.media) {
      if (!media) continue;
      for (const edge of media.relations?.edges ?? []) {
        const other = edge?.node?.id;
        if (!edge?.relationType || !LINK_RELATIONS.has(edge.relationType) || other === undefined || !known.has(other)) continue;
        const pair: [number, number] = edge.relationType === "SEQUEL" ? [media.id, other] : [other, media.id];
        const id = pair.join(">");
        if (seen.has(id)) continue;
        seen.add(id);
        links.push(pair);
      }
    }
  }
  return links;
}
