import "server-only";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { loginTokens, members } from "@/lib/db/schema";
import { hashToken, newToken } from "@/lib/ids";

/**
 * A sign-in link by email (app/actions.ts sendLoginLink): for a member's own address only, valid
 * 30 minutes, single use. At most LINKS_PER_HOUR an hour per member (counting the invitation's
 * links too, which only makes it stricter), so nobody can fill a member's inbox or the family's
 * sending quota. The caller answers the same whether or not a link was made, so nobody finds out
 * who is a member.
 */
export const LINKS_PER_HOUR = 5;
export const LINK_MS = 30 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export type LoginLink = { memberId: string; lang: string | null; token: string };

/** A new link for this address, or null: no such member (or blocked), or enough links this hour. */
export async function issueLoginLink(db: Db, email: string, now = new Date()): Promise<LoginLink | null> {
  const member = (
    await db
      .select({ id: members.id, lang: members.lang })
      .from(members)
      .where(and(eq(members.email, email), isNull(members.revokedAt)))
      .limit(1)
  )[0];
  if (!member) return null;
  // Links that ran out a day ago or more can never be used: they go, so the table stays small.
  await db.delete(loginTokens).where(and(eq(loginTokens.memberId, member.id), lt(loginTokens.expiresAt, new Date(now.getTime() - DAY))));
  const recent = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(loginTokens)
    .where(and(eq(loginTokens.memberId, member.id), gt(loginTokens.createdAt, new Date(now.getTime() - HOUR))));
  if ((recent[0]?.n ?? 0) >= LINKS_PER_HOUR) return null;
  const token = newToken();
  await db.insert(loginTokens).values({ id: hashToken(token), memberId: member.id, expiresAt: new Date(now.getTime() + LINK_MS) });
  return { memberId: member.id, lang: member.lang, token };
}
