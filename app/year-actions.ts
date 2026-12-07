"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireMember } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { getSettings } from "@/lib/memories";
import { isLang, MESSAGES } from "@/lib/i18n/messages";
import { nameFor } from "@/lib/names";
import type { Lang } from "@/lib/dates";
import { members } from "@/lib/db/schema";
import { inArray } from "drizzle-orm";
import { cancelAsk, chooseAnswer, createAsks, saveAnswer, sendAnswers, undoAnswer, validYear } from "@/lib/years";
import { sendHtml } from "@/lib/mail";
import { siteUrl } from "@/lib/news";
import { isPublicDemo } from "@/lib/demo";
import { yearAskEmail } from "@/lib/year-ask-mail";

/**
 * "Which year?" (lib/years.ts): admins ask people in the family which year photos of printed photos
 * are from; the person asked goes through them in one list and sends once at the end.
 */

const ID = /^[a-z0-9]{8,20}$/;

/** Whether the email to someone asked went: sent, no address here, or it couldn't go. */
export type AskEmail = "sent" | "none" | "failed";

/**
 * Asks these members (admins). Each gets an email in their language with a button to the list
 * (lib/year-ask-mail.ts), not in the public demo. Returns, for each, their name, their language, how
 * many photos, whether the email went, and the words of a message in their language, to send from the
 * phone as well (the link is added on the device).
 */
export async function askYears(input: unknown): Promise<
  { ok: true; asked: { memberId: string; name: string; lang: Lang; count: number; message: string; email: AskEmail }[] } | { ok: false }
> {
  const viewer = await requireAdmin();
  const parsed = z.object({ scope: z.enum(["all", "open"]), memberIds: z.array(z.string().regex(ID)).min(1).max(100) }).safeParse(input);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const asks = await createAsks(db, viewer.id, parsed.data.memberIds, parsed.data.scope);
  if (asks.length === 0) return { ok: false };
  const settings = await getSettings(db);
  const fallback: Lang = isLang(settings?.defaultLang) ? settings.defaultLang : "en";
  const people = await db
    .select({ id: members.id, name: members.name, names: members.names, lang: members.lang, seenLang: members.seenLang, email: members.email })
    .from(members)
    .where(inArray(members.id, [...asks.map((ask) => ask.memberId), viewer.id]));
  const byId = new Map(people.map((person) => [person.id, person]));
  const me = byId.get(viewer.id);
  const site = await siteUrl();
  // One after another: a few emails, each through the mail service (lib/mail.ts) in turn.
  const asked: { memberId: string; name: string; lang: Lang; count: number; message: string; email: AskEmail }[] = [];
  for (const ask of asks) {
    const person = byId.get(ask.memberId)!;
    const lang: Lang = isLang(person.lang) ? person.lang : isLang(person.seenLang) ? person.seenLang : fallback;
    const asker = me?.names?.[lang] || me?.name || viewer.name;
    const who = settings ? nameFor(settings, lang) : "";
    let email: AskEmail = "none";
    if (person.email && !isPublicDemo()) {
      const mail = yearAskEmail(lang, { asker, who, count: ask.count, url: `${site}/years` });
      email = (await sendHtml(person.email, mail.subject, mail.html).catch(() => false)) ? "sent" : "failed";
    }
    asked.push({
      memberId: ask.memberId,
      name: person.names?.[lang] || person.name,
      lang,
      count: ask.count,
      message: MESSAGES[lang].years.message(asker, ask.count, who),
      email,
    });
  }
  refresh();
  return { ok: true, asked };
}

/** Keeps one answer while the person asked goes through the list (their own ask, before sending). */
export async function saveYear(input: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const parsed = z
    .object({
      askId: z.string().regex(ID),
      memoryId: z.string().regex(ID),
      answer: z.enum(["same", "changed", "unknown"]).nullable(),
      year: z.number().int().nullable(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false };
  const { askId, memoryId, answer, year } = parsed.data;
  if (answer === "changed" && !validYear(year)) return { ok: false };
  const db = await getDb();
  return { ok: await saveAnswer(db, viewer.id, askId, memoryId, answer, year) };
}

/** Sends the list (the person asked, once, at the end): the years go into the site now. */
export async function sendYears(askId: unknown): Promise<{ ok: true; same: number; changed: number; unknown: number } | { ok: false }> {
  const viewer = await requireMember();
  const parsed = z.string().regex(ID).safeParse(askId);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const summary = await sendAnswers(db, viewer.id, parsed.data);
  if (!summary) return { ok: false };
  refresh();
  return { ok: true, ...summary };
}

/** Takes back the year an answer put in (admins). */
export async function undoYear(askId: unknown, memoryId: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  const parsed = z.tuple([z.string().regex(ID), z.string().regex(ID)]).safeParse([askId, memoryId]);
  if (!parsed.success) return { ok: false };
  const ok = await undoAnswer(await getDb(), ...parsed.data);
  if (ok) refresh();
  return { ok };
}

/** Chooses one answer when two people gave a photo different years (admins). */
export async function chooseYear(askId: unknown, memoryId: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  const parsed = z.tuple([z.string().regex(ID), z.string().regex(ID)]).safeParse([askId, memoryId]);
  if (!parsed.success) return { ok: false };
  const ok = await chooseAnswer(await getDb(), ...parsed.data);
  if (ok) refresh();
  return { ok };
}

/** Takes back a question nobody has answered yet (admins). */
export async function cancelYears(askId: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  const parsed = z.string().regex(ID).safeParse(askId);
  if (!parsed.success) return { ok: false };
  const ok = await cancelAsk(await getDb(), parsed.data);
  if (ok) refresh();
  return { ok };
}
