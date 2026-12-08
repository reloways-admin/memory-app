import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, or, count } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { members, memories, yearAnswers, yearAsks, type YearBefore } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { localMemberName } from "@/lib/local-names";
import { SHOWN } from "@/lib/memories";
import { changedLater } from "@/lib/year-by";

/**
 * "Which year?" (/years): photos of printed photos keep the day they were
 * photographed again, so an admin asks people in the family which year each one is from.
 * - Each person asked gets one ask with all the photos, each showing a year: its own, or the AI's for
 *   the picture inside while it is still on its camera day.
 * - They go through them in one list, change what isn't right, say "don't know", and send once at the
 *   end. Until then their answers are only kept (a draft), and nothing on the site changes.
 * - Sending puts the years in at once and remembers who gave them (memories.yearBy). An admin can
 *   take any of them back. When two people give different years, the second waits and an admin chooses.
 */

export type Answer = "same" | "changed" | "unknown";
export type Scope = "all" | "open";
export const FIRST_YEAR = 1850;

/** A year someone may give: a whole number from FIRST_YEAR to this year. */
export function validYear(year: unknown, now = new Date()): year is number {
  return typeof year === "number" && Number.isInteger(year) && year >= FIRST_YEAR && year <= now.getUTCFullYear();
}

type Dated = { reprint: boolean; precision: "day" | "month" | "year" | "none"; year: number | null; takenAt: Date | null; insideYear: number | null };

/**
 * Still on the day it was photographed again: a photo of a photo dated to one day, the camera's
 * (publishInbox keeps the camera time only while the date is that day). A day given by hand is not it.
 */
export function onCameraDay(memory: Dated): boolean {
  return memory.reprint && memory.precision === "day" && memory.takenAt !== null && memory.takenAt.getUTCFullYear() === memory.year;
}

/**
 * Whether nobody gave it its year yet: still on its camera day, without a date, or still on the AI's
 * year (an old photo that came without a date: publishInbox keeps that year as insideYear too).
 */
export function withoutYear(memory: Dated): boolean {
  return onCameraDay(memory) || memory.precision === "none" || memory.year === null || (memory.insideYear !== null && memory.year === memory.insideYear);
}

/** The year shown with it when asking: the AI's for the picture inside while it has none of its own, else its own. */
export function shownYearOf(memory: Dated): number | null {
  return withoutYear(memory) ? memory.insideYear : memory.year;
}

/** The answer a photo is sent with: untouched counts as "the year shown is right", or "don't know" when none was shown. */
export function settledAnswer(row: { answer: Answer | null; shownYear: number | null }): Answer {
  return row.answer ?? (row.shownYear !== null ? "same" : "unknown");
}

/** The year an answer gives; null for "don't know". */
export function answerYear(row: { answer: Answer | null; year: number | null; shownYear: number | null }): number | null {
  const answer = settledAnswer(row);
  if (answer === "changed") return row.year;
  if (answer === "unknown") return null;
  return row.shownYear;
}

/** Photos one may be asked about: photos of photos the whole family sees (not hidden, kept for a few, or personal). */
const ASKABLE = and(
  SHOWN,
  eq(memories.reprint, true),
  eq(memories.kind, "photo"),
  isNotNull(memories.thumbPath),
  isNull(memories.onlyFor),
  or(isNull(memories.calm), ne(memories.calm, "personal")),
)!;
const WITHOUT_YEAR = or(inArray(memories.precision, ["day", "none"]), isNull(memories.year), eq(memories.year, memories.insideYear))!;
const DATED = { reprint: memories.reprint, precision: memories.precision, year: memories.year, takenAt: memories.takenAt, insideYear: memories.insideYear };

async function askable(db: Db, scope: Scope) {
  const rows = await db
    .select({ id: memories.id, ...DATED })
    .from(memories)
    .where(scope === "open" ? and(ASKABLE, WITHOUT_YEAR) : ASKABLE)
    .orderBy(asc(memories.createdAt), asc(memories.id));
  return scope === "open" ? rows.filter(withoutYear) : rows;
}

