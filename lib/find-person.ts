import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { memories, memoryPeople, peopleNotIn } from "@/lib/db/schema";
import { SHOWN } from "@/lib/memories";
import { mediaUrl } from "@/lib/page";
import { fit } from "@/lib/find-words";

export type Candidate = { id: string; thumb: string; video: boolean; day: string | null };

/**
 * Photos and videos that may show this person (lib/find-words.ts): not marked with them yet, and
 * not said to be without them; the best fits first, then by date. All of them are counted.
 */
export async function personCandidates(db: Db, personId: string, names: string[], words: string[], limit = 120): Promise<{ total: number; items: Candidate[] }> {
  if (names.length === 0 && words.length === 0) return { total: 0, items: [] };
  const rows = await db
    .select({
      id: memories.id,
      kind: memories.kind,
      title: memories.title,
      text: memories.text,
      aiNote: memories.aiNote,
      tags: memories.tags,
      thumb: memories.thumbPath,
      year: memories.year,
      month: memories.month,
      day: memories.day,
      takenAt: memories.takenAt,
    })
    .from(memories)
    .where(
      and(
        SHOWN,
        inArray(memories.kind, ["photo", "video"]),
        notExists(db.select({ one: sql`1` }).from(memoryPeople).where(and(eq(memoryPeople.memoryId, memories.id), eq(memoryPeople.personId, personId)))),
        notExists(db.select({ one: sql`1` }).from(peopleNotIn).where(and(eq(peopleNotIn.memoryId, memories.id), eq(peopleNotIn.personId, personId)))),
      ),
    );
  const pad = (n: number | null) => String(n ?? 1).padStart(2, "0");
  const scored = rows
    .map((row) => ({ row, score: fit({ title: row.title, text: row.text, aiNote: row.aiNote, tags: row.tags ?? [] }, names, words) }))
    .filter((entry) => entry.score > 0 && entry.row.thumb)
    .sort((a, b) => b.score - a.score || (a.row.takenAt?.getTime() ?? 0) - (b.row.takenAt?.getTime() ?? 0));
  return {
    total: scored.length,
    items: scored.slice(0, limit).map(({ row }) => ({
      id: row.id,
      thumb: mediaUrl(row.thumb) ?? "",
      video: row.kind === "video",
      day: row.year ? `${row.year}-${pad(row.month)}-${pad(row.day)}` : null,
    })),
  };
}

/**
 * Photos and videos from the days they are already in a memory, without them yet and not said to be
 * without them: those the site couldn't find by face (from behind, far away, an animal). By day,
 * the newest first. All of them are counted.
 */
export async function sameDayCandidates(db: Db, personId: string, limit = 120): Promise<{ total: number; items: Candidate[] }> {
  const theirDays = sql`(select distinct m2.year, m2.month, m2.day from memory_people mp join memories m2 on m2.id = mp.memory_id where mp.person_id = ${personId} and m2.day is not null)`;
  const rows = await db
    .select({ id: memories.id, kind: memories.kind, thumb: memories.thumbPath, year: memories.year, month: memories.month, day: memories.day })
    .from(memories)
    .where(
      and(
        SHOWN,
        inArray(memories.kind, ["photo", "video"]),
        isNotNull(memories.thumbPath),
        sql`(${memories.year}, ${memories.month}, ${memories.day}) in ${theirDays}`,
        notExists(db.select({ one: sql`1` }).from(memoryPeople).where(and(eq(memoryPeople.memoryId, memories.id), eq(memoryPeople.personId, personId)))),
        notExists(db.select({ one: sql`1` }).from(peopleNotIn).where(and(eq(peopleNotIn.memoryId, memories.id), eq(peopleNotIn.personId, personId)))),
      ),
    )
    .orderBy(desc(memories.year), desc(memories.month), desc(memories.day), asc(memories.takenAt), asc(memories.id));
  const pad = (n: number | null) => String(n ?? 1).padStart(2, "0");
  return {
    total: rows.length,
    items: rows.slice(0, limit).map((row) => ({
      id: row.id,
      thumb: mediaUrl(row.thumb) ?? "",
      video: row.kind === "video",
      day: row.year ? `${row.year}-${pad(row.month)}-${pad(row.day)}` : null,
    })),
  };
}
