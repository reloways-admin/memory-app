"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { requireArchive } from "@/lib/calm-access";
import { getDb, type Db } from "@/lib/db/client";
import { eventTitles, holidaySkips, people, places, settings, yearlyDays } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { aiEnabled, nameEvents } from "@/lib/ai";
import { getSettings } from "@/lib/memories";
import { HOLIDAY_SETS } from "@/lib/holidays";

/**
 * Days that come back every year (lib/holidays.ts): a holiday's photos kept as one named group on
 * the timeline, or "not this"; the family's own days (a birthday, the day two people met), added
 * by a member or found in a chat and kept on a member's yes; and which holidays the family keeps.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^[a-z_]+:\d{4}-\d{2}-\d{2}$|^own-[a-z0-9]+:\d{4}-\d{2}-\d{2}$/;

function refresh() {
  revalidatePath("/", "layout");
}

async function context(db: Db) {
  const s = await getSettings(db);
  const [ppl, plc] = await Promise.all([db.select({ name: people.name }).from(people), db.select({ name: places.name }).from(places)]);
  return { name: s?.name ?? "", born: s?.born ?? null, died: s?.died ?? null, people: ppl.map((row) => row.name), places: plc.map((row) => row.name) };
}

/**
 * Keeps a holiday's photos as one group with this name, from its first day with photos to its
 * last day (lib/events.ts). An empty name takes it back. Written in the other languages after the
 * page has gone out.
 */
export async function markHoliday(first: unknown, until: unknown, title: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.object({ first: z.string().regex(DAY), until: z.string().regex(DAY), title: z.string().max(200) }).safeParse({ first, until, title });
  if (!parsed.success || parsed.data.until < parsed.data.first) return { ok: false };
  const db = await getDb();
  const clean = parsed.data.title.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!clean) {
    await db.delete(eventTitles).where(and(eq(eventTitles.day, parsed.data.first), eq(eventTitles.kind, "holiday")));
    refresh();
    return { ok: true };
  }
  const row = { title: clean, names: {}, source: "member", kind: "holiday", until: parsed.data.until, updatedBy: viewer.id, updatedAt: new Date() };
  await db.insert(eventTitles).values({ day: parsed.data.first, ...row }).onConflictDoUpdate({ target: eventTitles.day, set: row });
  after(async () => {
    try {
      if (!aiEnabled()) return;
      const named = await nameEvents(db, [{ key: parsed.data.first, given: clean, from: parsed.data.first, to: parsed.data.until, place: null, words: [] }], await context(db), viewer.id);
      if (named[0]) await db.update(eventTitles).set({ names: named[0].names }).where(and(eq(eventTitles.day, parsed.data.first), eq(eventTitles.title, clean)));
    } catch (error) {
      console.error("[holidays] naming failed:", error instanceof Error ? error.message : "unknown");
    }
  });
  refresh();
  return { ok: true };
}

/** "Not this" for a holiday in one year (or taken back): it isn't suggested again. */
export async function skipHoliday(key: unknown, skip: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  if (typeof key !== "string" || !KEY.test(key) || typeof skip !== "boolean") return { ok: false };
  const db = await getDb();
  if (skip) await db.insert(holidaySkips).values({ key, skippedBy: viewer.id }).onConflictDoNothing();
  else await db.delete(holidaySkips).where(eq(holidaySkips.key, key));
  refresh();
  return { ok: true };
}

const yearlyInput = z.object({
  title: z.string().trim().min(1).max(60),
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
  kind: z.enum(["birthday", "anniversary", "other"]),
});

/** A member adds one of the family's own days. */
export async function addYearlyDay(input: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = yearlyInput.safeParse(input);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.insert(yearlyDays).values({ id: newId(), ...parsed.data, status: "kept", source: "member", addedBy: viewer.id });
  refresh();
  return { ok: true };
}

/** A day a chat suggested: kept on a member's yes (with its title as they leave it), gone on no. */
export async function answerYearlyDay(id: unknown, keep: unknown, title?: unknown): Promise<{ ok: boolean }> {
  await requireArchive();
  if (typeof id !== "string" || !/^[a-z0-9]{8,20}$/.test(id) || typeof keep !== "boolean") return { ok: false };
  const db = await getDb();
  if (!keep) await db.delete(yearlyDays).where(and(eq(yearlyDays.id, id), eq(yearlyDays.status, "suggested")));
  else {
    const named = typeof title === "string" && title.trim() ? { title: title.trim().slice(0, 60) } : {};
    await db.update(yearlyDays).set({ status: "kept", ...named }).where(eq(yearlyDays.id, id));
  }
  refresh();
  return { ok: true };
}

/** Removes one of the family's own days (the names already given to its photos stay). */
export async function removeYearlyDay(id: unknown): Promise<{ ok: boolean }> {
  await requireArchive();
  if (typeof id !== "string" || !/^[a-z0-9]{8,20}$/.test(id)) return { ok: false };
  const db = await getDb();
  await db.delete(yearlyDays).where(eq(yearlyDays.id, id));
  refresh();
  return { ok: true };
}

/** Which holidays the family keeps (admins). */
export async function setHolidaySets(sets: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  const parsed = z.array(z.enum(HOLIDAY_SETS)).max(HOLIDAY_SETS.length).safeParse(sets);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.update(settings).set({ holidaySets: [...new Set(parsed.data)] }).where(eq(settings.id, 1));
  refresh();
  return { ok: true };
}
