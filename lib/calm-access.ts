import "server-only";
import { and, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { redirect } from "next/navigation";
import { isAdmin, requireMember, type Viewer } from "@/lib/auth";
import { getDb, type Db } from "@/lib/db/client";
import { members, memories, type Settings } from "@/lib/db/schema";
import { onlyCalm, seesMemory, type CalmAccess, type Reach } from "@/lib/calm";
import { getSettings, SHOWN } from "@/lib/memories";

/**
 * Whether the quiet selection is on and has something in it, and what this viewer may see
 * (lib/calm.ts: an admin, someone let see everything, or the family). Two small reads, only while
 * the place has the selection on, or for an admin: an admin may look at it before it is on
 * (`preview`: only they see it, as everyone invited will once it is on).
 */
export async function calmState(
  db: Db,
  settings: Pick<Settings, "calmOn"> | null,
  viewer: Viewer,
): Promise<{ ready: boolean; access: CalmAccess; preview: boolean }> {
  const admin = isAdmin(viewer);
  if (!settings?.calmOn && !admin) return { ready: false, access: "family", preview: false };
  const [chosen, me] = await Promise.all([
    // Only whether one is chosen: the first found is enough.
    db.select({ id: memories.id }).from(memories).where(eq(memories.calm, "in")).limit(1),
    admin ? Promise.resolve([]) : db.select({ fullView: members.fullView }).from(members).where(eq(members.id, viewer.id)).limit(1),
  ]);
  const any = chosen.length > 0;
  return { ready: any, access: admin ? "admin" : me[0]?.fullView ? "full" : "family", preview: admin && !settings?.calmOn && any };
}

/**
 * What the selection shows this viewer, as a query (lib/calm.ts: inSelection): what is in it, the
 * family's words nobody kept personal or took out, and, for anyone but an admin looking, what they
 * shared themselves. Shown memories only.
 */
export function selectionWhere(viewer: Viewer): SQL {
  const parts: SQL[] = [eq(memories.calm, "in"), and(eq(memories.kind, "story"), isNull(memories.calm))!];
  if (!isAdmin(viewer)) parts.push(eq(memories.authorId, viewer.id));
  return and(SHOWN, or(...parts))!;
}

/** What was kept for this viewer only ("only for"; an admin sees all of those): hidden from everyone else. */
export function keptWhere(viewer: Viewer): SQL {
  return isAdmin(viewer) ? isNotNull(memories.onlyFor) : sql`${viewer.id} = any(${memories.onlyFor})`;
}

/** Who is looking (lib/calm.ts: seesMemory): whether an admin, and whether they see only the selection. */
export async function reachOf(db: Db, settings: Pick<Settings, "calmOn"> | null, viewer: Viewer): Promise<Reach> {
  if (isAdmin(viewer)) return { id: viewer.id, admin: true, closed: false };
  const calm = await calmState(db, settings, viewer);
  return { id: viewer.id, admin: false, closed: onlyCalm(calm.ready, calm.access) };
}

/** The memories this viewer may see (lib/calm.ts: seesMemory), as a query. */
export function visibleWhere(reach: Reach): SQL {
  if (reach.admin) return sql`true`;
  const shown = reach.closed ? and(SHOWN, or(eq(memories.calm, "in"), and(eq(memories.kind, "story"), isNull(memories.calm))))! : SHOWN;
  return or(eq(memories.authorId, reach.id), sql`${reach.id} = any(${memories.onlyFor})`, shown)!;
}

/**
 * For server actions that read or change the archive beyond the selection. Someone who sees only
 * the selection is sent home, as every page but the quiet ones sends them (lib/page.ts): an action
 * can be called by its id from anywhere, not only from its page, so each checks for itself.
 * The few actions the family uses on their own pages (a heart, a comment, adding a memory, their
 * settings) keep requireMember and check what they touch (tests/action-guards.test.ts).
 */
export async function requireArchive(): Promise<Viewer> {
  const viewer = await requireMember();
  if (isAdmin(viewer)) return viewer;
  const db = await getDb();
  if ((await reachOf(db, await getSettings(db), viewer)).closed) redirect("/");
  return viewer;
}

/** Whether this viewer may see the memory with this id (lib/calm.ts: seesMemory): what a heart, a comment or a filled-in date may touch. */
export async function mayTouch(db: Db, viewer: Viewer, id: unknown): Promise<boolean> {
  if (typeof id !== "string" || !id) return false;
  const card = (
    await db
      .select({ kind: memories.kind, authorId: memories.authorId, hiddenAt: memories.hiddenAt, onlyFor: memories.onlyFor, calm: memories.calm })
      .from(memories)
      .where(eq(memories.id, id))
      .limit(1)
  )[0];
  return !!card && seesMemory(await reachOf(db, await getSettings(db), viewer), card);
}

/**
 * Of these photos (shown inside chat moments: lib/thread.ts photo.memoryId), those this viewer may not
 * see because they are hidden from the family (lib/calm.ts: seesMemory). The selection does not count
 * here: a chat moment of the selection shows its photos to everyone who sees it.
 */
export async function hiddenFor(db: Db, viewer: Viewer, ids: string[]): Promise<Set<string>> {
  const list = [...new Set(ids)];
  if (list.length === 0 || isAdmin(viewer)) return new Set();
  const rows = await db
    .select({ id: memories.id, kind: memories.kind, authorId: memories.authorId, hiddenAt: memories.hiddenAt, onlyFor: memories.onlyFor, calm: memories.calm })
    .from(memories)
    .where(and(inArray(memories.id, list), isNotNull(memories.hiddenAt)));
  return new Set(rows.filter((row) => !seesMemory({ id: viewer.id, admin: false, closed: false }, row)).map((row) => row.id));
}

/** The photos chat moments show that are memories of their own (lib/thread.ts photo.memoryId). */
export function threadPhotoIds(threads: ({ photo?: { memoryId?: string } }[] | null | undefined)[]): string[] {
  return threads.flatMap((thread) => (thread ?? []).flatMap((item) => (item.photo?.memoryId ? [item.photo.memoryId] : [])));
}
