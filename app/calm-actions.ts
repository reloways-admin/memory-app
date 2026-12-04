"use server";

import { and, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { isDoorMember, isPublicDemo } from "@/lib/demo";
import { isAdmin, requireMember } from "@/lib/auth";
import { getDb, type Db } from "@/lib/db/client";
import { members, memories, people, places, settings as settingsTable } from "@/lib/db/schema";
import { AiError, chooseCalm } from "@/lib/ai";
import { calmForShare, calmGroups, VIEW_COOKIE, type CalmPhoto, type View } from "@/lib/calm";
import { findEvents, keptTitle } from "@/lib/events";
import { getSettings, loadCards, SHOWN } from "@/lib/memories";
import { formatDate } from "@/lib/dates";
import { mediaUrl } from "@/lib/page";
import { isLang } from "@/lib/i18n/messages";
import { timeItems } from "@/lib/time";
import type { Lang } from "@/lib/dates";

const ID = /^[a-z0-9]{8,20}$/;

async function requireAdmin() {
  const viewer = await requireMember();
  if (!isAdmin(viewer)) throw new Error("Only an admin chooses the selection.");
  return viewer;
}

/** The selection first for everyone (on), or everything as before (off). */
export async function setCalmOn(on: boolean): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  await db.update(settingsTable).set({ calmOn: on, updatedAt: new Date() }).where(eq(settingsTable.id, 1));
  refresh();
  return { ok: true };
}

/** Takes memories in, leaves them out (not suggested again), or forgets the choice. */
export async function setCalm(ids: unknown, state: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  const parsed = z.array(z.string().regex(ID)).min(1).max(2000).safeParse(ids);
  const choice = z.enum(["in", "out", "none"]).safeParse(state);
  if (!parsed.success || !choice.success) return { ok: false };
  const db = await getDb();
  await db
    .update(memories)
    .set({ calm: choice.data === "none" ? null : choice.data, ...(choice.data === "none" ? { calmWhy: null } : {}) })
    .where(inArray(memories.id, parsed.data));
  refresh();
  return { ok: true };
}

/** Photos and short videos the AI may still suggest: shown, not chosen or left out already (a Live Photo is a photo). */
async function openPhotos(db: Db): Promise<CalmPhoto[]> {
  const cards = await loadCards(db, and(inArray(memories.kind, ["photo", "video"]), or(isNull(memories.calm), eq(memories.calm, "suggested"))));
  const pad = (n: number | null) => String(n ?? 1).padStart(2, "0");
  return cards.map((card) => ({
    id: card.id,
    year: card.year,
    day: card.precision === "day" && card.year ? `${card.year}-${pad(card.month)}-${pad(card.day)}` : card.year ? String(card.year) : null,
    title: card.title,
    text: card.text,
    // A video says so, for the AI.
    tags: card.kind === "video" ? [...card.tags, "video"] : card.tags,
    people: card.people.map((person) => person.name),
    hearts: card.hearts,
    comments: card.comments,
    look: card.aiNote,
  }));
}

