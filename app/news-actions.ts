"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireMember } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { members, settings } from "@/lib/db/schema";
import { isLang } from "@/lib/i18n/messages";
import { sendNews } from "@/lib/news";

/**
 * The weekly email with what's new (lib/news.ts): a member turns it on or off for themselves, or
 * from the link in the email without signing in; an admin turns it on for the place, and can
 * send this week's to themselves first.
 */

export async function setMyNews(on: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  await db.update(members).set({ newsEmail: on }).where(eq(members.id, viewer.id));
  revalidatePath("/me");
  return { ok: true };
}

/** From the email's own link: no sign-in, only that member's random token. */
export async function newsOffByToken(token: unknown): Promise<{ ok: boolean }> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) return { ok: false };
  const db = await getDb();
  const done = await db.update(members).set({ newsEmail: false }).where(eq(members.newsToken, token)).returning({ id: members.id });
  return { ok: done.length > 0 };
}

export async function setNewsOn(on: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  await db.update(settings).set({ newsOn: on }).where(eq(settings.id, 1));
  revalidatePath("/family");
  return { ok: true };
}

/** This week's email to the admin alone, to see it before the family does. */
export async function sendNewsTest(): Promise<{ ok: boolean; reason?: string }> {
  const viewer = await requireAdmin();
  const db = await getDb();
  const me = (await db.select({ email: members.email, lang: members.lang }).from(members).where(eq(members.id, viewer.id)).limit(1))[0];
  const result = await sendNews(db, { testTo: { email: me?.email ?? null, lang: me?.lang && isLang(me.lang) ? me.lang : "de" } });
  return { ok: result.ok && result.sent === 1, reason: result.reason };
}
