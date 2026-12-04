"use server";

import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { isAdmin } from "@/lib/auth";
import { reachOf, requireArchive, visibleWhere } from "@/lib/calm-access";
import { getDb } from "@/lib/db/client";
import { memories, people, places } from "@/lib/db/schema";
import { AiError, guessYears, type DateGuessInput } from "@/lib/ai";
import { getSettings, loadCards, SHOWN } from "@/lib/memories";
import { readMedia } from "@/lib/storage";

const ID = /^[a-z0-9]{8,20}$/;
/** Photos per AI call: a call never runs past the server's time. */
const BATCH = 6;

/**
 * When a photo without a date was taken, as the AI sees it (lib/ai: guessYears). Only a question:
 * the year waits beside the photo in "help date them" until someone in the family takes it or says
 * no (components/HelpDating.tsx). The AI never moves a date itself.
 */

/** Photos without a date the AI hasn't looked at yet, the earliest added first (admins ask). */
export async function undatedToGuess(): Promise<string[]> {
  const viewer = await requireArchive();
  if (!isAdmin(viewer)) return [];
  const db = await getDb();
  const rows = await db
    .select({ id: memories.id })
    .from(memories)
    .where(and(SHOWN, isNull(memories.year), eq(memories.kind, "photo"), isNotNull(memories.thumbPath), isNull(memories.dateGuess)))
    .orderBy(asc(memories.createdAt))
    .limit(2000);
  return rows.map((row) => row.id);
}

/** The AI's year for a few of them: kept beside each photo (0 when it couldn't tell). */
export async function guessDateBatch(ids: unknown): Promise<{ ok: true; guessed: number } | { ok: false; error: string }> {
  const viewer = await requireArchive();
  if (!isAdmin(viewer)) return { ok: false, error: "admin" };
  const parsed = z.array(z.string().regex(ID)).min(1).max(BATCH).safeParse(ids);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const db = await getDb();
  const cards = await loadCards(db, and(inArray(memories.id, parsed.data), isNull(memories.year), isNull(memories.dateGuess)));
  const inputs: DateGuessInput[] = [];
  for (const [index, card] of cards.entries()) {
    if (!card.thumbPath) continue;
    const file = await readMedia(card.thumbPath);
    if (!file || file === "unsatisfiable") continue;
    const bytes = Buffer.isBuffer(file.body) ? file.body : Buffer.from(await new Response(file.body).arrayBuffer());
    inputs.push({
      index,
      jpegBase64: bytes.toString("base64"),
      id: card.id,
      words: [card.title, card.text].filter((part) => part?.trim()).join(" · "),
      people: card.people.map((person) => person.name),
      place: card.placeName,
    });
  }
  if (inputs.length === 0) return { ok: true, guessed: 0 };
  const [settingsRow, ppl, plc] = await Promise.all([getSettings(db), db.select({ name: people.name }).from(people), db.select({ name: places.name }).from(places)]);
  try {
    const guesses = await guessYears(
      db,
      inputs,
      { name: settingsRow?.name ?? "", born: settingsRow?.born ?? null, died: settingsRow?.died ?? null, people: ppl.map((row) => row.name), places: plc.map((row) => row.name) },
      viewer.id,
    );
    let guessed = 0;
    for (const input of inputs) {
      const card = cards[input.index];
      const guess = guesses.find((entry) => entry.index === input.index);
      const year = guess?.year ?? null;
      if (year) guessed += 1;
      await db
        .update(memories)
        .set({ dateGuess: year ?? 0, dateGuessWhy: year && guess ? JSON.stringify(guess.why) : null })
        .where(and(eq(memories.id, card.id), isNull(memories.year)));
    }
    refresh();
    return { ok: true, guessed };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
}

/** "No": the family says it isn't from that year; it isn't suggested again. Anyone in the family. */
export async function dropDateGuess(id: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.string().regex(ID).safeParse(id);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  // No refresh: the photo stays in front of them, to give the right date or go on (components/HelpDating.tsx).
  await db
    .update(memories)
    .set({ dateGuess: 0, dateGuessWhy: null })
    .where(and(eq(memories.id, parsed.data), visibleWhere(await reachOf(db, await getSettings(db), viewer))));
  return { ok: true };
}
