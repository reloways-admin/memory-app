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
 * send this week's to themselves first. The admins' email when something new comes in
 * (lib/alerts.ts), and anyone's email when someone replies to them (lib/reply-send.ts), are turned
 * on or off the same ways.
 */

export async function setMyNews(on: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  await db.update(members).set({ newsEmail: on }).where(eq(members.id, viewer.id));
  revalidatePath("/me");
  return { ok: true };
}

/** An admin's email when something new comes in. Turned on again, it starts from now. */
export async function setMyAlerts(on: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireAdmin();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  await db.update(members).set(on ? { alertEmail: true, alertSentAt: new Date() } : { alertEmail: false }).where(eq(members.id, viewer.id));
  revalidatePath("/me");
  return { ok: true };
}

/** The email when someone comments on what I added or answers my reply (lib/reply-send.ts). */
export async function setMyReplies(on: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  await db.update(members).set({ replyEmail: on }).where(eq(members.id, viewer.id));
  revalidatePath("/me");
  return { ok: true };
}

/** The daily email with the hearts others left on what I added or wrote (lib/heart-send.ts). */
export async function setMyHearts(on: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  await db.update(members).set({ heartEmail: on }).where(eq(members.id, viewer.id));
  revalidatePath("/me");
  return { ok: true };
}

/** From the email's own link: no sign-in, only that member's random token. `what`: which email. */
export async function newsOffByToken(token: unknown, what: unknown = "news"): Promise<{ ok: boolean }> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) return { ok: false };
  const db = await getDb();
  const done = await db
    .update(members)
    .set(what === "alerts" ? { alertEmail: false } : what === "replies" ? { replyEmail: false } : what === "hearts" ? { heartEmail: false } : { newsEmail: false })
    .where(eq(members.newsToken, token))
    .returning({ id: members.id });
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
