import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb } from "./db";
import { companion } from "./schema";

export interface CompanionRecord {
  name: string | null;
  bornAt: number;
  /** Highest evolution stage already celebrated; null before the first visit */
  stageSeen: number | null;
  pets: number;
}

const ID = 1;

export function readCompanion(): CompanionRecord {
  const row = getDb().select().from(companion).where(eq(companion.id, ID)).get();
  if (!row) return { name: null, bornAt: Date.now(), stageSeen: null, pets: 0 };
  return { name: row.name, bornAt: row.bornAt, stageSeen: row.stageSeen, pets: row.pets };
}

/** Creates the row on first write (the companion is "born" then). */
export function updateCompanion(patch: { name?: string | null; stageSeen?: number; pet?: boolean }): CompanionRecord {
  const db = getDb();
  db.insert(companion).values({ id: ID, bornAt: Date.now() }).onConflictDoNothing().run();
  const set: Partial<typeof companion.$inferInsert> = {};
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.stageSeen !== undefined) set.stageSeen = patch.stageSeen;
  if (Object.keys(set).length) db.update(companion).set(set).where(eq(companion.id, ID)).run();
  if (patch.pet) db.update(companion).set({ pets: sql`${companion.pets} + 1` }).where(eq(companion.id, ID)).run();
  return readCompanion();
}
