import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getDb, type Db } from "@/lib/db/client";
import { members, sessions, type Member } from "@/lib/db/schema";
import { hashToken, newId, newToken } from "@/lib/ids";
import { DEMO_MEMBER_ID, isDemo, isPublicDemo } from "@/lib/demo";

/**
 * Sign-in with personal links. An admin makes a link for a member (/join/TOKEN); opening it and
 * pressing "come in" gives that device a session cookie for a year. Only hashes are stored, so a
 * copy of the database opens nothing. A new link replaces the old one; blocking a member ends
 * the link and every device.
 */
export const SESSION_COOKIE = "memory_session";
/** A device that asked to come in keeps its request here (lib: app/actions.ts requestAccess). */
export const REQUEST_COOKIE = "memory_request";
const SESSION_DAYS = 365;

export type Viewer = Pick<Member, "id" | "name" | "role" | "lang" | "picture" | "photo">;

export function isAdmin(viewer: Pick<Member, "role">): boolean {
  return viewer.role === "owner" || viewer.role === "admin";
}

/** The member on this device, or null. Never throws for a missing or old cookie. */
export async function currentMember(): Promise<Viewer | null> {
  await connection();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // The demo on your own computer lets anyone in as its owner; the public demo asks who you are first (app/demo).
  const openDemo = isDemo() && !isPublicDemo();
  if (!token) return openDemo ? demoMember() : null;
  const db = await getDb();
  const rows = await db
    .select({
      id: members.id,
      name: members.name,
      role: members.role,
      lang: members.lang,
      picture: members.picture,
      photo: members.photo,
      sessionId: sessions.id,
      lastSeenAt: sessions.lastSeenAt,
    })
    .from(sessions)
    .innerJoin(members, eq(members.id, sessions.memberId))
    .where(and(eq(sessions.id, hashToken(token)), isNull(members.revokedAt)))
    .limit(1);
  const row = rows[0];
  // In demo mode, a cookie from another app on the same address (another port) means nothing here.
  if (!row) return openDemo ? demoMember() : null;
  // Remember when a device was last here, at most once an hour.
  if (Date.now() - row.lastSeenAt.getTime() > 60 * 60 * 1000) {
    const now = new Date();
    await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.sessionId));
    await db.update(members).set({ lastSeenAt: now }).where(eq(members.id, row.id));
  }
  return { id: row.id, name: row.name, role: row.role, lang: row.lang, picture: row.picture, photo: row.photo };
}

/** In demo mode, a visitor without a session is the demo's owner. */
async function demoMember(): Promise<Viewer | null> {
  const db = await getDb();
  const rows = await db
    .select({ id: members.id, name: members.name, role: members.role, lang: members.lang, picture: members.picture, photo: members.photo })
    .from(members)
    .where(eq(members.id, DEMO_MEMBER_ID))
    .limit(1);
  return rows[0] ?? null;
}

/** For pages and actions: the member, or off to /signin. */
export async function requireMember(): Promise<Viewer> {
  const viewer = await currentMember();
  if (!viewer) redirect("/signin");
  return viewer;
}

export async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireMember();
  if (!isAdmin(viewer)) redirect("/");
  return viewer;
}

/** A new personal link for a member: replaces the old one. Returns the token (shown once). */
export async function makeInvite(db: Db, memberId: string): Promise<string> {
  const token = newToken();
  await db
    .update(members)
    .set({ inviteHash: hashToken(token), inviteCreatedAt: new Date() })
    .where(eq(members.id, memberId));
  return token;
}

/** The member a link belongs to, if it still works. */
export async function memberForInvite(db: Db, token: string): Promise<Member | null> {
  if (!token || token.length < 20 || token.length > 100) return null;
  const rows = await db
    .select()
    .from(members)
    .where(and(eq(members.inviteHash, hashToken(token)), isNull(members.revokedAt)))
    .limit(1);
  return rows[0] ?? null;
}

/** Starts a session on this device for the member and sets its cookie. */
export async function startSession(db: Db, memberId: string, userAgent: string | null): Promise<void> {
  const token = newToken();
  await db.insert(sessions).values({
    id: hashToken(token),
    memberId,
    userAgent: userAgent?.slice(0, 300) ?? null,
  });
  await db.update(members).set({ lastSeenAt: new Date() }).where(eq(members.id, memberId));
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

/** Ends the session of this device only. */
export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
  }
  jar.delete(SESSION_COOKIE);
}

export { newId };