/** How many photos of photos there are to ask about: all of them, and those still without a year. */
export async function askCounts(db: Db): Promise<{ all: number; open: number }> {
  const rows = await askable(db, "all");
  return { all: rows.length, open: rows.filter(withoutYear).length };
}

/**
 * Asks these members about the photos (all, or only those without a year). One open ask per person:
 * asking again adds the new photos to it and keeps what they already wrote. Members who are blocked
 * are left out. Returns each ask with how many photos it holds.
 */
export async function createAsks(db: Db, byId: string, memberIds: string[], scope: Scope): Promise<{ memberId: string; askId: string; count: number }[]> {
  const photos = await askable(db, scope);
  if (photos.length === 0 || memberIds.length === 0) return [];
  const people = await db.select({ id: members.id }).from(members).where(and(inArray(members.id, memberIds), isNull(members.revokedAt)));
  const result: { memberId: string; askId: string; count: number }[] = [];
  for (const { id: memberId } of people) {
    const open = (await db.select({ id: yearAsks.id }).from(yearAsks).where(and(eq(yearAsks.memberId, memberId), isNull(yearAsks.sentAt))).limit(1))[0];
    const askId = open?.id ?? newId();
    if (!open) await db.insert(yearAsks).values({ id: askId, memberId, askedBy: byId });
    const have = new Set((await db.select({ id: yearAnswers.memoryId }).from(yearAnswers).where(eq(yearAnswers.askId, askId))).map((row) => row.id));
    const fresh = photos.filter((photo) => !have.has(photo.id));
    if (fresh.length) {
      await db.insert(yearAnswers).values(fresh.map((photo, index) => ({ askId, memoryId: photo.id, position: have.size + index, shownYear: shownYearOf(photo) })));
    }
    result.push({ memberId, askId, count: have.size + fresh.length });
  }
  return result;
}

export type AskItem = {
  memoryId: string;
  shownYear: number | null;
  shownFromAi: boolean;
  answer: Answer | null;
  year: number | null;
  full: string | null;
  thumb: string | null;
  width: number | null;
  height: number | null;
};
export type MyAsk = { id: string; askedBy: string | null; askedByName: string | null; sentAt: Date | null; items: AskItem[] };

