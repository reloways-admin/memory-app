import "server-only";
import { and, eq, getTableName, inArray, is, lt, notInArray, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { demoState, members, people, sessions, settings } from "@/lib/db/schema";
import { DEMO_RESET_MS, isDemo, isPublicDemo } from "@/lib/demo";
import { demoFilesKey, seedDemo, storeDemoFiles } from "@/lib/demo-seed";
import { DEMO } from "@/demo/content";

/**
 * Keeping the demo as it should be (lib/demo.ts): written in when the place is still empty, its
 * files stored once (again when a new version brings new ones), and, in the public demo, back to
 * its first state an hour after the last time, so a visitor's changes last an hour at most.
 * The door's members and their devices stay through a reset: nobody is sent out mid-visit.
 */

/** Tables a reset leaves alone: the members (put back to their first state instead), their devices, this state, a cache. */
const KEEP = new Set(["members", "sessions", "demo_state", "geo_cache", "people"]);

/** Makes sure the demo is there and current; with `files`, also its files (only the door's page brings them along). */
export async function demoReady(db: Db, options: { files?: boolean } = {}): Promise<void> {
  if (!isDemo()) return;
  const [state] = await db.select().from(demoState).where(eq(demoState.id, 1)).limit(1);
  const key = demoFilesKey();
  const fresh = options.files !== false && state?.filesKey !== key;
  if (fresh) {
    await storeDemoFiles();
    await db
      .insert(demoState)
      .values({ id: 1, resetAt: state?.resetAt ?? new Date(0), filesKey: key })
      .onConflictDoUpdate({ target: demoState.id, set: { filesKey: key } });
  }
  const place = await db.select({ id: settings.id }).from(settings).limit(1);
  // An empty place, or a new version of the demo (new photos or words): it starts over at once.
  if (place.length === 0 || fresh) {
    await claimReset(db, true);
    await resetDemo(db);
    return;
  }
  if (isPublicDemo()) await resetIfDue(db);
}

/** In the public demo: back to the first state when the last reset is more than an hour ago. */
export async function resetIfDue(db: Db): Promise<boolean> {
  if (!isPublicDemo()) return false;
  if (!(await claimReset(db, false))) return false;
  await resetDemo(db);
  return true;
}

/**
 * Takes the turn to reset, so only one request does it: the row's time moves to now only when it
 * was due (or `force`), and only the request that moved it goes on.
 */
async function claimReset(db: Db, force: boolean): Promise<boolean> {
  const now = new Date();
  const due = force ? undefined : lt(demoState.resetAt, new Date(now.getTime() - DEMO_RESET_MS));
  const claimed = await db
    .update(demoState)
    .set({ resetAt: now })
    .where(and(eq(demoState.id, 1), due))
    .returning({ id: demoState.id });
  if (claimed.length) return true;
  const created = await db.insert(demoState).values({ id: 1, resetAt: now }).onConflictDoNothing().returning({ id: demoState.id });
  return created.length > 0;
}

/** Everything back to the demo's first state (demo/content.ts). */
export async function resetDemo(db: Db): Promise<void> {
  const tables = (Object.values(schema) as unknown[])
    .filter((value): value is PgTable => is(value, PgTable))
    .map((table) => getTableName(table))
    .filter((name) => !KEEP.has(name));
  await db.execute(sql.raw(`TRUNCATE TABLE ${tables.map((name) => `"${name}"`).join(", ")}`));
  // People are referenced by members (their own card): untie them first, then they go too.
  await db.update(members).set({ personId: null });
  await db.delete(people);

  // The demo's own members stay (with the devices that came in as them), as they were at first; anyone added during a visit goes.
  const seedIds = DEMO.members.map((member) => member.id);
  await db.delete(members).where(notInArray(members.id, seedIds));
  for (const member of DEMO.members) {
    await db
      .update(members)
      .set({
        name: member.name,
        names: member.names,
        role: member.role,
        fullView: "fullView" in member ? Boolean(member.fullView) : false,
        email: null,
        inviteHash: null,
        inviteCreatedAt: null,
        revokedAt: null,
        lang: null,
        picture: null,
        photo: null,
        relationAskedAt: null,
        newsEmail: true,
        newsToken: null,
      })
      .where(eq(members.id, member.id));
  }
  // Devices of the door's members from more than two days ago are let go, so the list stays short.
  await db.delete(sessions).where(and(inArray(sessions.memberId, seedIds), lt(sessions.lastSeenAt, new Date(Date.now() - 2 * 24 * 60 * 60 * 1000))));
  await seedDemo(db);
}