/** The years that have photos the AI may still look at, newest first, with how many each. */
export async function calmYears(): Promise<{ year: number; photos: number }[]> {
  await requireAdmin();
  const db = await getDb();
  const counts = new Map<number, number>();
  for (const photo of await openPhotos(db)) if (photo.year) counts.set(photo.year, (counts.get(photo.year) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[0] - a[0]).map(([year, photos]) => ({ year, photos }));
}

/**
 * The AI suggests a few photos of one year: per event and for the rest of the year (lib/calm.ts).
 * Only photos never looked at get "suggested"; what an admin took or left stays as it is. One year
 * per call, so a long life never runs past the server's time.
 */
export async function suggestCalmYear(year: unknown, lang: unknown): Promise<{ ok: true; suggested: number } | { ok: false; error: string }> {
  const viewer = await requireAdmin();
  const parsedYear = z.number().int().min(1800).max(2200).safeParse(year);
  if (!parsedYear.success || !isLang(lang)) return { ok: false, error: "invalid" };
  const db = await getDb();
  const [photos, { items, titles }, settingsRow, ppl, plc] = await Promise.all([
    openPhotos(db),
    timeItems(db, lang as Lang),
    getSettings(db),
    db.select({ name: people.name }).from(people),
    db.select({ name: places.name }).from(places),
  ]);
  const events = findEvents(items, titles).filter((event) => event.from.startsWith(String(parsedYear.data)));
  // The person remembered, by their card's names, and the one choosing: photos with them, and of
  // the two of them together, come first (lib/calm.ts: calmScore).
  const [card] = settingsRow?.subjectPersonId
    ? await db.select({ name: people.name, names: people.names }).from(people).where(eq(people.id, settingsRow.subjectPersonId)).limit(1)
    : [];
  const subject = card ? [card.name, ...Object.values(card.names ?? {})].filter((name): name is string => !!name) : [];
  const groups = calmGroups(
    parsedYear.data,
    photos,
    events,
    (event) => {
      const kept = keptTitle(event, titles)?.title;
      return kept ? kept.names[lang as Lang] || kept.title || null : null;
    },
    [viewer.name],
    subject,
  );
  try {
    const picks = await chooseCalm(
      db,
      groups,
      { name: settingsRow?.name ?? "", born: settingsRow?.born ?? null, died: settingsRow?.died ?? null, people: ppl.map((row) => row.name), places: plc.map((row) => row.name) },
      lang as Lang,
      viewer.id,
      viewer.name,
    );
    for (const pick of picks) {
      // Why, in all three languages (lib/calm.ts: calmWhyIn reads it in the reader's).
      await db.update(memories).set({ calm: "suggested", calmWhy: JSON.stringify(pick.why) }).where(and(eq(memories.id, pick.id), isNull(memories.calm)));
    }
    return { ok: true, suggested: picks.length };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
}

/** What this device sees first: the selection, or all the memories. */
export async function chooseView(view: View): Promise<void> {
  await requireMember();
  if (view !== "calm" && view !== "all") return;
  (await cookies()).set(VIEW_COOKIE, view, { path: "/", maxAge: 365 * 24 * 60 * 60, sameSite: "lax" });
  redirect("/");
}

/**
 * Keeps a memory for a few people only (lib/calm.ts): hidden from everyone else, shown to them on
 * the selection and on its page; none: shown to everyone again. Its author or an admin decides.
 */
export async function setOnlyFor(id: unknown, memberIds: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const parsedId = z.string().regex(ID).safeParse(id);
  const parsedIds = z.array(z.string().regex(ID)).max(200).safeParse(memberIds);
  if (!parsedId.success || !parsedIds.success) return { ok: false };
  const db = await getDb();
  const [row] = await db.select({ authorId: memories.authorId }).from(memories).where(eq(memories.id, parsedId.data)).limit(1);
  if (!row || (row.authorId !== viewer.id && !isAdmin(viewer))) return { ok: false };
  const known = parsedIds.data.length
    ? (await db.select({ id: members.id }).from(members).where(and(inArray(members.id, parsedIds.data), isNull(members.revokedAt)))).map((member) => member.id)
    : [];
  await db
    .update(memories)
    .set(known.length ? { onlyFor: known, hiddenAt: new Date(), hiddenBy: viewer.id } : { onlyFor: null, hiddenAt: null, hiddenBy: null })
    .where(eq(memories.id, parsedId.data));
  refresh();
  return { ok: true };
}

/** Lets a member see all the memories too, or only the selection again (admins see everything anyway). */
export async function setFullView(memberId: unknown, on: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  const parsed = z.string().regex(ID).safeParse(memberId);
  if (!parsed.success || typeof on !== "boolean") return { ok: false };
  // The public demo's door members keep their roles, for every visitor after (lib/demo.ts).
  if (isPublicDemo() && isDoorMember(parsed.data)) return { ok: false };
  const db = await getDb();
  await db.update(members).set({ fullView: on }).where(eq(members.id, parsed.data));
  refresh();
  return { ok: true };
}

/**
 * Where a memory appears (lib/calm.ts), from its page: for everyone (the selection: words and an
 * admin's choice straight in, anyone else's photo or voice waiting for an admin) or personal (the
 * personal area only). Kept for a few before: shown again, then placed. Its author or an admin decides.
 */
export async function setWhere(id: unknown, where: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const parsedId = z.string().regex(ID).safeParse(id);
  const parsedWhere = z.enum(["all", "personal"]).safeParse(where);
  if (!parsedId.success || !parsedWhere.success) return { ok: false };
  const db = await getDb();
  const [row] = await db
    .select({ authorId: memories.authorId, kind: memories.kind, calm: memories.calm, onlyFor: memories.onlyFor })
    .from(memories)
    .where(eq(memories.id, parsedId.data))
    .limit(1);
  if (!row || (row.authorId !== viewer.id && !isAdmin(viewer))) return { ok: false };
  // Already in stays in when someone else asks for everyone again.
  const calm = parsedWhere.data === "all" && row.calm === "in" ? "in" : calmForShare(parsedWhere.data, row.kind, isAdmin(viewer));
  await db
    .update(memories)
    .set({ calm, calmWhy: null, ...(row.onlyFor?.length ? { onlyFor: null, hiddenAt: null, hiddenBy: null } : {}) })
    .where(eq(memories.id, parsedId.data));
  refresh();
  return { ok: true };
}

/** Photos an admin can add by hand: shown, not in the selection, not kept personal by whoever shared them. */
const pickable = and(SHOWN, inArray(memories.kind, ["photo", "video"]), or(isNull(memories.calm), ne(memories.calm, "in")), or(isNull(memories.calm), ne(memories.calm, "personal")));

/** The years with photos an admin can still add, newest first. */
export async function calmPickYears(): Promise<number[]> {
  await requireAdmin();
  const db = await getDb();
  const rows = await db.selectDistinct({ year: memories.year }).from(memories).where(pickable).orderBy(desc(memories.year));
  return rows.map((row) => row.year).filter((year): year is number => typeof year === "number");
}

export type PickTile = { id: string; thumb: string | null; date: string | null; words: string; clip: string | null };

/** One year's photos an admin can add by hand, in time (at most 400). */
export async function calmYearPhotos(year: unknown, lang: unknown): Promise<PickTile[]> {
  await requireAdmin();
  const parsed = z.number().int().min(1800).max(2200).safeParse(year);
  if (!parsed.success || !isLang(lang)) return [];
  const db = await getDb();
  const cards = await loadCards(db, and(pickable, eq(memories.year, parsed.data)));
  const key = (card: (typeof cards)[number]) => [card.month ?? 0, card.day ?? 0, card.takenAt?.getTime() ?? 0];
  cards.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  });
  return cards.slice(0, 400).map((card) => ({
    id: card.id,
    thumb: mediaUrl(card.thumbPath),
    date: formatDate(card, lang as Lang),
    words: (card.title?.trim() || card.text.trim()).slice(0, 120),
    clip: card.kind === "photo" ? mediaUrl(card.clipPath) : null,
  }));
}
