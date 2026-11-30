/**
 * AniList custom lists: pure helpers shared by the server and the UI.
 * Custom lists only exist on AniList (MyAnimeList has none). Unit-tested in tests/custom-lists.test.ts.
 */

export const CUSTOM_LIST_NAME_MAX = 50;
export const CUSTOM_LISTS_MAX = 50;

/** Trims and collapses inner whitespace, the way the name is shown everywhere. */
export function cleanListName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

/** Case- and accent-insensitive key, so "Été" and "ete" count as the same list. */
export function listNameKey(name: string): string {
  return cleanListName(name).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Why a name cannot be used for a new or renamed list, null when it is fine. */
export function listNameError(name: string, existing: readonly string[], ignore?: string): string | null {
  const clean = cleanListName(name);
  if (!clean) return "Donne un nom à la liste";
  if (clean.length > CUSTOM_LIST_NAME_MAX) return `${CUSTOM_LIST_NAME_MAX} caractères maximum`;
  const key = listNameKey(clean);
  const ignored = ignore !== undefined ? listNameKey(ignore) : null;
  if (existing.some((n) => listNameKey(n) === key && listNameKey(n) !== ignored)) return "Une liste porte déjà ce nom";
  return null;
}

/**
 * Names of the lists an entry belongs to, from AniList's `customLists` Json field.
 * AniList answers `{ "Name": true, "Other": false }`, `[{ name, enabled }]` with asArray, or null.
 * Only names that are still one of the user's lists are kept, in the user's order.
 */
export function parseEntryCustomLists(value: unknown, userLists?: readonly string[]): string[] {
  const names: string[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item && typeof item === "object" && "name" in item && typeof item.name === "string") {
        if (!("enabled" in item) || item.enabled === true) names.push(item.name);
      }
    }
  } else if (value && typeof value === "object") {
    for (const [name, enabled] of Object.entries(value)) if (enabled === true) names.push(name);
  }
  if (!userLists) return names;
  const set = new Set(names);
  return userLists.filter((n) => set.has(n));
}

/** Lists after adding or removing one, keeping the user's order. */
export function toggleList(current: readonly string[], list: string, on: boolean, order: readonly string[]): string[] {
  const set = new Set(current);
  if (on) set.add(list);
  else set.delete(list);
  const ordered = order.filter((n) => set.has(n));
  // Keep any name the order does not know yet (just created), at the end.
  for (const n of set) if (!ordered.includes(n)) ordered.push(n);
  return ordered;
}

export function sameLists(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((n) => set.has(n));
}

export interface ListRename {
  from: string;
  to: string;
}

/**
 * Validates a full set of list names (create / rename / delete / reorder in one go).
 * Returns the cleaned names, or an error message.
 */
export function validateListNames(names: readonly string[]): { ok: true; names: string[] } | { ok: false; error: string } {
  const cleaned: string[] = [];
  for (const raw of names) {
    const error = listNameError(raw, cleaned);
    if (error) return { ok: false, error: `${cleanListName(raw) || "Liste sans nom"} : ${error}` };
    cleaned.push(cleanListName(raw));
  }
  if (cleaned.length > CUSTOM_LISTS_MAX) return { ok: false, error: `${CUSTOM_LISTS_MAX} listes maximum` };
  return { ok: true, names: cleaned };
}

/**
 * Entries whose membership must be rewritten after a rename, in case AniList dropped the old name
 * instead of carrying it over. `entries` is the list as read after the rename.
 */
export function renameFixes(
  before: ReadonlyArray<{ id: number; lists: readonly string[] }>,
  after: ReadonlyMap<number, readonly string[]>,
  renames: readonly ListRename[],
  order: readonly string[],
): Array<{ id: number; lists: string[] }> {
  const fixes: Array<{ id: number; lists: string[] }> = [];
  for (const entry of before) {
    const now = after.get(entry.id);
    if (!now) continue;
    let wanted = [...now];
    for (const { from, to } of renames) {
      if (entry.lists.includes(from) && !wanted.includes(to)) wanted = toggleList(wanted, to, true, order);
    }
    if (!sameLists(wanted, now)) fixes.push({ id: entry.id, lists: order.filter((n) => wanted.includes(n)) });
  }
  return fixes;
}