/** The names of these members, in the reader's language (lib/local-names.ts). */
export async function memberNames(db: Db, ids: (string | null)[]): Promise<Map<string, string>> {
  const list = [...new Set(ids.filter((id): id is string => !!id))];
  if (list.length === 0) return new Map();
  const rows = await db.select({ id: members.id, name: localMemberName() }).from(members).where(inArray(members.id, list));
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** This member's ask: the open one, or else the last one they sent; its photos still shown, in order. */
export async function askFor(db: Db, memberId: string): Promise<MyAsk | null> {
  const asks = await db
    .select()
    .from(yearAsks)
    .where(eq(yearAsks.memberId, memberId))
    .orderBy(desc(yearAsks.createdAt))
    .limit(20);
  const ask = asks.find((one) => !one.sentAt) ?? asks.sort((a, b) => (b.sentAt?.getTime() ?? 0) - (a.sentAt?.getTime() ?? 0))[0];
  if (!ask) return null;
  const rows = await db
    .select({
      memoryId: yearAnswers.memoryId,
      shownYear: yearAnswers.shownYear,
      answer: yearAnswers.answer,
      year: yearAnswers.year,
      full: memories.fullPath,
      thumb: memories.thumbPath,
      width: memories.width,
      height: memories.height,
      memory: DATED,
    })
    .from(yearAnswers)
    .innerJoin(memories, eq(memories.id, yearAnswers.memoryId))
    .where(and(eq(yearAnswers.askId, ask.id), SHOWN))
    .orderBy(asc(yearAnswers.position));
  const names = await memberNames(db, [ask.askedBy]);
  return {
    id: ask.id,
    askedBy: ask.askedBy,
    askedByName: ask.askedBy ? (names.get(ask.askedBy) ?? null) : null,
    sentAt: ask.sentAt,
    items: rows.map((row) => ({
      memoryId: row.memoryId,
      shownYear: row.shownYear,
      // While it is the photo's own year, nobody needs to know where it came from.
      shownFromAi: row.shownYear !== null && withoutYear(row.memory),
      answer: row.answer,
      year: row.year,
      full: row.full,
      thumb: row.thumb,
      width: row.width,
      height: row.height,
    })),
  };
}

/** This member's open ask with photos in it, for the card on their home page. */
export async function openAskOf(db: Db, memberId: string): Promise<{ id: string; count: number; askedByName: string | null } | null> {
  const ask = (await db.select().from(yearAsks).where(and(eq(yearAsks.memberId, memberId), isNull(yearAsks.sentAt))).limit(1))[0];
  if (!ask) return null;
  const [{ n }] = await db
    .select({ n: count() })
    .from(yearAnswers)
    .innerJoin(memories, eq(memories.id, yearAnswers.memoryId))
    .where(and(eq(yearAnswers.askId, ask.id), SHOWN));
  if (n === 0) return null;
  const names = await memberNames(db, [ask.askedBy]);
  return { id: ask.id, count: n, askedByName: ask.askedBy ? (names.get(ask.askedBy) ?? null) : null };
}

async function openAsk(db: Db, memberId: string, askId: string) {
  return (await db.select().from(yearAsks).where(and(eq(yearAsks.id, askId), eq(yearAsks.memberId, memberId), isNull(yearAsks.sentAt))).limit(1))[0] ?? null;
}

/** Keeps one answer while the list is being gone through: only the asked person's own, only before sending. */
export async function saveAnswer(db: Db, memberId: string, askId: string, memoryId: string, answer: Answer | null, year: number | null): Promise<boolean> {
  if (!(await openAsk(db, memberId, askId))) return false;
  if (answer === "changed" && !validYear(year)) return false;
  const done = await db
    .update(yearAnswers)
    .set({ answer, year: answer === "changed" ? year : null })
    .where(and(eq(yearAnswers.askId, askId), eq(yearAnswers.memoryId, memoryId)))
    .returning({ id: yearAnswers.memoryId });
  return done.length > 0;
}

function snapshot(memory: Dated & { month: number | null; day: number | null; approx: boolean; yearBy: string | null }): YearBefore {
  return {
    precision: memory.precision,
    approx: memory.approx,
    year: memory.year,
    month: memory.month,
    day: memory.day,
    takenAt: memory.takenAt ? memory.takenAt.toISOString() : null,
    insideYear: memory.insideYear,
    yearBy: memory.yearBy,
  };
}

const MOVABLE = { ...DATED, month: memories.month, day: memories.day, approx: memories.approx, yearBy: memories.yearBy };

/** Puts a year on a memory, "about" that year, given by this member; returns its date before. */
async function putYear(db: Db, memoryId: string, year: number, by: string, now: Date): Promise<YearBefore | null> {
  const memory = (await db.select(MOVABLE).from(memories).where(eq(memories.id, memoryId)).limit(1))[0];
  if (!memory) return null;
  await db
    .update(memories)
    .set({ precision: "year", approx: true, year, month: null, day: null, takenAt: null, insideYear: null, yearBy: by, updatedAt: now })
    .where(eq(memories.id, memoryId));
  return snapshot(memory);
}

/** Whether the memory already has this year of its own (nothing to move). */
async function hasYear(db: Db, memoryId: string, year: number): Promise<boolean> {
  const memory = (await db.select(DATED).from(memories).where(eq(memories.id, memoryId)).limit(1))[0];
  return !!memory && !withoutYear(memory) && memory.year === year;
}

/**
 * Sends an ask: every photo's answer counts now. A year that differs from the photo's goes in at once,
 * given by this member; a year someone else already gave differently waits for an admin ("conflict");
 * "don't know" changes nothing. Returns how many years were right, changed and not known.
 */
export async function sendAnswers(db: Db, memberId: string, askId: string, now = new Date()): Promise<{ same: number; changed: number; unknown: number } | null> {
  if (!(await openAsk(db, memberId, askId))) return null;
  const rows = await db
    .select({ memoryId: yearAnswers.memoryId, shownYear: yearAnswers.shownYear, answer: yearAnswers.answer, year: yearAnswers.year })
    .from(yearAnswers)
    .innerJoin(memories, eq(memories.id, yearAnswers.memoryId))
    .where(and(eq(yearAnswers.askId, askId), SHOWN));
  const summary = { same: 0, changed: 0, unknown: 0 };
  const withYear: string[] = [];
  for (const row of rows) {
    const answer = settledAnswer(row);
    const target = answerYear({ ...row, answer });
    const where = and(eq(yearAnswers.askId, askId), eq(yearAnswers.memoryId, row.memoryId));
    if (target === null) {
      summary.unknown++;
      await db.update(yearAnswers).set({ answer: "unknown", year: null }).where(where);
      continue;
    }
    summary[answer === "changed" ? "changed" : "same"]++;
    withYear.push(row.memoryId);
    // Someone else's sent answer already gave it another year: it waits, and an admin chooses.
    const others = await db
      .select({ answer: yearAnswers.answer, year: yearAnswers.year, shownYear: yearAnswers.shownYear })
      .from(yearAnswers)
      .where(and(eq(yearAnswers.memoryId, row.memoryId), ne(yearAnswers.askId, askId), inArray(yearAnswers.outcome, ["applied", "kept"])));
    if (others.some((other) => answerYear(other) !== target)) {
      await db.update(yearAnswers).set({ answer, outcome: "conflict" }).where(where);
      continue;
    }
    if (await hasYear(db, row.memoryId, target)) {
      await db.update(yearAnswers).set({ answer, outcome: "kept" }).where(where);
      continue;
    }
    const before = await putYear(db, row.memoryId, target, memberId, now);
    await db.update(yearAnswers).set({ answer, outcome: "applied", before }).where(where);
  }
  // A photo the family gave a year goes into the selection, which everyone invited sees (the admins'
  // choice, 2026-12-07), unless an admin left it out or kept it personal. Admins can take it out again
  // on /years/answers.
  if (withYear.length > 0) {
    await db
      .update(memories)
      .set({ calm: "in" })
      .where(and(inArray(memories.id, withYear), or(isNull(memories.calm), eq(memories.calm, "suggested"))));
  }
  await db.update(yearAsks).set({ sentAt: now }).where(eq(yearAsks.id, askId));
  return summary;
}

/** Takes an answer back (admins): the photo gets its date from before, while it still has this answer's year. */
export async function undoAnswer(db: Db, askId: string, memoryId: string, now = new Date()): Promise<boolean> {
  const row = (
    await db
      .select({ memberId: yearAsks.memberId, answer: yearAnswers.answer, year: yearAnswers.year, shownYear: yearAnswers.shownYear, before: yearAnswers.before })
      .from(yearAnswers)
      .innerJoin(yearAsks, eq(yearAsks.id, yearAnswers.askId))
      .where(and(eq(yearAnswers.askId, askId), eq(yearAnswers.memoryId, memoryId), eq(yearAnswers.outcome, "applied")))
      .limit(1)
  )[0];
  if (!row?.before) return false;
  const memory = (await db.select({ year: memories.year, yearBy: memories.yearBy }).from(memories).where(eq(memories.id, memoryId)).limit(1))[0];
  // Changed again since (by hand or by another answer): this one no longer stands, so it isn't undone.
  if (!memory || memory.yearBy !== row.memberId || memory.year !== answerYear(row)) return false;
  const before = row.before;
  await db
    .update(memories)
    .set({
      precision: before.precision,
      approx: before.approx,
      year: before.year,
      month: before.month,
      day: before.day,
      takenAt: before.takenAt ? new Date(before.takenAt) : null,
      insideYear: before.insideYear,
      yearBy: before.yearBy,
      updatedAt: now,
    })
    .where(eq(memories.id, memoryId));
  await db.update(yearAnswers).set({ outcome: "undone" }).where(and(eq(yearAnswers.askId, askId), eq(yearAnswers.memoryId, memoryId)));
  return true;
}

/**
 * Two people gave a photo different years: an admin chooses one answer. The photo gets its year; the
 * answers that gave another year are set aside ("lost"), those that gave the same stand.
 */
export async function chooseAnswer(db: Db, askId: string, memoryId: string, now = new Date()): Promise<boolean> {
  const rows = await db
    .select({ askId: yearAnswers.askId, memberId: yearAsks.memberId, answer: yearAnswers.answer, year: yearAnswers.year, shownYear: yearAnswers.shownYear, outcome: yearAnswers.outcome, before: yearAnswers.before })
    .from(yearAnswers)
    .innerJoin(yearAsks, eq(yearAsks.id, yearAnswers.askId))
    .where(and(eq(yearAnswers.memoryId, memoryId), inArray(yearAnswers.outcome, ["applied", "kept", "conflict"])));
  const chosen = rows.find((row) => row.askId === askId);
  const target = chosen ? answerYear(chosen) : null;
  if (!chosen || target === null) return false;
  const moved = (await hasYear(db, memoryId, target)) ? null : await putYear(db, memoryId, target, chosen.memberId, now);
  for (const row of rows) {
    const where = and(eq(yearAnswers.askId, row.askId), eq(yearAnswers.memoryId, memoryId));
    if (row.askId === askId) await db.update(yearAnswers).set(moved ? { outcome: "applied", before: moved } : { outcome: row.outcome === "applied" ? "applied" : "kept" }).where(where);
    else if (answerYear(row) === target) {
      if (row.outcome === "conflict") await db.update(yearAnswers).set({ outcome: "kept" }).where(where);
    } else await db.update(yearAnswers).set({ outcome: "lost" }).where(where);
  }
  return true;
}

/** Whether this member is asked about any of these photos (the media route lets them open those). */
export async function askedAbout(db: Db, memberId: string, memoryIds: string[]): Promise<boolean> {
  if (memoryIds.length === 0) return false;
  const rows = await db
    .select({ id: yearAnswers.memoryId })
    .from(yearAnswers)
    .innerJoin(yearAsks, eq(yearAsks.id, yearAnswers.askId))
    .where(and(eq(yearAsks.memberId, memberId), inArray(yearAnswers.memoryId, memoryIds)))
    .limit(1);
  return rows.length > 0;
}

export type Overview = {
  asks: { id: string; memberId: string; name: string; sentAt: Date | null; count: number }[];
  counts: { same: number; changed: number; unknown: number };
  /** Years an answer put in: "changed" (another year than shown) or "same" (the year shown, now the photo's). */
  moves: {
    askId: string;
    memoryId: string;
    thumb: string | null;
    /** The photo's name as it is now, if it has one. */
    title: string | null;
    /** Its words as they are now (named by them when it has no title: lib/year-by.ts photoName). */
    text: string;
    /** The photo's date as it is now (the answer's year, unless it was changed afterwards or taken back). */
    date: { precision: "day" | "month" | "year" | "none"; approx: boolean; year: number | null; month: number | null; day: number | null };
    from: number | null;
    to: number;
    by: string;
    changed: boolean;
    outcome: "applied" | "undone";
    calm: "suggested" | "in" | "out" | "personal" | null;
    /** The date the photo has now, when someone changed it after the answer (lib/year-by.ts); null while it is the answer's. */
    later: { precision: "day" | "month" | "year" | "none"; approx: boolean; year: number | null; month: number | null; day: number | null } | null;
  }[];
  conflicts: { memoryId: string; thumb: string | null; now: number | null; options: { askId: string; year: number; by: string }[] }[];
};

/** Everything asked and answered, for the admins' page (/years/answers). */
export async function overview(db: Db): Promise<Overview> {
  const asks = await db.select().from(yearAsks).orderBy(desc(yearAsks.createdAt));
  if (asks.length === 0) return { asks: [], counts: { same: 0, changed: 0, unknown: 0 }, moves: [], conflicts: [] };
  const names = await memberNames(db, asks.map((ask) => ask.memberId));
  const rows = await db
    .select({
      askId: yearAnswers.askId,
      memoryId: yearAnswers.memoryId,
      shownYear: yearAnswers.shownYear,
      answer: yearAnswers.answer,
      year: yearAnswers.year,
      outcome: yearAnswers.outcome,
      before: yearAnswers.before,
      thumb: memories.thumbPath,
      title: memories.title,
      text: memories.text,
      calm: memories.calm,
      memory: DATED,
      now: { precision: memories.precision, approx: memories.approx, year: memories.year, month: memories.month, day: memories.day },
    })
    .from(yearAnswers)
    .innerJoin(memories, eq(memories.id, yearAnswers.memoryId))
    .where(and(inArray(yearAnswers.askId, asks.map((ask) => ask.id)), SHOWN))
    .orderBy(asc(yearAnswers.position));
  const byAsk = new Map(asks.map((ask) => [ask.id, ask]));
  const sent = rows.filter((row) => byAsk.get(row.askId)?.sentAt);
  const counts = { same: 0, changed: 0, unknown: 0 };
  for (const row of sent) counts[settledAnswer(row) === "changed" && row.year !== null ? "changed" : answerYear(row) === null ? "unknown" : "same"]++;
  const nameOf = (askId: string) => names.get(byAsk.get(askId)?.memberId ?? "") ?? "";
  const moves = sent
    .filter((row): row is typeof row & { outcome: "applied" | "undone" } => (row.outcome === "applied" || row.outcome === "undone") && !!row.before)
    .map((row) => {
      const before = row.before!;
      const from = withoutYear({ reprint: true, precision: before.precision, year: before.year, takenAt: before.takenAt ? new Date(before.takenAt) : null, insideYear: before.insideYear }) ? null : before.year;
      const to = answerYear(row)!;
      return {
        askId: row.askId,
        memoryId: row.memoryId,
        thumb: row.thumb,
        title: row.title?.trim() || null,
        text: row.text,
        date: row.now,
        from,
        to,
        by: nameOf(row.askId),
        changed: settledAnswer(row) === "changed",
        outcome: row.outcome,
        calm: row.calm,
        later: row.outcome === "applied" ? changedLater(to, row.now) : null,
      };
    });
  const conflicted = [...new Set(sent.filter((row) => row.outcome === "conflict").map((row) => row.memoryId))];
  const conflicts = conflicted.map((memoryId) => {
    const options = sent
      .filter((row) => row.memoryId === memoryId && (row.outcome === "conflict" || row.outcome === "applied" || row.outcome === "kept"))
      .map((row) => ({ askId: row.askId, year: answerYear(row)!, by: nameOf(row.askId) }));
    const first = sent.find((row) => row.memoryId === memoryId)!;
    return { memoryId, thumb: first.thumb, now: withoutYear(first.memory) ? null : first.memory.year, options };
  });
  return {
    asks: asks.map((ask) => ({ id: ask.id, memberId: ask.memberId, name: names.get(ask.memberId) ?? "", sentAt: ask.sentAt, count: rows.filter((row) => row.askId === ask.id).length })),
    counts,
    moves,
    conflicts,
  };
}

/** Whether anyone was asked yet (the admins' pages link to the answers then). */
export async function hasAsks(db: Db): Promise<boolean> {
  return (await db.select({ id: yearAsks.id }).from(yearAsks).limit(1)).length > 0;
}

/** Takes back an ask nobody has sent yet (admins): it goes from the person's home page. */
export async function cancelAsk(db: Db, askId: string): Promise<boolean> {
  const done = await db.delete(yearAsks).where(and(eq(yearAsks.id, askId), isNull(yearAsks.sentAt))).returning({ id: yearAsks.id });
  return done.length > 0;
}
